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

/**
 * The picnic setup (2026-12-15 §2): `unfold` 0 hides the cloth, 0–0.15 shakes the carried bundle out to a quarter,
 * 0.15–0.55 opens the first fold away from Ren's side (−x), 0.55–1 the second (both ways along z). `dishes` shows
 * the first N dishes; `drop` (0 high, 1 resting) lowers the last one shown. Null = laid out in full.
 */
export interface PicnicSetup { unfold: number; dishes: number; drop?: number }

/** Blanket scale (x, z) for an unfold fraction; pure so the two folds can be tested. */
export function unfoldScale(unfold: number): { x: number; z: number } {
  const t = THREE.MathUtils.clamp(unfold, 0, 1);
  if (t < 0.15) { const k = 0.25 + 0.75 * (t / 0.15); return { x: 0.5 * k, z: 0.5 * k }; }
  if (t < 0.55) return { x: 0.5 + 0.5 * ease((t - 0.15) / 0.4), z: 0.5 };
  return { x: 1, z: 0.5 + 0.5 * ease((t - 0.55) / 0.45) };
}
const ease = (t: number) => t * t * (3 - 2 * t);
const DROP_HEIGHT = 0.28;

/** One checked blanket under the trees; the child's dishes on plates, upright so the drawings read. */
export class Picnic {
  readonly root = new THREE.Group();
  private readonly dishes = new THREE.Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly cloth: THREE.Material;
  private readonly sheets: THREE.Mesh[] = [];
  private setup: PicnicSetup | null = null;
  private bundle?: THREE.BoxGeometry;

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
      this.sheets.push(mesh);
    }
    this.cloth = cloth;
    this.blankets = blankets;
    this.root.add(this.dishes);
    this.root.visible = false;
  }
  private readonly blankets: readonly Blanket[];

  /** The blanket folded small, in its own pattern, for carrying in both hands (origin at its centre). */
  foldedBlanket(): THREE.Object3D {
    this.bundle ??= new THREE.BoxGeometry(0.42, 0.3, 0.08);
    const mesh = new THREE.Mesh(this.bundle, this.cloth);
    mesh.name = "seasons-picnic-folded-blanket";
    return mesh;
  }

  /** A carried copy of dish `index` (shares the dish's geometry and paint), or null. */
  dishProp(index: number): THREE.Object3D | null {
    const dish = this.dishes.children[index];
    if (!dish) return null;
    const copy = dish.clone();
    copy.name = `${dish.name}-carried`;
    copy.visible = true;
    copy.position.set(0, 0, 0);
    return copy;
  }

  setSetup(setup: PicnicSetup | null) {
    this.setup = setup;
    this.layout();
  }

  private layout() {
    const setup = this.setup;
    const scale = setup ? unfoldScale(setup.unfold) : { x: 1, z: 1 };
    this.sheets.forEach((mesh, i) => {
      const b = this.blankets[i];
      mesh.visible = !setup || setup.unfold > 0;
      mesh.scale.set(scale.x, 1, scale.z);
      // Anchored at Ren's edge (local −x); the second fold opens both ways about the middle.
      const at = onBlanket(b, [-PICNIC_BLANKET.w / 2 * (1 - scale.x), 0]);
      mesh.position.set(at.x, PICNIC_BLANKET_TOP_Y, at.z);
    });
    const shown = setup ? setup.dishes : Infinity;
    this.dishes.children.forEach((dish, i) => {
      dish.visible = i < shown;
      const rest = PICNIC_BLANKET_TOP_Y + 0.025 / 2;
      const drop = setup && i === shown - 1 && setup.drop !== undefined ? DROP_HEIGHT * (1 - THREE.MathUtils.clamp(setup.drop, 0, 1)) : 0;
      dish.position.y = rest + drop;
    });
  }

  /** Dishes shown when fully laid (for tests). */
  get dishCount() { return this.dishes.children.length; }
  get laidOut() { return !this.setup; }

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
    this.layout();
  }

  dispose() {
    for (const o of this.owned.splice(0)) o.dispose();
    this.bundle?.dispose();
  }
}
