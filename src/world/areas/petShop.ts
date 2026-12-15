import * as THREE from "three";
import { PET_IDS, type PetId } from "../../game/pets.ts";
import { worldMaterial, makeRestoreUniforms } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts } from "../parts.ts";
import { buildPetShopDisplays, buildPetShopWindowFrames, petShopDisplayGlass, petShopDisplayObstacles, petShopDisplayPoint, PET_SHOP_WINDOW_LAYOUT } from "../petShopDisplays.ts";
import { addIndoorDoorFrame, indoorDoorFrame, type RoomArea, type WriteSpot } from "./room.ts";

type FloorPoint = { x: number; z: number };

/** Enclosure floor space and doorway anchors, shared with the activity script. */
export interface PetShopPlot {
  footprint: Rect;
  hinge: FloorPoint;
  inside: FloorPoint;
  outside: FloorPoint;
  /** Reserved even when closed, so a released gate never clips a walking actor. */
  doorSweep?: Rect;
}

const at = (x: number, z: number, w: number, d: number): Rect =>
  ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

const plots: Record<PetId, PetShopPlot> = {
  dog: {
    footprint: at(-3.3, -2.2, 1.6, 1.2),
    hinge: { x: -3.7, z: -1.6 }, inside: { x: -3.3, z: -2.2 }, outside: { x: -3.3, z: -0.3 }
  },
  cat: {
    footprint: at(0.1, -2.3, 1.2, 1.0),
    hinge: { x: -0.2, z: -1.8 }, inside: { x: 0.1, z: -2.3 }, outside: { x: 0.1, z: -0.65 }
  },
  bird: {
    footprint: at(-1.4, -2.3, 0.9, 0.9),
    hinge: { x: -1.7, z: -1.85 }, inside: { x: -1.4, z: -2.3 }, outside: { x: -1.4, z: -0.65 }
  },
  snake: {
    footprint: at(1.9, -2.45, 1.4, 0.7),
    hinge: { x: 1.45, z: -2.1 }, inside: { x: 1.9, z: -2.45 }, outside: { x: 1.9, z: -0.65 }
  }
};

// The counter stands along the west wall (w = x extent, d = z extent), Mrs. Neko behind it facing east: towards the
// storefront door, and three-quarters towards the cameras south of the room, so a child walking in meets her face.
const counter = { x: -2.8, z: 1.55, w: 0.65, d: 1.9, h: 0.98 };
const nekoSpot = { x: -3.8, z: counter.z };
const bounds: Rect = { minX: -4.45, maxX: 4.45, minZ: -2.95, maxZ: 4.15 };
const door = { x: 4.25, z: 0.6, outsideX: 5.6 };
const doorOffset = door.z - 1.7;
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const cream = "#fff0d9";
const wood = "#bd8a62";
const edge = "#805b43";
const sage = "#78a38c";

/** Bottom of each upright drawing while it rests inside the enclosure. */
export const enclosurePetHeight: Record<PetId, number> = { dog: 0.14, cat: 0.16, bird: 0.69, snake: 0.24 };

// The centered drawing panel leaves a narrow strip at the left of a 1366px view.
// These wide, offset views put the whole enclosure in that strip while drawing.
// The 960 px panel leaves ~200 px each side; the enclosure sits ~28° left of the view axis (the strip's middle).
// The camera stands ~10.6 m away on a bearing (east of south) whose sight line clears the storefront wall's south
// end (x 4.6, z 4.2), then turns right until the enclosure lands in the strip. The terrarium, nearest that wall,
// needs the narrow bearing (14°); the others keep the original 28° composition (looking straight north). The
// 1.6 m dog pen stands further back so all of it fits the strip (judged from frames, 2026-12-15).
const STRIP = 28 * Math.PI / 180;
const enclosureView = (id: PetId, y: number) => {
  const p = plots[id].inside;
  const bearing = (id === "snake" ? 14 : 28) * Math.PI / 180, far = id === "dog" ? 12.6 : 10.6;
  const pos = v(p.x + Math.sin(bearing) * far, y + 2.95 * far / 10.6, p.z + Math.cos(bearing) * far);
  const dx = p.x - pos.x, dz = p.z - pos.z, c = Math.cos(STRIP), s = Math.sin(STRIP);
  return { pos, look: v(pos.x + dx * c - dz * s, y, pos.z + dx * s + dz * c) };
};

