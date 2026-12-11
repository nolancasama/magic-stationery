import * as THREE from "three";
import { makeRestoreUniforms, startRestoreWave, worldMaterial } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts } from "../parts.ts";
import { addIndoorDoorFrame, addIndoorDoorWall, INDOOR_DOOR_FRAME, type RoomArea } from "./room.ts";

const bounds: Rect = { minX: -4.45, maxX: 4.45, minZ: -2.95, maxZ: 2.95 };
const door = { x: 4.25, z: 1.7, outsideX: 5.6 };
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const at = (x: number, z: number, w: number, d: number): Rect =>
  ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

const wood = "#b68160";
const edge = "#774d40";
const cream = "#fff2d8";
const teal = "#4a8275";
const bookColors = ["#ca665a", "#488c8d", "#ebba61", "#6d7fb5", "#b16b8f", "#8fa86a"];
const workTable = { x: -2.95, z: 1.37, w: 1.85, d: 0.86, h: 0.79 };
const displayTable = { x: -0.7, z: -0.46, w: 1.44, d: 0.9, h: 0.72 };
const counter = { x: -3.17, z: -0.64, w: 2.02, d: 0.62, h: 1.0 };
const readerStool = { x: 2.1, y: 0.38, z: -1.49, facing: 0 };
const stand = { x: readerStool.x, z: -0.92 };
const displayShelf = { x: 3.52, z: -2.66, w: 1.35, d: 0.53 };
const displayUpperSurface = 1.72;
const workSeat = { x: workTable.x, y: 0.45, z: 2.18, facing: Math.PI };
const ownerStation = { x: counter.x, z: -1.61, facing: 0 };
const cushions = [-1.45, -0.72, 0, 0.72, 1.45].map((a) => {
  const x = readerStool.x + 1.59 * Math.sin(a);
  const z = readerStool.z + 0.28 + 2.03 * Math.cos(a);
  return { x, y: 0.15, z, facing: Math.atan2(readerStool.x - x, readerStool.z - z) };
});

/** Room-space poses. Seat y values are the furniture surface heights. */
export const bookstoreLayout = {
  ownerStation,
  workSeat,
  readerStool,
  cushions,
  finishedBookSlot: { position: v(displayShelf.x, 1.32, -2.5), rotation: new THREE.Euler(0, 0, 0) },
  // Books stand on the upper ledge above the original three story positions.
  alphabetBookSlots: [-0.58, -0.34, -0.10, 0.14, 0.38].map((dx) => v(displayShelf.x + dx, displayUpperSurface + 0.14, -2.45))
};

const bookshelves = [
  { x: -3.25, w: 1.72, rows: 2 },
  { x: -1.15, w: 2.14, rows: 4 },
  { x: 1.18, w: 2.14, rows: 4 }
];

const obstacles: Rect[] = [
  at(counter.x, counter.z, counter.w, counter.d),
  at(workTable.x, workTable.z, workTable.w, workTable.d),
  at(workSeat.x, workSeat.z, 0.49, 0.51),
  at(displayTable.x, displayTable.z, displayTable.w, displayTable.d),
  at(readerStool.x, readerStool.z, 0.48, 0.48),
  at(stand.x, stand.z, 0.53, 0.31),
  at(displayShelf.x, displayShelf.z, displayShelf.w, displayShelf.d),
  ...bookshelves.map(({ x, w }) => at(x, -2.68, w, 0.5))
];

const views: RoomArea["views"] = {
  overview: { pos: v(0.22, 6.5, 9.6), look: v(0.02, 1.12, -0.64) },
  door: { pos: v(1.6, 2.6, 4.6), look: v(3.6, 1, 1.4) },
  counter: { pos: v(-1.92, 2.65, 1.85), look: v(-3.12, 1.32, -1.49) },
  work: { pos: v(-0.74, 2.32, 3.55), look: v(workTable.x, 0.86, workTable.z) },
  reading: { pos: v(1.8, 2.9, 3.5), look: v(readerStool.x, 0.7, -0.66) },
  display: { pos: v(2.74, 2.35, 0.64), look: v(displayShelf.x, 1.32, displayShelf.z) }
};

