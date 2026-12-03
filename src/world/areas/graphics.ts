/**
 * The Graphics Shop (2026-12-02; DESIGN_DECISIONS "Toy Store and Graphics Shop"): Ms. Iro's
 * custom-printing shop, the same diorama shape as the other rooms (door in the right wall).
 *
 *   back wall:  the shop's own sign (the child's) · BANNER RAIL above the big PRINTER · POSTER WALL
 *   left:       counter (Ms. Iro behind it) · design desk at the front
 *   middle:     the MANNEQUIN (T-shirts)
 *   right:      BALLOON STAND in the back corner · TOTE-BAG HOOKS on a pegboard at the front
 *
 * Products are premade low-poly shapes with the child's own artwork printed on them
 * (objects/products.ts). Each display has a main place and three more: the shop fills up as the
 * child prints more designs. Erased: empty hooks and frames with faint outlines.
 */
import * as THREE from "three";
import type { Design, ProductKind } from "../../game/save.ts";
import { buildProduct, type Product } from "../../objects/products.ts";
import { ghostMaterial, lampMat, worldBasicMaterial, worldMat } from "../materials.ts";
import { NavMap, type Rect } from "../nav.ts";
import { Parts, mix } from "../parts.ts";
import { signTexture } from "../signs.ts";
import { GRAPHICS_SIGN_ASPECT } from "./townLayout.ts";
import { addIndoorDoorFrame, addIndoorDoorWall, type RoomArea, type Spot, type View, type WriteSpot } from "./room.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const ROOM: Rect = { minX: -4.45, maxX: 4.45, minZ: -2.95, maxZ: 2.95 };
export const DOOR = { x: 4.25, z: 1.7, outsideX: 5.6 };
export const IRO_SPOT = { x: -3.45, z: -1.8 };
/** Where a customer stands to give their order (in front of the counter). */
export const CUSTOMER_SPOT = { x: -1.8, z: -0.1 };
export const ORDER_SPOT = { x: -1.2, z: 0.8 };
/** The printer's output tray: printed artwork comes out here. */
export const PRINTER_OUT = v(-0.95, 1.05, -2.1);
/** Where the artwork flies in (the printer's feed slot). */
export const PRINTER_IN = v(-0.8, 1.55, -2.55);
/** The design desk's top (where the design sparkles before it flies to the printer). */
export const DESK_TOP = v(-3.45, 0.98, 1.55);

const OBSTACLES: Rect[] = [
  { minX: -4.45, maxX: -2.3, minZ: -1.1, maxZ: -0.4 }, // counter
  { minX: -4.45, maxX: -2.6, minZ: 1.2, maxZ: 1.95 }, // design desk
  { minX: -1.75, maxX: 0.15, minZ: -2.95, maxZ: -2.15 }, // printer
  { minX: 0.55, maxX: 1.25, minZ: -0.75, maxZ: -0.05 }, // mannequin
  { minX: 3.05, maxX: 4.45, minZ: -2.95, maxZ: -1.9 }, // balloon stand
  { minX: 1.45, maxX: 3.25, minZ: 0.75, maxZ: 1.0 } // tote pegboard
];

export const VIEWS: RoomArea["views"] = {
  overview: { pos: v(0.25, 6.7, 9.7), look: v(0.15, 1.2, -0.95) },
  door: { pos: v(1.6, 2.6, 4.6), look: v(3.6, 1.0, 1.4) },
  counter: { pos: v(-0.6, 2.7, 3.0), look: v(-2.9, 1.2, -1.0) },
  printer: { pos: v(-0.6, 2.2, 1.4), look: v(-0.8, 1.2, -2.5) },
  tshirt: { pos: v(0.9, 1.9, 2.0), look: v(0.9, 1.2, -0.4) },
  poster: { pos: v(1.7, 2.1, 1.2), look: v(1.7, 1.6, -2.9) },
  banner: { pos: v(-0.8, 2.4, 1.6), look: v(-0.8, 2.7, -2.9) },
  balloon: { pos: v(2.0, 2.3, 1.3), look: v(3.75, 1.5, -2.4) },
  tote: { pos: v(2.35, 1.9, 3.6), look: v(2.35, 1.0, 0.85) },
  desk: { pos: v(-2.0, 2.4, 3.6), look: v(-3.45, 0.9, 1.5) }
};

