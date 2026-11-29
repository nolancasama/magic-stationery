import * as THREE from "three";
import type { Art } from "../draw/art.ts";
import { Parts, mix, shade } from "../world/parts.ts";
import { textureOf } from "./living.ts";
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

/** The main non-white stroke colour, weighted by the area its pen covers. */
function inkColour(art: Art): string | undefined {
  const amounts = new Map<string, number>();
  for (const stroke of art.strokes) {
    const colour = stroke.c.toLowerCase();
    const rgb = Number.parseInt(colour.slice(1), 16);
    if ((rgb >> 16) >= 246 && ((rgb >> 8) & 255) >= 246 && (rgb & 255) >= 246) continue;
    const width = stroke.w ?? art.lw;
    let length = 0;
    for (let i = 2; i < stroke.p.length; i += 2) {
      length += Math.hypot(stroke.p[i] - stroke.p[i - 2], stroke.p[i + 1] - stroke.p[i - 1]);
    }
    amounts.set(colour, (amounts.get(colour) ?? 0) + (length + width) * width);
  }
  let best: string | undefined;
  let most = 0;
  for (const [colour, amount] of amounts) {
    if (amount > most) [best, most] = [colour, amount];
  }
  return best;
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

function panel(width: number, upper: boolean) {
  const x = width / 2;
  const lower = upper ? SEAM : 0;
  const top = upper ? BAG_HEIGHT : SEAM;
  const bottomRadius = upper ? 0 : 0.012;
  const topRadius = upper ? 0.012 : 0;
  const shape = new THREE.Shape();
  shape.moveTo(-x + bottomRadius, lower);
  shape.lineTo(x - bottomRadius, lower);
  shape.quadraticCurveTo(x, lower, x, lower + bottomRadius);
  shape.lineTo(x, top - topRadius);
  shape.quadraticCurveTo(x, top, x - topRadius, top);
  shape.lineTo(-x + topRadius, top);
  shape.quadraticCurveTo(-x, top, -x, top - topRadius);
  shape.lineTo(-x, lower + bottomRadius);
  shape.quadraticCurveTo(-x, lower, -x + bottomRadius, lower);
  const geo = new THREE.ShapeGeometry(shape, 3);
  const pos = geo.getAttribute("position");
  const uv = geo.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / width + 0.5, pos.getY(i) / BAG_HEIGHT);
  return geo;
}

const panels = new WeakMap<Art, { material: THREE.MeshBasicMaterial; bottom: THREE.BufferGeometry; top: THREE.BufferGeometry }>();

/** The same artwork texture as a flat drawing, mapped across the closed front. */
export function buildDrawnSchoolbag(art: Art, tint: THREE.Color | null, copy = 0): Schoolbag {
  const width = BAG_HEIGHT * THREE.MathUtils.clamp(art.w / art.h, 0.62, 1.23);
  const ink = inkColour(art);
  const base = ink ? new THREE.Color(ink) : tint ?? new THREE.Color("#526692");
  const colour = copy > 0 && tint ? mix(base, tint, 0.18) : base;
  const bag = buildShell(width, width * 0.4, tint, colour, true);
  bag.art = art;
  let shared = panels.get(art);
  if (!shared) {
    shared = {
      material: new THREE.MeshBasicMaterial({ map: textureOf(art), transparent: true, alphaTest: 0.06, toneMapped: false }),
      bottom: panel(width, false),
      top: panel(width, true)
    };
    panels.set(art, shared);
  }
  const front = new THREE.Mesh(shared.bottom, shared.material);
  front.name = "schoolbag-front-art";
  front.position.z = bag.depth / 2 + 0.001;
  bag.inner.add(front);
  const flap = new THREE.Mesh(shared.top, shared.material);
  flap.name = "schoolbag-flap-art";
  flap.position.set(0, -BAG_HEIGHT, bag.depth + 0.001);
  bag.parts.flap.add(flap);
  return bag;
}
