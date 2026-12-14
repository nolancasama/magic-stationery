import * as THREE from "three";
import type { PetId } from "../../game/pets.ts";
import { worldMaterial, makeRestoreUniforms } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts } from "../parts.ts";
import { addIndoorDoorFrame, addIndoorDoorWall, INDOOR_DOOR_FRAME, type RoomArea } from "./room.ts";

type FloorPoint = { x: number; z: number };

/** Reserved floor space and doorway anchors for the later enclosure slice. */
export interface PetShopPlot {
  footprint: Rect;
  hinge: FloorPoint;
  inside: FloorPoint;
  outside: FloorPoint;
}

const at = (x: number, z: number, w: number, d: number): Rect =>
  ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

const plots: Record<PetId, PetShopPlot> = {
  dog: {
    footprint: at(-3.3, -2.2, 1.6, 1.2),
    hinge: { x: -3.7, z: -1.6 }, inside: { x: -3.3, z: -2.2 }, outside: { x: -3.3, z: -1.0 }
  },
  cat: {
    footprint: at(-3.8, 0, 1.2, 1.0),
    hinge: { x: -3.2, z: -0.3 }, inside: { x: -3.8, z: 0 }, outside: { x: -2.6, z: 0 }
  },
  bird: {
    footprint: at(-1.4, -2.3, 0.9, 0.9),
    hinge: { x: -1.7, z: -1.85 }, inside: { x: -1.4, z: -2.3 }, outside: { x: -1.4, z: -1.25 }
  },
  snake: {
    footprint: at(0.6, -2.45, 1.4, 0.7),
    hinge: { x: 0.15, z: -2.1 }, inside: { x: 0.6, z: -2.45 }, outside: { x: 0.6, z: -1.5 }
  }
};

const counter = { x: -2.9, z: 1.85, w: 2.2, d: 0.65, h: 0.98 };
const bounds: Rect = { minX: -4.45, maxX: 4.45, minZ: -2.95, maxZ: 2.95 };
const door = { x: 4.25, z: 1.7, outsideX: 5.6 };
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const cream = "#fff0d9";
const wood = "#bd8a62";
const edge = "#805b43";
const sage = "#78a38c";

export const petShopLayout = {
  ownerStation: { x: counter.x, z: 0.95, facing: 0 },
  plots
};

/** A full-colour free-walk room; enclosures and their activities arrive later. */
export class PetShopArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = bounds;
  readonly door = door;
  readonly views: RoomArea["views"] = {
    overview: { pos: v(0.2, 6.5, 9.6), look: v(0, 1.05, -0.45) },
    door: { pos: v(1.6, 2.6, 4.6), look: v(3.6, 1, 1.4) },
    counter: { pos: v(-0.35, 2.8, 4.3), look: v(counter.x, 1.15, 0.95) }
  };
  readonly hostSpot = petShopLayout.ownerStation;
  readonly nav = new NavMap(bounds, [at(counter.x, counter.z, counter.w, counter.d), ...Object.values(plots).map((p) => p.footprint)]);
  readonly slots = {};
  readonly spots = {};
  readonly pickables = [];
  readonly ambientSpots: RoomArea["ambientSpots"] = [];
  readonly solids: THREE.Object3D[] = [];
  readonly floor: THREE.Mesh;
  // Full colour from its first visit.
  private readonly material = worldMaterial({}, makeRestoreUniforms(1));
  private readonly doorLeaf = new THREE.Group();

  constructor() {
    this.scene.background = new THREE.Color("#50433b");
    // The same two lights as the Bookstore; only the room being shown is ever rendered.
    this.scene.add(new THREE.HemisphereLight("#fff4e0", "#c5aba4", 1.9));
    const sun = new THREE.DirectionalLight("#fff7ef", 1.65);
    sun.position.set(2.8, 8, 7);
    this.scene.add(sun);
    const floor = new Parts();
    floor.box(9.4, 0.32, 6.4, edge, { p: [0, -0.16, 0] });
    for (let i = 0; i < 12; i++) {
      floor.box(0.75, 0.02, 6, i % 2 ? "#dfba91" : "#e8c9a2", { p: [-4.125 + i * 0.75, 0.01, 0] });
    }
    floor.box(1.04, 0.022, 1.36, sage, { p: [3.92, 0.026, door.z] });
    this.floor = floor.mesh(this.material);
    this.scene.add(this.floor);

    const walls = new Parts();
    walls.box(9.2, 3.5, 0.2, cream, { p: [0, 1.75, -3.1] });
    walls.box(0.2, 3.5, 6.2, cream, { p: [-4.6, 1.75, 0] });
    walls.box(9.2, 0.82, 0.05, "#b6c6a7", { p: [0, 0.41, -2.98] });
    walls.box(0.05, 0.82, 6, "#b6c6a7", { p: [-4.48, 0.41, 0] });
    walls.box(9.2, 0.055, 0.075, sage, { p: [0, 0.85, -2.96] });
    walls.box(0.075, 0.055, 6, sage, { p: [-4.46, 0.85, 0] });
    addIndoorDoorWall(walls, cream, { color: "#b6c6a7", x: 4.48, depth: 0.05, height: 0.82 });
    addIndoorDoorFrame(walls, edge);
    this.addSolid(walls);

    const furniture = new Parts();
    furniture.box(counter.w, 0.88, counter.d, wood, { p: [counter.x, 0.44, counter.z] });
    furniture.box(counter.w - 0.18, 0.6, 0.025, sage, { p: [counter.x, 0.45, counter.z + counter.d / 2 + 0.013] });
    furniture.rbox(counter.w + 0.08, 0.1, counter.d + 0.08, 0.025, edge, { p: [counter.x, counter.h - 0.05, counter.z] }, 1);
    for (const { footprint: r } of Object.values(plots)) {
      // Low empty plinths reserve the exact footprints without adding enclosure contents.
      furniture.box(r.maxX - r.minX, 0.04, r.maxZ - r.minZ, "#c5b491", { p: [(r.minX + r.maxX) / 2, 0.04, (r.minZ + r.maxZ) / 2] });
    }
    this.addSolid(furniture);
    this.buildDoor();
  }

  private addSolid(parts: Parts) {
    const mesh = parts.mesh(this.material);
    this.scene.add(mesh);
    this.solids.push(mesh);
  }

  private buildDoor() {
    const f = INDOOR_DOOR_FRAME;
    this.doorLeaf.position.set(f.x, 0, f.openingFront);
    const p = new Parts();
    p.box(0.07, 2.4, 1.38, sage, { p: [0, 1.2, -0.7] });
    p.box(0.081, 1.34, 1.02, "#c5e4df", { p: [0, 1.51, -0.7] });
    p.box(0.093, 0.045, 1.09, sage, { p: [0, 1.51, -0.7] });
    p.box(0.09, 0.054, 0.24, "#e4b762", { p: [-0.058, 1.06, -1.16] });
    this.doorLeaf.add(p.mesh(this.material));
    this.scene.add(this.doorLeaf);
  }

  setLevel(_level: number) {}
  update(_t: number) {}
  setDoor(open: number) { this.doorLeaf.rotation.y = -open * 1.5; }
}
