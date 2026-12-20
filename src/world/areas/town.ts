/**
 * The town: a small neighbourhood (layout in townLayout.ts). A shop row on the
 * main street (Stationery Store, Supermarket, neighbours' houses), the school
 * and its gym behind a schoolyard, and the zoo behind its fence at the edge of
 * town. Each building has its own restoration level, so a restored shop stands
 * in colour on a grey street; each district (shops, campus, zoo) follows its
 * places, and the streets follow the whole town. Postgame spots restore
 * independently, and sports-day flags go up when the festival is ready.
 */
import * as THREE from "three";
import { buildZooMini, buildZooTownEntrance, ZOO_TOWN_GATE } from "../town/zooMini.ts";
import { addSchoolyardGoal } from "../../objects/gym.ts";
import { Character } from "../characters.ts";
import { makeRestoreUniforms, startRestoreWave, vividMat, worldBasicMaterial, worldMaterial, type RestoreUniforms } from "../materials.ts";
import type { NavMap } from "../nav.ts";
import { Parts, shade, type V3 } from "../parts.ts";
import { signTexture } from "../signs.ts";
import { buildProduct, type Product } from "../../objects/products.ts";
import type { Design, ProductKind } from "../../game/save.ts";
import { clockHandAngles, type ClockTime } from "../../game/schoolClock.ts";
import { SPOT_IDS, type SpotId } from "../../game/postgame.ts";
import * as L from "./townLayout.ts";
import { buildPetShopDisplays, buildPetShopDisplayBackdrops, buildPetShopWindowFrames, petShopDisplayGlass } from "../petShopDisplays.ts";

export { SCHOOL_WINDOW } from "./townLayout.ts";
const { SCHOOL_WINDOW } = L;

export type PlaceId = L.PlaceId;

export interface Place {
  id: PlaceId;
  name: string;
  ja: string;
  group: THREE.Group;
  sign: THREE.Mesh;
  uniforms: RestoreUniforms;
  door: { x: number; z: number };
  label: THREE.Vector3;
  /** Centre of the entrance (door plane, door height): a door-anchored label takes its screen x from it. */
  entrance: THREE.Vector3 | null;
  hotspot: THREE.Mesh;
}

export type District = "street" | "shops" | "campus" | "zoo";

/** What the town shows of the player's progress. */
export interface TownLife {
  progress: Record<PlaceId, number>;
  /** The four places before the gym are restored: the sports festival can start. */
  festivalOpen: boolean;
  festivalDone: boolean;
}

interface PlaceSpec {
  id: PlaceId;
  name: string;
  ja: string;
  /** Height of the floating label's anchor (bottom of the label) above the ground. */
  label: number;
  /** Anchor offset from the building's centre (default: the centre). */
  labelAt?: { dx: number; dz: number };
  /**
   * Anchor the label on the entrance instead: centred on the door's x and on the entrance's
   * front plane plus `front` metres, so its centre stays over the door from any camera.
   */
  labelOnDoor?: { front: number };
  /** Height of the click hotspot (default: label - 0.6). */
  hotHeight?: number;
  build: (p: Parts) => Facade;
  signText: string;
  signColor: string;
  signMax: number;
}

/** The clear section of the front face that can carry a sign. */
interface Facade {
  width: number;
  bottom: number;
  top: number;
  frontZ: number;
}

function house(p: Parts, w: number, h: number, d: number, wall: string, roof: string) {
  p.box(w, h, d, wall, { p: [0, h / 2, 0] });
  p.box(w + 0.3, 0.25, d + 0.3, shade(roof, 0.85), { p: [0, h + 0.12, 0] });
  p.box(w * 0.92, 0.12, 0.05, "#ffffff", { p: [0, 0.06, d / 2 + 0.01] });
  // Leave clearance below the roof overhang for the elevated town camera.
  return { width: w, top: h - 0.12, frontZ: d / 2 };
}

/** A gable roof (ridge along x): a triangular prism from the eaves up. */
function gable(p: Parts, len: number, depth: number, height: number, color: string, x: number, eaveY: number, z: number) {
  const r = depth / Math.sqrt(3);
  const sz = height / (1.5 * r);
  p.cyl(r, r, len, color, { p: [x, eaveY + 0.5 * r * sz, z], r: [-Math.PI / 2, 0, Math.PI / 2], s: [1, 1, sz] }, 3);
}

function tree(p: Parts, x: number, z: number, s: number, kind: "round" | "sakura" | "pine") {
  p.cyl(0.13 * s, 0.19 * s, 1.3 * s, "#8d6e63", { p: [x, 0.65 * s, z] }, 7);
  if (kind === "pine") {
    p.cone(0.95 * s, 1.5 * s, "#4f8f5b", { p: [x, 1.7 * s, z] }, 8);
    p.cone(0.7 * s, 1.2 * s, "#5fa36a", { p: [x, 2.4 * s, z] }, 8);
    return;
  }
  const [a, b] = kind === "sakura" ? ["#f6b8cf", "#fbd3e1"] : ["#66bb6a", "#81c784"];
  p.sphere(0.95 * s, a, { p: [x, 1.85 * s, z] }, 9, 7);
  p.sphere(0.65 * s, b, { p: [x + 0.4 * s, 2.35 * s, z + 0.2 * s] }, 8, 6);
  p.sphere(0.55 * s, b, { p: [x - 0.45 * s, 2.15 * s, z - 0.25 * s] }, 8, 6);
}

/** A neighbour's house: plaster walls, a tiled gable roof, a door and windows facing the street. */
function neighbour(p: Parts, x: number, z: number, w: number, d: number, wall: string, roof: string) {
  const h = 2.3;
  p.box(w, h, d, wall, { p: [x, h / 2, z] });
  gable(p, w + 0.4, d + 0.5, 1.1, roof, x, h, z);
  p.box(0.75, 1.5, 0.06, "#8a6a52", { p: [x - w * 0.25, 0.75, z + d / 2 + 0.02] });
  p.box(0.9, 0.6, 0.06, "#ffffff", { p: [x + w * 0.2, 1.45, z + d / 2 + 0.02] });
  p.box(0.76, 0.48, 0.07, "#cfe8f7", { p: [x + w * 0.2, 1.45, z + d / 2 + 0.025] });
  p.box(w + 0.1, 0.08, 0.1, shade(wall, 0.8), { p: [x, 0.04, z + d / 2 + 0.02] });
}

function buildBookstore(p: Parts): Facade {
  const { w, d, at, door } = L.BOOKSTORE;
  const h = 2.68, fz = d / 2, dx = door.x - at.x;
  const trim = "#835632";
  p.box(w, h, d, "#fff0ce", { p: [0, h / 2, 0] });
  gable(p, w + 0.32, d + 0.38, 0.9, "#386d6c", 0, h, 0);
  p.box(w, 0.14, 0.09, trim, { p: [0, 0.07, fz + 0.02] });
  p.box(0.91, 1.8, 0.09, trim, { p: [dx, 0.9, fz + 0.035] });
  p.box(0.72, 1.1, 0.03, "#d5e9e6", { p: [dx, 1.14, fz + 0.086] });
  p.box(0.035, 1.1, 0.03, trim, { p: [dx, 1.14, fz + 0.104] });
  p.box(0.036, 0.16, 0.04, "#d0a457", { p: [dx + 0.36, 0.93, fz + 0.104] });
  const wx = 0.68;
  p.box(1.32, 1.17, 0.09, trim, { p: [wx, 1.13, fz + 0.035] });
  p.box(1.16, 1.01, 0.03, "#c8dcca", { p: [wx, 1.13, fz + 0.086] });
  for (const y of [0.65, 1.19]) p.box(1.22, 0.04, 0.16, trim, { p: [wx, y, fz + 0.105] });
  const covers = ["#ce7055", "#4d7798", "#507c70", "#e0ac53"];
  for (let i = 0; i < covers.length; i++) {
    const x = wx - 0.43 + i * 0.28;
    const h = i % 2 ? 0.27 : 0.34;
    const y = 0.67 + h / 2;
    p.box(0.19, h, 0.045, covers[i], { p: [x, y, fz + 0.12] });
    p.box(0.11, 0.025, 0.01, "#fff3d9", { p: [x, y + 0.05, fz + 0.146] });
  }
  p.box(0.34, 0.36, 0.045, "#ded0a6", { p: [wx - 0.25, 1.39, fz + 0.12] });
  p.box(0.02, 0.36, 0.01, "#c29e69", { p: [wx - 0.25, 1.39, fz + 0.146] });
  p.box(0.23, 0.3, 0.045, "#ae785c", { p: [wx + 0.3, 1.36, fz + 0.12] });
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.43;
    const color = i % 2 ? "#d5e0ca" : "#4c7b75";
    p.box(0.429, 0.05, 0.56, color, { p: [x, 1.99, fz + 0.25], r: [0.29, 0, 0] });
    p.box(0.429, 0.1, 0.035, color, { p: [x, 1.87, fz + 0.51] });
  }
  return { width: w, bottom: 2.05, top: 2.62, frontZ: fz };
}