/** One place on a display: where a product's root goes and how it is turned and scaled. */
interface ProductPlace {
  p: THREE.Vector3;
  ry: number;
  s: number;
}

export interface ProductDisplay {
  kind: ProductKind;
  spot: WriteSpot;
  places: ProductPlace[];
  /** What each place shows now (null: empty). */
  items: (Product | null)[];
  ghost: THREE.Object3D;
}

const KIND_SIGNS: Record<ProductKind, [string, string]> = {
  tshirt: ["T-SHIRTS", "#00acc1"], poster: ["POSTERS", "#ec407a"], banner: ["BANNERS", "#fb8c00"], balloon: ["BALLOONS", "#7e57c2"], tote: ["BAGS", "#43a047"]
};

export class GraphicsArea implements RoomArea {
  readonly scene = new THREE.Scene();
  readonly bounds = ROOM;
  readonly door = DOOR;
  readonly views = VIEWS;
  readonly hostSpot = { x: IRO_SPOT.x, z: IRO_SPOT.z, facing: 0 };
  readonly ambientSpots: [number, number, string | null][] = [
    [0.9, 0.4, "tshirt"], [1.7, -2.0, "poster"], [-0.8, -1.8, "banner"], [2.6, -1.4, "balloon"], [2.35, 1.6, "tote"], [0.4, 2.2, null]
  ];
  readonly nav: NavMap;
  readonly slots = {};
  readonly spots: Record<ProductKind, WriteSpot>;
  readonly desk: Spot;
  readonly displays: Record<ProductKind, ProductDisplay>;
  readonly floor: THREE.Mesh;
  readonly solids: THREE.Object3D[] = [];
  private doorLeaf: THREE.Group;
  private shopSign: THREE.Mesh;
  private blankSign: THREE.Texture;
  private displayDesigns: Partial<Record<ProductKind, Design[]>> = {};
  private justPrinted: { design: Design; product: Product } | null = null;
  private printerLight: THREE.MeshBasicMaterial;
  private printerRoll: THREE.Mesh;
  private highlight: THREE.Mesh;
  private bunting: THREE.Group;
  private level = 0;
  private printing = 0;

