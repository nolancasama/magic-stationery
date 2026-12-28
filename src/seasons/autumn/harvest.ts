/**
 * Autumn crops at the farm (2026-12-28): the strawberry plants give way to small apple trees (north bed), sweet
 * potato vines (middle bed) and pumpkin vines (south bed). The produce itself is the child's drawing (sprites, one
 * shared texture per kind): it grows on the plants, is picked one at a time by tapping it, and regrows after each
 * delivery. Fixed plants are one merged mesh; each produce kind is a handful of sprites.
 */
import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import { animate, ease } from "../../world/tween.ts";
import type { SceneAssets } from "../scenery.ts";
import { FARM_BEDS } from "../spring/farm.ts";
import type { Seat } from "../spring/api.ts";
import type { Produce } from "../stories/autumn/progress.ts";

interface Item { produce: Produce; index: number; sprite: THREE.Sprite; base: THREE.Vector3; size: number; stand: Seat }

const [NORTH, MIDDLE, SOUTH] = FARM_BEDS.z;
const span = FARM_BEDS.x1 - FARM_BEDS.x0;
const along = (i: number, n: number, margin: number) => FARM_BEDS.x0 + margin + (span - margin * 2) * (n === 1 ? 0.5 : i / (n - 1));
/** Where the picker stands for a bed: the aisle (or path) just south of it, facing north. */
const standFor = (x: number, bedZ: number): Seat => ({ x, z: bedZ + FARM_BEDS.aisle, look: { x, z: bedZ } });

const TREES = 4, POTATOES = 6, PUMPKINS = 4;
export const CROP_COUNTS: Record<Produce, number> = { apple: TREES * 3, sweetPotato: POTATOES, pumpkin: PUMPKINS };

export class AutumnCrops {
  readonly root = new THREE.Group();
  private readonly items: Item[] = [];
  private readonly arts = new Map<Produce, Art | null>();
  private readonly materials = new Map<Produce, THREE.SpriteMaterial>();
  private readonly growth = new Map<Produce, number>();

  constructor(assets: SceneAssets) {
    this.root.name = "autumn-crops";
    const fixed = new Parts();
    for (let i = 0; i < TREES; i++) {
      const x = along(i, TREES, 0.55), z = NORTH;
      fixed.cyl(0.06, 0.09, 0.95, "#6b4a32", { p: [x, 0.65, z] }, 7);
      fixed.cyl(0.03, 0.04, 0.42, "#6b4a32", { p: [x + 0.12, 1.05, z], r: [0, 0, -0.7] }, 5);
      fixed.sphere(0.5, i % 2 ? "#7d8f3a" : "#8a9640", { p: [x, 1.38, z], s: [1, 0.86, 0.92] }, 9, 6);
      fixed.sphere(0.32, i % 2 ? "#c58a35" : "#a7953c", { p: [x - 0.22, 1.55, z - 0.1] }, 8, 5);
      fixed.sphere(0.28, "#6f8a36", { p: [x + 0.24, 1.25, z + 0.12] }, 8, 5);
    }
    for (let i = 0; i < POTATOES; i++) {
      const x = along(i, POTATOES, 0.4);
      for (let k = 0; k < 4; k++) {
        const a = k * 1.7 + i;
        fixed.sphere(0.13, k % 2 ? "#4f7d34" : "#5f8f3c", { p: [x + Math.cos(a) * 0.16, 0.3, MIDDLE - 0.08 + Math.sin(a) * 0.12], s: [1.3, 0.45, 1] }, 7, 4);
      }
      fixed.cyl(0.012, 0.012, 0.36, "#7a3f6a", { p: [x, 0.27, MIDDLE + 0.05], r: [Math.PI / 2, 0, 0.4] }, 4);
    }
    for (let i = 0; i < PUMPKINS; i++) {
      const x = along(i, PUMPKINS, 0.75);
      for (let k = 0; k < 5; k++) {
        const a = k * 1.3 + i * 0.7;
        fixed.cyl(0.17, 0.17, 0.02, k % 2 ? "#4c7a31" : "#5c8b39", { p: [x + Math.cos(a) * 0.3, 0.27 + k * 0.012, SOUTH - 0.12 + Math.sin(a) * 0.18], r: [0.15, a, 0.1] }, 7);
      }
      fixed.cyl(0.015, 0.015, 0.7, "#5f7b31", { p: [x - 0.2, 0.25, SOUTH - 0.05], r: [0, 0, Math.PI / 2] }, 4);
    }
    const plants = fixed.mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    plants.geometry = assets.own(plants.geometry);
    plants.name = "autumn-crop-plants";
    this.root.add(plants);

    const add = (produce: Produce, index: number, base: THREE.Vector3, size: number, stand: Seat) => {
      const sprite = new THREE.Sprite();
      sprite.center.set(0.5, 0);
      sprite.position.copy(base);
      sprite.visible = false;
      sprite.userData.crop = { produce, index };
      sprite.name = `autumn-crop-${produce}-${index}`;
      this.root.add(sprite);
      this.items.push({ produce, index, sprite, base, size, stand });
    };
    for (let i = 0; i < TREES; i++) {
      const x = along(i, TREES, 0.55);
      [[-0.24, 1.12], [0.2, 1.3], [-0.02, 1.52]].forEach(([dx, y], k) =>
        add("apple", i * 3 + k, new THREE.Vector3(x + dx, y, NORTH + 0.42), 0.27, standFor(x, NORTH)));
    }
    for (let i = 0; i < POTATOES; i++) {
      const x = along(i, POTATOES, 0.4);
      add("sweetPotato", i, new THREE.Vector3(x, 0.21, MIDDLE + 0.2), 0.36, standFor(x, MIDDLE));
    }
    for (let i = 0; i < PUMPKINS; i++) {
      const x = along(i, PUMPKINS, 0.75);
      add("pumpkin", i, new THREE.Vector3(x + 0.05, 0.2, SOUTH + 0.1), 0.52, standFor(x, SOUTH));
    }
  }