/** A broad plaster shop with recessed displays, all merged with its roof and trim. */
function buildPetShop(p: Parts): Facade {
  const { w, d, roof, at, door } = L.PET_SHOP;
  const h = roof.eave, fz = d / 2, dx = door.x - at.x;
  const wall = "#fff0d4", trim = "#588879";
  // Recess the front wall behind the two display windows instead of covering their props.
  p.box(w, h, d - 0.35, wall, { p: [0, h / 2, -0.175] });
  p.box(w, 0.55, 0.35, wall, { p: [0, 0.275, fz - 0.175] });
  p.box(w, h - 1.9, 0.35, wall, { p: [0, (h + 1.9) / 2, fz - 0.175] });
  for (const x of [-w / 2 + 0.15, -0.75, 0.75, w / 2 - 0.15]) {
    p.box(0.3, 1.35, 0.35, wall, { p: [x, 1.225, fz - 0.175] });
  }
  gable(p, w + 2 * roof.overhang, d + 2 * roof.overhang, roof.rise, "#608b79", 0, h, 0);
  p.box(w, 0.12, 0.09, trim, { p: [0, 0.06, fz + 0.025] });
  p.box(1.04, 1.9, 0.1, trim, { p: [dx, 0.95, fz + 0.025] });
  p.box(0.82, 1.48, 0.03, "#dcece7", { p: [dx, 1.1, fz + 0.085] });
  p.box(0.045, 0.18, 0.05, "#d6ab62", { p: [dx + 0.36, 0.94, fz + 0.11] });
  buildPetShopDisplayBackdrops(p);
  buildPetShopWindowFrames(p);
  buildPetShopDisplays(p);
  return { width: 3.5, bottom: 1.98, top: h - 0.02, frontZ: fz + 0.045 };
}

const BIKE_SEAT: V3 = [0, 0.845, -0.22];
const BIKE_BARS: V3 = [0, 0.87, 0.36];
const WHEEL_Z = { rearWheel: -0.42, frontWheel: 0.42 };

function bikeWheel(p: Parts, at: V3, heading: number) {
  p.torus(0.28, 0.03, "#37474f", { p: at, r: [0, Math.PI / 2 + heading, 0] }, Math.PI * 2, 4, 14);
}

function bikeFrame(p: Parts, [x, z, heading]: [number, number, number]) {
  const at = (y: number, lz: number): V3 => [x + Math.sin(heading) * lz, y, z + Math.cos(heading) * lz];
  const r: V3 = [0, heading, 0];
  p.box(0.04, 0.04, 0.8, "#e53935", { p: at(0.5, 0), r });
  p.box(0.04, 0.4, 0.04, "#e53935", { p: at(0.6, -0.2), r });
  p.box(0.16, 0.05, 0.22, "#263238", { p: at(0.82, BIKE_SEAT[2]), r });
  p.box(0.4, 0.04, 0.04, "#90a4ae", { p: at(0.85, BIKE_BARS[2]), r });
  p.box(0.28, 0.18, 0.2, "#90a4ae", { p: at(0.7, 0.5), r });
}

/** A diamond kite on a shop window (flat, facing the street). */
function windowKite(p: Parts, x: number, y: number, z: number, s: number, color: string) {
  p.box(0.36 * s, 0.36 * s, 0.02, color, { p: [x, y, z], r: [0, 0, Math.PI / 4] });
  p.box(0.012, 0.5 * s, 0.025, "#7a5236", { p: [x, y, z + 0.005] });
  p.box(0.5 * s, 0.012, 0.025, "#7a5236", { p: [x, y, z + 0.005] });
  for (let i = 0; i < 3; i++) p.box(0.07 * s, 0.05 * s, 0.02, ["#e53935", "#fdd835", "#1e88e5"][i], { p: [x + Math.sin(i * 1.4) * 0.05, y - 0.3 * s - i * 0.1 * s, z] });
}

/** The toy store (2026-12-02): a traditional neighbourhood toy shop, wood and red-and-yellow stripes. */
function buildToyStore(p: Parts): Facade {
  const fz = 1.7;
  const wx = -0.95;
  // Leave a real opening in the front wall: the display occupies the last 40 cm of the shop.
  p.box(4.8, 3.2, 3.0, "#fff2d0", { p: [0, 1.6, -0.2] });
  p.box(0.12, 3.2, 0.4, "#fff2d0", { p: [-2.34, 1.6, 1.5] });
  p.box(2.02, 3.2, 0.4, "#fff2d0", { p: [1.39, 1.6, 1.5] });
  p.box(2.66, 0.49, 0.4, "#fff2d0", { p: [wx, 0.245, 1.5] });
  p.box(2.66, 1.15, 0.4, "#fff2d0", { p: [wx, 2.625, 1.5] });
  p.box(5.1, 0.25, 3.7, shade("#e8453c", 0.85), { p: [0, 3.32, 0] });
  p.box(4.416, 0.12, 0.05, "#ffffff", { p: [0, 0.06, fz + 0.01] });
  // Wooden corner posts and a beam under the sign.
  for (const x of [-2.33, 2.33]) p.box(0.18, 3.2, 0.16, "#a0643c", { p: [x, 1.6, fz + 0.04] });
  p.box(4.84, 0.12, 0.14, "#a0643c", { p: [0, 2.42, fz + 0.05] });
  // Four frame rails surround the recess; no opaque window panel sits in front of the toys.
  for (const y of [0.49, 2.0]) p.box(2.66, 0.1, 0.1, "#8a5a36", { p: [wx, y, fz - 0.01] });
  for (const x of [wx - 1.28, wx + 1.28]) p.box(0.1, 1.41, 0.1, "#8a5a36", { p: [x, 1.245, fz - 0.01] });
  p.box(2.46, 1.41, 0.04, "#dff1fb", { p: [wx, 1.245, 1.32] });
  p.box(2.46, 0.06, 0.32, "#8a5a36", { p: [wx, 0.495, 1.51] });
  windowKite(p, wx - 0.8, 1.62, 1.37, 1, "#e53935");
  windowKite(p, wx - 0.1, 1.74, 1.37, 0.9, "#1e88e5");
  windowKite(p, wx + 0.66, 1.6, 1.37, 1, "#fdd835");
  // The toys sit between the backdrop and the separate glass pane (z = 1.7).
  const tz = 1.51;
  p.sphere(0.16, "#b07a4a", { p: [wx + 0.62, 0.7, tz] }, 10, 8).sphere(0.12, "#b07a4a", { p: [wx + 0.62, 0.93, tz] }, 10, 8);
  for (const sx of [-1, 1]) p.sphere(0.05, "#8d5a33", { p: [wx + 0.62 + sx * 0.09, 1.04, tz] }, 6, 5);
  p.sphere(0.04, "#f3d9b8", { p: [wx + 0.62, 0.9, tz + 0.1] }, 6, 5);
  p.rbox(0.44, 0.14, 0.18, 0.05, "#e53935", { p: [wx - 0.75, 0.66, tz] }).box(0.22, 0.1, 0.16, "#ef9a9a", { p: [wx - 0.78, 0.77, tz] });
  for (const dx of [-0.13, 0.13]) p.cyl(0.055, 0.055, 0.2, "#263238", { p: [wx - 0.75 + dx, 0.58, tz], r: [Math.PI / 2, 0, 0] }, 10);
  p.cone(0.15, 0.18, "#fdd835", { p: [wx - 0.08, 0.615, tz], r: [Math.PI, 0, 0] }, 10).cyl(0.16, 0.16, 0.05, "#43a047", { p: [wx - 0.08, 0.725, tz] }, 12);
  p.cyl(0.02, 0.02, 0.1, "#a0643c", { p: [wx - 0.08, 0.8, tz] }, 6);
  // Wooden sliding door with glass, and a short red noren over it.
  const dx = L.PLACES.toys.door.x - L.PLACES.toys.at.x;
  p.box(1.04, 2.1, 0.08, "#8a5a36", { p: [dx, 1.05, fz + 0.02] });
  p.box(0.4, 1.56, 0.09, "#cfe8f7", { p: [dx - 0.22, 1.18, fz + 0.025] }).box(0.4, 1.56, 0.09, "#cfe8f7", { p: [dx + 0.22, 1.18, fz + 0.025] });
  for (let i = 0; i < 3; i++) p.box(0.32, 0.36, 0.025, "#e8453c", { p: [dx - 0.34 + i * 0.34, 1.93, fz + 0.1] });
  // Striped awning over the window and the door.
  for (let i = 0; i < 9; i++) p.box(0.535, 0.42, 0.6, i % 2 ? "#ffd54f" : "#e8453c", { p: [-2.14 + i * 0.535, 2.2, fz + 0.3], r: [0.55, 0, 0] });
  // On the roof: a giant spinning top and a pinwheel.
  const roof = 3.45;
  p.cone(0.62, 0.55, "#ffca28", { p: [-1.1, roof + 0.3, 0.1], r: [Math.PI, 0, 0] }, 14);
  p.cyl(0.66, 0.66, 0.16, "#e8453c", { p: [-1.1, roof + 0.62, 0.1] }, 18).cyl(0.5, 0.52, 0.03, "#ffffff", { p: [-1.1, roof + 0.71, 0.1] }, 18);
  p.cyl(0.07, 0.08, 0.36, "#a0643c", { p: [-1.1, roof + 0.88, 0.1] }, 8);
  p.cyl(0.035, 0.035, 1.2, "#a0643c", { p: [1.4, roof + 0.6, 0.6] }, 6);
  return { width: 4.4, bottom: 2.5, top: 3.04, frontZ: fz };
}

