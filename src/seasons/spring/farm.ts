import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { FARM } from "../layout.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Seat } from "./api.ts";
import type { RiverShape } from "./river.ts";
import { basketInnerRadius, wickerBasket, type WickerBasketShape } from "./basket.ts";

// Aisles of 1 m between the 0.95 m beds: walkable for the 0.28 m nav radius (2026-12-12; 0.5 m aisles
// stranded Haru and the player at harvest spots). Beds stop short of the shed.
const BEDS = [-14.45, -12.5, -10.55];
const AISLE = 0.975;
const BED_X0 = FARM.minX + 1.3, BED_X1 = FARM.maxX - 2.4;
const PER_BED = 9;
const PLANTS = BEDS.length * PER_BED;
const BERRIES_PER_PLANT = 2;
const BASKETS = [{ x: FARM.maxX - 1.15, z: -13.25 }, { x: FARM.maxX - 1.15, z: -11.75 }];
/** The two harvest baskets by the shed (same closed shell as the carried basket, larger). */
export const FARM_BASKET: WickerBasketShape = { rTop: 0.26, rBottom: 0.2, height: 0.2, wall: 0.025, floor: 0.05 };

function plantAt(i: number) {
  const bed = Math.floor(i / PER_BED), k = i % PER_BED;
  return { x: BED_X0 + 0.35 + (BED_X1 - BED_X0 - 0.7) * k / (PER_BED - 1), z: BEDS[bed] + (k % 2 ? 0.14 : -0.14), bed };
}

/** The raised beds (2026-12-28: autumn crops stand in them): bed centre lines and the planted x range. */
export const FARM_BEDS = { z: BEDS as readonly number[], x0: BED_X0, x1: BED_X1, aisle: AISLE } as const;

export function farmSeats(): { field: Seat; harvest: Seat[] } {
  const mid = (BED_X0 + BED_X1) / 2;
  return {
    field: { x: mid, z: BEDS[2] + 1.0, look: { x: mid, z: BEDS[1] } },
    harvest: BEDS.map((z, i) => ({ x: BED_X0 + 1.2 + i * 1.8, z: z + AISLE, look: { x: BED_X0 + 1.2 + i * 1.8, z } }))
  };
}

/** Raised beds, plants that suffer until the river comes, the child's strawberries, baskets, irrigation, a shed. */
export class Farm {
  readonly root = new THREE.Group();
  /** Strawberry plants, flowers and berries: hidden while autumn crops stand in the beds (2026-12-28). */
  private readonly plants = new THREE.Group();
  private readonly leaves: THREE.InstancedMesh;
  private readonly flowers: THREE.InstancedMesh;
  private berries?: THREE.InstancedMesh;
  private berryArt: Art | null = null;
  private berryAspect = 1;
  private irrigation?: THREE.Mesh;
  private readonly dummy = new THREE.Object3D();
  private readonly colour = new THREE.Color();
  private watered = false;
  private growth = 0;
  private picked = 0;

