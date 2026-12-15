import * as THREE from "three";
import { itemPicture } from "../minigame/pictures.ts";
import type { SceneAssets } from "../scenery.ts";
import type { PicnicItem } from "./api.ts";

interface Blanket { x: number; z: number; angle: number }

/** Cloth surface over the level lawn and fallen petals; also the ground-sitting support height. */
export const PICNIC_BLANKET_TOP_Y = 0.026;
/** One blanket for four (2026-12-15 §12): each side 25 % longer than the old pair's 2.0 × 1.7 m. */
export const PICNIC_BLANKET = { w: 2.5, d: 2.125 } as const;
/** Blanket-local seats (x along the bank, z away from the water): Emi, Ren, Haru, then the player. */
export const PICNIC_SEATS: readonly (readonly [number, number])[] = [[1.05, 0.05], [-1.05, -0.05], [0.1, -0.86], [0, 0.86]];
/**
 * Blanket-local dish places, clear of every seated person's legs (they reach ~0.45 m in from each seat): the
 * strawberries and the child's drawn food nearest the player, the rest between the others.
 */
export const PICNIC_SLOTS: readonly (readonly [number, number])[] = [
  [-0.45, 0.36], [0.45, 0.36], [0, 0], [0.48, -0.42], [-0.48, -0.42], [0.92, -0.74]
];
/** Where the strawberry basket stands on the blanket (local), in the corner beside the player. */
export const PICNIC_BASKET: readonly [number, number] = [-0.92, 0.74];

/** Blanket-local to world, for a blanket turned by `angle` about the vertical. */
export function onBlanket(b: { x: number; z: number; angle: number }, [x, z]: readonly [number, number]) {
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  return { x: b.x + x * c + z * s, z: b.z - x * s + z * c };
}

/** One checked blanket under the trees; the child's dishes on plates, upright so the drawings read. */
export class Picnic {
  readonly root = new THREE.Group();
  private readonly dishes = new THREE.Group();
  private readonly owned: { dispose(): void }[] = [];

  constructor(blankets: readonly Blanket[], assets: SceneAssets) {
    this.root.name = "seasons-picnic";
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 64;
    const g = canvas.getContext("2d")!;
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      g.fillStyle = (x + y) % 2 ? "#f6e3d3" : "#d9707f";
      g.fillRect(x * 8, y * 8, 8, 8);
    }
    const map = assets.own(new THREE.CanvasTexture(canvas));
    map.colorSpace = THREE.SRGBColorSpace;
    map.magFilter = THREE.NearestFilter;
    const cloth = assets.own(new THREE.MeshLambertMaterial({
      map, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    }));
    const sheet = assets.own(new THREE.PlaneGeometry(PICNIC_BLANKET.w, PICNIC_BLANKET.d).rotateX(-Math.PI / 2));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1.25, 1.25);
    for (const b of blankets) {
      const mesh = new THREE.Mesh(sheet, cloth);
      mesh.name = "seasons-picnic-blanket";
      mesh.position.set(b.x, PICNIC_BLANKET_TOP_Y, b.z);
      mesh.rotation.y = b.angle;
      this.root.add(mesh);
    }
    this.blankets = blankets;
    this.root.add(this.dishes);
    this.root.visible = false;
  }
  private readonly blankets: readonly Blanket[];

  set(items: PicnicItem[] | null) {
    for (const o of this.owned.splice(0)) o.dispose();
    this.dishes.clear();
    this.root.visible = !!items;
    if (!items) return;
    const plate = new THREE.CylinderGeometry(0.17, 0.14, 0.025, 14);
    const plateMat = new THREE.MeshLambertMaterial({ color: "#fbf7ef" });
    const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    this.owned.push(plate, plateMat, quad);
    const perBlanket = PICNIC_SLOTS.length;
    items.slice(0, perBlanket * this.blankets.length).forEach((item, i) => {
      // The strawberries and the newly drawn food (items 0 and 1) are within reach of the player's place.
      const blanket = this.blankets[Math.floor(i / perBlanket)];
      if (!blanket) return;
      const { x, z } = onBlanket(blanket, PICNIC_SLOTS[i % perBlanket]);
      const canvas = itemPicture({ art: item.art, label: item.label, edible: true, kind: item.label });
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const paint = new THREE.MeshLambertMaterial({ map, alphaTest: 0.2, side: THREE.DoubleSide });
      this.owned.push(map, paint);
      const dish = new THREE.Group();
      dish.name = `seasons-picnic-dish-${item.label}`;
      dish.position.set(x, PICNIC_BLANKET_TOP_Y + 0.025 / 2, z);
      dish.add(new THREE.Mesh(plate, plateMat));
      const art = new THREE.Mesh(quad, paint);
      const aspect = canvas.width / canvas.height;
      art.scale.set(0.34 * Math.min(1.4, aspect), 0.34 / Math.max(1, aspect) , 1);
      art.position.y = 0.012;
      art.rotation.x = -0.32;
      dish.add(art);
      this.dishes.add(dish);
    });
  }

  dispose() { for (const o of this.owned.splice(0)) o.dispose(); }
}