function toyStoreGlass(uniforms: RestoreUniforms): THREE.Mesh {
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.46, 1.41), worldBasicMaterial({ color: "#b9e5f5", transparent: true, opacity: 0.16, depthWrite: false }, uniforms));
  glass.name = "toy-store-display-glass";
  glass.position.set(-0.95, 1.245, 1.7);
  glass.renderOrder = 1;
  return glass;
}

/** The roof pinwheel's axle, from the toy store's own origin: above its pole, in front of it. */
const PINWHEEL_AT = { x: 1.4, y: 4.65, z: 0.68 };
/** One turn in about 3.5 seconds, reached over the first few seconds. */
const PINWHEEL_SPEED = 1.8;
const PINWHEEL_RAMP = 3;

/**
 * The pinwheel's sails and hub, built round their axle so they can turn (the pole is part of the house).
 * Four wedge sails, each inside its own quarter turn (no shared area, so nothing is coplanar), in
 * front of the pole, with a hub in front of them (2026-12-03: the old crossing boxes flickered).
 */
function buildPinwheel(p: Parts) {
  const sail = new THREE.Shape();
  sail.moveTo(0.04, 0.012);
  sail.lineTo(0.48, 0.04);
  sail.quadraticCurveTo(0.42, 0.3, 0.24, 0.4);
  sail.closePath();
  for (let i = 0; i < 4; i++) {
    p.extrude(sail, 0.02, ["#e53935", "#1e88e5", "#fdd835", "#43a047"][i], { r: [0, 0, (i * Math.PI) / 2 + 0.4] });
  }
  p.cyl(0.05, 0.05, 0.05, "#fafafa", { p: [0, 0, 0.03], r: [Math.PI / 2, 0, 0] }, 12);
}

/** The graphics shop (2026-12-02): white walls, CMYK stripes, a paint splash, and a big empty signboard. */
function buildGraphicsShop(p: Parts): Facade {
  house(p, 4.4, 3.3, 3.4, "#fbfbfb", "#37474f");
  const fz = 1.7;
  // Printer's colours along the bottom of the wall.
  ["#00bcd4", "#ec407a", "#ffeb3b", "#455a64"].forEach((c, i) => p.box(4.42, 0.09, 0.04, c, { p: [0, 0.16 + i * 0.09, fz + 0.01] }));
  // Big display window: a T-shirt and two posters on show.
  const wx = -0.85;
  p.box(2.5, 1.56, 0.06, "#37474f", { p: [wx, 1.25, fz + 0.02] });
  p.box(2.3, 1.36, 0.07, "#e9f7fb", { p: [wx, 1.26, fz + 0.03] });
  p.box(0.62, 0.66, 0.03, "#ffffff", { p: [wx - 0.55, 1.15, fz + 0.08] });
  for (const sx of [-1, 1]) p.box(0.24, 0.2, 0.03, "#ffffff", { p: [wx - 0.55 + sx * 0.36, 1.38, fz + 0.08], r: [0, 0, sx * -0.6] });
  p.sphere(0.13, "#ec407a", { p: [wx - 0.55, 1.18, fz + 0.1], s: [1, 1, 0.2] }, 10, 6).sphere(0.07, "#00bcd4", { p: [wx - 0.45, 1.28, fz + 0.11], s: [1, 1, 0.2] }, 8, 5);
  p.box(0.5, 0.68, 0.03, "#37474f", { p: [wx + 0.2, 1.3, fz + 0.08] }).box(0.42, 0.6, 0.035, "#ffeb3b", { p: [wx + 0.2, 1.3, fz + 0.08] });
  p.sphere(0.12, "#43a047", { p: [wx + 0.2, 1.36, fz + 0.1], s: [1, 1, 0.2] }, 10, 6);
  p.box(0.5, 0.68, 0.03, "#37474f", { p: [wx + 0.82, 1.3, fz + 0.08] }).box(0.42, 0.6, 0.035, "#b3e5fc", { p: [wx + 0.82, 1.3, fz + 0.08] });
  p.cone(0.14, 0.24, "#ec407a", { p: [wx + 0.82, 1.32, fz + 0.1] }, 5);
  // Glass door.
  const dx = L.PLACES.graphics.door.x - L.PLACES.graphics.at.x;
  p.box(1.02, 2.1, 0.08, "#37474f", { p: [dx, 1.05, fz + 0.02] }).box(0.84, 1.9, 0.09, "#d8f1fa", { p: [dx, 1.08, fz + 0.025] });
  p.box(0.06, 0.4, 0.06, "#b0bec5", { p: [dx - 0.32, 1.05, fz + 0.09] });
  // Paint splash running down the right-hand corner.
  for (const [x, y, r, c] of [[2.0, 2.0, 0.2, "#ec407a"], [1.86, 1.72, 0.09, "#ec407a"], [2.06, 1.5, 0.06, "#ec407a"], [1.9, 2.18, 0.12, "#00bcd4"], [2.08, 2.24, 0.08, "#ffeb3b"]] as const) {
    p.sphere(r, c, { p: [x, y, fz + 0.02], s: [1, 1, 0.12] }, 10, 6);
  }
  p.box(0.06, 0.3, 0.02, "#ec407a", { p: [1.96, 1.83, fz + 0.025] });
  // The signboard: a dark frame; the sign itself is the child's (TownArea.setGraphicsSign).
  const sg = L.GRAPHICS_SIGN;
  const signY = 2.66;
  p.box(sg.w + 0.16, sg.h + 0.16, 0.1, "#37474f", { p: [0, signY, fz + 0.05] });
  // On the roof: a giant paintbrush dipped in magenta, and three paint pots.
  const roof = 3.55;
  p.cyl(0.07, 0.09, 2.0, "#ffca28", { p: [-0.3, roof + 0.32, 0.2], r: [0, 0, Math.PI / 2 - 0.25] }, 8);
  p.cyl(0.11, 0.1, 0.18, "#b0bec5", { p: [0.72, roof + 0.58, 0.2], r: [0, 0, Math.PI / 2 - 0.25] }, 8);
  p.cone(0.14, 0.42, "#ec407a", { p: [1.0, roof + 0.66, 0.2], r: [0, 0, -Math.PI / 2 - 0.25] }, 8);
  ["#00bcd4", "#ec407a", "#ffeb3b"].forEach((c, i) => {
    p.cyl(0.2, 0.18, 0.3, "#eceff1", { p: [-1.5 + i * 0.5, roof + 0.15, -0.6] }, 12);
    p.cyl(0.18, 0.18, 0.02, c, { p: [-1.5 + i * 0.5, roof + 0.31, -0.6] }, 12);
  });
  return { width: sg.w, bottom: signY - sg.h / 2, top: signY + sg.h / 2, frontZ: fz + 0.1 };
}

