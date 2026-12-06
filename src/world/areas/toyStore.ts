/**
 * The Toy Store (2026-12-02; DESIGN_DECISIONS "Toy Store and Graphics Shop"): Mr. Tomo's
 * neighbourhood toy shop, the same diorama shape as the other rooms (door in the right wall).
 *
 *   back wall:  sign · KITE RACK (four kites hung on the wall) · KENDAMA SHELF · plush corner
 *   left:       counter (Mr. Tomo behind it) · workbench at the front (toys come to life there)
 *   middle:     the round SPINNING-TOP TABLE (also the indoor testing table)
 *   right:      STUFFED-ANIMAL STEPS in the back corner · TOY-CAR TABLE at the front
 *
 * Every toy shows the child's own drawing (toys/toyArt.ts), on a flat cut-out standing on a little
 * wooden foot or hung on the wall; the car alone has a shallow 2.5D body. A display starts with one faded outline (the
 * erased shop); each finished toy takes the next place, so the shop fills up as orders are done.
 */
import * as THREE from "three";
import type { ToyKind } from "../../game/save.ts";
import { ghostPicture } from "../../toys/toyArt.ts";
import type { ToyModel } from "../../toys/toy3d.ts";
import { canvasTexture } from "../../draw/artTexture.ts";
import { lampMat, worldBasicMaterial, worldMat } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts, mix } from "../parts.ts";
import { signTexture } from "../signs.ts";
import { addIndoorDoorFrame, addIndoorDoorWall, type RoomArea, type View, type WriteSpot } from "./room.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const ROOM: Rect = { minX: -4.45, maxX: 4.45, minZ: -2.95, maxZ: 2.95 };
export const DOOR = { x: 4.25, z: 1.7, outsideX: 5.6 };
export const TOMO_SPOT = { x: -3.4, z: -1.75 };
/** Where a customer stands to talk to Mr. Tomo and the player (in front of the counter). */
export const CUSTOMER_SPOT = { x: -1.75, z: -0.15 };
/** The player's place beside the customer for the order talk. */
export const ORDER_SPOT = { x: -1.2, z: 0.75 };
/** Top of the workbench: a finished toy appears here before it goes to its display. */
export const WORKBENCH_TOP = v(-3.4, 1.0, 1.55);
/** The middle of the spinning-top table's surface (the indoor testing table). */
export const TABLE_TOP = v(-0.3, 0.62, -0.5);

const TABLE_R = 0.62;
/** Shared furniture / picture anchors: adjacent treads meet at edges, never overlapping faces. */
const PLUSH_TIERS = [
  { top: 0.3, front: -1.89, back: -2.19, z: -2.07, colour: "#f48fb1" },
  { top: 0.6, front: -2.19, back: -2.49, z: -2.37, colour: "#f8bbd0" },
  { top: 0.9, front: -2.49, back: -2.85, z: -2.67, colour: "#f48fb1" }
] as const;
const PLUSH_FOOT_HEIGHT = 0.035;

const OBSTACLES: Rect[] = [
  { minX: -4.45, maxX: -2.25, minZ: -1.05, maxZ: -0.35 }, // counter
  { minX: -4.45, maxX: -2.65, minZ: 1.2, maxZ: 1.95 }, // workbench
  { minX: 0.85, maxX: 2.75, minZ: -2.95, maxZ: -2.5 }, // kendama shelf
  { minX: 3.0, maxX: 4.45, minZ: -2.95, maxZ: -1.85 }, // plush steps
  { minX: 1.3, maxX: 3.0, minZ: 0.55, maxZ: 1.25 } // car table
];

