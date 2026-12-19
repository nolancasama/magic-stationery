/**
 * Level 5: Coach Kato's school gym on sports-festival day, the same diorama
 * shape as the other rooms: a wooden court with lines, two backboards on wall
 * brackets (their hoops are a display), a ball cart, a ball rack, a badminton
 * racket board under the festival sign and a bat bucket, a vaulting box at the
 * left wall, and the door in the right wall (z 1.0-2.4). Soccer and baseball are
 * played outside in front of the school (2026-11-29: no soccer goal in here).
 * Erased: empty displays with faint outlines.
 */
import * as THREE from "three";
import { HOOP_BOARD_BEHIND_ROOT } from "../../objects/gym.ts";
import { WORD_KINDS } from "../../objects/registry.ts";
import type { WordId } from "../../recognition/vocab.ts";
import { ghostMaterial, lampMat, worldBasicMaterial, worldMat } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts, mix } from "../parts.ts";
import { signTexture } from "../signs.ts";
import { addIndoorDoorFrame, addIndoorDoorWall, type Anchor, type RoomArea, type Slot, type View } from "./room.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const e = (x = 0, y = 0, z = 0) => new THREE.Euler(x, y, z);

export const ROOM: Rect = { minX: -4.45, maxX: 4.45, minZ: -2.95, maxZ: 2.95 };
export const DOOR = { x: 4.25, z: 1.7, outsideX: 5.6 };
export const KATO_SPOT = { x: -1.8, z: -1.5 };
export const FESTIVAL_COACH = { x: 0, z: -1.6 };
export const FESTIVAL_AISLE = { x: 2.65, z: -0.35 };
// Each row fills from farthest to nearest along the aisle from the right.
export const FESTIVAL_STUDENTS = [
  { id: "player", x: -1.65, z: FESTIVAL_AISLE.z },
  { id: "ken", x: -0.55, z: FESTIVAL_AISLE.z },
  { id: "yui", x: 0.55, z: FESTIVAL_AISLE.z },
  { id: "taro", x: 1.65, z: FESTIVAL_AISLE.z }
] as const;
export const FESTIVAL_GUESTS = [
  { id: "penny", x: -1.72, z: 1.5 },
  { id: "mori", x: -0.57, z: 1.5 },
  { id: "oka", x: 0.57, z: 1.5 },
  { id: "green", x: 1.72, z: 1.5 }
] as const;
/** The backboards' rear face (they hang off the wall on brackets) and their painted front face. */
const BACKBOARD_BACK_Z = -2.645;
const BACKBOARD_FRONT_Z = BACKBOARD_BACK_Z + 0.05;
/**
 * The hoops' rings (balls drop through them). 2026-12-19: the ring centre stands
 * HOOP_BOARD_BEHIND_ROOT in front of the board, so whole rims (up to 0.25 m radius) and nets
 * clear it and only the hoop's bracket meets it (it was 4.5 cm out, so rims cut the board).
 */
export const RINGS = [v(-2.4, 2.6, BACKBOARD_FRONT_Z + HOOP_BOARD_BEHIND_ROOT), v(2.4, 2.6, BACKBOARD_FRONT_Z + HOOP_BOARD_BEHIND_ROOT)];
/** The badminton racket board, centred under the SPORTS FESTIVAL banner (x 0). */
export const RACKET_BOARD = { x: 0, y: 1.45, w: 1.3, h: 0.95 };
const RACKET_WALL_Z = -2.995;
const RACKET_HANGERS = { offsets: [-0.38, 0, 0.38], y: RACKET_BOARD.y + 0.3, z: RACKET_WALL_Z + 0.18 };
/** The bat bucket, centred between the racket board and the ball rack (x 3.0-4.35). */
export const BAT_BUCKET = { x: 1.82, z: -2.62 };
/** The vaulting box against the left wall (where an indoor soccer goal used to be). */
export const VAULT = { x: -3.95, z: 0.55 };