/** Door sweeps are also furniture: actors must never walk through an open leaf. */
const gateWidths: Record<PetId, number> = { dog: 0.8, cat: 0.6, bird: 0.6, snake: 0.9 };
const gateSweep = (id: PetId): Rect => {
  const h = plots[id].hinge, w = gateWidths[id];
  // 1.65 rad passes 90 degrees by a few cm; include the frame's thickness.
  return { minX: h.x - 0.1, maxX: h.x + w + 0.035, minZ: h.z - 0.035, maxZ: h.z + w + 0.035 };
};
for (const id of PET_IDS) plots[id].doorSweep = gateSweep(id);
// Outward facade normal (+z) becomes east (+x): no reflection or prop scaling.
export const petShopDisplayPlacement = { x: 3.1, z: door.z, rotation: Math.PI / 2 };
const displayPlacement = petShopDisplayPlacement;

/** Freeze plain layout data recursively; geometry, nav and future owner routines share it. */
function freezeLayout<T extends object>(value: T): T {
  Object.values(value).forEach((child) => { if (child && typeof child === "object") freezeLayout(child); });
  return Object.freeze(value);
}

export const petShopLayout = freezeLayout({
  ownerStation: { ...nekoSpot, facing: Math.PI / 2 },
  plots,
  counter: { ...nekoSpot, look: { x: counter.x + 1.4, z: counter.z } },
  counterSide: { x: -3.8, z: 3.25 },
  cages: Object.fromEntries(PET_IDS.map((id) => [id, {
    door: { x: plots[id].hinge.x + gateWidths[id] / 2, z: plots[id].hinge.z },
    front: plots[id].outside, look: plots[id].inside
  }])) as Record<PetId, { door: FloorPoint; front: FloorPoint; look: FloorPoint }>,
  windows: PET_SHOP_WINDOW_LAYOUT.centers.map((x) => {
    const [, , z] = petShopDisplayPoint([x, 0, PET_SHOP_WINDOW_LAYOUT.frontZ], displayPlacement);
    return { x: 3.45, z, look: { x: 5.2, z } };
  }),
  entrance: { x: door.x - 0.7, z: door.z },
  bounds,
  obstacles: [at(counter.x, counter.z, counter.w + 0.08, counter.d + 0.08), ...Object.values(plots).map((p) => p.footprint),
    ...PET_IDS.map((id) => plots[id].doorSweep!), ...petShopDisplayObstacles(displayPlacement)],
  doorSweeps: PET_IDS.map((id) => plots[id].doorSweep!)
});

