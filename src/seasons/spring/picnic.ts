import * as THREE from "three";
import { itemPicture } from "../minigame/pictures.ts";
import type { SceneAssets } from "../scenery.ts";
import type { PicnicItem } from "./api.ts";

interface Blanket { x: number; z: number; angle: number }

/** Cloth surface over the level lawn and fallen petals; also the ground-sitting support height. */
export const PICNIC_BLANKET_TOP_Y = 0.026;

/** Two checked blankets under the trees; the child's dishes on plates, upright so the drawings read. */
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
    const sheet = assets.own(new THREE.PlaneGeometry(2.0, 1.7).rotateX(-Math.PI / 2));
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
    items.slice(0, 8).forEach((item, i) => {
      // The newly drawn food (item 1) is within reach of the player's reserved place on blanket 0.
      const blanket = this.blankets[(i < 2 ? 1 - i : i) % this.blankets.length];
      if (!blanket) return;
      const slot = Math.floor(i / this.blankets.length);
      const local = [[0, 0.3], [0.45, -0.2], [-0.45, -0.25], [-0.5, 0.35]][slot % 4];
      const c = Math.cos(blanket.angle), s = Math.sin(blanket.angle);
      const x = blanket.x + local[0] * c + local[1] * s, z = blanket.z - local[0] * s + local[1] * c;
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