export type GymSlotId = "soccerBalls" | "basketballs" | "hoops" | "rackets" | "bats";

export const OBSTACLES: Rect[] = [
  { minX: -3.45, maxX: -2.35, minZ: 1.95, maxZ: 2.65 }, // ball cart
  { minX: 2.95, maxX: 4.45, minZ: -2.95, maxZ: -2.35 }, // ball rack
  { minX: BAT_BUCKET.x - 0.32, maxX: BAT_BUCKET.x + 0.32, minZ: -2.95, maxZ: -2.3 }, // bat bucket
  { minX: 1.4, maxX: 3.3, minZ: 2.45, maxZ: 2.95 }, // bench
  { minX: -4.45, maxX: VAULT.x + 0.34, minZ: VAULT.z - 0.95, maxZ: VAULT.z + 0.5 } // vaulting box and mats
];

export const VIEWS: RoomArea["views"] = {
  overview: { pos: v(0.25, 6.7, 9.7), look: v(0.15, 1.2, -0.95) },
  door: { pos: v(1.6, 2.6, 2.9), look: v(4.5, 0.65, 1.65) },
  cart: { pos: v(-2.15, 3.15, 4.0), look: v(-2.9, 0.5, 2.3) },
  hoops: { pos: v(0.0, 2.3, 3.4), look: v(0.0, 2.3, -2.6) },
  rack: { pos: v(2.5, 2.1, 0.8), look: v(3.6, 0.8, -2.6) },
  wall: { pos: v(0.0, 2.1, 0.9), look: v(0.0, 1.3, -2.7) },
  bats: { pos: v(1.7, 1.9, 0.6), look: v(1.82, 0.6, -2.6) },
  court: { pos: v(0.2, 3.1, 4.8), look: v(0.0, 0.8, -0.2) },
  assembly: { pos: v(0.15, 4.8, 7.5), look: v(0, 0.85, 0) }
};

