import * as THREE from "three";
import { PET_IDS, type PetId } from "../../game/pets.ts";
import { worldMaterial, makeRestoreUniforms } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts } from "../parts.ts";
import { addIndoorDoorFrame, addIndoorDoorWall, INDOOR_DOOR_FRAME, type RoomArea, type WriteSpot } from "./room.ts";

type FloorPoint = { x: number; z: number };

/** Enclosure floor space and doorway anchors, shared with the activity script. */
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

/** Bottom of each upright drawing while it rests inside the enclosure. */
export const enclosurePetHeight: Record<PetId, number> = { dog: 0.14, cat: 0.16, bird: 0.69, snake: 0.24 };

// The centered drawing panel leaves a narrow strip at the left of a 1366px view.
// These wide, offset views put the whole enclosure in that strip while drawing.
const enclosureView = (id: PetId, y: number) => {
  const p = plots[id].inside;
  return { pos: v(p.x + 5.35, y + 2.9, p.z + 10), look: v(p.x + 5.35, y, p.z) };
};

export const petShopLayout = {
  ownerStation: { x: counter.x, z: 0.95, facing: 0 },
  plots
};

/** A full-colour free-walk room with four child-sized animal enclosures. */
export class PetShopArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = bounds;
  readonly door = door;
  readonly views: RoomArea["views"] = {
    overview: { pos: v(0.2, 6.5, 9.6), look: v(0, 1.05, -0.45) },
    door: { pos: v(1.6, 2.6, 4.6), look: v(3.6, 1, 1.4) },
    // Straight on to Neko: the counter stays below her face rather than beside it.
    counter: { pos: v(-2.7, 2.9, 5.8), look: v(counter.x, 1.1, 1.1) },
    dog: enclosureView("dog", 0.65),
    cat: enclosureView("cat", 0.95),
    bird: enclosureView("bird", 0.8),
    snake: enclosureView("snake", 0.6)
  };
  readonly hostSpot = petShopLayout.ownerStation;
  readonly nav = new NavMap(bounds, [at(counter.x, counter.z, counter.w, counter.d), ...Object.values(plots).map((p) => p.footprint)]);
  readonly slots = {};
  readonly spots: Record<string, WriteSpot> = {};
  readonly enclosureSpots = {} as Record<PetId, WriteSpot>;
  readonly pickables: THREE.Object3D[] = [];
  readonly ambientSpots: RoomArea["ambientSpots"] = [];
  readonly solids: THREE.Object3D[] = [];
  readonly floor: THREE.Mesh;
  // Full colour from its first visit.
  private readonly material = worldMaterial({}, makeRestoreUniforms(1));
  private readonly doorLeaf = new THREE.Group();
  private readonly enclosureDoors = {} as Record<PetId, THREE.Group>;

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
    this.addSolid(furniture);
    this.buildEnclosures();
    this.buildDoor();
  }

  private buildEnclosures() {
    // All permanent bodies, furnishings and bars share this one vertex-colour mesh.
    const p = new Parts();
    const wire = "#79a9a8", lightWire = "#bad4cc", coral = "#e89d7b";

    // Dog: a low, open pen. The front gate is a real gap between two short rails.
    const d = plots.dog.inside;
    p.rbox(1.6, 0.1, 1.2, 0.04, "#d7bd83", { p: [d.x, 0.07, d.z] }, 1);
    for (const x of [-4.04, -2.56]) for (const z of [-2.74, -1.66]) {
      p.rbox(0.1, 0.8, 0.1, 0.025, coral, { p: [x, 0.48, z] }, 1);
      p.sphere(0.075, "#f5cb80", { p: [x, 0.91, z] }, 8, 6);
    }
    for (const y of [0.3, 0.66]) {
      p.box(1.48, 0.075, 0.065, lightWire, { p: [d.x, y, -2.74] });
      for (const x of [-4.04, -2.56]) p.box(0.065, 0.075, 1.08, lightWire, { p: [x, y, d.z] });
      for (const x of [-3.9, -2.7]) p.box(0.28, 0.075, 0.065, lightWire, { p: [x, y, -1.66] });
    }
    for (const x of [-3.8, -3.55, -3.3, -3.05, -2.8]) p.box(0.045, 0.46, 0.05, wire, { p: [x, 0.47, -2.74] });
    for (const x of [-4.04, -2.56]) for (const z of [-2.48, -2.2, -1.92]) p.box(0.05, 0.46, 0.045, wire, { p: [x, 0.47, z] });
    p.rbox(0.77, 0.15, 0.47, 0.07, coral, { p: [-3.3, 0.2, -2.48] });
    p.rbox(0.59, 0.055, 0.32, 0.025, "#ffe4b8", { p: [-3.3, 0.29, -2.46] });

    // Cat: a tall condo, with a shelf tucked behind the living drawing.
    p.rbox(1.2, 0.13, 1, 0.045, "#c9b0d6", { p: [-3.8, 0.085, 0] }, 1);
    p.box(1.11, 1.57, 0.06, "#e2cfdf", { p: [-3.8, 0.91, -0.46] });
    for (const x of [-4.34, -3.26]) for (const z of [-0.44, 0.44]) p.box(0.075, 1.65, 0.075, wire, { p: [x, 0.95, z] });
    p.rbox(1.2, 0.1, 1, 0.04, "#aa8cba", { p: [-3.8, 1.8, 0] }, 1);
    p.rbox(0.86, 0.09, 0.38, 0.03, wood, { p: [-3.85, 1.06, -0.2] }, 1);
    p.cyl(0.065, 0.065, 0.88, "#d2b98f", { p: [-4.13, 0.63, -0.2] }, 8);
    p.rbox(0.75, 0.12, 0.61, 0.055, "#f2bd96", { p: [-3.8, 0.22, 0.06] });
    for (const x of [-4.1, -3.8, -3.5]) p.box(0.035, 1.53, 0.035, lightWire, { p: [x, 0.96, 0.44] });
    for (const z of [-0.2, 0.1, 0.35]) p.box(0.035, 1.53, 0.035, lightWire, { p: [-4.34, 0.96, z] });
    for (const z of [-0.39, 0.43]) p.box(0.06, 1.53, 0.08, wire, { p: [-3.25, 0.96, z] });

    // Bird: upright round wire cage, a broad front opening, and a wooden perch.
    const b = plots.bird.inside;
    p.cyl(0.44, 0.45, 0.14, "#d1b06e", { p: [b.x, 0.12, b.z] }, 16);
    for (const y of [0.24, 1.47]) p.torus(0.405, 0.035, wire, { p: [b.x, y, b.z], r: [Math.PI / 2, 0, 0] });
    for (let i = 2; i <= 14; i++) {
      const a = i * Math.PI / 8;
      const x = b.x + Math.sin(a) * 0.405, z = b.z + Math.cos(a) * 0.405;
      p.cyl(0.018, 0.018, 1.23, lightWire, { p: [x, 0.855, z] }, 6);
      // Curved crown ribs meet at the small gold finial.
      const dx = b.x - x, dz = b.z - z;
      p.box(0.035, 0.035, 0.45, wire, { p: [(x + b.x) / 2, 1.58, (z + b.z) / 2], r: [-0.5, Math.atan2(dx, dz), 0] });
    }
    p.sphere(0.075, "#e3be72", { p: [b.x, 1.72, b.z] }, 8, 6);
    p.cyl(0.04, 0.04, 0.65, wood, { p: [b.x, 0.65, b.z - 0.08], r: [0, 0, Math.PI / 2] }, 8);
    for (const x of [b.x - 0.29, b.x + 0.29]) p.box(0.045, 1.2, 0.045, wire, { p: [x, 0.85, -1.85] });

    // Snake: a low glass terrarium. Clear viewing faces use frame + glints,
    // while the tinted rear/side glazing keeps the animal's silhouette readable.
    const s = plots.snake.inside;
    p.rbox(1.4, 0.14, 0.7, 0.035, wood, { p: [s.x, 0.11, s.z] }, 1);
    p.box(1.3, 0.055, 0.61, "#dbc895", { p: [s.x, 0.21, s.z] });
    for (const x of [0, 1.2]) for (const z of [-2.72, -2.18]) p.box(0.09, 0.12, 0.09, edge, { p: [x, 0.045, z] });
    p.box(1.3, 0.78, 0.025, "#c4ded0", { p: [s.x, 0.65, -2.77] });
    for (const x of [-0.06, 1.26]) {
      p.box(0.025, 0.78, 0.59, "#d5e8dc", { p: [x, 0.65, -2.45] });
      for (const z of [-2.76, -2.12]) p.box(0.055, 0.86, 0.055, sage, { p: [x, 0.65, z] });
    }
    p.box(1.4, 0.075, 0.7, sage, { p: [s.x, 1.1, s.z] });
    p.box(0.065, 0.79, 0.035, sage, { p: [0.12, 0.65, -2.1] });
    p.box(0.065, 0.79, 0.035, sage, { p: [1.08, 0.65, -2.1] });
    p.sphere(0.18, "#a4afa6", { p: [0.99, 0.27, -2.58], s: [1, 0.65, 0.8] }, 9, 6);
    p.box(0.055, 0.055, 0.72, wood, { p: [0.51, 0.44, -2.63], r: [-0.35, 1.15, 0] });
    p.box(0.045, 0.045, 0.28, wood, { p: [0.62, 0.56, -2.64], r: [-0.7, -0.55, 0] });
    this.addSolid(p);

    for (const id of PET_IDS) {
      const leaf = new THREE.Group();
      const hinge = plots[id].hinge;
      leaf.position.set(hinge.x, 0, hinge.z);
      const q = new Parts();
      const cat = id === "cat";
      const w = id === "dog" ? 0.8 : id === "snake" ? 0.9 : 0.6;
      const low = id === "snake" ? 0.25 : 0.2;
      const high = cat ? 1.72 : id === "bird" ? 1.43 : id === "snake" ? 1.04 : 0.75;
      const barColor = id === "dog" ? coral : id === "snake" ? sage : wire;
      // Model each leaf in hinge-local coordinates (cat opens on the right side).
      const frame = (u: number, y: number, width: number, height: number, color: string) => {
        q.box(cat ? 0.055 : width, height, cat ? width : 0.055, color, { p: [cat ? 0 : u, y, cat ? u : 0] });
      };
      frame(0, (low + high) / 2, 0.055, high - low, barColor);
      frame(w, (low + high) / 2, 0.055, high - low, barColor);
      frame(w / 2, low, w, 0.055, barColor);
      frame(w / 2, high, w, 0.055, barColor);
      if (id !== "snake") for (let i = 1; i < 4; i++) frame(w * i / 4, (low + high) / 2, 0.024, high - low, lightWire);
      else {
        q.box(0.022, 0.2, 0.016, "#f4fff4", { p: [0.19, 0.86, 0.01], r: [0, 0, -0.55] });
        q.box(0.018, 0.12, 0.016, "#f4fff4", { p: [0.27, 0.83, 0.01], r: [0, 0, -0.55] });
      }
      frame(w - 0.05, (low + high) / 2, 0.12, 0.075, "#e9bd61");
      leaf.add(q.mesh(this.material));
      this.enclosureDoors[id] = leaf;
      this.scene.add(leaf);

      const r = plots[id].footprint;
      const hotspot = new THREE.Mesh(new THREE.BoxGeometry(r.maxX - r.minX, high + 0.2, r.maxZ - r.minZ), new THREE.MeshBasicMaterial({ visible: false }));
      hotspot.position.set(plots[id].inside.x, (high + 0.2) / 2, plots[id].inside.z);
      hotspot.userData.slot = id;
      hotspot.userData.spot = id;
      const spot: WriteSpot = {
        id, hotspot, marker: v(plots[id].inside.x, high + 0.4, plots[id].inside.z),
        stand: { ...plots[id].outside }, view: this.views[id],
        face: v(plots[id].inside.x, 0.6, plots[id].inside.z)
      };
      this.spots[id] = this.enclosureSpots[id] = spot;
      this.pickables.push(hotspot);
      this.scene.add(hotspot);
    }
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
  setEnclosureDoor(id: PetId, open01: number) {
    this.enclosureDoors[id].rotation.y = Math.max(0, Math.min(1, open01)) * (id === "cat" ? 1.65 : -1.65);
  }
}