  /** The child's drawing for a kind (null hides that kind). */
  setArt(produce: Produce, art: Art | null) {
    if (this.arts.get(produce) === art) return;
    this.arts.set(produce, art);
    this.materials.get(produce)?.map?.dispose();
    this.materials.get(produce)?.dispose();
    this.materials.delete(produce);
    let aspect = 1;
    if (art) {
      const render = renderArt(art, 128);
      aspect = render.aspect;
      const map = new THREE.CanvasTexture(render.canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      this.materials.set(produce, new THREE.SpriteMaterial({ map, alphaTest: 0.3 }));
    }
    for (const item of this.items) {
      if (item.produce !== produce) continue;
      const material = this.materials.get(produce);
      if (material) item.sprite.material = material;
      item.sprite.userData.aspect = aspect;
    }
    this.layout(produce);
  }

  /** 0 → 1: the produce swells on the plants. */
  setGrowth(produce: Produce, t: number) {
    this.growth.set(produce, THREE.MathUtils.clamp(t, 0, 1));
    this.layout(produce);
  }

  /** How many of a kind are off the plants now. */
  pickedCount(produce: Produce) {
    return this.items.filter((item) => item.produce === produce && item.sprite.userData.picked).length;
  }

  /** Hide the first `n` of a kind (already in the child's basket). */
  setPicked(produce: Produce, n: number) {
    for (const item of this.items) {
      if (item.produce !== produce) continue;
      item.sprite.userData.picked = item.index < n;
    }
    this.layout(produce);
  }

  private layout(produce: Produce) {
    const art = this.arts.get(produce), g = this.growth.get(produce) ?? 1;
    for (const item of this.items) {
      if (item.produce !== produce) continue;
      const aspect = (item.sprite.userData.aspect as number | undefined) ?? 1;
      const s = item.size * ease.out(g);
      item.sprite.visible = !!art && g > 0.01 && !item.sprite.userData.picked;
      item.sprite.scale.set(Math.max(0.001, s * Math.min(1.6, aspect)), Math.max(0.001, s), 1);
      item.sprite.position.copy(item.base);
    }
  }

  /** Ripe produce of a kind still on the plants (tap targets). */
  pickables(produce: Produce): THREE.Sprite[] {
    if ((this.growth.get(produce) ?? 1) < 0.99) return [];
    return this.items.filter((item) => item.produce === produce && item.sprite.visible).map((item) => item.sprite);
  }

  /** The produce a tapped object belongs to. */
  itemOf(object: THREE.Object3D): { produce: Produce; index: number; stand: Seat; at: THREE.Vector3 } | null {
    const item = this.items.find((entry) => entry.sprite === object);
    return item ? { produce: item.produce, index: item.index, stand: item.stand, at: item.sprite.position.clone() } : null;
  }

  /** The next ripe one of a kind (for the keyboard/debug path and the star). */
  next(produce: Produce) {
    const item = this.items.find((entry) => entry.produce === produce && entry.sprite.visible);
    return item ? this.itemOf(item.sprite) : null;
  }

  /** The picked produce flies into the child's hands and is gone (the basket count is the story's). */
  async pick(object: THREE.Object3D, to: THREE.Vector3) {
    const item = this.items.find((entry) => entry.sprite === object);
    if (!item) return;
    item.sprite.userData.picked = true;
    const from = item.sprite.position.clone(), scale = item.sprite.scale.clone();
    await animate(0.5, (t) => {
      const k = ease.inOut(t);
      item.sprite.position.lerpVectors(from, to, k);
      item.sprite.position.y += Math.sin(Math.PI * t) * 0.5;
      item.sprite.scale.copy(scale).multiplyScalar(1 - 0.7 * k);
    });
    item.sprite.visible = false;
    item.sprite.position.copy(item.base);
    item.sprite.scale.copy(scale);
  }

  dispose() {
    for (const material of this.materials.values()) { material.map?.dispose(); material.dispose(); }
    this.materials.clear();
    this.root.removeFromParent();
  }
}