/** The graphics shop's board before the child makes a sign: blank, with a faint dashed outline. */
function blankSignTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = Math.round(512 / L.GRAPHICS_SIGN_ASPECT);
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f1ea";
  g.fillRect(0, 0, c.width, c.height);
  g.setLineDash([14, 10]);
  g.lineWidth = 5;
  g.strokeStyle = "#c9c2b4";
  g.strokeRect(14, 14, c.width - 28, c.height - 28);
  g.fillStyle = "#c9c2b4";
  g.font = `bold ${Math.round(c.height * 0.42)}px Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText("?", c.width / 2, c.height / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Shop products and toys out in town (`TownArea.setShopDecor`). */
export interface TownDecor {
  /** The finished kite flying over the toy meadow (a texture of `toyArt.toyPicture("kite")`-style art). */
  kite: THREE.Texture | null;
  poster: Design | null;
  banner: Design | null;
  balloon: Design | null;
}

const SPECS: PlaceSpec[] = [
  {
    id: "store",
    name: "Stationery Store",
    ja: "ぶんぼうぐや",
    label: 4.6,
    signText: "STATIONERY",
    signColor: "#ff8fb1",
    signMax: 2.6,
    build: (p) => {
      const facade = house(p, 4.2, 2.8, 3.2, "#ffe3ec", "#ff8fb1");
      p.box(1.1, 1.9, 0.1, "#a1663f", { p: [0.9, 0.95, 1.62] });
      p.box(1.6, 1.2, 0.08, "#bfe6ff", { p: [-0.9, 1.4, 1.62] });
      p.box(1.8, 0.12, 0.3, "#ff8fb1", { p: [-0.9, 2.1, 1.75] });
      // A display table out front with notebooks.
      p.box(1.2, 0.5, 0.45, "#c99a6e", { p: [-0.9, 0.25, 1.95] });
      for (let i = 0; i < 3; i++) p.box(0.3, 0.05, 0.22, ["#64b5f6", "#ffd54f", "#81c784"][i], { p: [-1.3 + i * 0.4, 0.53, 1.95] });
      // A giant pencil on the roof.
      p.cyl(0.25, 0.25, 2.6, "#ffc928", { p: [0, 3.5, 0], r: [0, 0, Math.PI / 2] }, 6);
      p.cyl(0.05, 0.25, 0.6, "#f3d2a2", { p: [1.6, 3.5, 0], r: [0, 0, -Math.PI / 2] }, 6);
      p.cyl(0.26, 0.26, 0.35, "#c3c9cf", { p: [-1.45, 3.5, 0], r: [0, 0, Math.PI / 2] }, 10);
      p.cyl(0.25, 0.25, 0.3, "#f48fb1", { p: [-1.75, 3.5, 0], r: [0, 0, Math.PI / 2] }, 10);
      return { ...facade, bottom: 2.17 };
    }
  },
  {
    id: "school",
    name: "Classroom",
    ja: "きょうしつ",
    // Centred over the entrance (2026-12-20; it sat over the left wing at dx -3.4 before), in
    // front of the facade at the canopy's edge. Its bottom sits on the roof line (4.7) so the
    // label stays below the tower clock's face (5.05-6.05) even from the doorstep.
    label: 4.7,
    labelOnDoor: { front: 0.5 },
    hotHeight: 6.0,
    signText: "SCHOOL",
    signColor: "#64b5f6",
    signMax: 3.0,
    build: (p) => {
      // A two-storey school: long, pale, rows of classroom windows, a clock tower.
      const w = 9.4;
      const d = 3.2;
      p.box(w, 4.4, d, "#f5f5f0", { p: [0, 2.2, 0] });
      p.box(w + 0.2, 0.3, d + 0.2, "#d7dde3", { p: [0, 4.55, 0] });
      p.box(w, 0.1, 0.06, "#64b5f6", { p: [0, 2.25, d / 2 + 0.02] });
      for (const x of [-3.4, 3.4]) {
        for (const y of [1.25, 3.25]) {
          for (let i = 0; i < 3; i++) {
            const wx = x - 1.3 + (2.6 / 3) * (i + 0.5);
            p.box(0.7, 0.6, 0.06, "#ffffff", { p: [wx, y, d / 2 + 0.01] });
            // The baseball window's glass is its own mesh (it breaks in the gym's cutaway).
            if (Math.abs(wx - SCHOOL_WINDOW.x) < 1e-6 && y === SCHOOL_WINDOW.y) continue;
            p.box(0.56, 0.46, 0.07, "#bfe6ff", { p: [wx, y, d / 2 + 0.015] });
          }
        }
      }
      // Entrance with a canopy.
      p.box(1.6, 2.0, 0.1, "#795548", { p: [0, 1.0, d / 2 + 0.02] });
      p.box(2.4, 0.14, 1.0, "#e0e4e8", { p: [0, 2.15, d / 2 + 0.5] });
      // Clock tower.
      p.box(1.6, 1.8, 1.6, "#f5f5f0", { p: [0, 5.5, 0] });
      p.cone(1.25, 1.0, "#64b5f6", { p: [0, 6.9, 0] }, 4);
      p.cyl(0.5, 0.5, 0.08, "#ffffff", { p: [0, 5.55, 0.81], r: [Math.PI / 2, 0, 0] }, 20);
      // The hands are their own meshes (buildSchoolClockHands): they show the classroom's time.
      // The SCHOOL sign fills the clear wall between the canopy and the banner (upper windows
      // start 2.1 m either side of centre; the banner's bottom edge is at 3.59).
      return { width: 3.6, bottom: 2.4, top: 3.35, frontZ: d / 2 + 0.01 };
    }
  },
  {
    id: "zoo",
    name: "Zoo",
    ja: "どうぶつえん",
    label: 4.2,
    signText: "ZOO",
    signColor: "#66bb6a",
    signMax: 2.6,
    build: (p) => {
      const { x: ox, z: oz } = L.PLACES.zoo.at;
      // The zoo's grounds, perimeter and front fence (world/town/zooMini.ts).
      buildZooMini(p, ox, oz);
      // Entrance geometry and lettering are added together with this place's restore uniforms.
      return { width: 3.88, bottom: 1.8, top: 2.4, frontZ: 0.18 };
    }
  },
  {
    id: "market",
    name: "Supermarket",
    ja: "スーパー",
    label: 4.2,
    signText: "SUPERMARKET",
    signColor: "#43a047",
    signMax: 3.8,
    build: (p) => {
      const facade = house(p, 5.0, 3.24, 3.4, "#fff8e1", "#43a047");
      for (let i = 0; i < 8; i++) p.box(0.62, 0.5, 0.7, i % 2 ? "#ffffff" : "#43a047", { p: [-2.2 + i * 0.63, 2.15, 1.95], r: [0.5, 0, 0] });
      p.box(3.2, 1.4, 0.08, "#bfe6ff", { p: [-0.6, 1.1, 1.72] });
      p.box(1.0, 1.9, 0.1, "#9e9e9e", { p: [1.8, 0.95, 1.72] });
      // A fruit stand on the pavement.
      p.box(1.6, 0.6, 0.6, "#a1887f", { p: [-1.2, 0.3, 2.05], r: [-0.15, 0, 0] });
      for (let i = 0; i < 5; i++) p.sphere(0.12, ["#ef5350", "#ffa726", "#ef5350", "#66bb6a", "#ffa726"][i], { p: [-1.8 + i * 0.3, 0.68, 2.1] }, 8, 6);
      return { ...facade, bottom: 2.57 };
    }
  },
  {
    id: "toys",
    name: "Toy Store",
    ja: "おもちゃや",
    label: 4.9,
    signText: "TOY STORE",
    signColor: "#e8453c",
    signMax: 3.2,
    build: buildToyStore
  },
  {
    id: "graphics",
    name: "Graphics Shop",
    ja: "グラフィックショップ",
    label: 5.0,
    signText: "",
    signColor: "#ffffff",
    signMax: L.GRAPHICS_SIGN.w,
    build: buildGraphicsShop
  },
  {
    id: "books",
    name: "Bookstore",
    ja: "ほんや",
    label: L.BOOKSTORE.label.y,
    hotHeight: L.BOOKSTORE.hotHeight,
    signText: "BOOKS  ほんや",
    signColor: "#386d6c",
    signMax: 2.5,
    build: buildBookstore
  },
  {
    id: "pets",
    name: "Pet Shop",
    ja: "ペットショップ",
    label: L.PET_SHOP.label.y,
    hotHeight: L.PET_SHOP.hotHeight,
    signText: "PET SHOP",
    signColor: "#588879",
    signMax: 2.8,
    build: buildPetShop
  },
  {
    id: "gym",
    name: "Gym",
    ja: "たいいくかん",
    label: 4.8,
    signText: "GYM",
    signColor: "#ff7043",
    signMax: 2.6,
    build: (p) => {
      p.box(4.6, 2.6, 3.6, "#e3f2fd", { p: [0, 1.3, 0] });
      // A half barrel roof (a whole cylinder would cover the door with its end).
      p.add(new THREE.CylinderGeometry(2.3, 2.3, 4.0, 16, 1, false, Math.PI / 2, Math.PI), "#ff7043", { p: [0, 2.6, 0], r: [Math.PI / 2, 0, 0] });
      const fascia = { width: 4.7, height: 0.5, depth: 4.1, y: 2.6 };
      p.box(fascia.width, fascia.height, fascia.depth, "#e3f2fd", { p: [0, fascia.y, 0] });
      p.box(1.4, 2.0, 0.1, "#607d8b", { p: [0, 1.0, 1.82] });
      p.sphere(0.5, "#ff9800", { p: [1.7, 3.8, 1.2] }, 12, 10);
      return { width: fascia.width, bottom: fascia.y - fascia.height / 2, top: fascia.y + fascia.height / 2, frontZ: fascia.depth / 2 };
    }
  }
];

export class TownArea {
  readonly scene = new THREE.Scene();
  readonly places: Record<PlaceId, Place>;
  readonly bike: THREE.Group;
  private readonly parkedNav = L.townNav();
  private unparkedNav?: NavMap;
  private petOpen = false;
  private bikeParked = true;
  private readonly spots = Object.fromEntries(SPOT_IDS.map((id) => [id, makeRestoreUniforms(0.1)])) as Record<SpotId, RestoreUniforms>;
  private readonly spotMeshes = {} as Record<SpotId, THREE.Object3D>;
  private readonly spotWaves = new Map<SpotId, ReturnType<typeof startRestoreWave>>();
  /** The walkable ground (click to walk). */
  readonly ground: THREE.Mesh;
  readonly districts: Record<District, RestoreUniforms> = {
    street: makeRestoreUniforms(0.1),
    shops: makeRestoreUniforms(0.1),
    campus: makeRestoreUniforms(0.1),
    zoo: makeRestoreUniforms(0.1)
  };
  /** Things that appear with progress. */
  private festival: THREE.Group;
  private balloons: THREE.Group;
  private lamps: THREE.Mesh;
  /** The breakable school window: whole glass, and the broken pane shown instead. */
  private windowWhole!: THREE.Mesh;
  private clockHands!: THREE.Group;
  private clockMinute!: THREE.Group;
  private clockHour!: THREE.Group;
  private windowCracked!: THREE.Mesh;
  private onlooker: Character | null = null;
  private lastUpdate = 0;
  /** The toy store's roof pinwheel: turns once the store is restored. */
  private readonly pinwheel = new THREE.Group();
  private pinwheelOn = false;
  private pinwheelSpeed = 0;
  private decor!: { kite: THREE.Group; kiteFace: THREE.Mesh; poster: THREE.Group; banner: THREE.Group; balloon: THREE.Group; products: Partial<Record<ProductKind, Product>> };
  private graphicsSign: THREE.Texture | null = null;

  constructor() {
    this.scene.background = new THREE.Color("#c9d6e3");
    this.scene.fog = new THREE.Fog("#c9d6e3", 26, 58);
    this.scene.add(new THREE.HemisphereLight("#ffffff", "#9fb08f", 2.0));
    const sun = new THREE.DirectionalLight("#fff4e0", 2.0);
    sun.position.set(-6, 12, 8);
    this.scene.add(sun);

    const parts: Record<District, Parts> = { street: new Parts(), shops: new Parts(), campus: new Parts(), zoo: new Parts() };
    this.buildGround(parts.street, parts.campus, parts.zoo);
    this.buildStreetThings(parts.street, parts.shops);
    this.buildPark(parts.street);
    this.buildCampus(parts.campus);
    for (const d of Object.keys(parts) as District[]) this.scene.add(parts[d].mesh(worldMaterial({}, this.districts[d])));

    this.buildSpotScenery();
    this.bike = this.buildParkedBike();

    // Street lamps on the poles: they light up as the shops come back.
    const lampParts = new Parts();
    for (const x of L.POLES) lampParts.box(0.3, 0.12, 0.2, "#fff3b0", { p: [x, 3.62, L.POLE_Z + 0.6] });
    this.lamps = lampParts.mesh(worldBasicMaterial({}, this.districts.shops));
    this.scene.add(this.lamps);

    this.festival = this.buildFestival();
    this.festival.visible = false;
    this.scene.add(this.festival);
    this.balloons = this.buildBalloons();
    this.balloons.visible = false;
    this.scene.add(this.balloons);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(L.BOUNDS.maxX - L.BOUNDS.minX + 8, L.BOUNDS.maxZ - L.BOUNDS.minZ + 6), new THREE.MeshBasicMaterial({ visible: false }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((L.BOUNDS.minX + L.BOUNDS.maxX) / 2, 0, (L.BOUNDS.minZ + L.BOUNDS.maxZ) / 2);
    this.ground = ground;
    this.scene.add(ground);

    const places = {} as Record<PlaceId, Place>;
    for (const s of SPECS) {
      const lay = L.PLACES[s.id];
      // The Pet Shop takes the cat house's colour: grey until the missing-cat quest restores it (2026-12-15).
      const uniforms = s.id === "books" ? this.spots.bookstore : s.id === "pets" ? this.spots.catHouse : makeRestoreUniforms(0.08);
      const group = new THREE.Group();
      const p = new Parts();
      const facade = s.build(p);
      group.add(p.mesh(worldMaterial({}, uniforms)));
      if (s.id === "pets") group.add(petShopDisplayGlass(uniforms));
      if (s.id === "school") group.add(this.buildSchoolWindow(uniforms), this.buildSchoolClockHands(uniforms));
      if (s.id === "toys") {
        group.add(toyStoreGlass(uniforms));
        const wheel = new Parts();
        buildPinwheel(wheel);
        this.pinwheel.add(wheel.mesh(worldMaterial({}, uniforms)));
        this.pinwheel.position.set(PINWHEEL_AT.x, PINWHEEL_AT.y, PINWHEEL_AT.z);
        group.add(this.pinwheel);
      }
      let sign: THREE.Mesh;
      if (s.id === "zoo") {
        const entrance = buildZooTownEntrance(lay.at.x, lay.at.z, uniforms);
        group.add(entrance.root);
        sign = entrance.sign;
      } else {
        const custom = s.id === "graphics";
        const width = custom ? L.GRAPHICS_SIGN.w : Math.min(facade.width * 0.82, s.signMax);
        const height = custom ? L.GRAPHICS_SIGN.h : Math.min(0.55, facade.top - facade.bottom - 0.06);
        const map = custom ? blankSignTexture() : signTexture(s.signText, { w: 512, h: Math.round(512 * height / width), bg: s.signColor, fg: "#ffffff", border: "#ffffff" });
        sign = new THREE.Mesh(new THREE.PlaneGeometry(width, height), worldBasicMaterial({ map, transparent: true }, uniforms));
        sign.position.set(0, (facade.bottom + facade.top) / 2, facade.frontZ + 0.035);
        group.add(sign);
      }
      group.position.set(lay.at.x, 0, lay.at.z);
      this.scene.add(group);
      const hotH = s.hotHeight ?? s.label - 0.6;
      const hot = new THREE.Mesh(
        s.id === "zoo" ? new THREE.BoxGeometry(5.2, 4, 2.4) : new THREE.BoxGeometry(lay.w + 0.4, hotH, lay.d + 0.4),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hot.position.set(lay.at.x, s.id === "zoo" ? 2 : hotH / 2, lay.at.z);
      hot.userData.place = s.id;
      this.scene.add(hot);
      const label = s.id === "books"
        ? new THREE.Vector3(L.BOOKSTORE.label.x, L.BOOKSTORE.label.y, L.BOOKSTORE.label.z)
        : s.labelOnDoor
          ? new THREE.Vector3(lay.door.x, s.label, lay.at.z + lay.d / 2 + s.labelOnDoor.front)
          : new THREE.Vector3(lay.at.x + (s.labelAt?.dx ?? 0), s.label, lay.at.z + (s.labelAt?.dz ?? 0));
      places[s.id] = { id: s.id, name: s.name, ja: s.ja, group, sign, uniforms, door: { ...lay.door }, label,
        entrance: s.labelOnDoor ? new THREE.Vector3(lay.door.x, 1.0, lay.at.z + lay.d / 2) : null, hotspot: hot };
    }
    this.places = places;
    this.spotMeshes.bookstore = places.books.group;
    // The quest's colour wave spreads over the shop that stands where her house was.
    this.spotMeshes.catHouse = places.pets.group;
    this.setPetShop(false);
    this.decor = this.buildShopDecor();
    // Window and onlooker follow the save: Game.enterTown sets them on every visit.
    this.setWindowBroken(false);
  }

  // ------------------------------------------------------------ building
  private buildGround(street: Parts, campus: Parts, zoo: Parts) {
    const parts = { street, campus, zoo };
    for (const patch of L.TOWN_GROUND_PATCHES) {
      parts[patch.district].box(patch.maxX - patch.minX, patch.thickness, patch.maxZ - patch.minZ, patch.color, {
        p: [(patch.minX + patch.maxX) / 2, patch.top - patch.thickness / 2, (patch.minZ + patch.maxZ) / 2]
      });
    }
    for (const [rx, rz] of [[L.TRACK.rx, L.TRACK.rz], [L.TRACK.rx + 0.9, L.TRACK.rz + 0.9]]) {
      campus.add(new THREE.RingGeometry(rx - 0.06, rx + 0.06, 48), "#ffffff", { p: [L.TRACK.x, L.GROUND_TOP.track, L.TRACK.z], r: [-Math.PI / 2, 0, 0], s: [1, rz / rx, 1] });
    }
    // The town's far edge: low hills, so the horizon is not a flat line.
    for (const [x, z, s] of [[-28, -22, 9], [-8, -26, 11], [14, -24, 10], [32, -18, 8]] as const) street.sphere(s, "#9ccf86", { p: [x, -s * 0.55, z] }, 14, 8);
  }

  private buildStreetThings(street: Parts, shops: Parts) {
    for (const h of L.HOUSES) if (h !== L.SPOT_GEOMETRY.catHouse) neighbour(shops, ...h);
    // The bakery's place is the Pet Shop's from the start (2026-12-15).
    this.buildMeadow(street);
    for (const [x, z, w, d, wall, roof] of L.FAR_HOUSES) {
      neighbour(street, x, z, w, d, wall, roof);
      // Low garden walls in front (they face away: the camera sees their backs).
      street.box(w + 1.2, 0.6, 0.2, "#cfc6b6", { p: [x, 0.3, z - d / 2 - 0.5] });
    }
    // Utility poles with wires, Japanese-street style; a lamp arm over the pavement.
    for (const x of L.POLES) {
      street.cyl(0.08, 0.1, 4.6, "#9e9a92", { p: [x, 2.3, L.POLE_Z] }, 8);
      street.box(0.9, 0.07, 0.07, "#8d8a83", { p: [x, 4.3, L.POLE_Z] });
      street.box(0.05, 0.05, 0.6, "#6f6c66", { p: [x, 3.7, L.POLE_Z + 0.3] });
    }
    for (let i = 0; i + 1 < L.POLES.length; i++) {
      const a = L.POLES[i];
      const b = L.POLES[i + 1];
      for (const dx of [-0.5, 0.5]) street.box(b - a, 0.025, 0.025, "#4a4a4a", { p: [(a + b) / 2 + dx * 0, 4.35, L.POLE_Z + dx * 0.08] });
    }
    for (const x of [L.POLES[0], L.POLES[L.POLES.length - 1]]) {
      const end = x < 0 ? -40 : 40;
      street.box(Math.abs(end - x), 0.025, 0.025, "#4a4a4a", { p: [(x + end) / 2, 4.35, L.POLE_Z] });
    }
    // Vending machines and bicycles by the store.
    for (const [i, v] of L.VENDING.entries()) {
      shops.box(0.7, 1.7, 0.55, i ? "#e53935" : "#1e88e5", { p: [v.x, 0.85, v.z] });
      shops.box(0.5, 0.7, 0.04, "#e3f2fd", { p: [v.x, 1.15, v.z + 0.28] });
      for (let k = 0; k < 4; k++) shops.box(0.08, 0.18, 0.03, ["#ffd54f", "#ef5350", "#66bb6a", "#ffffff"][k], { p: [v.x - 0.18 + k * 0.12, 1.2, v.z + 0.31] });
    }
    for (const bike of L.BIKES) {
      if (bike === L.SPOT_GEOMETRY.bike) continue;
      const [x, z, r] = bike;
      bikeFrame(shops, bike);
      for (const dz of Object.values(WHEEL_Z)) bikeWheel(shops, [x + Math.sin(r) * dz, 0.3, z + Math.cos(r) * dz], r);
    }
    // Shop-row hedge stubs between the houses and the park.
    street.box(0.4, 0.7, 0.6, "#5b9b56", { p: [-16.8, 0.35, 0.9] });
  }

  private buildSpotScenery() {
    for (const id of L.BED_SPOTS) {
      const [x, z, w, d] = L.SPOT_GEOMETRY[id];
      const bed = new Parts();
      bed.box(w, 0.32, d, "#8d6e63", { p: [x, 0.16, z] });
      bed.box(w - 0.1, 0.06, d - 0.1, "#654934", { p: [x, 0.33, z] });
      this.addSpotMesh(id, bed.mesh(worldMaterial({}, this.spots[id])));
    }
    // Mrs. Neko's house is not built (2026-12-15): the Pet Shop stands there from the start (the constructor
    // makes the shop the catHouse spot's mesh).

    // Bus stop in its waiting recess, facing north towards the road.
    const { bench, sign } = L.SPOT_GEOMETRY.busStop;
    const stop = new Parts();
    stop.box(1.6, 0.08, 0.4, "#78909c", { p: [bench.x, 0.42, bench.z] });
    stop.box(1.6, 0.3, 0.06, "#78909c", { p: [bench.x, 0.66, bench.z + 0.22] });
    for (const dx of [-0.65, 0.65]) stop.box(0.06, 0.42, 0.3, "#607d8b", { p: [bench.x + dx, 0.21, bench.z] });
    // The pole stops at the disc's lower edge: nothing crosses the sign face (2026-11-29).
    stop.cyl(0.04, 0.04, 2.07, "#90a4ae", { p: [sign.x, 1.035, sign.z] }, 6);
    stop.cyl(0.25, 0.25, 0.05, "#1e88e5", { p: [sign.x, 2.3, sign.z], r: [Math.PI / 2, 0, 0] }, 16);
    this.addSpotMesh("busStop", stop.mesh(worldMaterial({}, this.spots.busStop)));
  }

  private buildParkedBike(): THREE.Group {
    const bike = new THREE.Group();
    const mat = worldMaterial({}, this.spots.bike);
    const frame = new Parts();
    bikeFrame(frame, [0, 0, 0]);
    const frameMesh = frame.mesh(mat);
    frameMesh.name = "frame";
    bike.add(frameMesh);
    for (const [name, z] of Object.entries(WHEEL_Z)) {
      const parts = new Parts();
      bikeWheel(parts, [0, 0, 0], 0);
      const wheel = parts.mesh(mat);
      wheel.name = name;
      wheel.position.set(0, 0.3, z);
      bike.add(wheel);
    }
    for (const [name, point] of [["seat", BIKE_SEAT], ["handlebar", BIKE_BARS]] as const) {
      const marker = new THREE.Object3D();
      marker.name = name;
      marker.position.set(...point);
      bike.add(marker);
    }
    const [x, z, heading] = L.SPOT_GEOMETRY.bike;
    bike.position.set(x, 0, z);
    bike.rotation.y = heading;
    this.addSpotMesh("bike", bike);
    return bike;
  }

  private addSpotMesh(id: SpotId, mesh: THREE.Object3D) {
    mesh.name = id;
    this.spotMeshes[id] = mesh;
    this.scene.add(mesh);
  }

  private buildPark(p: Parts) {
    for (const [x, z, s, kind] of [...L.TREES, ...L.BACK_TREES]) tree(p, x, z, s, kind);
    for (const [x, z, r] of L.BENCHES) {
      p.box(1.5, 0.08, 0.42, "#a1887f", { p: [x, 0.42, z], r: [0, r, 0] });
      const facing = L.benchFacing(r);
      const bx = x - facing.x * 0.2;
      const bz = z - facing.z * 0.2;
      p.box(1.5, 0.36, 0.06, "#a1887f", { p: [bx, 0.7, bz], r: [0, r, 0] });
      for (const s of [-0.62, 0.62]) p.box(0.06, 0.42, 0.36, "#6d4c41", { p: [x + Math.cos(r) * s, 0.21, z - Math.sin(r) * s], r: [0, r, 0] });
    }
    // Sandbox and a slide.
    const sb = L.SANDBOX;
    p.box(1.8, 0.2, 1.8, "#bca07a", { p: [sb.x, 0.1, sb.z] }).box(1.6, 0.05, 1.6, "#f1dfb2", { p: [sb.x, 0.21, sb.z] });
    const sl = L.SLIDE;
    p.box(0.6, 1.4, 0.5, "#ef5350", { p: [sl.x, 0.7, sl.z - 0.8] });
    p.box(0.5, 0.06, 1.8, "#ffd54f", { p: [sl.x, 0.75, sl.z + 0.25], r: [0.62, 0, 0] });
    // A little shrine at the top of the lane.
    const { x: sx, z: sz } = L.SHRINE;
    for (const post of L.TORII_POSTS) p.cyl(0.08, 0.09, 1.9, "#e0452b", { p: [post.x, 0.95, post.z] }, 8);
    p.box(2.1, 0.13, 0.18, "#e0452b", { p: [sx, 1.95, sz + 0.6] }).box(2.4, 0.1, 0.22, "#37302c", { p: [sx, 2.07, sz + 0.6] });
    p.box(1.7, 0.1, 0.12, "#e0452b", { p: [sx, 1.62, sz + 0.6] });
    p.box(1.1, 0.9, 0.9, "#c7a77f", { p: [sx, 0.65, sz - 0.4] });
    gable(p, 1.5, 1.4, 0.55, "#4e5a66", sx, 1.1, sz - 0.4);
    for (const dx of [-1.3, 1.3]) p.cyl(0.12, 0.16, 0.8, "#b0aaa2", { p: [sx + dx, 0.4, sz + 0.8] }, 6).box(0.32, 0.25, 0.32, "#c7c1b8", { p: [sx + dx, 0.92, sz + 0.8] });
  }

  private buildCampus(p: Parts) {
    // Fence along the lane, with gate posts and a name plate.
    const fx = -0.6;
    for (const [a, b] of [[-11.9, L.SCHOOL_GATE.minZ], [L.SCHOOL_GATE.maxZ, 0.6]] as const) {
      p.box(0.06, 1.0, b - a, "#9fb3bf", { p: [fx, 0.9, (a + b) / 2] });
      for (let z = a; z <= b + 1e-6; z += 1.2) p.box(0.08, 1.4, 0.08, "#78909c", { p: [fx, 0.7, z] });
      p.box(0.18, 0.3, b - a, "#c2b8a8", { p: [fx, 0.15, (a + b) / 2] });
    }
    for (const z of [L.SCHOOL_GATE.minZ, L.SCHOOL_GATE.maxZ]) p.box(0.5, 1.6, 0.5, "#cfc6b6", { p: [fx, 0.8, z] });
    // Hedge between the schoolyard and the shop row.
    p.box(L.BOUNDS.maxX - fx + 2, 0.8, 0.7, "#5b9b56", { p: [(fx + L.BOUNDS.maxX + 2) / 2, 0.4, -0.1] });
    // Horizontal bars and a goal.
    const b = L.BARS;
    for (const dx of [-0.8, 0, 0.8]) p.cyl(0.04, 0.04, 1.2, "#90a4ae", { p: [b.x + dx, 0.6, b.z] }, 6);
    p.cyl(0.025, 0.025, 1.6, "#cfd8dc", { p: [b.x, 1.05, b.z], r: [0, 0, Math.PI / 2] }, 6);
    addSchoolyardGoal(p, L.GOAL.x, L.GOAL.z);
    // Flag poles for sports day stand all year.
    for (const [a, c] of L.BUNTING) for (const e of [a, c]) p.cyl(0.05, 0.05, L.BUNTING_Y + 0.3, "#b0bec5", { p: [e.x, (L.BUNTING_Y + 0.3) / 2, e.z] }, 6);
  }

  /**
   * The tower clock's hands (local to the school group), turning about the face's centre.
   * They show the classroom clock's time (game/schoolClock.ts) via setSchoolClock.
   */
  private buildSchoolClockHands(uniforms: RestoreUniforms): THREE.Group {
    const g = new THREE.Group();
    g.position.set(0, 5.55, 0.86);
    const hand = (width: number, length: number, z: number) => {
      const p = new Parts();
      // Built pointing at 12, with a short tail past the centre.
      p.box(width, length, 0.02, "#37474f", { p: [0, length / 2 - 0.06, z] });
      const pivot = new THREE.Group();
      pivot.add(p.mesh(worldMaterial({}, uniforms)));
      g.add(pivot);
      return pivot;
    };
    this.clockMinute = hand(0.045, 0.4, 0);
    this.clockHour = hand(0.06, 0.28, 0.015);
    g.visible = false;
    this.clockHands = g;
    return g;
  }

  /** Show the classroom's time on the tower clock; null hides the hands (the clock has no numbers yet). */
  setSchoolClock(t: ClockTime | null) {
    this.clockHands.visible = !!t;
    if (!t) return;
    const a = clockHandAngles(t);
    this.clockMinute.rotation.z = a.minute;
    this.clockHour.rotation.z = a.hour;
  }

  /** Tower clock hands, for tests: visible and the angles shown. */
  get schoolClockState() {
    return { visible: this.clockHands.visible, minute: this.clockMinute.rotation.z, hour: this.clockHour.rotation.z };
  }

  /** The glass of SCHOOL_WINDOW, whole and broken (local to the school group). */
  private buildSchoolWindow(uniforms: RestoreUniforms): THREE.Group {
    const d = L.PLACES.school.d;
    const g = new THREE.Group();
    const p = new Parts();
    p.box(0.56, 0.46, 0.07, "#bfe6ff", { p: [SCHOOL_WINDOW.x, SCHOOL_WINDOW.y, d / 2 + 0.015] });
    this.windowWhole = p.mesh(worldMaterial({}, uniforms));
    // Broken: a jagged hole with cracks running out to the frame.
    const c = document.createElement("canvas");
    c.width = 160;
    c.height = 132;
    const x = c.getContext("2d")!;
    x.fillStyle = "#bfe6ff";
    x.fillRect(0, 0, 160, 132);
    const hole: [number, number][] = [[70, 40], [86, 30], [92, 46], [108, 50], [98, 64], [104, 82], [84, 76], [72, 90], [66, 72], [50, 66], [62, 54], [54, 40]];
    x.fillStyle = "#33414a";
    x.beginPath();
    hole.forEach(([hx, hy], i) => (i ? x.lineTo(hx, hy) : x.moveTo(hx, hy)));
    x.closePath();
    x.fill();
    x.strokeStyle = "#ffffff";
    x.lineWidth = 2.5;
    for (const [hx, hy] of hole) {
      const a = Math.atan2(hy - 60, hx - 80);
      x.beginPath();
      x.moveTo(hx, hy);
      x.lineTo(hx + Math.cos(a) * 70 + Math.sin(a) * 10, hy + Math.sin(a) * 70 - Math.cos(a) * 10);
      x.stroke();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    this.windowCracked = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.46), worldBasicMaterial({ map }, uniforms));
    this.windowCracked.position.set(SCHOOL_WINDOW.x, SCHOOL_WINDOW.y, d / 2 + 0.051);
    this.windowCracked.visible = false;
    g.add(this.windowWhole, this.windowCracked);
    return g;
  }

  /** The toy meadow: a white picket fence round three sides (a gate in the east side), a windsock. */
  private buildMeadow(p: Parts) {
    const m = L.TOY_MEADOW;
    const fence = (x0: number, z0: number, x1: number, z1: number) => {
      const len = Math.hypot(x1 - x0, z1 - z0);
      const n = Math.max(1, Math.round(len / 0.5));
      for (let i = 0; i <= n; i++) p.box(0.08, 0.7, 0.08, "#fafafa", { p: [x0 + ((x1 - x0) * i) / n, 0.35, z0 + ((z1 - z0) * i) / n] });
      const r: [number, number, number] = [0, Math.atan2(x1 - x0, z1 - z0), 0];
      for (const y of [0.28, 0.55]) p.box(0.04, 0.06, len, "#eeeeee", { p: [(x0 + x1) / 2, y, (z0 + z1) / 2], r });
    };
    fence(m.minX, m.minZ, m.minX, 0.3);
    fence(m.minX, m.minZ, m.maxX, m.minZ);
    fence(m.maxX, m.minZ, m.maxX, L.MEADOW_GATE.minZ);
    fence(m.maxX, L.MEADOW_GATE.maxZ, m.maxX, 0.3);
    // Gate posts with a little arch.
    for (const z of [L.MEADOW_GATE.minZ, L.MEADOW_GATE.maxZ]) p.box(0.14, 1.9, 0.14, "#e8453c", { p: [m.maxX, 0.95, z] });
    p.box(0.16, 0.16, L.MEADOW_GATE.maxZ - L.MEADOW_GATE.minZ + 0.3, "#ffd54f", { p: [m.maxX, 1.95, (L.MEADOW_GATE.minZ + L.MEADOW_GATE.maxZ) / 2] });
    // A windsock on a pole in the far corner.
    p.cyl(0.04, 0.05, 2.8, "#b0bec5", { p: [m.minX + 0.7, 1.4, m.minZ + 0.6] }, 8);
    for (let i = 0; i < 4; i++) p.cyl(0.16 - i * 0.025, 0.14 - i * 0.025, 0.22, i % 2 ? "#ffffff" : "#ff7043", { p: [m.minX + 0.85 + i * 0.21, 2.65, m.minZ + 0.6], r: [0, 0, Math.PI / 2] }, 10);
  }

  /** Product and toy decorations in town; hidden until the child makes them. */
  private buildShopDecor() {
    // The kite over the meadow: a face plane, its string down to a peg, and a short tail.
    const kite = new THREE.Group();
    const kiteFace = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 1.0), new THREE.MeshLambertMaterial({ transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }));
    kite.add(kiteFace);
    const k = L.MEADOW_KITE;
    const peg = new THREE.Vector3(L.TOY_MEADOW.maxX - 1.4 - k.x, -k.y, 1.6);
    const string = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, peg.length(), 4), new THREE.MeshBasicMaterial({ color: "#5d4037" }));
    string.position.copy(peg).multiplyScalar(0.5);
    string.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), peg.clone().normalize());
    kite.add(string);
    kite.position.set(k.x, k.y, k.z);
    kite.visible = false;
    this.scene.add(kite);
    // The noticeboard on the verge by the bus stop: two posts, a roof, a cork board (built facing +z
    // in its own frame, then turned by `ry`).
    const nb = L.NOTICEBOARD;
    const stand = new THREE.Group();
    stand.position.set(nb.x, 0, nb.z);
    stand.rotation.y = nb.ry;
    const board = new Parts();
    for (const sx of [-1, 1]) board.box(0.08, 1.9, 0.08, "#6d4c41", { p: [sx * (nb.w / 2 - 0.04), 0.95, 0] });
    // Cork inset 1 cm proud of the frame (the old 5 mm overlap shared faces at a distance).
    board.box(nb.w, 0.95, 0.06, "#8d6e63", { p: [0, 1.38, 0] }).box(nb.w - 0.08, 0.87, 0.02, "#e3c49a", { p: [0, 1.38, 0.035] });
    board.box(nb.w + 0.2, 0.08, 0.3, "#5d4037", { p: [0, 1.92, 0.04], r: [0.25, 0, 0] });
    stand.add(board.mesh(worldMaterial({}, this.districts.shops)));
    const poster = new THREE.Group();
    poster.position.set(0, 1.0, 0.06);
    poster.scale.setScalar(0.88);
    poster.visible = false;
    stand.add(poster);
    this.scene.add(stand);
    // The banner on the gym's front wall, left of the door.
    const gym = L.PLACES.gym;
    const banner = new THREE.Group();
    banner.position.set(L.GYM_BANNER.x, L.GYM_BANNER.top, gym.at.z + 3.6 / 2 + 0.05);
    banner.scale.setScalar(L.GYM_BANNER.scale);
    banner.visible = false;
    this.scene.add(banner);
    const balloon = new THREE.Group();
    balloon.position.set(L.TOWN_BALLOON.x, 0, L.TOWN_BALLOON.z);
    const weight = new Parts();
    weight.cyl(0.09, 0.11, 0.12, "#78909c", { p: [0, 0.06, 0] }, 10);
    balloon.add(weight.mesh(vividMat));
    balloon.visible = false;
    this.scene.add(balloon);
    return { kite, kiteFace, poster, banner, balloon, products: {} };
  }

  /**
   * The child's sign on the graphics shop (a texture at GRAPHICS_SIGN_ASPECT), or null for the blank
   * board. The caller owns the texture; the previous one is disposed here.
   */
  setGraphicsSign(map: THREE.Texture | null) {
    const mat = this.places.graphics.sign.material as THREE.MeshBasicMaterial;
    if (this.graphicsSign && this.graphicsSign !== map) this.graphicsSign.dispose();
    this.graphicsSign = map;
    mat.map = map ?? blankSignTexture();
    mat.needsUpdate = true;
  }

  /** Show the shops' products and toys around town (from the save, on every town visit). */
  setShopDecor(d: TownDecor) {
    const dec = this.decor;
    const kiteMat = dec.kiteFace.material as THREE.MeshLambertMaterial;
    if (kiteMat.map && kiteMat.map !== d.kite) kiteMat.map.dispose();
    kiteMat.map = d.kite;
    kiteMat.needsUpdate = true;
    dec.kite.visible = !!d.kite;
    const place = (kind: ProductKind, holder: THREE.Group, design: Design | null) => {
      dec.products[kind]?.dispose();
      dec.products[kind]?.root.removeFromParent();
      delete dec.products[kind];
      holder.visible = !!design;
      if (!design) return;
      const prod = buildProduct(kind, design);
      holder.add(prod.root);
      dec.products[kind] = prod;
    };
    place("poster", dec.poster, d.poster);
    place("banner", dec.banner, d.banner);
    place("balloon", dec.balloon, d.balloon);
  }

  /** The baseball cutaway breaks the pane; the game keeps it broken once baseball is done (`Game.enterTown`). */
  setWindowBroken(broken: boolean) {
    this.windowWhole.visible = !broken;
    this.windowCracked.visible = broken;
  }

  /**
   * The silent head-scratcher in front of the broken window: free-roam town only, never in a cutaway
   * (the town scene is reused for those), so it is separate from the window's state.
   */
  setOnlooker(visible: boolean) {
    if (visible && !this.onlooker) {
      const { x, z } = L.WINDOW_ONLOOKER;
      const glass = this.schoolWindowAt;
      const person = new Character({ skin: "#edb58b", hair: "#3c3033", hairStyle: "short", shirt: "#9b67bd", legs: "#41647e", shoes: "#55403a" });
      person.place(x, z, Math.atan2(glass.x - x, glass.z - z));
      person.position.y = 0.04;
      person.setBase("scratch");
      person.update(1 / 12);
      this.scene.add(person.root);
      this.onlooker = person;
    }
    if (this.onlooker) this.onlooker.root.visible = visible;
  }

  get windowBroken(): boolean {
    return this.windowCracked.visible;
  }

  get windowOnlookerVisible(): boolean {
    return this.onlooker?.root.visible ?? false;
  }

  /** World centre of the breakable window's glass. */
  get schoolWindowAt(): THREE.Vector3 {
    return this.windowCracked.getWorldPosition(new THREE.Vector3());
  }

  /** Sports-day flags across the schoolyard and a banner on the school. */
  private buildFestival(): THREE.Group {
    const g = new THREE.Group();
    const p = new Parts();
    const colors = ["#e53935", "#fdd835", "#1e88e5", "#43a047", "#ffffff", "#fb8c00", "#8e24aa"];
    for (const [a, c] of L.BUNTING) {
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      const n = Math.floor(len / 0.55);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const sag = Math.sin(Math.PI * t) * 0.6;
        const x = a.x + (c.x - a.x) * t;
        const z = a.z + (c.z - a.z) * t;
        if (i < n) p.box(len / n, 0.02, 0.02, "#eeeeee", { p: [x + (c.x - a.x) / n / 2, L.BUNTING_Y - sag - 0.03, z] });
        if (i > 0 && i < n) p.box(0.32, 0.24, 0.02, colors[i % colors.length], { p: [x, L.BUNTING_Y - sag - 0.17, z] });
      }
    }
    g.add(p.mesh(worldMaterial({}, this.districts.campus)));
    const school = L.PLACES.school;
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 0.62),
      worldBasicMaterial({ map: signTexture("SPORTS DAY  うんどうかい", { w: 1024, h: 152, bg: "#e53935", fg: "#ffffff", border: "#fff59d" }), transparent: true }, this.districts.campus)
    );
    // Centred over the SCHOOL sign (which sits on the school's centre line), between the two
    // upper window blocks (they start 2.1 m either side of centre, the banner is 4.2 m wide).
    banner.position.set(school.at.x, 3.9, school.at.z + school.d / 2 + 0.06);
    g.add(banner);
    return g;
  }

  /** Balloons tied to the zoo gate once the zoo is back. */
  private buildBalloons(): THREE.Group {
    const g = new THREE.Group();
    const gate = ZOO_TOWN_GATE;
    for (const [i, x] of gate.postX.entries()) {
      const p = new Parts();
      for (const [k, [dx, dy, c]] of ([[-0.25, 0.15, "#ef5350"], [0.2, 0.35, "#ffd54f"], [0, 0.7, "#42a5f5"]] as const).entries()) {
        p.sphere(0.24, c, { p: [dx, dy, 0] }, 10, 8);
        p.box(0.01, 0.6 + dy, 0.01, "#eeeeee", { p: [dx * 0.5, dy - 0.45 - k * 0.02, 0] });
      }
      const m = p.mesh(worldMaterial({}, this.districts.zoo));
      m.position.set(x, 3.4, gate.z + 0.35);
      m.userData.phase = i * 1.7;
      g.add(m);
    }
    return g;
  }

  // ------------------------------------------------------------ progress
  get pickables(): THREE.Object3D[] {
    // The closed Pet Shop stays clickable: the click says why it is still closed.
    return Object.values(this.places).map((p) => p.hotspot);
  }

  setPlaceLevel(id: PlaceId, level: number) {
    if (id !== "books" && id !== "pets") this.places[id].uniforms.uRestore.value = level;
  }

  /** Snapshot of the spot uniforms for the debug harness. */
  get spotLevels(): Readonly<Record<SpotId, number>> {
    return Object.fromEntries(SPOT_IDS.map((id) => [id, this.spots[id].uRestore.value])) as Record<SpotId, number>;
  }

  /** A spot's own colour level, for objects an activity adds (the child's bicycle). */
  spotUniforms(id: SpotId): RestoreUniforms {
    return this.spots[id];
  }

  setSpotRestored(id: SpotId, restored: boolean) {
    this.spotWaves.get(id)?.cancel();
    this.spotWaves.delete(id);
    this.spots[id].uRestore.value = restored ? 1 : 0.1;
  }

  async restoreSpot(id: SpotId): Promise<void> {
    const pending = this.spotWaves.get(id);
    if (pending) return pending;
    if (this.spots[id].uRestore.value === 1) return;
    const bounds = new THREE.Box3().setFromObject(this.spotMeshes[id]);
    const from = bounds.getCenter(new THREE.Vector3());
    from.y = bounds.min.y;
    const radius = bounds.max.distanceTo(from) + 0.8;
    const wave = startRestoreWave(this.spots[id], from, radius);
    this.spotWaves.set(id, wave);
    await wave;
    if (this.spotWaves.get(id) === wave) this.spotWaves.delete(id);
  }

  get nav(): NavMap {
    return this.bikeParked ? this.parkedNav : (this.unparkedNav ??= L.townNav(false));
  }

  /**
   * Whether the Pet Shop can be entered (2026-12-15: access only). The building itself always stands in place of
   * the bakery and Mrs. Neko's house, in the cat house's colour until the missing-cat quest restores it; it is
   * never swapped at unlock. Called from the save on every town visit and when the quest finishes.
   */
  setPetShop(open: boolean) {
    this.petOpen = open;
  }

  /** Whether the Pet Shop is open (accessible), shared with the debug harness and place-label filtering. */
  get petShopOpen(): boolean { return this.petOpen; }

  setBikeParked(parked: boolean) {
    this.bikeParked = parked;
    this.bike.visible = parked;
  }

  /** Districts, streets and the town's extras follow restoration. */
  setLife(life: TownLife) {
    const p = life.progress;
    const level = (v: number) => 0.1 + 0.9 * v;
    const shops = (p.store + p.market) / 2;
    const campus = (p.school + p.gym) / 2;
    const all = (p.store + p.school + p.zoo + p.market + p.gym) / 5;
    this.districts.shops.uRestore.value = level(shops);
    this.districts.campus.uRestore.value = level(campus);
    this.districts.zoo.uRestore.value = level(p.zoo);
    this.districts.street.uRestore.value = level(all);
    this.lamps.visible = true;
    this.festival.visible = life.festivalOpen || life.festivalDone;
    this.balloons.visible = p.zoo >= 1;
    this.pinwheelOn = p.toys >= 1;
    if (!this.pinwheelOn) this.pinwheelSpeed = 0;
  }

  /** Semantic state for browser checks. */
  get pinwheelState() {
    return { on: this.pinwheelOn, speed: this.pinwheelSpeed, angle: this.pinwheel.rotation.z };
  }

  /** The map view sees the whole town: push the fog back. */
  setMapMode(on: boolean) {
    const fog = this.scene.fog as THREE.Fog;
    fog.near = on ? 45 : 26;
    fog.far = on ? 95 : 58;
  }

  update(t: number) {
    const dt = Math.min(t - this.lastUpdate, 0.05);
    if (this.onlooker?.root.visible) this.onlooker.update(dt);
    this.lastUpdate = t;
    if (this.pinwheelOn) {
      this.pinwheelSpeed = Math.min(PINWHEEL_SPEED, this.pinwheelSpeed + (PINWHEEL_SPEED / PINWHEEL_RAMP) * dt);
      this.pinwheel.rotation.z -= this.pinwheelSpeed * dt;
    }
    for (const prod of Object.values(this.decor.products)) prod?.update(t);
    if (this.decor.kite.visible) {
      const k = L.MEADOW_KITE;
      this.decor.kite.position.set(k.x + Math.sin(t * 0.5) * 0.4, k.y + Math.sin(t * 0.83) * 0.25, k.z);
      this.decor.kiteFace.rotation.z = Math.sin(t * 1.1) * 0.12;
    }
    if (!this.balloons.visible) return;
    for (const b of this.balloons.children) b.position.y = 4.1 + Math.sin(t * 1.3 + (b.userData.phase as number)) * 0.08;
  }
}
