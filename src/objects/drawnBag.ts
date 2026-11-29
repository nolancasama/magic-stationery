/**
 * The models-mode schoolbag: a body with depth and a flap on a real hinge (Taro's packing opens it).
 * Drawing mode uses the child's flat drawing instead (the 3D drawn bag was reverted 2026-11-29).
 */
import * as THREE from "three";
import type { Art } from "../draw/art.ts";
import { Parts, mix, shade } from "../world/parts.ts";
import { addMesh, made, type Made } from "./made.ts";

export const BAG_HEIGHT = 0.46;
// The flap's front drop is taller than the bag is deep: at 110 deg its lower edge still overhangs the
// opening, so it swings back to 140 deg (clear for every clamped width).
export const BAG_OPEN_ANGLE = -THREE.MathUtils.degToRad(140);
const SEAM = BAG_HEIGHT * 0.6;

export interface Schoolbag extends Made {
  width: number;
  depth: number;
  art?: Art;
}

/** Build the body as an open container, with the front of the lid on the hinge. */
function buildShell(width: number, depth: number, tint: THREE.Color | null, colour: THREE.Color, drawn: boolean): Schoolbag {
  const bag = { ...made("schoolbag", BAG_HEIGHT, tint), width, depth };
  const back = -depth / 2;
  const front = depth / 2;
  const wall = 0.019;
  const dark = shade(colour, 0.77);
  const facing = drawn ? mix(colour, "#ffffff", 0.76) : dark;
  const lip = drawn ? SEAM : 0.11;
  const rim = 0.016;
  const body = new Parts();
  body.rbox(width, 0.042, depth, 0.013, dark, { p: [0, 0.021, 0] }, 1);
  body.rbox(width, BAG_HEIGHT, wall, 0.008, colour, { p: [0, BAG_HEIGHT / 2, back + wall / 2] }, 1);
  body.rbox(width, SEAM, wall, 0.008, drawn ? facing : colour, { p: [0, SEAM / 2, front - wall / 2 - (drawn ? 0 : 0.022)] }, 1);
  for (const side of [-1, 1]) {
    body.rbox(wall, BAG_HEIGHT - rim - 0.02, depth - 2 * wall, 0.008, colour,
      { p: [side * (width - wall) / 2, (BAG_HEIGHT - rim + 0.02) / 2, 0] }, 1);
    const x = side * Math.min(0.11, width * 0.26);
    const strap = new THREE.CatmullRomCurve3([
      new THREE.Vector3(x, 0.4, back + 0.004),
      new THREE.Vector3(x, 0.36, back - 0.047),
      new THREE.Vector3(x, 0.15, back - 0.046),
      new THREE.Vector3(x, 0.063, back + 0.004)
    ]);
    body.add(new THREE.TubeGeometry(strap, 7, 0.017, 6), shade(colour, 0.63));
    if (!drawn) body.torus(0.022, 0.008, "#f4c542", { p: [side * (width / 2 + 0.004), 0.16, 0.02], r: [0, Math.PI / 2, 0] }, Math.PI * 2, 4, 10);
  }
  body.torus(0.05, 0.009, dark, { p: [0, BAG_HEIGHT, back + 0.022] }, Math.PI, 5, 12);
  addMesh(bag, body, "body");

  const lid = new Parts();
  lid.rbox(width, rim, depth, 0.007, dark, { p: [0, BAG_HEIGHT - rim / 2, 0] }, 1);
  lid.rbox(width, BAG_HEIGHT - lip, wall, 0.008, facing, { p: [0, (BAG_HEIGHT + lip) / 2, front - wall / 2] }, 1);
  if (!drawn) {
    lid.rbox(0.07, 0.05, 0.015, 0.007, "#f4c542", { p: [0, 0.135, front + 0.005] }, 1);
    lid.box(0.3, 0.01, 0.006, mix(colour, "#ffffff", 0.35), { p: [0, 0.42, front + 0.003] });
  }
  const hinge = addMesh(bag, lid, "flap", { x: 0, y: BAG_HEIGHT, z: back });
  hinge.name = "schoolbag-flap";
  return bag;
}

/** The original randoseru colours and trim, with a working lid and opening. */
export function buildSchoolbag(tint: THREE.Color | null): Schoolbag {
  return buildShell(0.36, 0.2, tint, tint ?? new THREE.Color("#d32f2f"), false);
}