function addTable(p: Parts, { x, z, w, d, h }: typeof workTable) {
  p.rbox(w, 0.12, d, 0.035, wood, { p: [x, h - 0.06, z] }, 1);
  for (const dx of [-w / 2 + 0.14, w / 2 - 0.14]) {
    for (const dz of [-d / 2 + 0.13, d / 2 - 0.13]) {
      p.box(0.085, h - 0.1, 0.085, edge, { p: [x + dx, (h - 0.1) / 2, z + dz] });
    }
  }
}

/** A plain stock book with a cover, page block and squared spine. */
function addFlatBook(p: Parts, x: number, y: number, z: number, color: string, turn: number) {
  const r = [0, turn, 0] as [number, number, number];
  p.box(0.31, 0.009, 0.39, color, { r, p: [x, y + 0.005, z] });
  p.box(0.31, 0.009, 0.39, color, { r, p: [x, y + 0.049, z] });
  p.box(0.287, 0.038, 0.37, cream, { r, p: [x, y + 0.027, z] });
  p.box(0.019, 0.052, 0.39, color, { r, p: [x - 0.145 * Math.cos(turn), y + 0.027, z + 0.145 * Math.sin(turn)] });
}

export class BookstoreArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = bounds;
  readonly door = door;
  readonly views = views;
  readonly hostSpot = bookstoreLayout.ownerStation;
  readonly nav = new NavMap(bounds, obstacles);
  readonly slots = {};
  readonly spots = {};
  readonly pickables = [];
  readonly ambientSpots: RoomArea["ambientSpots"] = [];
  readonly solids: THREE.Object3D[] = [];
  readonly floor: THREE.Mesh;
  readonly finishedBookSlot = new THREE.Object3D();
  private readonly uniforms = makeRestoreUniforms(0.1);
  private readonly material = worldMaterial({}, this.uniforms);
  private readonly doorLeaf = new THREE.Group();
  private wave: ReturnType<typeof startRestoreWave> | null = null;

  constructor() {
    this.scene.background = new THREE.Color("#493e3b");
    this.scene.add(new THREE.HemisphereLight("#fff4e0", "#c5aba4", 1.9));
    const sun = new THREE.DirectionalLight("#fff7ef", 1.65);
    sun.position.set(2.8, 8, 7);
    this.scene.add(sun);
    this.floor = this.buildRoom();
    const furniture = new Parts();
    this.addShelves(furniture);
    this.addWorkAndDisplay(furniture);
    this.addReadingCorner(furniture);
    this.addSolid(furniture);
    this.buildDoor();
    const slot = bookstoreLayout.finishedBookSlot;
    this.finishedBookSlot.name = "finishedBookSlot";
    this.finishedBookSlot.position.copy(slot.position);
    this.finishedBookSlot.rotation.copy(slot.rotation);
    this.scene.add(this.finishedBookSlot);
  }

  private addSolid(parts: Parts): THREE.Mesh {
    const mesh = parts.mesh(this.material);
    this.scene.add(mesh);
    this.solids.push(mesh);
    return mesh;
  }

  private buildRoom(): THREE.Mesh {
    const wall = new Parts();
    wall.box(9.2, 3.5, 0.2, cream, { p: [0, 1.75, -3.1] });
    wall.box(0.2, 3.5, 6.2, cream, { p: [-4.6, 1.75, 0] });
    wall.box(9.2, 0.88, 0.05, "#8eb1a3", { p: [0, 0.44, -2.98] });
    wall.box(0.05, 0.88, 6, "#8eb1a3", { p: [-4.48, 0.44, 0] });
    wall.box(9.2, 0.045, 0.075, teal, { p: [0, 0.9, -2.96] });
    wall.box(0.075, 0.045, 6, teal, { p: [-4.46, 0.9, 0] });
    wall.box(9.2, 0.10, 0.1, wood, { p: [0, 3.41, -2.96] });
    addIndoorDoorWall(wall, cream, { color: "#8eb1a3", x: 4.48, depth: 0.05, height: 0.88 });
    addIndoorDoorFrame(wall, edge);
    this.addSolid(wall);

    const floor = new Parts();
    floor.box(9.4, 0.32, 6.4, edge, { p: [0, -0.16, 0] });
    for (let i = 0; i < 12; i++) {
      floor.box(0.75, 0.02, 6.0, i % 2 ? "#d5a77d" : "#dfb48b", { p: [-4.125 + i * 0.75, 0.01, 0] });
    }
    floor.box(1.04, 0.022, 1.36, teal, { p: [3.92, 0.026, door.z] });
    floor.box(0.88, 0.008, 1.19, "#7fa79d", { p: [3.92, 0.039, door.z] });
    const rug = { p: [readerStool.x, 0.027, -0.27] as [number, number, number], s: [1.9, 1, 1.64] as [number, number, number] };
    floor.cyl(1, 1, 0.014, teal, rug, 32);
    floor.disc(0.92, "#c5d9c3", { ...rug, p: [readerStool.x, 0.035, -0.27] }, 32);
    floor.disc(0.85, "#80a899", { ...rug, p: [readerStool.x, 0.036, -0.27] }, 32);
    const mesh = floor.mesh(this.material);
    this.scene.add(mesh);
    return mesh;
  }

  private addShelves(p: Parts) {
    for (const { x, w, rows } of bookshelves) {
      const pitch = 0.58;
      const h = rows * pitch + 0.23;
      const z = -2.68;
      // Back and boards stop inside the side panels: no two faces share a plane.
      const inner = w - 0.22;
      p.box(inner, h - 0.02, 0.08, "#956849", { p: [x, (h - 0.02) / 2, z - 0.2] });
      for (const side of [-1, 1]) p.box(0.12, h, 0.5, edge, { p: [x + side * (w - 0.12) / 2, h / 2, z] });
      for (let row = 0; row <= rows; row++) {
        const y = 0.14 + row * pitch;
        p.box(inner, 0.11, 0.48, wood, { p: [x, y, z] });
        if (row === rows) break;
        for (let i = 0; i < Math.floor((w - 0.3) / 0.135); i++) {
          const px = x - w / 2 + 0.2 + i * 0.135;
          const bh = 0.29 + (i * 13 + row * 3) % 8 * 0.022;
          const color = bookColors[(i + 2 * row) % bookColors.length];
          p.box(0.114, bh, 0.31, color, { p: [px, y + 0.055 + bh / 2, z + 0.02] });
          p.box(0.076, 0.026, 0.01, cream, { p: [px, y + 0.01 + bh, z + 0.176] });
        }
      }
    }
    const { x, z, w, d } = displayShelf;
    p.box(w, 1.24, d, wood, { p: [x, 0.62, z] });
    p.box(w + 0.08, 0.1, d + 0.06, edge, { p: [x, 1.27, z] });
    p.box(w - 0.18, 0.88, 0.025, teal, { p: [x, 0.64, z + d / 2] });
    // Both ledges have a low lip to hold the books and share one wooden back.
    p.box(0.89, 0.035, 0.035, wood, { p: [x, 1.34, z + 0.225] });
    p.box(w - 0.12, 0.71, 0.045, edge, { p: [x, 1.67, z - 0.23] });
    p.box(w - 0.04, 0.048, d - 0.025, edge, { p: [x, displayUpperSurface - 0.024, z] });
    p.box(w - 0.12, 0.035, 0.035, wood, { p: [x, displayUpperSurface + 0.02, z + 0.225] });
  }

  private addWorkAndDisplay(p: Parts) {
    const { x, z, w, d, h } = counter;
    p.box(w, 0.9, d, wood, { p: [x, 0.45, z] });
    p.box(w - 0.2, 0.63, 0.026, teal, { p: [x, 0.46, z + d / 2] });
    p.rbox(w + 0.08, 0.1, d + 0.08, 0.024, edge, { p: [x, h - 0.05, z] }, 1);
    addFlatBook(p, x - 0.52, h, z, bookColors[2], 0.2);
    p.box(0.34, 0.12, 0.27, "#635459", { p: [x + 0.62, h + 0.06, z] });
    p.box(0.29, 0.045, 0.18, "#a7bdb7", { p: [x + 0.62, h + 0.125, z - 0.02], r: [-0.2, 0, 0] });

    addTable(p, workTable);
    p.box(0.57, 0.013, 0.43, "#81a99d", { p: [workTable.x, workTable.h + 0.008, workTable.z] });
    const seat = workSeat;
    p.rbox(0.5, 0.09, 0.48, 0.024, wood, { p: [seat.x, seat.y - 0.045, seat.z] }, 1);
    for (const dx of [-0.19, 0.19]) {
      p.box(0.07, 0.4, 0.07, edge, { p: [seat.x + dx, 0.2, seat.z - 0.17] });
      p.box(0.07, 0.81, 0.07, edge, { p: [seat.x + dx, 0.405, seat.z + 0.17] });
    }
    p.box(0.48, 0.17, 0.064, teal, { p: [seat.x, 0.79, seat.z + 0.17] });

    addTable(p, displayTable);
    for (const [i, offset] of [-0.43, 0.42].entries()) {
      addFlatBook(p, displayTable.x + offset, displayTable.h, displayTable.z + 0.13, bookColors[i * 2], 0.12 - i * 0.28);
      addFlatBook(p, displayTable.x + offset + 0.01, displayTable.h + 0.054, displayTable.z + 0.12, bookColors[i + 3], -0.2 + i * 0.3);
    }
    p.box(0.32, 0.4, 0.07, bookColors[1], { p: [displayTable.x, displayTable.h + 0.21, displayTable.z - 0.11], r: [-0.22, 0, 0] });
    p.box(0.21, 0.052, 0.009, cream, { p: [displayTable.x, displayTable.h + 0.312, displayTable.z - 0.092], r: [-0.22, 0, 0] });
  }

  private addReadingCorner(p: Parts) {
    for (const [i, seat] of cushions.entries()) {
      p.rbox(0.62, 0.12, 0.55, 0.055, bookColors[i], { p: [seat.x, seat.y - 0.06, seat.z], r: [0, seat.facing, 0] }, 1);
    }
    const stool = readerStool;
    p.cyl(0.25, 0.24, 0.066, wood, { p: [stool.x, stool.y - 0.033, stool.z] });
    for (let i = 0; i < 3; i++) {
      const angle = i * Math.PI * 2 / 3;
      p.cyl(0.034, 0.042, 0.32, edge, { p: [stool.x + 0.15 * Math.cos(angle), 0.16, stool.z + 0.15 * Math.sin(angle)] }, 8);
    }
    p.box(0.36, 0.052, 0.32, edge, { p: [stand.x, 0.041, stand.z] });
    p.box(0.076, 0.43, 0.076, edge, { p: [stand.x, 0.24, stand.z] });
    p.rbox(0.53, 0.047, 0.32, 0.019, wood, { p: [stand.x, 0.47, stand.z], r: [0.41, 0, 0] }, 1);
    p.box(0.53, 0.045, 0.037, edge, { p: [stand.x, 0.44, stand.z + 0.134], r: [0.41, 0, 0] });
  }

  private buildDoor() {
    const f = INDOOR_DOOR_FRAME;
    this.doorLeaf.position.set(f.x, 0, f.openingFront);
    const p = new Parts();
    p.box(0.07, 2.4, 1.38, teal, { p: [0, 1.2, -0.7] });
    p.box(0.081, 1.34, 1.02, "#c5e4e6", { p: [0, 1.51, -0.7] });
    p.box(0.093, 0.045, 1.09, teal, { p: [0, 1.51, -0.7] });
    p.box(0.09, 0.054, 0.24, "#e4b762", { p: [-0.058, 1.06, -1.16] });
    this.doorLeaf.add(p.mesh(this.material));
    this.scene.add(this.doorLeaf);
  }

  get restoreLevel(): number {
    return this.uniforms.uRestore.value;
  }

  setRestored(restored: boolean) {
    this.wave?.cancel();
    this.wave = null;
    this.uniforms.uRestore.value = restored ? 1 : 0.1;
  }

  restore(): Promise<void> {
    if (this.restoreLevel >= 1) return Promise.resolve();
    // The radius reaches the far corner of the floor and wall trim.
    return this.wave ??= startRestoreWave(this.uniforms, this.finishedBookSlot.position, 11.2);
  }

  setLevel(level: number) {
    this.setRestored(level >= 1);
  }

  update() {}

  setDoor(open: number) {
    this.doorLeaf.rotation.y = -open * 1.5;
  }
}