export const VIEWS: RoomArea["views"] = {
  overview: { pos: v(0.25, 6.7, 9.7), look: v(0.15, 1.2, -0.95) },
  door: { pos: v(1.6, 2.6, 4.6), look: v(3.6, 1.0, 1.4) },
  counter: { pos: v(-0.6, 2.7, 3.0), look: v(-2.9, 1.2, -1.0) },
  kite: { pos: v(-0.9, 2.3, 2.2), look: v(-0.9, 2.0, -2.9) },
  kendama: { pos: v(1.8, 2.0, 1.4), look: v(1.8, 1.3, -2.8) },
  top: { pos: v(-0.3, 2.4, 2.6), look: v(-0.3, 0.7, -0.6) },
  car: { pos: v(2.15, 2.3, 3.6), look: v(2.15, 0.85, 0.85) },
  plush: { pos: v(2.0, 2.2, 1.2), look: v(3.7, 0.9, -2.4) },
  workbench: { pos: v(-2.0, 2.4, 3.6), look: v(-3.4, 0.9, 1.5) }
};

/** One place on a display: where a toy's cut-out stands (centre of its picture), its size and facing. */
interface ToyPlace {
  p: THREE.Vector3;
  /** Picture height (m); its width follows the picture. */
  h: number;
  /** Rotation about y. */
  ry: number;
  /** Standing cut-outs get a little wooden foot; wall pieces hang. */
  foot: boolean;
}

export interface ToyDisplay {
  kind: ToyKind;
  spot: WriteSpot;
  places: ToyPlace[];
  meshes: THREE.Mesh[];
  feet: THREE.Mesh[];
  /** The 2.5D car standing in place of its flat picture, which stays as the play-stage cut-out. */
  models: (ToyModel | null)[];
}

/** Toys shown as solids turn a little, so their depth reads from the shop's cameras. */
const MODEL_YAW: Partial<Record<ToyKind, number>> = { car: -0.38 };

const KIND_SIGNS: Record<ToyKind, [string, string]> = {
  kite: ["KITES", "#e53935"], car: ["TOY CARS", "#1e88e5"], top: ["TOPS", "#f9a825"], kendama: ["KENDAMA", "#8d6e63"], plush: ["PLUSH", "#ec407a"]
};