  constructor(private readonly assets: SceneAssets) {
    this.root.name = "seasons-farm";
    const wood = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true })));
    const fixed = new Parts();
    for (const z of BEDS) {
      const len = BED_X1 - BED_X0, mid = (BED_X0 + BED_X1) / 2;
      fixed.box(len, 0.2, 0.86, "#5a4434", { p: [mid, 0.1, z] });
      fixed.box(len - 0.06, 0.03, 0.78, "#4a382c", { p: [mid, 0.205, z] });
      for (const side of [-1, 1]) fixed.box(len + 0.06, 0.24, 0.05, "#8c6b4b", { p: [mid, 0.12, z + side * 0.45] });
      for (const end of [BED_X0, BED_X1]) fixed.box(0.05, 0.24, 0.95, "#8c6b4b", { p: [end, 0.12, z] });
    }
    // Shed with a tin roof, a hoe, a watering can, a scarecrow; a low fence on the open north and east sides.
    const shed = { x: FARM.maxX - 1.3, z: FARM.minZ + 1.1 };
    fixed.box(1.7, 1.35, 1.3, "#9b7a58", { p: [shed.x, 0.675, shed.z] });
    fixed.box(0.62, 1.0, 0.04, "#6d5440", { p: [shed.x - 0.25, 0.5, shed.z + 0.67] });
    fixed.box(2.0, 0.07, 1.6, "#7e8a8c", { p: [shed.x, 1.48, shed.z + 0.05], r: [0.18, 0, 0] });
    fixed.cyl(0.02, 0.02, 1.3, "#7a5c41", { p: [shed.x + 0.95, 0.62, shed.z + 0.7], r: [0, 0, 0.22] }, 5);
    fixed.box(0.24, 0.05, 0.1, "#7d8686", { p: [shed.x + 1.08, 1.24, shed.z + 0.7] });
    // Watering can by the shed door.
    fixed.cyl(0.13, 0.15, 0.25, "#5f8f9a", { p: [shed.x + 0.2, 0.125, shed.z + 1.05] }, 10);
    fixed.cyl(0.018, 0.018, 0.3, "#5f8f9a", { p: [shed.x + 0.4, 0.24, shed.z + 1.05], r: [0, 0, -0.9] }, 5);
    const crow = { x: FARM.maxX - 0.8, z: -9.7 };
    fixed.cyl(0.03, 0.03, 1.5, "#7a5c41", { p: [crow.x, 0.75, crow.z] }, 5);
    fixed.box(1.0, 0.05, 0.05, "#7a5c41", { p: [crow.x, 1.15, crow.z] });
    fixed.sphere(0.14, "#e8d7a6", { p: [crow.x, 1.5, crow.z] }, 8, 6);
    fixed.cone(0.3, 0.16, "#c9a65a", { p: [crow.x, 1.63, crow.z] }, 10);
    fixed.box(0.5, 0.45, 0.16, "#b3574a", { p: [crow.x, 1.1, crow.z] });
    for (const basket of BASKETS) wickerBasket(fixed, FARM_BASKET, "#b88c55", "#9c7444", [basket.x, 0, basket.z]);
    for (let x = FARM.minX + 0.4; x <= FARM.maxX + 0.01; x += 1.25) {
      fixed.box(0.07, 0.62, 0.07, "#7a6048", { p: [x, 0.31, FARM.minZ - 0.15] });
    }
    fixed.box(FARM.maxX - FARM.minX - 0.4, 0.05, 0.04, "#8c6e52", { p: [(FARM.minX + FARM.maxX) / 2 + 0.2, 0.5, FARM.minZ - 0.15] });
    fixed.box(FARM.maxX - FARM.minX - 0.4, 0.05, 0.04, "#8c6e52", { p: [(FARM.minX + FARM.maxX) / 2 + 0.2, 0.28, FARM.minZ - 0.15] });
    for (let z = FARM.minZ + 0.6; z <= FARM.maxZ; z += 1.25) fixed.box(0.07, 0.62, 0.07, "#7a6048", { p: [FARM.maxX + 0.2, 0.31, z] });
    fixed.box(0.04, 0.05, FARM.maxZ - FARM.minZ - 0.5, "#8c6e52", { p: [FARM.maxX + 0.2, 0.5, (FARM.minZ + FARM.maxZ) / 2 + 0.2] });
    const mesh = fixed.mesh(wood);
    assets.own(mesh.geometry);
    mesh.name = "seasons-farm-fixtures";
    this.root.add(mesh);

    const leaf = new Parts();
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      leaf.sphere(0.1, "#ffffff", { p: [Math.cos(a) * 0.08, 0.06, Math.sin(a) * 0.08], s: [1, 0.35, 0.75], r: [0, -a, 0] }, 7, 4);
    }
    this.leaves = new THREE.InstancedMesh(assets.own(leaf.build()), assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }))), PLANTS);
    this.leaves.name = "seasons-farm-plants";
    const flower = new Parts().disc(0.045, "#ffffff", { r: [-Math.PI / 2, 0, 0] }, 5).disc(0.016, "#f4cf4a", { p: [0, 0.002, 0], r: [-Math.PI / 2, 0, 0] }, 6);
    this.flowers = new THREE.InstancedMesh(assets.own(flower.build()), assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })), PLANTS * 2);
    this.flowers.name = "seasons-farm-flowers";
    this.plants.name = "seasons-farm-plants";
    this.root.add(this.plants);
    this.plants.add(this.leaves, this.flowers);
    this.layout();
  }

  /**
   * Feeder channels from the river to the head of each bed, dug (dry) once the river exists; `setIrrigation`
   * lets the water run in from the river (2026-12-13: the river's purpose, instead of asking for rain).
   */
  setRiver(shape: RiverShape | null) {
    this.watered = !!shape && this.flow >= 1;
    this.irrigation?.removeFromParent();
    this.irrigation = undefined;
    for (const run of this.runs) run.mesh.removeFromParent();
    this.runs.length = 0;
    if (shape) {
      const channel = new Parts();
      const head = BED_X0 - 0.35;
      const near = shape.nearest(head - 3, BEDS[1], 8);
      const bankX = near ? near.point.x - near.point.nx * (near.point.width / 2 + 0.2) : head - 2;
      const length = Math.max(0.2, head - bankX), span = BEDS[2] - BEDS[0] + 0.3;
      // The dug bed of each channel and its stone edging.
      channel.box(length, 0.02, 0.26, "#6b5240", { p: [(head + bankX) / 2, 0.008, BEDS[1]] });
      channel.box(0.26, 0.02, span, "#6b5240", { p: [head, 0.009, BEDS[1]] });
      for (const z of BEDS) channel.box(0.32, 0.02, 0.15, "#6b5240", { p: [head + 0.15, 0.01, z] });
      for (const side of [-1, 1]) channel.box(length, 0.05, 0.05, "#8a8980", { p: [(head + bankX) / 2, 0.02, BEDS[1] + side * 0.15] });
      this.irrigation = channel.mesh(this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
      this.assets.own(this.irrigation.geometry);
      this.irrigation.name = "seasons-farm-irrigation";
      this.root.add(this.irrigation);
      // Water, in the order it flows: from the river along the feeder, down the header, into each bed.
      const water = this.assets.own(new THREE.MeshLambertMaterial({ color: "#4d93a6", emissive: "#12343c" }));
      const box = this.assets.own(new THREE.BoxGeometry(1, 0.025, 1));
      const add = (from: [number, number], to: [number, number], width: number, y: number) => {
        const mesh = new THREE.Mesh(box, water);
        mesh.name = "seasons-farm-irrigation-water";
        this.root.add(mesh);
        this.runs.push({ mesh, from, to, width, y });
      };
      add([bankX, BEDS[1]], [head, BEDS[1]], 0.18, 0.02);
      add([head, BEDS[1]], [head, BEDS[0] - 0.15], 0.18, 0.021);
      add([head, BEDS[1]], [head, BEDS[2] + 0.15], 0.18, 0.021);
      for (const z of BEDS) add([head, z], [head + 0.3, z], 0.1, 0.022);
    }
    this.setIrrigation(this.flow);
    this.layout();
  }

  private flow = 0;
  private readonly runs: { mesh: THREE.Mesh; from: [number, number]; to: [number, number]; width: number; y: number }[] = [];

  /** 0 dry channels … 1 water at every bed (the feeder fills first, then the header, then the beds). */
  setIrrigation(t: number) {
    this.flow = THREE.MathUtils.clamp(t, 0, 1);
    const stage = (from: number, to: number) => THREE.MathUtils.clamp((this.flow - from) / (to - from), 0, 1);
    this.runs.forEach((run, i) => {
      const k = i === 0 ? stage(0, 0.5) : i < 3 ? stage(0.5, 0.75) : stage(0.75, 1);
      const [ax, az] = run.from, [bx, bz] = run.to;
      const len = Math.hypot(bx - ax, bz - az) * k;
      run.mesh.visible = k > 0.001;
      run.mesh.position.set(ax + (bx - ax) * k / 2, run.y, az + (bz - az) * k / 2);
      run.mesh.rotation.y = -Math.atan2(bz - az, bx - ax);
      run.mesh.scale.set(Math.max(0.001, len), 1, run.width);
    });
    const watered = this.flow >= 1 && !!this.irrigation;
    if (watered !== this.watered) { this.watered = watered; this.layout(); }
  }

  setPlantsVisible(on: boolean) { this.plants.visible = on; }

  setStrawberries(art: Art | null, growth: number, picked: number) {
    this.growth = THREE.MathUtils.clamp(growth, 0, 1);
    this.picked = THREE.MathUtils.clamp(picked, 0, 1);
    if (art !== this.berryArt) {
      this.berryArt = art;
      this.berries?.removeFromParent();
      this.berries?.dispose();
      this.berries = undefined;
      if (art) {
        const { canvas, aspect } = renderArt(art, 96);
        this.berryAspect = aspect;
        const map = this.assets.own(new THREE.CanvasTexture(canvas));
        map.colorSpace = THREE.SRGBColorSpace;
        this.berries = new THREE.InstancedMesh(this.assets.own(new THREE.PlaneGeometry(1, 1)),
          this.assets.own(new THREE.MeshLambertMaterial({ map, alphaTest: 0.3, side: THREE.DoubleSide })), PLANTS * BERRIES_PER_PLANT);
        this.berries.name = "seasons-farm-strawberries";
        this.berries.frustumCulled = false;
        this.plants.add(this.berries);
      }
    }
    this.layout();
  }

  private layout() {
    const art = !!this.berryArt;
    // Before the river: small, yellowed, drooping. Watered: green. Strawberries: full plants that grow.
    const leafScale = art ? 0.75 + this.growth * 0.6 : this.watered ? 0.8 : 0.55;
    for (let i = 0; i < PLANTS; i++) {
      const { x, z } = plantAt(i);
      this.dummy.position.set(x, 0.22, z);
      this.dummy.rotation.set(this.watered ? 0 : 0.35 * Math.sin(i * 3.1), i * 1.9, 0);
      this.dummy.scale.set(leafScale, leafScale * (this.watered || art ? 1 : 0.55), leafScale);
      this.dummy.updateMatrix();
      this.leaves.setMatrixAt(i, this.dummy.matrix);
      this.leaves.setColorAt(i, this.colour.set(this.watered || art ? (i % 3 ? "#4f8a3c" : "#5e9a44") : (i % 2 ? "#a7a052" : "#9a8a4d")));
    }
    this.leaves.instanceMatrix.needsUpdate = true;
    if (this.leaves.instanceColor) this.leaves.instanceColor.needsUpdate = true;
    // Flowers bloom 0.35–0.6, then give way to the fruit.
    const bloom = art ? Math.min(THREE.MathUtils.clamp((this.growth - 0.3) / 0.15, 0, 1), THREE.MathUtils.clamp((0.85 - this.growth) / 0.25, 0, 1)) : 0;
    for (let i = 0; i < PLANTS * 2; i++) {
      const { x, z } = plantAt(i >> 1);
      this.dummy.position.set(x + (i % 2 ? 0.09 : -0.08), 0.33 + (i % 3) * 0.02, z + (i % 2 ? 0.05 : -0.04));
      this.dummy.rotation.set(0.25, i, 0);
      this.dummy.scale.setScalar(Math.max(0.001, bloom));
      this.dummy.updateMatrix();
      this.flowers.setMatrixAt(i, this.dummy.matrix);
    }
    this.flowers.instanceMatrix.needsUpdate = true;
    this.flowers.visible = bloom > 0;
    if (!this.berries) return;
    const ripe = THREE.MathUtils.clamp((this.growth - 0.6) / 0.4, 0, 1);
    const total = PLANTS * BERRIES_PER_PLANT;
    const pickedCount = Math.round(this.picked * total);
    const size = 0.13 + 0.07 * ripe;
    for (let i = 0; i < total; i++) {
      const { x, z } = plantAt(i >> 1);
      if (i < pickedCount) {
        // In a basket: a heap resting on the inside floor, seven to a layer, clear of the walls (2026-12-13 fs8).
        const basket = BASKETS[i % 2], k = i >> 1;
        const layer = Math.floor(k / 7), y = FARM_BASKET.floor + 0.072 + layer * 0.05;
        const half = 0.07 * Math.max(1, this.berryAspect);
        const room = Math.max(0, basketInnerRadius(FARM_BASKET, y - 0.07) - half - 0.01);
        const a = k * 2.4 + layer * 0.7, r = Math.min(room, 0.02 + (k % 7) * 0.022);
        this.dummy.position.set(basket.x + Math.cos(a) * r, y, basket.z + Math.sin(a) * r * 0.6);
        this.dummy.scale.set(0.14 * this.berryAspect, 0.14, 1);
      } else {
        this.dummy.position.set(x + (i % 2 ? 0.12 : -0.11), 0.2 + size * 0.45, z + 0.12 + (i % 2 ? 0.02 : 0));
        this.dummy.scale.set(Math.max(0.001, size * ripe * this.berryAspect), Math.max(0.001, size * ripe), 1);
      }
      this.dummy.rotation.set(-0.25, (i % 3 - 1) * 0.2, (i % 2 ? 1 : -1) * 0.12);
      this.dummy.updateMatrix();
      this.berries.setMatrixAt(i, this.dummy.matrix);
    }
    this.berries.instanceMatrix.needsUpdate = true;
  }

  state() { return { watered: this.watered, growth: this.growth, picked: this.picked, art: !!this.berryArt }; }
}

/** Solid farm parts for navigation: beds, shed, basket spot, scarecrow. */
export function farmObstacles() {
  const r = (x: number, z: number, w: number, d: number) => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  return [
    ...BEDS.map((z) => r((BED_X0 + BED_X1) / 2, z, BED_X1 - BED_X0 + 0.1, 0.95)),
    r(FARM.maxX - 1.3, FARM.minZ + 1.1, 1.8, 1.4),
    r(FARM.maxX - 0.8, -9.7, 0.3, 0.3)
  ];
}