/** A full-colour free-walk room with four child-sized animal enclosures. */
export class PetShopArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = bounds;
  readonly door = door;
  readonly views: RoomArea["views"] = {
    // 2026-12-15 stabilization §2: straight down the room's long axis (no yaw), so the walls and floorboards read square.
    overview: { pos: v(0, 8.6, 12.4), look: v(0, 1.05, 0.45) },
    door: { pos: v(0.8, 3.1, 4.5), look: v(4.5, 1.1, door.z) },
    // Straight on to Neko: the counter stays below her face rather than beside it.
    counter: { pos: v(0.2, 2.9, 3.6), look: v(nekoSpot.x + 0.25, 1.15, nekoSpot.z - 0.1) },
    frontWindows: { pos: v(-2.5, 3.5, 1.5), look: v(4.6, 1.25, door.z) },
    catSnake: { pos: v(0.8, 3.5, 3), look: v(1, 0.85, -2.25) },
    dog: enclosureView("dog", 0.65),
    cat: enclosureView("cat", 0.95),
    bird: enclosureView("bird", 0.8),
    snake: enclosureView("snake", 0.6)
  };
  readonly hostSpot = petShopLayout.ownerStation;
  readonly nav = new NavMap(bounds, petShopLayout.obstacles);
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
    this.scene.background = new THREE.Color("#c9d6e3");
    // The same two lights as the Bookstore; only the room being shown is ever rendered.
    this.scene.add(new THREE.HemisphereLight("#fff4e0", "#c5aba4", 1.9));
    const sun = new THREE.DirectionalLight("#fff7ef", 1.65);
    sun.position.set(2.8, 8, 7);
    this.scene.add(sun);
    const floor = new Parts();
    floor.box(9.4, 0.32, 7.6, edge, { p: [0, -0.16, 0.6] });
    for (let i = 0; i < 12; i++) {
      floor.box(0.75, 0.02, 7.2, i % 2 ? "#dfba91" : "#e8c9a2", { p: [-4.125 + i * 0.75, 0.01, 0.6] });
    }
    floor.box(1.04, 0.022, 1.36, sage, { p: [3.92, 0.026, door.z] });
    // The street runs outside the east storefront.
    floor.box(2.6, 0.02, 7.4, "#d4c9b4", { p: [5.9, -0.025, 0.6] });
    this.floor = floor.mesh(this.material);
    this.scene.add(this.floor);

    const walls = new Parts();
    walls.box(9.2, 3.5, 0.2, cream, { p: [0, 1.75, -3.1] });
    walls.box(0.2, 3.5, 7.4, cream, { p: [-4.6, 1.75, 0.6] });
    walls.box(9.2, 0.82, 0.05, "#b6c6a7", { p: [0, 0.41, -2.98] });
    walls.box(0.05, 0.82, 7.2, "#b6c6a7", { p: [-4.48, 0.41, 0.6] });
    walls.box(9.2, 0.055, 0.075, sage, { p: [0, 0.85, -2.96] });
    walls.box(0.075, 0.055, 7.2, sage, { p: [-4.46, 0.85, 0.6] });
    // Piers stop at the window and doorway edges, leaving real open glazing.
    const f = indoorDoorFrame(doorOffset);
    const windowEdges = petShopLayout.windows.map((w) => [w.z - 1.14, w.z + 1.14]).sort((a, b) => a[0] - b[0]);
    for (const [a, b] of [[-3, windowEdges[0][0]], [windowEdges[0][1], f.back], [f.front, windowEdges[1][0]], [windowEdges[1][1], 4.2]]) {
      walls.box(0.2, 3.5, b - a, cream, { p: [4.6, 1.75, (a + b) / 2] });
    }
    for (const w of petShopLayout.windows) {
      walls.box(0.2, 0.49, 2.28, cream, { p: [4.6, 0.245, w.z] });
      walls.box(0.2, 1.54, 2.28, cream, { p: [4.6, 2.73, w.z] });
    }
    walls.box(0.2, 3.5 - f.top, f.front - f.back, cream, { p: [4.6, (3.5 + f.top) / 2, door.z] });
    addIndoorDoorFrame(walls, edge, doorOffset);
    walls.box(9.2, 0.28, 0.2, "#fff0d4", { p: [0, 0.14, 4.3] });
    buildPetShopWindowFrames(walls, displayPlacement, true);
    buildPetShopDisplays(walls, displayPlacement);
    this.addSolid(walls);
    this.scene.add(petShopDisplayGlass(makeRestoreUniforms(1), displayPlacement));

    const furniture = new Parts();
    furniture.box(counter.w, 0.88, counter.d, wood, { p: [counter.x, 0.44, counter.z] });
    furniture.box(0.025, 0.6, counter.d - 0.18, sage, { p: [counter.x + counter.w / 2 + 0.013, 0.45, counter.z] });
    furniture.rbox(counter.w + 0.08, 0.1, counter.d + 0.08, 0.025, edge, { p: [counter.x, counter.h - 0.05, counter.z] }, 1);
    // Counter and permanent enclosure bodies share a mesh, paying for the glass draw call.
    this.buildEnclosures(furniture);
    this.buildDoor();
  }

  private buildEnclosures(p: Parts) {
    // All permanent bodies, furnishings and bars share this one vertex-colour mesh.
    const wire = "#79a9a8", lightWire = "#bad4cc", coral = "#e89d7b";

    // Dog: a low, open pen. The front gate is a real gap between two short rails.
    const d = plots.dog.inside;
    p.rbox(1.6, 0.1, 1.2, 0.04, "#d7bd83", { p: [d.x, 0.07, d.z] }, 1);
    for (const x of [-4.04, -2.56]) for (const z of [-2.74, -1.66]) {
      p.rbox(0.1, 0.8, 0.1, 0.025, coral, { p: [x, 0.48, z] }, 1);
      p.sphere(0.075, "#f5cb80", { p: [x, 0.91, z] }, 8, 6);
    }
    for (const y of [0.3, 0.66]) {
      p.box(1.35, 0.075, 0.065, lightWire, { p: [d.x, y, -2.74] });
      for (const x of [-4.04, -2.56]) p.box(0.065, 0.075, 0.94, lightWire, { p: [x, y, d.z] });
      for (const x of [-3.9, -2.7]) p.box(0.28, 0.075, 0.065, lightWire, { p: [x, y, -1.66] });
    }
    // Inset the wire layer: the old rail/wire faces were only 7.5 mm apart.
    for (const x of [-3.8, -3.55, -3.3, -3.05, -2.8]) p.box(0.045, 0.46, 0.05, wire, { p: [x, 0.47, -2.665] });
    for (const x of [-3.96, -2.64]) for (const z of [-2.48, -2.2, -1.92]) p.box(0.05, 0.46, 0.045, wire, { p: [x, 0.47, z] });
    p.rbox(0.77, 0.15, 0.47, 0.07, coral, { p: [-3.3, 0.215, -2.48] });
    p.rbox(0.59, 0.055, 0.32, 0.025, "#ffe4b8", { p: [-3.3, 0.29, -2.46] });

    // Cat: a tall condo, with a shelf tucked behind the living drawing.
    const c = plots.cat.inside;
    p.rbox(1.2, 0.13, 1, 0.045, "#c9b0d6", { p: [c.x, 0.085, c.z] }, 1);
    p.box(1.11, 1.53, 0.06, "#e2cfdf", { p: [c.x, 0.93, c.z - 0.46] });
    for (const x of [c.x - 0.54, c.x + 0.54]) for (const z of [c.z - 0.44, c.z + 0.44]) p.box(0.075, 1.65, 0.075, wire, { p: [x, 0.95, z] });
    p.rbox(1.2, 0.1, 1, 0.04, "#aa8cba", { p: [c.x, 1.8, c.z] }, 1);
    p.rbox(0.86, 0.09, 0.38, 0.03, wood, { p: [c.x - 0.05, 1.06, c.z - 0.2] }, 1);
    p.cyl(0.065, 0.065, 0.88, "#d2b98f", { p: [c.x - 0.33, 0.63, c.z - 0.2] }, 8);
    p.rbox(0.75, 0.12, 0.61, 0.055, "#f2bd96", { p: [c.x, 0.23, c.z + 0.06] });
    // Side bars leave a true 0.6 m doorway; the moving leaf supplies its uprights.
    for (const x of [c.x - 0.54, c.x + 0.54]) for (const dz of [-0.2, 0.1, 0.35]) {
      p.box(0.035, 1.53, 0.035, lightWire, { p: [x, 0.96, c.z + dz] });
    }
    for (const dx of [-0.45, 0.45]) p.box(0.035, 1.53, 0.035, lightWire, { p: [c.x + dx, 0.96, c.z + 0.44] });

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
    // No duplicate stationary doorway uprights around the leaf's own frame.

    // Snake: a low glass terrarium. Clear viewing faces use frame + glints,
    // while the tinted rear/side glazing keeps the animal's silhouette readable.
    const s = plots.snake.inside;
    p.rbox(1.4, 0.14, 0.7, 0.035, wood, { p: [s.x, 0.11, s.z] }, 1);
    p.box(1.3, 0.055, 0.61, "#dbc895", { p: [s.x, 0.1875, s.z] });
    for (const x of [s.x - 0.6, s.x + 0.6]) for (const z of [s.z - 0.27, s.z + 0.27]) p.box(0.09, 0.12, 0.09, edge, { p: [x, 0.045, z] });
    p.box(1.2, 0.78, 0.025, "#c4ded0", { p: [s.x, 0.65, s.z - 0.285] });
    for (const x of [s.x - 0.66, s.x + 0.66]) {
      p.box(0.025, 0.78, 0.55, "#d5e8dc", { p: [x, 0.65, s.z] });
      // End at the lid's underside, without a second visible cap through its front.
      for (const z of [s.z - 0.31, s.z + 0.33]) p.box(0.055, 0.8425, 0.055, sage, { p: [x, 0.64125, z] });
    }
    p.box(1.4, 0.075, 0.7, sage, { p: [s.x, 1.1, s.z] });
    p.sphere(0.18, "#a4afa6", { p: [s.x + 0.39, 0.27, s.z - 0.13], s: [1, 0.65, 0.8] }, 9, 6);
    p.box(0.055, 0.055, 0.72, wood, { p: [s.x - 0.09, 0.44, s.z - 0.18], r: [-0.35, 1.15, 0] });
    p.box(0.045, 0.045, 0.28, wood, { p: [s.x + 0.02, 0.56, s.z - 0.19], r: [-0.7, -0.55, 0] });
    this.addSolid(p);

    for (const id of PET_IDS) {
      const leaf = new THREE.Group();
      const hinge = plots[id].hinge;
      leaf.position.set(hinge.x, 0, hinge.z);
      const q = new Parts();
      const cat = id === "cat";
      const w = gateWidths[id];
      const low = id === "snake" ? 0.25 : 0.2;
      const high = cat ? 1.72 : id === "bird" ? 1.43 : id === "snake" ? 1.04 : 0.75;
      const barColor = id === "dog" ? coral : id === "snake" ? sage : wire;
      // Every leaf opens from the front into its reserved aisle sweep.
      const frame = (u: number, y: number, width: number, height: number, color: string, z = 0) => {
        q.box(width, height, 0.055, color, { p: [u, y, z] });
      };
      frame(0, (low + high) / 2, 0.055, high - low, barColor);
      frame(w, (low + high) / 2, 0.055, high - low, barColor);
      // Butt joints rather than overlapping front/back faces at every crossing.
      frame(w / 2, low, w - 0.055, 0.055, barColor);
      frame(w / 2, high, w - 0.055, 0.055, barColor);
      if (id !== "snake") for (let i = 1; i < 4; i++) frame(w * i / 4, (low + high) / 2, 0.024, high - low - 0.055, lightWire);
      else {
        q.box(0.022, 0.2, 0.016, "#f4fff4", { p: [0.19, 0.86, 0.01], r: [0, 0, -0.55] });
        q.box(0.018, 0.12, 0.016, "#f4fff4", { p: [0.27, 0.83, 0.01], r: [0, 0, -0.55] });
      }
      frame(w - 0.05, (low + high) / 2, 0.12, 0.075, "#e9bd61", 0.075);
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
    const f = indoorDoorFrame(doorOffset);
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
    this.enclosureDoors[id].rotation.y = Math.max(0, Math.min(1, open01)) * -1.65;
  }
}