export class ToyStoreArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = ROOM;
  readonly door = DOOR;
  readonly views = VIEWS;
  readonly hostSpot = { x: TOMO_SPOT.x, z: TOMO_SPOT.z, facing: 0 };
  readonly ambientSpots: [number, number, string | null][] = [
    [-0.9, -2.0, "kite"], [1.8, -2.0, "kendama"], [2.5, -1.3, "plush"], [-0.3, 0.6, "top"], [2.1, 1.8, "car"], [0.6, 2.2, null]
  ];
  readonly nav: NavMap;
  readonly slots = {};
  readonly spots: Record<ToyKind, WriteSpot>;
  readonly displays: Record<ToyKind, ToyDisplay>;
  readonly floor: THREE.Mesh;
  readonly solids: THREE.Object3D[] = [];
  private doorLeaf: THREE.Group;
  private sign: THREE.Mesh;
  private bunting: THREE.Group;
  private pinwheels: THREE.Group;
  private highlight: THREE.Mesh;
  private level = 0;
  private ghosts: Partial<Record<ToyKind, THREE.CanvasTexture>> = {};

  constructor() {
    this.scene.background = new THREE.Color("#3a2c26");
    this.scene.add(new THREE.HemisphereLight("#fff8ec", "#b49a86", 1.9));
    const sun = new THREE.DirectionalLight("#ffffff", 1.8);
    sun.position.set(3, 9, 7);
    this.scene.add(sun);
    this.nav = new NavMap(ROOM, OBSTACLES, 0.28);
    this.floor = this.buildRoom();
    this.buildCounter();
    this.buildWorkbench();
    this.buildFurniture();
    this.doorLeaf = this.buildDoor();
    const decor = this.buildDecor();
    this.sign = decor.sign;
    this.bunting = decor.bunting;
    this.pinwheels = decor.pinwheels;
    this.displays = this.buildDisplays();
    this.spots = Object.fromEntries(Object.values(this.displays).map((d) => [d.kind, d.spot])) as Record<ToyKind, WriteSpot>;
    this.highlight = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color: "#ffd54f", transparent: true, opacity: 0.85, depthWrite: false }));
    this.highlight.rotation.x = -Math.PI / 2;
    this.highlight.visible = false;
    this.scene.add(this.highlight);
    for (const kind of Object.keys(this.displays) as ToyKind[]) this.setToys(kind, []);
  }

  private solid(m: THREE.Object3D) {
    this.scene.add(m);
    this.solids.push(m);
  }

  // ------------------------------------------------------------------ room
  private buildRoom(): THREE.Mesh {
    const p = new Parts();
    p.box(9.4, 0.36, 6.4, "#5d4037", { p: [0, -0.18, 0] });
    // Warm wooden floorboards.
    for (let i = 0; i < 12; i++) p.box(0.74, 0.02, 6.0, i % 2 ? "#c99a6e" : "#d4a676", { p: [-4.07 + i * 0.74, 0.01, 0] });
    // Back wall: cream above a wooden wainscot.
    p.box(9.2, 3.5, 0.2, "#fff1d6", { p: [0, 1.75, -3.1] });
    p.box(9.2, 0.9, 0.04, "#b5835a", { p: [0, 0.45, -2.99] });
    p.box(9.2, 0.06, 0.07, "#8a5a36", { p: [0, 0.92, -2.97] });
    p.box(9.2, 0.14, 0.12, "#e8453c", { p: [0, 3.43, -2.97] });
    // Left wall.
    p.box(0.2, 3.5, 6.2, "#fbe9cb", { p: [-4.6, 1.75, 0] });
    p.box(0.05, 0.9, 6.0, "#b5835a", { p: [-4.48, 0.45, 0] });
    // Right wall, door gap from z 1.0 to 2.4.
    addIndoorDoorWall(p, "#fbe9cb", { color: "#b5835a", x: 4.48, depth: 0.05, height: 0.9 });
    // A round rug in the middle (under the top table) and a mat at the door.
    // 2026-12-02: one yellow rug (top at y 0.03, 1 cm above the floorboards' 0.02) with a flat red band 7 mm above it. The old
    // three stacked cylinders had tops 2.5 mm apart and the table base's top on the same plane as
    // the upper one (both y 0.04), which flickered as the camera moved.
    p.cyl(1.35, 1.35, 0.02, "#f6c453", { p: [TABLE_TOP.x, 0.02, TABLE_TOP.z] }, 28);
    p.add(new THREE.RingGeometry(0.95, 1.15, 28, 1), "#e8453c", { p: [TABLE_TOP.x, 0.037, TABLE_TOP.z], r: [-Math.PI / 2, 0, 0] });
    p.rbox(1.0, 0.02, 1.3, 0.1, "#8d6e63", { p: [3.75, 0.03, 1.7] }, 2);
    const mesh = p.mesh(worldMat);
    this.solid(mesh);
    return mesh;
  }

  /** The old wooden counter with a cash box, a jar of sweets and a little wooden train. */
  private buildCounter() {
    const p = new Parts();
    p.box(2.15, 0.95, 0.66, "#a0643c", { p: [-3.37, 0.475, -0.7] });
    p.box(2.27, 0.06, 0.78, "#c88a56", { p: [-3.37, 0.98, -0.7] });
    for (let i = 0; i < 4; i++) p.box(0.04, 0.8, 0.02, "#8a5a36", { p: [-4.2 + i * 0.55, 0.47, -0.36] });
    // Cash box.
    p.rbox(0.4, 0.2, 0.3, 0.03, "#455a64", { p: [-3.9, 1.11, -0.82] }, 2).box(0.3, 0.02, 0.2, "#90a4ae", { p: [-3.9, 1.22, -0.82] });
    // A jar of sweets.
    p.cyl(0.13, 0.13, 0.3, "#d6eef8", { p: [-3.25, 1.16, -0.62] }, 12);
    for (let i = 0; i < 6; i++) p.sphere(0.04, ["#ef5350", "#ffd54f", "#66bb6a", "#42a5f5", "#ab47bc", "#ff7043"][i], { p: [-3.3 + (i % 3) * 0.05, 1.06 + Math.floor(i / 3) * 0.07, -0.62 + (i % 2) * 0.04] }, 6, 4);
    p.cyl(0.14, 0.14, 0.04, "#e8453c", { p: [-3.25, 1.33, -0.62] }, 12);
    // A wooden train.
    const tx = -2.75;
    p.box(0.24, 0.13, 0.12, "#43a047", { p: [tx, 1.08, -0.62] }).box(0.1, 0.12, 0.12, "#43a047", { p: [tx - 0.08, 1.2, -0.62] });
    p.cyl(0.03, 0.03, 0.08, "#37474f", { p: [tx + 0.07, 1.2, -0.62] }, 8);
    p.box(0.2, 0.1, 0.12, "#fdd835", { p: [tx + 0.24, 1.07, -0.62] });
    for (const x of [-0.08, 0.08, 0.2, 0.3]) for (const sz of [-1, 1]) p.cyl(0.035, 0.035, 0.02, "#263238", { p: [tx + x, 1.02, -0.62 + sz * 0.065], r: [Math.PI / 2, 0, 0] }, 10);
    this.solid(p.mesh(worldMat));
  }

  /** The workbench: a wooden bench with a vice, paint pots, brushes, pieces of wood and a lamp. */
  private buildWorkbench() {
    const p = new Parts();
    const cx = -3.55, cz = 1.57;
    p.box(1.8, 0.06, 0.75, "#c88a56", { p: [cx, 0.95, cz] });
    for (const x of [-0.82, 0.82]) for (const z of [-0.3, 0.3]) p.box(0.08, 0.92, 0.08, "#8a5a36", { p: [cx + x, 0.46, cz + z] });
    p.box(1.7, 0.04, 0.65, "#a0643c", { p: [cx, 0.3, cz] });
    // Vice.
    p.box(0.16, 0.14, 0.2, "#607d8b", { p: [cx + 0.7, 1.05, cz + 0.2] }).cyl(0.015, 0.015, 0.24, "#90a4ae", { p: [cx + 0.7, 1.05, cz + 0.36], r: [Math.PI / 2, 0, 0] }, 6);
    // Paint pots and a brush jar.
    ["#e53935", "#fdd835", "#1e88e5", "#43a047"].forEach((c, i) => {
      p.cyl(0.07, 0.07, 0.1, "#eceff1", { p: [cx - 0.7 + i * 0.17, 1.03, cz - 0.22] }, 10);
      p.cyl(0.062, 0.062, 0.012, c, { p: [cx - 0.7 + i * 0.17, 1.085, cz - 0.22] }, 10);
    });
    p.cyl(0.06, 0.06, 0.14, "#8d6e63", { p: [cx - 0.05, 1.05, cz - 0.25] }, 8);
    for (const dx of [-0.02, 0.02]) p.cyl(0.008, 0.008, 0.26, "#ffca28", { p: [cx - 0.05 + dx, 1.17, cz - 0.25], r: [0, 0, dx * 6] }, 5);
    // Wood pieces and a half-made top.
    p.box(0.4, 0.05, 0.1, "#e0b47c", { p: [cx + 0.25, 1.005, cz + 0.12], r: [0, 0.4, 0] }).box(0.3, 0.05, 0.08, "#d9a86c", { p: [cx + 0.2, 1.055, cz + 0.1], r: [0, -0.2, 0] });
    p.cone(0.09, 0.12, "#e0b47c", { p: [cx - 0.4, 1.04, cz + 0.15], r: [Math.PI, 0, 0] }, 10);
    // A bench lamp on an arm.
    p.cyl(0.08, 0.1, 0.03, "#37474f", { p: [cx - 0.75, 0.995, cz + 0.22] }, 10).box(0.03, 0.5, 0.03, "#37474f", { p: [cx - 0.75, 1.24, cz + 0.22], r: [0, 0, -0.3] });
    p.cone(0.12, 0.14, "#e8453c", { p: [cx - 0.62, 1.48, cz + 0.22], r: [Math.PI - 0.5, 0, 0] }, 10);
    this.solid(p.mesh(worldMat));
  }

  /** Display furniture (empty): the kite rack, kendama shelf, top table, car table and plush steps. */
  private buildFurniture() {
    const p = new Parts();
    // Kite rack: a wooden frame on the back wall with four pegs.
    p.box(2.5, 0.08, 0.08, "#8a5a36", { p: [-0.9, 2.98, -2.95] }).box(2.5, 0.08, 0.08, "#8a5a36", { p: [-0.9, 1.25, -2.95] });
    for (const x of [-2.12, 0.32]) p.box(0.08, 1.8, 0.08, "#8a5a36", { p: [x, 2.12, -2.95] });
    // Kendama shelf: two shelves on brackets.
    for (const y of [1.0, 1.75]) {
      p.box(1.85, 0.06, 0.42, "#c88a56", { p: [1.8, y, -2.73] });
      for (const x of [1.0, 2.6]) p.box(0.05, 0.2, 0.3, "#8a5a36", { p: [x, y - 0.12, -2.78] });
    }
    p.box(1.85, 0.94, 0.04, "#b5835a", { p: [1.8, 0.47, -2.55] });
    // Spinning-top table: a low round table with a raised rim (tops stay on it).
    const t = TABLE_TOP;
    p.cyl(TABLE_R, TABLE_R, 0.06, "#c88a56", { p: [t.x, t.y - 0.03, t.z] }, 28);
    p.torus(TABLE_R - 0.02, 0.025, "#8a5a36", { p: [t.x, t.y + 0.01, t.z], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 6, 32);
    // The base stands on the rug (its top well above the band's, its bottom inside the rug, so no shared faces).
    p.cyl(0.08, 0.12, t.y - 0.06, "#8a5a36", { p: [t.x, (t.y - 0.06) / 2, t.z] }, 10).cyl(0.36, 0.36, 0.04, "#8a5a36", { p: [t.x, 0.041, t.z] }, 18);
    // Car table: a low table with a painted road and a ramp.
    p.box(1.7, 0.06, 0.7, "#c88a56", { p: [2.15, 0.62, 0.9] });
    for (const x of [1.4, 2.9]) for (const z of [0.62, 1.18]) p.box(0.06, 0.6, 0.06, "#8a5a36", { p: [x, 0.3, z] });
    p.box(1.6, 0.012, 0.42, "#616161", { p: [2.15, 0.656, 0.92] });
    for (let i = 0; i < 6; i++) p.box(0.14, 0.013, 0.03, "#ffffff", { p: [1.5 + i * 0.27, 0.663, 0.92] });
    this.solid(p.mesh(worldMat));
    // One carpeted stepped shell: each tread, riser and side strip appears exactly once. There
    // are no internal box faces extending through the adjacent tier's top or sides.
    const steps = new Parts();
    const x = 3.75, width = 1.4, bottom = 0; // bottom is inside the floorboards, away from their top.
    for (const [i, tier] of PLUSH_TIERS.entries()) {
      const depth = tier.front - tier.back, z = (tier.front + tier.back) / 2;
      const previousTop = i ? PLUSH_TIERS[i - 1].top : bottom;
      steps.plane(width, depth, tier.colour, { p: [x, tier.top, z], r: [-Math.PI / 2, 0, 0] });
      steps.plane(width, tier.top - previousTop, tier.colour, { p: [x, (tier.top + previousTop) / 2, tier.front] });
      for (const side of [-1, 1]) {
        steps.plane(depth, tier.top - bottom, tier.colour, { p: [x + side * width / 2, (tier.top + bottom) / 2, z], r: [0, side * Math.PI / 2, 0] });
      }
    }
    const back = PLUSH_TIERS[2];
    steps.plane(width, back.top - bottom, back.colour, { p: [x, (back.top + bottom) / 2, back.back], r: [0, Math.PI, 0] });
    const stand = steps.mesh(worldMat);
    stand.name = "toy-plush-stand";
    this.solid(stand);
  }

  private buildDoor(): THREE.Group {
    const frame = new Parts();
    addIndoorDoorFrame(frame, "#8a5a36");
    this.solid(frame.mesh(worldMat));
    const door = new THREE.Group();
    door.position.set(4.6, 0, 2.4);
    const d = new Parts();
    d.box(0.07, 2.4, 1.38, "#a0643c", { p: [0, 1.2, -0.7] });
    d.box(0.08, 1.5, 1.0, "#d6f0ff", { p: [0, 1.35, -0.7] });
    d.box(0.09, 0.05, 0.3, "#5d4037", { p: [-0.06, 1.1, -1.15] });
    door.add(d.mesh(worldMat));
    // A shop bell over the door.
    const bell = new Parts();
    bell.cone(0.07, 0.1, "#ffca28", { p: [4.42, 2.5, 1.7] }, 10);
    this.scene.add(bell.mesh(worldMat), door);
    return door;
  }

  private buildDecor() {
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(2.0, 0.42),
      worldBasicMaterial({ map: signTexture("Tomo's Toys", { bg: "#e8453c", fg: "#ffffff", w: 560, h: 118, border: "#ffd54f" }), transparent: true })
    );
    sign.position.set(-3.35, 2.55, -2.98);
    this.scene.add(sign);
    // Little labels over each display.
    const labels: [ToyKind, number, number, number, number][] = [["kite", -0.9, 3.2, -2.96, 0], ["kendama", 1.8, 2.62, -2.96, 0], ["plush", 3.75, 1.55, -2.96, 0]];
    for (const [kind, x, y, z, ry] of labels) {
      const [text, bg] = KIND_SIGNS[kind];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.2), worldBasicMaterial({ map: signTexture(text, { bg, fg: "#ffffff", w: 344, h: 80 }), transparent: true }));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      this.scene.add(m);
    }
    // Wall lamps.
    const lamps = new Parts();
    const bulbs = new Parts();
    for (const x of [-2.6, 0.7, 2.9]) {
      lamps.box(0.06, 0.2, 0.06, "#8a5a36", { p: [x, 3.0, -2.96] });
      lamps.cone(0.16, 0.18, "#ffe0b2", { p: [x, 3.17, -2.82], r: [Math.PI, 0, 0] }, 12);
      bulbs.sphere(0.07, "#fff3c4", { p: [x, 3.07, -2.82] }, 10, 8);
    }
    this.scene.add(lamps.mesh(worldMat), bulbs.mesh(lampMat));
    // Bunting along the back wall, and two pinwheels on the counter's end (they turn when the shop is alive).
    const bunting = new THREE.Group();
    const f = new Parts();
    for (let i = 0; i < 14; i++) f.cone(0.09, 0.18, ["#e53935", "#ffd54f", "#43a047", "#1e88e5"][i % 4], { p: [-4.1 + i * 0.6, 3.3, -2.9], r: [Math.PI, 0, 0] }, 3);
    bunting.add(f.mesh(worldMat));
    this.scene.add(bunting);
    const pinwheels = new THREE.Group();
    for (const [x, z] of [[-2.4, -0.45], [-2.45, -0.95]] as const) {
      const stick = new Parts();
      stick.cyl(0.012, 0.012, 0.5, "#8a5a36", { p: [x, 1.25, z] }, 5);
      this.scene.add(stick.mesh(worldMat));
      // Four thin wedge sails, each inside its own quarter turn (no two blades share any area, so
      // nothing is coplanar), with a round hub in front (2026-12-02: the old crossing boxes flickered).
      const w = new Parts();
      const sail = new THREE.Shape();
      sail.moveTo(0.012, 0.004);
      sail.lineTo(0.15, 0.012);
      sail.quadraticCurveTo(0.13, 0.09, 0.075, 0.12);
      sail.closePath();
      for (let i = 0; i < 4; i++) {
        w.extrude(sail, 0.006, ["#e53935", "#1e88e5", "#fdd835", "#43a047"][i], { p: [0, 0, -0.003], r: [0, 0, (i * Math.PI) / 2] });
      }
      w.sphere(0.022, "#fafafa", { p: [0, 0, 0.012] }, 10, 6);
      const wheel = w.mesh(worldMat);
      wheel.position.set(x, 1.5, z + 0.02);
      pinwheels.add(wheel);
    }
    this.scene.add(pinwheels);
    return { sign, bunting, pinwheels };
  }

  // ------------------------------------------------------------------ displays
  private buildDisplays(): Record<ToyKind, ToyDisplay> {
    const wall = -2.88;
    const t = TABLE_TOP;
    const make = (kind: ToyKind, places: ToyPlace[], stand: { x: number; z: number }, face: THREE.Vector3, view: View, hot: [THREE.Vector3, THREE.Vector3], marker: THREE.Vector3): ToyDisplay => {
      const size = hot[1].clone().sub(hot[0]);
      const hotspot = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
      hotspot.position.copy(hot[0]).add(size.multiplyScalar(0.5));
      hotspot.userData.slot = kind;
      this.scene.add(hotspot);
      const meshes = places.map((pl) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.04, side: THREE.DoubleSide }));
        m.name = `toy-${kind}-picture`;
        m.position.copy(pl.p);
        m.rotation.y = pl.ry;
        m.visible = false;
        this.scene.add(m);
        return m;
      });
      const feet = places.map((pl) => {
        const f = new Parts();
        f.box(0.16, 0.035, 0.1, "#8a5a36", { p: [0, 0.0175, 0] });
        const m = f.mesh(worldMat);
        // Plush picture bottoms meet their foot tops; foot bottoms sit exactly on the tread.
        m.position.set(pl.p.x, pl.p.y - pl.h / 2 - (kind === "plush" ? PLUSH_FOOT_HEIGHT : 0.01), pl.p.z);
        m.rotation.y = pl.ry;
        m.visible = false;
        this.scene.add(m);
        return m;
      });
      return { kind, places, meshes, feet, models: places.map(() => null), spot: { id: kind, hotspot, marker, stand, view, face } };
    };
    const hang = (x: number, y: number, h: number): ToyPlace => ({ p: v(x, y, wall + 0.02), h, ry: 0, foot: false });
    const standOn = (x: number, top: number, z: number, h: number, ry = 0): ToyPlace => ({ p: v(x, top + h / 2 + 0.035, z), h, ry, foot: true });
    const plushOn = (x: number, tier: number, h: number) => standOn(x, PLUSH_TIERS[tier].top, PLUSH_TIERS[tier].z, h);
    return {
      kite: make("kite", [hang(-0.9, 2.15, 1.25), hang(-1.75, 2.4, 0.8), hang(-0.05, 2.4, 0.8), hang(-1.35, 1.7, 0.6)],
        { x: -0.9, z: -2.0 }, v(-0.9, 2.0, -2.9), VIEWS.kite, [v(-2.15, 1.2, -3.0), v(0.35, 3.05, -2.6)], v(-0.9, 3.4, -2.7)),
      kendama: make("kendama", [standOn(1.4, 1.75, -2.72, 0.72), standOn(2.2, 1.75, -2.72, 0.62), standOn(1.35, 1.0, -2.72, 0.62), standOn(2.25, 1.0, -2.72, 0.62)],
        { x: 1.8, z: -2.05 }, v(1.8, 1.3, -2.8), VIEWS.kendama, [v(0.9, 0.9, -2.95), v(2.7, 2.4, -2.45)], v(1.8, 2.7, -2.6)),
      top: make("top", [standOn(t.x, t.y, t.z + 0.1, 0.55), standOn(t.x - 0.36, t.y, t.z - 0.2, 0.38), standOn(t.x + 0.36, t.y, t.z - 0.2, 0.38), standOn(t.x, t.y, t.z - 0.42, 0.36)],
        { x: t.x, z: 0.55 }, t.clone(), VIEWS.top, [v(t.x - TABLE_R, 0, t.z - TABLE_R), v(t.x + TABLE_R, 1.15, t.z + TABLE_R)], v(t.x, 1.45, t.z)),
      car: make("car", [standOn(2.15, 0.66, 1.0, 0.3), standOn(1.72, 0.66, 0.68, 0.22), standOn(2.6, 0.66, 0.68, 0.22), standOn(1.6, 0.66, 1.08, 0.2)],
        { x: 2.15, z: 1.8 }, v(2.15, 0.7, 0.9), VIEWS.car, [v(1.3, 0.3, 0.55), v(3.0, 1.15, 1.25)], v(2.15, 1.5, 0.9)),
      plush: make("plush", [plushOn(3.75, 2, 0.62), plushOn(3.45, 1, 0.48), plushOn(4.05, 1, 0.48), plushOn(3.75, 0, 0.44)],
        { x: 2.55, z: -1.35 }, v(3.75, 0.8, -2.4), VIEWS.plush, [v(3.0, 0, -2.95), v(4.45, 1.6, -1.85)], v(3.75, 1.95, -2.4))
    };
  }

  /**
   * What a display shows: `pictures[0]` is the main toy (the customer's order or the chosen design),
   * the rest the child's other designs. Empty: one faded outline (the erased shop). Textures are made
   * here once per call, from canvases the caller built with toys/toyArt.ts.
   */
  setToys(kind: ToyKind, pictures: HTMLCanvasElement[], models: ToyModel[] = []) {
    const d = this.displays[kind];
    const ghost = !pictures.length;
    const list = ghost ? [ghostPicture(kind)] : pictures.slice(0, d.places.length);
    d.meshes.forEach((m, i) => {
      const mat = m.material as THREE.MeshLambertMaterial;
      if (mat.map && mat.map !== this.ghosts[kind]) mat.map.dispose();
      const old = d.models[i];
      if (old) {
        old.root.removeFromParent();
        old.dispose();
      }
      const c = list[i];
      const model = !ghost && c ? models[i] ?? null : null;
      d.models[i] = model;
      // The picture keeps its texture (the toy's cut-out for the play stage) but the solid is what shows.
      mat.visible = !model;
      if (model) {
        const pl = d.places[i];
        model.root.position.copy(pl.p);
        model.root.rotation.y = pl.ry + (MODEL_YAW[kind] ?? 0);
        model.root.scale.setScalar(pl.h / c!.height);
        this.scene.add(model.root);
      }
      m.visible = !!c;
      d.feet[i].visible = !!c && !ghost && d.places[i].foot;
      if (!c) {
        mat.map = null;
        return;
      }
      mat.map = ghost ? (this.ghosts[kind] ??= canvasTexture(c)) : canvasTexture(c);
      mat.opacity = ghost ? 0.7 : 1;
      mat.needsUpdate = true;
      const h = d.places[i].h;
      m.scale.set(h * (c.width / c.height), h, 1);
    });
    // Designs beyond the display's places are not shown: their solids are never used.
    for (const extra of models.slice(d.places.length)) extra.dispose();
  }

  /** The cut-out of a display's toy (for the play stage's take-off and landing effects). */
  toyMesh(kind: ToyKind, index = 0): THREE.Mesh {
    return this.displays[kind].meshes[index];
  }

  /** A soft ring on the floor in front of the display the child picked (null: none). */
  setHighlight(kind: ToyKind | null) {
    this.highlight.visible = !!kind;
    if (!kind) return;
    const s = this.displays[kind].spot.stand;
    this.highlight.position.set(s.x, 0.04, s.z - 0.35);
  }

  get pickables(): THREE.Object3D[] {
    return Object.values(this.displays).map((d) => d.spot.hotspot);
  }

  /** 0..1 restoration: lamps, the sign, bunting and turning pinwheels follow it. */
  setLevel(level: number) {
    this.level = level;
    lampMat.emissiveIntensity = Math.max(0, (level - 0.2) * 1.2);
    (this.sign.material as THREE.MeshBasicMaterial).color.set(level >= 1 ? "#ffffff" : mix("#bbbbbb", "#ffffff", level));
    this.bunting.visible = level > 0.3;
  }

  update(t: number) {
    if (this.level > 0.3) this.bunting.rotation.x = Math.sin(t * 1.3) * 0.015;
    if (this.level > 0.5) for (const [i, w] of this.pinwheels.children.entries()) w.rotation.z = t * (2.2 + i * 0.7);
    if (this.highlight.visible) (this.highlight.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 4) * 0.25;
  }

  setDoor(open: number) {
    this.doorLeaf.rotation.y = -open * 1.5;
  }
}