  constructor() {
    this.scene.background = new THREE.Color("#25303a");
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#9ea9b4", 1.9));
    const sun = new THREE.DirectionalLight("#ffffff", 1.8);
    sun.position.set(3, 9, 7);
    this.scene.add(sun);
    this.nav = new NavMap(ROOM, OBSTACLES, 0.28);
    this.floor = this.buildRoom();
    this.buildCounter();
    this.desk = { id: "designDesk", marker: DESK_TOP, stand: { x: -2.2, z: 1.5 }, view: VIEWS.desk, hotspot: this.buildDesk() };
    const printer = this.buildPrinter();
    this.printerLight = printer.light;
    this.printerRoll = printer.roll;
    this.buildFurniture();
    this.doorLeaf = this.buildDoor();
    const decor = this.buildDecor();
    this.shopSign = decor.sign;
    this.blankSign = (decor.sign.material as THREE.MeshBasicMaterial).map!;
    this.bunting = decor.bunting;
    this.displays = this.buildDisplays();
    this.spots = Object.fromEntries(Object.values(this.displays).map((d) => [d.kind, d.spot])) as Record<ProductKind, WriteSpot>;
    this.highlight = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.52, 32), new THREE.MeshBasicMaterial({ color: "#ffd54f", transparent: true, opacity: 0.85, depthWrite: false }));
    this.highlight.rotation.x = -Math.PI / 2;
    this.highlight.visible = false;
    this.scene.add(this.highlight);
  }

  private solid(m: THREE.Object3D) {
    this.scene.add(m);
    this.solids.push(m);
  }

  // ------------------------------------------------------------------ room
  private buildRoom(): THREE.Mesh {
    const p = new Parts();
    p.box(9.4, 0.36, 6.4, "#455a64", { p: [0, -0.18, 0] });
    // Light concrete floor with a colour-swatch strip.
    for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) p.box(0.98, 0.02, 0.98, (i + j) % 2 ? "#eceff1" : "#e3e7ea", { p: [-4.0 + i * 1.0, 0.01, -2.5 + j * 1.0] });
    ["#00bcd4", "#ec407a", "#ffeb3b", "#455a64"].forEach((c, i) => p.box(0.5, 0.022, 0.2, c, { p: [-0.75 + i * 0.5, 0.012, 2.6] }));
    // White walls with the printer's colours along the bottom.
    p.box(9.2, 3.5, 0.2, "#fafafa", { p: [0, 1.75, -3.1] });
    ["#00bcd4", "#ec407a", "#ffeb3b"].forEach((c, i) => p.box(9.2, 0.06, 0.03, c, { p: [0, 0.08 + i * 0.07, -2.99] }));
    p.box(9.2, 0.14, 0.12, "#37474f", { p: [0, 3.43, -2.97] });
    p.box(0.2, 3.5, 6.2, "#f4f6f8", { p: [-4.6, 1.75, 0] });
    ["#00bcd4", "#ec407a", "#ffeb3b"].forEach((c, i) => p.box(0.03, 0.06, 6.0, c, { p: [-4.49, 0.08 + i * 0.07, 0] }));
    addIndoorDoorWall(p, "#f4f6f8", { color: "#37474f", x: 4.48, depth: 0.05, height: 0.2 });
    p.rbox(1.0, 0.02, 1.3, 0.1, "#546e7a", { p: [3.75, 0.03, 1.7] }, 2);
    const mesh = p.mesh(worldMat);
    this.solid(mesh);
    return mesh;
  }

  private buildCounter() {
    const p = new Parts();
    p.box(2.15, 0.95, 0.66, "#37474f", { p: [-3.37, 0.475, -0.75] });
    p.box(2.27, 0.05, 0.78, "#eceff1", { p: [-3.37, 0.975, -0.75] });
    ["#00bcd4", "#ec407a", "#ffeb3b"].forEach((c, i) => p.box(2.15, 0.06, 0.01, c, { p: [-3.37, 0.75 - i * 0.08, -0.415] }));
    // A computer screen with a colour wheel, and a swatch fan.
    p.box(0.08, 0.3, 0.08, "#263238", { p: [-3.8, 1.15, -0.95] }).rbox(0.6, 0.38, 0.04, 0.03, "#263238", { p: [-3.8, 1.42, -0.95] }, 2);
    p.box(0.54, 0.32, 0.01, "#e1f5fe", { p: [-3.8, 1.42, -0.925] });
    ["#00bcd4", "#ec407a", "#ffeb3b", "#43a047", "#7e57c2"].forEach((c, i) => p.box(0.06, 0.2, 0.008, c, { p: [-3.95 + i * 0.07, 1.42, -0.918] }));
    for (let i = 0; i < 5; i++) p.box(0.05, 0.01, 0.22, ["#e53935", "#fb8c00", "#fdd835", "#43a047", "#1e88e5"][i], { p: [-2.85, 1.005 + i * 0.004, -0.7], r: [0, -0.5 + i * 0.25, 0] });
    this.solid(p.mesh(worldMat));
  }

  /** The design desk: a drawing board, a pot of pens, colour cards and a lamp. */
  private buildDesk() {
    const p = new Parts();
    const cx = -3.52, cz = 1.57;
    p.box(1.8, 0.05, 0.75, "#eceff1", { p: [cx, 0.93, cz] });
    for (const x of [-0.82, 0.82]) for (const z of [-0.3, 0.3]) p.box(0.06, 0.9, 0.06, "#546e7a", { p: [cx + x, 0.45, cz + z] });
    p.box(0.7, 0.03, 0.5, "#fafafa", { p: [cx + 0.15, 1.0, cz], r: [-0.25, 0, 0] }).box(0.6, 0.032, 0.42, "#ffffff", { p: [cx + 0.15, 1.003, cz], r: [-0.25, 0, 0] });
    p.cyl(0.06, 0.06, 0.12, "#37474f", { p: [cx - 0.6, 1.01, cz - 0.15] }, 10);
    ["#e53935", "#1e88e5", "#43a047", "#fdd835"].forEach((c, i) => p.cyl(0.008, 0.008, 0.2, c, { p: [cx - 0.62 + (i % 2) * 0.04, 1.1, cz - 0.17 + Math.floor(i / 2) * 0.04], r: [0.1 * (i - 1.5), 0, 0.1] }, 5));
    ["#00bcd4", "#ec407a", "#ffeb3b"].forEach((c, i) => p.box(0.14, 0.006, 0.1, c, { p: [cx - 0.3 + i * 0.05, 0.96 + i * 0.006, cz + 0.22], r: [0, 0.3 * i, 0] }));
    p.cyl(0.08, 0.1, 0.03, "#37474f", { p: [cx + 0.72, 0.97, cz - 0.24] }, 10).box(0.03, 0.5, 0.03, "#37474f", { p: [cx + 0.72, 1.22, cz - 0.24], r: [0, 0, 0.3] });
    p.cone(0.12, 0.14, "#ec407a", { p: [cx + 0.6, 1.46, cz - 0.24], r: [Math.PI + 0.5, 0, 0] }, 10);
    const mesh = p.mesh(worldMat);
    this.solid(mesh);
    return mesh;
  }

  /** The big printer against the back wall: a paper roll on top, a glowing panel, an output tray. */
  private buildPrinter() {
    const p = new Parts();
    const cx = -0.8;
    p.rbox(1.9, 1.05, 0.75, 0.06, "#eceff1", { p: [cx, 0.62, -2.55] }, 2);
    p.box(1.9, 0.1, 0.78, "#37474f", { p: [cx, 0.1, -2.55] });
    p.box(1.4, 0.05, 0.05, "#263238", { p: [cx, 1.13, -2.17] });
    // Output tray, 20 cm left of centre so it no longer covers the indicator panel (2026-12-02).
    p.box(1.2, 0.03, 0.42, "#b0bec5", { p: [cx - 0.2, 0.98, -2.0], r: [-0.18, 0, 0] });
    // CMYK ink tanks.
    ["#00bcd4", "#ec407a", "#ffeb3b", "#263238"].forEach((c, i) => p.box(0.12, 0.3, 0.04, c, { p: [cx - 0.7 + i * 0.15, 0.55, -2.17] }));
    // The roll holder.
    for (const sx of [-1, 1]) p.box(0.06, 0.3, 0.1, "#37474f", { p: [cx + sx * 0.85, 1.3, -2.65] });
    this.solid(p.mesh(worldMat));
    const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 1.6, 16), new THREE.MeshLambertMaterial({ color: "#ffffff" }));
    roll.rotation.z = Math.PI / 2;
    roll.position.set(cx, 1.4, -2.65);
    this.scene.add(roll);
    const light = worldBasicMaterial({ color: new THREE.Color("#9e9e9e") });
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.16), light);
    panel.position.set(cx + 0.65, 0.92, -2.169);
    this.scene.add(panel);
    return { light, roll };
  }

  /** Display furniture: the mannequin stand, poster frames, banner rail, balloon stand and tote pegboard. */
  private buildFurniture() {
    const p = new Parts();
    // Mannequin: a round base, a pole and a neck stub (the shirt is the product).
    p.cyl(0.32, 0.36, 0.05, "#37474f", { p: [0.9, 0.025, -0.4] }, 18).cyl(0.025, 0.025, 0.85, "#90a4ae", { p: [0.9, 0.47, -0.4] }, 8);
    p.cyl(0.05, 0.06, 0.16, "#e0e0e0", { p: [0.9, 1.95, -0.4] }, 10).sphere(0.07, "#e0e0e0", { p: [0.9, 2.06, -0.4] }, 10, 8);
    // Poster wall: a long rail with clips.
    p.box(2.2, 0.05, 0.05, "#37474f", { p: [1.7, 2.62, -2.95] });
    // Banner rail across the top of the back wall, above the printer.
    p.cyl(0.02, 0.02, 2.6, "#37474f", { p: [-0.8, 3.15, -2.85], r: [0, 0, Math.PI / 2] }, 8);
    for (const x of [-2.1, 0.5]) p.box(0.04, 0.2, 0.2, "#37474f", { p: [x, 3.15, -2.93] });
    // Balloon stand: a weighted base with a tray in the corner.
    p.cyl(0.55, 0.6, 0.12, "#7e57c2", { p: [3.75, 0.06, -2.42] }, 20).cyl(0.45, 0.45, 0.02, "#b39ddb", { p: [3.75, 0.13, -2.42] }, 20);
    // Tote pegboard on two feet, with four hooks.
    p.box(1.75, 1.45, 0.05, "#d7ccc8", { p: [2.35, 0.95, 0.87] });
    for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) p.box(0.02, 0.02, 0.01, "#a1887f", { p: [1.6 + i * 0.21, 0.4 + j * 0.27, 0.9] });
    for (const x of [1.55, 3.15]) p.box(0.08, 0.05, 0.3, "#5d4037", { p: [x, 0.025, 0.87] }).box(0.06, 0.25, 0.06, "#5d4037", { p: [x, 0.15, 0.87] });
    for (const [x, y] of [[1.95, 1.48], [2.75, 1.48], [1.95, 0.78], [2.75, 0.78]] as const) p.box(0.03, 0.03, 0.1, "#607d8b", { p: [x, y, 0.94] });
    this.solid(p.mesh(worldMat));
  }

  private buildDoor(): THREE.Group {
    const frame = new Parts();
    addIndoorDoorFrame(frame, "#37474f");
    this.solid(frame.mesh(worldMat));
    const door = new THREE.Group();
    door.position.set(4.6, 0, 2.4);
    const d = new Parts();
    d.box(0.07, 2.4, 1.38, "#455a64", { p: [0, 1.2, -0.7] });
    d.box(0.08, 2.0, 1.1, "#d6f0ff", { p: [0, 1.25, -0.7] });
    d.box(0.09, 0.4, 0.05, "#b0bec5", { p: [-0.06, 1.1, -1.2] });
    door.add(d.mesh(worldMat));
    const bell = new Parts();
    bell.cone(0.07, 0.1, "#ffca28", { p: [4.42, 2.5, 1.7] }, 10);
    this.scene.add(bell.mesh(worldMat), door);
    return door;
  }

  private buildDecor() {
    // The shop's own sign on the back wall (the child's, `setShopSign`); a plain board until then.
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9 / GRAPHICS_SIGN_ASPECT),
      worldBasicMaterial({ map: signTexture("GRAPHICS", { bg: "#eceff1", fg: "#90a4ae", w: 512, h: Math.round(512 / GRAPHICS_SIGN_ASPECT) }), transparent: true })
    );
    sign.name = "graphics-shop-sign";
    sign.position.set(-3.35, 2.55, -2.98);
    this.scene.add(sign);
    const labels: [ProductKind, number, number, number, number][] = [
      ["poster", 1.7, 3.0, -2.96, 0], ["balloon", 3.75, 3.0, -2.96, 0], ["tote", 2.35, 1.82, 0.9, 0]
    ];
    for (const [kind, x, y, z, ry] of labels) {
      const [text, bg] = KIND_SIGNS[kind];
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.2), worldBasicMaterial({ map: signTexture(text, { bg, fg: "#ffffff", w: 344, h: 80 }), transparent: true }));
      m.position.set(x, y, z);
      m.rotation.y = ry;
      this.scene.add(m);
    }
    const lamps = new Parts();
    const bulbs = new Parts();
    // Spotlights on the side walls (nothing hangs between the camera and the back-wall displays).
    for (const [x, z, sx] of [[-4.45, -1.6, 1], [-4.45, 0.6, 1], [4.45, -1.2, -1]] as const) {
      lamps.box(0.12, 0.06, 0.06, "#37474f", { p: [x + sx * 0.06, 3.0, z] });
      lamps.cone(0.12, 0.2, "#37474f", { p: [x + sx * 0.18, 2.95, z], r: [0, 0, sx * 2.2] }, 10);
      bulbs.sphere(0.06, "#fff3c4", { p: [x + sx * 0.25, 2.9, z] }, 8, 6);
    }
    this.scene.add(lamps.mesh(worldMat), bulbs.mesh(lampMat));
    const bunting = new THREE.Group();
    const f = new Parts();
    for (let i = 0; i < 14; i++) f.cone(0.09, 0.18, ["#00bcd4", "#ec407a", "#ffeb3b", "#7e57c2"][i % 4], { p: [-4.1 + i * 0.6, 3.33, -2.9], r: [Math.PI, 0, 0] }, 3);
    bunting.add(f.mesh(worldMat));
    this.scene.add(bunting);
    return { sign, bunting };
  }

  // ------------------------------------------------------------------ displays
  private buildDisplays(): Record<ProductKind, ProductDisplay> {
    const make = (kind: ProductKind, places: ProductPlace[], stand: { x: number; z: number }, face: THREE.Vector3, view: View, hot: [THREE.Vector3, THREE.Vector3], marker: THREE.Vector3): ProductDisplay => {
      const size = hot[1].clone().sub(hot[0]);
      const hotspot = new THREE.Mesh(new THREE.BoxGeometry(size.x, size.y, size.z), new THREE.MeshBasicMaterial({ visible: false }));
      hotspot.position.copy(hot[0]).add(size.multiplyScalar(0.5));
      hotspot.userData.slot = kind;
      this.scene.add(hotspot);
      // The erased display: a faint outline of the product at its main place.
      const g = buildProduct(kind, null);
      g.root.position.copy(places[0].p);
      g.root.rotation.y = places[0].ry;
      g.root.scale.multiplyScalar(places[0].s);
      g.root.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = ghostMaterial;
      });
      this.scene.add(g.root);
      return { kind, places, items: places.map(() => null), ghost: g.root, spot: { id: kind, hotspot, marker, stand, view, face } };
    };
    const pl = (x: number, y: number, z: number, s = 1, ry = 0): ProductPlace => ({ p: v(x, y, z), ry, s });
    return {
      // The mannequin carries the main shirt; more shirts hang on the left wall between the counter and the desk.
      tshirt: make("tshirt", [pl(0.9, 1.0, -0.4), pl(-4.25, 1.45, -0.05, 0.5, Math.PI / 2), pl(-4.25, 1.45, 0.6, 0.5, Math.PI / 2), pl(-4.25, 1.45, 1.25, 0.5, Math.PI / 2)],
        { x: 0.9, z: 0.35 }, v(0.9, 1.3, -0.4), VIEWS.tshirt, [v(0.5, 0, -0.8), v(1.3, 2.2, 0)], v(0.9, 2.45, -0.4)),
      poster: make("poster", [pl(1.7, 1.55, -2.97), pl(0.95, 1.65, -2.97, 0.75), pl(2.45, 1.65, -2.97, 0.75), pl(2.45, 0.6, -2.97, 0.6)],
        { x: 1.7, z: -2.0 }, v(1.7, 1.6, -2.9), VIEWS.poster, [v(0.6, 0.4, -3.0), v(2.8, 2.7, -2.6)], v(1.7, 2.95, -2.7)),
      banner: make("banner", [pl(-0.8, 3.1, -2.83), pl(-1.35, 2.38, -2.93, 0.45), pl(-0.25, 2.38, -2.93, 0.45), pl(-3.35, 1.95, -2.93, 0.55)],
        { x: -0.8, z: -1.75 }, v(-0.8, 2.7, -2.9), VIEWS.banner, [v(-2.1, 2.4, -3.0), v(0.5, 3.3, -2.6)], v(-0.8, 3.55, -2.7)),
      balloon: make("balloon", [pl(3.75, 0.14, -2.42), pl(3.45, 0.14, -2.62, 0.85), pl(4.05, 0.14, -2.62, 0.85), pl(3.75, 0.14, -2.75, 0.75)],
        { x: 2.6, z: -1.4 }, v(3.75, 1.4, -2.4), VIEWS.balloon, [v(3.05, 0, -2.95), v(4.45, 2.6, -1.9)], v(3.75, 2.9, -2.4)),
      tote: make("tote", [pl(1.95, 1.5, 0.95), pl(2.75, 1.5, 0.95), pl(1.95, 0.8, 0.95, 0.9), pl(2.75, 0.8, 0.95, 0.9)],
        { x: 2.35, z: 1.75 }, v(2.35, 1.0, 0.9), VIEWS.tote, [v(1.45, 0.2, 0.7), v(3.25, 1.7, 1.05)], v(2.35, 2.1, 0.9))
    };
  }

  /**
   * What a display shows: `designs[0]` at the main place (the customer's order or the chosen design),
   * then the child's other designs. Builds each product once per call (textures made once).
   */
  setProducts(kind: ProductKind, designs: Design[]) {
    const d = this.displays[kind];
    const previous = this.displayDesigns[kind] ?? [];
    const old = new Map(previous.map((design, i) => [design, d.items[i]!]));
    const printed = this.justPrinted;
    this.displayDesigns[kind] = designs;
    d.ghost.visible = !designs.length;
    d.places.forEach((place, i) => {
      const design = designs[i];
      d.items[i] = null;
      if (!design) return;
      let prod = old.get(design);
      if (prod) old.delete(design);
      else if (printed?.design === design && printed.product.kind === kind) {
        prod = printed.product;
        this.justPrinted = null;
      } else prod = buildProduct(kind, design);
      prod.root.position.copy(place.p);
      prod.root.rotation.set(0, place.ry, 0);
      prod.root.scale.setScalar(place.s);
      if (prod.root.parent !== this.scene) this.scene.add(prod.root);
      d.items[i] = prod;
    });
    for (const prod of old.values()) {
      prod.root.removeFromParent();
      prod.dispose();
    }
  }

  /** The next display sync can keep the actual print from the animation. */
  keepPrint(design: Design, product: Product) {
    this.justPrinted = { design, product };
  }

  /** The product at a display place (for the printing sequence's camera and effects). */
  productAt(kind: ProductKind, index = 0): Product | null {
    return this.displays[kind].items[index];
  }

  /** The child's sign, small, on the back wall (the same texture as outside; the caller owns it). */
  setShopSign(map: THREE.Texture | null) {
    const mat = this.shopSign.material as THREE.MeshBasicMaterial;
    const next = map ?? this.blankSign;
    if (mat.map === next) return;
    mat.map = next;
    mat.needsUpdate = true;
  }

  /** The printer runs (its panel lights, its roll turns) for `seconds`. */
  print(seconds = 1.6) {
    this.printing = Math.max(this.printing, seconds);
  }

  setHighlight(kind: ProductKind | null) {
    this.highlight.visible = !!kind;
    if (!kind) return;
    const s = this.displays[kind].spot.stand;
    this.highlight.position.set(s.x, 0.04, s.z - 0.35);
  }

  get pickables(): THREE.Object3D[] {
    return Object.values(this.displays).map((d) => d.spot.hotspot);
  }

  setLevel(level: number) {
    this.level = level;
    lampMat.emissiveIntensity = Math.max(0, (level - 0.2) * 1.2);
    this.bunting.visible = level > 0.3;
    if (this.printing <= 0) this.printerLight.color.set(mix("#9e9e9e", "#a5d6a7", level));
  }

  private lastT = 0;
  update(t: number) {
    const dt = Math.min(0.1, t - this.lastT);
    this.lastT = t;
    if (this.level > 0.3) this.bunting.rotation.x = Math.sin(t * 1.3) * 0.015;
    for (const d of Object.values(this.displays)) for (const item of d.items) item?.update(t);
    if (this.printing > 0) {
      this.printing -= dt;
      this.printerRoll.rotation.x += dt * 6;
      this.printerLight.color.set(Math.sin(t * 14) > 0 ? "#69f0ae" : "#00bcd4");
      if (this.printing <= 0) this.setLevel(this.level);
    }
    if (this.highlight.visible) (this.highlight.material as THREE.MeshBasicMaterial).opacity = 0.6 + Math.sin(t * 4) * 0.25;
  }

  setDoor(open: number) {
    this.doorLeaf.rotation.y = -open * 1.5;
  }
}