export class GymArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = ROOM;
  readonly door = DOOR;
  readonly views = VIEWS;
  readonly hostSpot = { x: KATO_SPOT.x, z: KATO_SPOT.z, facing: 0.3 };
  readonly ambientSpots: [number, number, string | null][] = [
    [-2.9, 1.5, "soccerBalls"],
    [3.4, -1.8, "basketballs"],
    [-2.4, -1.4, "hoops"],
    [0.0, -1.8, "rackets"],
    [BAT_BUCKET.x, -1.75, "bats"],
    [0.5, 0.6, null],
    [2.2, 1.9, null]
  ];
  readonly nav: NavMap;
  readonly slots: Record<GymSlotId, Slot>;
  readonly spots = {};
  readonly floor: THREE.Mesh;
  readonly solids: THREE.Object3D[] = [];
  private doorLeaf: THREE.Group;
  private banner: THREE.Mesh;
  private bunting: THREE.Group;
  private level = 0;

  constructor() {
    this.scene.background = new THREE.Color("#2b2f45");
    this.scene.add(new THREE.HemisphereLight("#fffaf0", "#b39a7c", 1.9));
    const sun = new THREE.DirectionalLight("#ffffff", 1.9);
    sun.position.set(3, 9, 7);
    this.scene.add(sun);
    this.nav = new NavMap(ROOM, OBSTACLES, 0.28);
    this.floor = this.buildRoom();
    this.buildBackboards();
    this.buildEquipment();
    this.doorLeaf = this.buildDoor();
    const { banner, bunting } = this.buildDecor();
    this.banner = banner;
    this.bunting = bunting;
    this.slots = this.buildSlots();
  }

  private solid(m: THREE.Object3D) {
    this.scene.add(m);
    this.solids.push(m);
  }

  // ------------------------------------------------------------------ room
  private buildRoom(): THREE.Mesh {
    const p = new Parts();
    p.box(9.4, 0.34, 6.4, "#5d4a3d", { p: [0, -0.19, 0] });
    // Gym floor boards.
    for (let i = 0; i < 24; i++) p.box(0.37, 0.02, 6.0, i % 2 ? "#e4b97c" : "#ddb072", { p: [-4.32 + i * 0.375, -0.01, 0] });
    // Court lines: the boundary, the centre line and the centre circle.
    const line = "#fafafa";
    p.box(8.0, 0.022, 0.05, line, { p: [0, -0.008, -2.2] });
    p.box(8.0, 0.022, 0.05, line, { p: [0, -0.008, 2.2] });
    for (const x of [-4.0, 4.0]) p.box(0.05, 0.022, 4.4, line, { p: [x, -0.008, 0] });
    p.box(0.05, 0.022, 4.4, line, { p: [0, -0.008, 0] });
    p.torus(0.9, 0.025, line, { p: [0, -0.007, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 4, 40);
    p.torus(0.9, 0.02, "#ef6c00", { p: [-2.4, -0.007, -2.2], r: [Math.PI / 2, 0, 0] }, Math.PI, 4, 24);
    p.torus(0.9, 0.02, "#ef6c00", { p: [2.4, -0.007, -2.2], r: [Math.PI / 2, 0, 0] }, Math.PI, 4, 24);
    // Back wall: wood panels below, cream above.
    p.box(9.2, 3.5, 0.2, "#f3e5c8", { p: [0, 1.75, -3.1] });
    p.box(9.2, 1.1, 0.02, "#c9a27a", { p: [0, 0.55, -2.995] });
    p.box(9.2, 0.18, 0.06, "#8d6e63", { p: [0, 0.09, -2.98] });
    p.box(9.2, 0.14, 0.12, "#a1887f", { p: [0, 3.43, -2.97] });
    // Left wall with high windows.
    p.box(0.2, 3.5, 6.2, "#efe2c4", { p: [-4.6, 1.75, 0] });
    p.box(0.02, 1.1, 6.0, "#c9a27a", { p: [-4.49, 0.55, 0] });
    for (const z of [-1.9, -0.4, 1.1]) p.box(0.04, 0.7, 1.1, "#bfe6ff", { p: [-4.49, 2.75, z] });
    // Right wall, door gap from z 1.0 to 2.4.
    addIndoorDoorWall(p, "#efe2c4", { color: "#c9a27a", x: 4.49, depth: 0.02, height: 1.1 });
    const mesh = p.mesh(worldMat);
    this.scene.add(mesh);
    this.solids.push(mesh);
    return mesh;
  }

  /**
   * Two backboards held off the back wall by steel brackets (2026-11-29: a wall plate, two
   * arms and two diagonal braces each, instead of a board stuck to the wall); their rings and
   * nets are the "hoops" display.
   */
  private buildBackboards() {
    const p = new Parts();
    const steel = "#78909c";
    const red = "#e53935";
    const wallZ = -2.99;
    const backZ = BACKBOARD_BACK_Z;
    /** A square bar from a to b in the y-z plane at x (its length along local y). */
    const strut = (x: number, ay: number, az: number, by: number, bz: number) => {
      const len = Math.hypot(by - ay, bz - az);
      p.box(0.044, len, 0.05, steel, { p: [x, (ay + by) / 2, (az + bz) / 2], r: [Math.atan2(bz - az, by - ay), 0, 0] });
    };
    const outline = (x: number, y: number, z: number, w: number, h: number, edge: number) => {
      for (const sy of [-1, 1]) p.plane(w, edge, red, { p: [x, y + sy * (h - edge) / 2, z] });
      for (const sx of [-1, 1]) p.plane(edge, h - 2 * edge, red, { p: [x + sx * (w - edge) / 2, y, z] });
    };
    for (const ring of RINGS) {
      // Wall plate with its bolts, two arms to the board, two braces from below.
      p.box(0.9, 1.2, 0.034, "#90a4ae", { p: [ring.x, 2.55, wallZ + 0.003] });
      for (const sx of [-1, 1]) for (const y of [2.05, 3.05]) p.cyl(0.02, 0.02, 0.02, "#546e7a", { p: [ring.x + sx * 0.38, y, wallZ + 0.03], r: [Math.PI / 2, 0, 0] }, 6);
      for (const sx of [-1, 1]) {
        const x = ring.x + sx * 0.34;
        for (const y of [2.7, 3.2]) p.box(0.05, 0.05, backZ - wallZ + 0.01, steel, { p: [x, y, (wallZ + backZ) / 2] });
        strut(x, 2.0, wallZ + 0.02, 2.62, backZ);
      }
      // A cross bar behind the board ties the two arms together.
      p.box(0.72, 0.042, 0.05, steel, { p: [ring.x, 2.7, backZ - 0.03] });
      p.box(1.2, 0.8, 0.05, "#fafafa", { p: [ring.x, 2.95, backZ + 0.025] });
      // Red edge and target square sit 4 mm in front of the board.
      const marksZ = backZ + 0.054;
      outline(ring.x, 2.95, marksZ, 1.2, 0.8, 0.04);
      outline(ring.x, 2.81, marksZ, 0.43, 0.29, 0.03);
    }
    this.solid(p.mesh(worldMat));
  }

  /** The cart, rack, racket wall and bat bucket (their contents are slots); a bench. */
  private buildEquipment() {
    const p = new Parts();
    // Ball cart: a wire basket on wheels.
    p.box(1.0, 0.04, 0.6, "#90a4ae", { p: [-2.9, 0.3, 2.3] });
    for (const sx of [-1, 1]) p.box(0.03, 0.5, 0.6, "#b0bec5", { p: [-2.9 + sx * 0.5, 0.55, 2.3] });
    for (const sz of [-1, 1]) p.box(1.0, 0.5, 0.02, "#b0bec5", { p: [-2.9, 0.55, 2.3 + sz * 0.3] });
    // Wire bars on the long walls only: no dividers inside, the balls share one basket.
    for (let i = 1; i < 6; i++) for (const sz of [-1, 1]) p.box(0.012, 0.5, 0.012, "#cfd8dc", { p: [-3.4 + i * 0.167, 0.55, 2.3 + sz * 0.31] });
    for (const [x, z] of [[-3.3, 2.05], [-2.5, 2.05], [-3.3, 2.55], [-2.5, 2.55]]) p.cyl(0.07, 0.07, 0.05, "#424242", { p: [x, 0.08, z], r: [Math.PI / 2, 0, 0] }, 10);
    for (const [x, z] of [[-3.3, 2.05], [-2.5, 2.05], [-3.3, 2.55], [-2.5, 2.55]]) p.box(0.03, 0.25, 0.03, "#90a4ae", { p: [x, 0.2, z] });
    // Ball rack: two shelves against the back wall.
    for (const x of [3.0, 4.35]) p.box(0.06, 1.3, 0.55, "#78909c", { p: [x, 0.65, -2.65] });
    for (const y of [0.42, 0.92]) p.box(1.4, 0.04, 0.55, "#90a4ae", { p: [3.67, y, -2.65] });
    // Badminton racket board: a framed panel standing off the wall on two cleats, with a
    // peg rail and a header plank (2026-11-29: was a flat tennis "racket wall" off to the left).
    const b = RACKET_BOARD;
    const wallZ = RACKET_WALL_Z;
    p.box(b.w * 0.8, 0.08, 0.05, "#6d4c41", { p: [b.x, b.y + b.h * 0.3, wallZ + 0.025] });
    p.box(b.w * 0.8, 0.08, 0.05, "#6d4c41", { p: [b.x, b.y - b.h * 0.3, wallZ + 0.025] });
    p.box(b.w, b.h, 0.04, "#bcaaa4", { p: [b.x, b.y, wallZ + 0.07] });
    for (const sy of [-1, 1]) p.box(b.w + 0.08, 0.06, 0.1, "#8d6e63", { p: [b.x, b.y + sy * (b.h / 2 + 0.01), wallZ + 0.09] });
    for (const sx of [-1, 1]) p.box(0.06, b.h - 0.04, 0.1, "#8d6e63", { p: [b.x + sx * (b.w / 2 + 0.01), b.y, wallZ + 0.09] });
    const hangers = RACKET_HANGERS;
    p.box(b.w - 0.1, 0.04, 0.06, "#6d4c41", { p: [b.x, hangers.y, wallZ + 0.11] });
    for (const offset of hangers.offsets) {
      const x = b.x + offset;
      p.box(0.036, 0.028, 0.086, "#78909c", { p: [x, hangers.y + 0.012, hangers.z - 0.003] });
      p.rbox(0.31, 0.06, 0.02, 0.009, "#455a64", { p: [x, hangers.y - 0.015, hangers.z + 0.026] }, 1);
    }
    // Header plank for the name (the label sits on it).
    p.box(0.86, 0.18, 0.05, "#8d6e63", { p: [b.x, b.y + b.h / 2 + 0.15, wallZ + 0.09] });
    // Bat bucket, between the board and the ball rack.
    p.cyl(0.26, 0.22, 0.45, "#1e88e5", { p: [BAT_BUCKET.x, 0.225, BAT_BUCKET.z] }, 16);
    p.cyl(0.27, 0.27, 0.04, "#1565c0", { p: [BAT_BUCKET.x, 0.45, BAT_BUCKET.z] }, 16);
    // A long bench at the front.
    p.box(1.9, 0.06, 0.35, "#a1887f", { p: [2.35, 0.42, 2.7] });
    for (const x of [1.5, 3.2]) p.box(0.06, 0.4, 0.3, "#8d6e63", { p: [x, 0.2, 2.7] });
    // Vaulting box (tobibako): wooden tiers narrowing upwards, a padded top; folded mats beside it.
    const vx = VAULT.x;
    const vz = VAULT.z;
    for (let i = 0; i < 5; i++) {
      p.box(0.6 - i * 0.025, 0.12, 0.95 - i * 0.045, i % 2 ? "#d7a86e" : "#c99a60", { p: [vx, 0.065 + i * 0.125, vz] });
    }
    p.box(0.5, 0.08, 0.76, "#fafafa", { p: [vx, 0.66, vz] });
    p.box(0.52, 0.02, 0.78, "#e53935", { p: [vx, 0.61, vz] });
    for (let i = 0; i < 3; i++) p.box(0.55, 0.09, 0.44, i % 2 ? "#1976d2" : "#1e88e5", { p: [-4.1, 0.045 + i * 0.09, vz - 0.72] });
    this.solid(p.mesh(worldMat));
    const label = (text: string, color: string, w: number, h: number, at: THREE.Vector3) => {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), worldBasicMaterial({ map: signTexture(text, { bg: "#ffffff", fg: color, w: Math.round(128 * w / h), h: 128 }), transparent: true }));
      s.position.copy(at);
      this.scene.add(s);
    };
    label("BALLS", "#43a047", 0.6, 0.14, v(-2.9, 0.62, 2.62));
    label("BADMINTON", "#1e88e5", 0.8, 0.15, v(b.x, b.y + b.h / 2 + 0.15, wallZ + 0.118));
    // The BATS label wraps round the bucket's front (a band on the tapered side, not a flat card).
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2505, 0.2435, 0.13, 24, 1, true, -0.85, 1.7),
      worldBasicMaterial({ map: signTexture("BATS", { bg: "#ffffff", fg: "#1e88e5", w: 384, h: 118 }), transparent: true, side: THREE.FrontSide })
    );
    band.position.set(BAT_BUCKET.x, 0.255, BAT_BUCKET.z);
    this.scene.add(band);
  }

  private buildDoor(): THREE.Group {
    const frame = new Parts();
    addIndoorDoorFrame(frame, "#8d6e63");
    this.solid(frame.mesh(worldMat));
    const door = new THREE.Group();
    door.position.set(4.6, 0, 2.4);
    const d = new Parts();
    d.box(0.07, 2.4, 1.38, "#90a4ae", { p: [0, 1.2, -0.7] });
    d.box(0.08, 0.6, 0.5, "#d6f0ff", { p: [0, 1.7, -0.7] });
    d.box(0.09, 0.05, 0.5, "#546e7a", { p: [-0.06, 1.05, -1.1] });
    door.add(d.mesh(worldMat));
    this.scene.add(door);
    return door;
  }

  private buildDecor() {
    // Scoreboard.
    const p = new Parts();
    p.box(1.3, 0.55, 0.06, "#263238", { p: [0, 2.85, -2.95] });
    for (const x of [-0.35, 0.35]) p.box(0.36, 0.32, 0.01, "#ffb300", { p: [x, 2.82, -2.915] });
    p.box(0.06, 0.06, 0.01, "#ffb300", { p: [0, 2.88, -2.915] });
    p.box(0.06, 0.06, 0.01, "#ffb300", { p: [0, 2.76, -2.915] });
    // Wall lamps.
    const bulbs = new Parts();
    for (const x of [-1.2, 1.2]) {
      p.box(0.06, 0.2, 0.06, "#8d6e63", { p: [x, 2.85, -2.96] });
      p.cone(0.16, 0.18, "#ffe0b2", { p: [x, 3.02, -2.82], r: [Math.PI, 0, 0] }, 12);
      bulbs.sphere(0.07, "#fff3c4", { p: [x, 2.92, -2.82] }, 10, 8);
    }
    this.scene.add(p.mesh(worldMat), bulbs.mesh(lampMat));
    // The festival banner over the scoreboard.
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.34),
      worldBasicMaterial({ map: signTexture("SPORTS FESTIVAL", { bg: "#ff7043", fg: "#ffffff", w: 640, h: 96, border: "#ffffff" }), transparent: true })
    );
    banner.position.set(0, 3.28, -2.9);
    this.scene.add(banner);
    // Bunting along the left wall: it sways when the gym is alive.
    const bunting = new THREE.Group();
    const f = new Parts();
    for (let i = 0; i < 10; i++) f.cone(0.09, 0.18, ["#ef5350", "#ffca28", "#66bb6a", "#42a5f5"][i % 4], { p: [-4.4, 3.3, -2.6 + i * 0.55], r: [Math.PI, 0, 0] }, 3);
    bunting.add(f.mesh(worldMat));
    this.scene.add(bunting);
    return { banner, bunting };
  }

  // ------------------------------------------------------------------ slots
  private buildSlots(): Record<GymSlotId, Slot> {
    // Three balls rest on the basket floor, with two nestled above them.
    const balls: Anchor[] = [
      { p: v(-3.22, 0.325, 2.3), r: e(), s: 0.85 },
      { p: v(-2.9, 0.325, 2.32), r: e(0, 0.5, 0), s: 0.85 },
      { p: v(-2.58, 0.325, 2.28), r: e(0, -0.4, 0), s: 0.85 },
      { p: v(-3.06, 0.55, 2.36), r: e(0, 0.9, 0), s: 0.85 },
      { p: v(-2.74, 0.55, 2.32), r: e(0, -0.8, 0), s: 0.85 }
    ];
    const basketballs: Anchor[] = [
      { p: v(3.3, 0.44, -2.6), r: e() },
      { p: v(3.9, 0.44, -2.6), r: e(0, 0.6, 0) },
      { p: v(3.3, 0.94, -2.6), r: e(0, -0.5, 0) },
      { p: v(3.9, 0.94, -2.6), r: e(0, 0.3, 0) }
    ];
    // Ring and net below each backboard (the drawing's bottom is the bottom of the net).
    const hoops: Anchor[] = RINGS.map((r) => ({ p: v(r.x, r.y - 0.48, r.z), r: e() }));
    // The handle origin hangs behind the clip; its lip also catches the drawn-art bounds.
    const hangers = RACKET_HANGERS;
    const rackets: Anchor[] = hangers.offsets.map((x) => ({ p: v(RACKET_BOARD.x + x, hangers.y, hangers.z), r: e(0, 0, Math.PI) }));
    const bats: Anchor[] = [
      { p: v(BAT_BUCKET.x - 0.08, 0.3, BAT_BUCKET.z), r: e(0, 0, 0.12) },
      { p: v(BAT_BUCKET.x + 0.02, 0.3, BAT_BUCKET.z + 0.06), r: e(0, 0, -0.05) },
      { p: v(BAT_BUCKET.x + 0.1, 0.3, BAT_BUCKET.z - 0.04), r: e(0, 0, -0.16) }
    ];
    const make = (id: GymSlotId, word: WordId, anchors: Anchor[], marker: THREE.Vector3, stand: { x: number; z: number }, view: View, hot: [THREE.Vector3, THREE.Vector3]): Slot => {
      const ghosts = anchors.map((a, i) => {
        const g = WORD_KINDS[word].build(null, i);
        g.root.position.copy(a.p);
        g.root.rotation.copy(a.r);
        g.root.scale.setScalar(a.s ?? 1);
        g.root.traverse((c) => {
          if ((c as THREE.Mesh).isMesh) (c as THREE.Mesh).material = ghostMaterial;
        });
        this.scene.add(g.root);
        return g.root;
      });
      const size = hot[1].clone().sub(hot[0]);
      const hotspot = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
      hotspot.position.copy(hot[0]).add(size.multiplyScalar(0.5));
      hotspot.userData.slot = id;
      this.scene.add(hotspot);
      return { id, word, anchors, ghosts, items: [], hotspot, marker, stand, view };
    };
    return {
      soccerBalls: make("soccerBalls", "soccerBall", balls, v(-2.9, 1.35, 2.3), { x: -2.9, z: 1.55 }, VIEWS.cart, [v(-3.45, 0.2, 1.95), v(-2.35, 1.05, 2.65)]),
      basketballs: make("basketballs", "basketball", basketballs, v(3.6, 1.75, -2.6), { x: 3.5, z: -1.8 }, VIEWS.rack, [v(2.95, 0.3, -2.95), v(4.4, 1.4, -2.3)]),
      hoops: make("hoops", "hoop", hoops, v(-2.4, 1.85, -2.4), { x: -2.65, z: -1.35 }, VIEWS.hoops, [v(-3.05, 2.0, -2.95), v(-1.75, 3.4, -1.95)]),
      rackets: make("rackets", "racket", rackets, v(RACKET_BOARD.x, 2.4, -2.7), { x: RACKET_BOARD.x, z: -1.75 }, VIEWS.wall, [v(-0.7, 0.95, -2.95), v(0.7, 2.2, -2.55)]),
      bats: make("bats", "bat", bats, v(BAT_BUCKET.x, 1.45, -2.5), { x: BAT_BUCKET.x, z: -1.7 }, VIEWS.bats, [v(BAT_BUCKET.x - 0.33, 0.05, -2.95), v(BAT_BUCKET.x + 0.33, 1.15, -2.3)])
    };
  }

  get pickables(): THREE.Object3D[] {
    return Object.values(this.slots).map((s) => s.hotspot);
  }

  /** 0..1 restoration: lamps, the banner and the bunting follow it. */
  setLevel(level: number) {
    this.level = level;
    lampMat.emissiveIntensity = Math.max(0, (level - 0.2) * 1.2);
    (this.banner.material as THREE.MeshBasicMaterial).color.set(level >= 1 ? "#ffffff" : mix("#bbbbbb", "#ffffff", level));
    this.bunting.visible = level > 0.3;
  }

  update(t: number) {
    if (this.level > 0.3) this.bunting.rotation.z = Math.sin(t * 1.3) * 0.012;
  }

  /** Open or close the gym door (0 = shut, 1 = open). */
  setDoor(open: number) {
    this.doorLeaf.rotation.y = -open * 1.5; // ~86°: the leaf stays clear of a walking hand (room.test.ts)
  }
}
