/**
 * Level 5 models: soccer ball, basketball, hoop (ring and net), racket, bat,
 * and the small balls the people play with. Chunky primitives in the same toy
 * style as the stationery. They are the faint "missing" outlines in the gym and,
 * in models mode (?models=1), the equipment itself. Origin at the bottom, +Z front.
 */
import * as THREE from "three";
import { vividMat } from "../world/materials.ts";
import { Parts, shade } from "../world/parts.ts";
import { addMesh, made, type Made } from "./made.ts";

const col = (tint: THREE.Color | null, fallback: string) => (tint ? "#" + tint.getHexString() : fallback);

export function buildSoccerBall(tint: THREE.Color | null): Made {
  const m = made("soccerBall", 0.3, tint);
  const c = col(tint, "#fafafa");
  const p = new Parts();
  p.sphere(0.15, c, { p: [0, 0.15, 0] }, 16, 12);
  // Dark patches around the ball.
  for (const [x, y, z] of [[0, 0.15, 0.148], [0.14, 0.2, 0.04], [-0.14, 0.2, 0.04], [0.08, 0.04, 0.1], [-0.08, 0.04, 0.1], [0, 0.29, 0.03], [0, 0.15, -0.148]] as const)
    p.sphere(0.045, "#263238", { p: [x, y, z], s: [1, 1, 0.35] }, 6, 4);
  addMesh(m, p);
  return m;
}

export function buildBasketball(tint: THREE.Color | null): Made {
  const m = made("basketball", 0.3, tint);
  const c = col(tint, "#ef6c00");
  const p = new Parts();
  p.sphere(0.15, c, { p: [0, 0.15, 0] }, 16, 12);
  p.torus(0.151, 0.005, shade(c, 0.4), { p: [0, 0.15, 0] }, Math.PI * 2, 4, 24);
  p.torus(0.151, 0.005, shade(c, 0.4), { p: [0, 0.15, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 4, 24);
  p.torus(0.151, 0.005, shade(c, 0.4), { p: [0, 0.15, 0], r: [0, Math.PI / 2, 0] }, Math.PI * 2, 4, 24);
  addMesh(m, p);
  return m;
}

/**
 * Hoop placement (2026-12-19). A hoop's root sits under its rim centre; the backboard's front
 * face is this far behind the root. The widest hoop drawing (fit 0.5 m, a circular rim) has a
 * 0.25 m radius, so 0.30 m keeps every rim and net in front of the board, and the mounting
 * bracket bridges the rest. The gym derives its ring positions from this.
 */
export const HOOP_BOARD_BEHIND_ROOT = 0.3;

/**
 * The steel mounting bracket from the backboard to the back of a rim: a plate on the board,
 * an arm under the rim's back edge and a brace below it. Root coordinates (+Z front, board at
 * -HOOP_BOARD_BEHIND_ROOT). `rimBackZ` is the rim tube's rearmost point, `rimBottomY` its
 * underside and `tube` its thickness; the arm reaches half a tube under the rim so they meet.
 */
export function addHoopBracket(p: Parts, rimBackZ: number, rimBottomY: number, tube: number) {
  const steel = "#78909c";
  // 4 mm proud of the board, over the painted target square.
  const boardZ = -HOOP_BOARD_BEHIND_ROOT + 0.004;
  const tip = Math.min(rimBackZ + tube * 0.5, -0.02);
  const armH = 0.026;
  const armY = rimBottomY - armH / 2;
  p.box(0.15, 0.08, 0.012, steel, { p: [0, armY - 0.012, boardZ + 0.006] });
  const len = Math.max(0.01, tip - boardZ);
  p.box(0.05, armH, len, steel, { p: [0, armY, boardZ + len / 2] });
  // Brace: from the plate's foot up to the middle of the arm.
  const ay = armY - 0.045, az = boardZ + 0.012, by = armY - armH / 2, bz = boardZ + len * 0.6;
  const strut = Math.hypot(by - ay, bz - az);
  p.box(0.03, strut, 0.018, steel, { p: [0, (ay + by) / 2, (az + bz) / 2], r: [Math.atan2(bz - az, by - ay), 0, 0] });
}

/** A ring with its net hanging below and its bracket to the backboard (origin at the bottom of the net). */
export function buildHoop(tint: THREE.Color | null): Made {
  const m = made("hoop", 0.5, tint);
  const c = col(tint, "#e53935");
  const p = new Parts();
  p.torus(0.2, 0.018, c, { p: [0, 0.48, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 6, 24);
  addHoopBracket(p, -0.218, 0.48 - 0.018, 0.036);
  // The net: strands narrowing towards the bottom.
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const top = new THREE.Vector3(Math.cos(a) * 0.19, 0.47, Math.sin(a) * 0.19);
    const bot = new THREE.Vector3(Math.cos(a + 0.4) * 0.11, 0.08, Math.sin(a + 0.4) * 0.11);
    const mid = top.clone().add(bot).multiplyScalar(0.5);
    const len = top.distanceTo(bot);
    const dir = bot.clone().sub(top).normalize();
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const e = new THREE.Euler().setFromQuaternion(q);
    p.cyl(0.006, 0.006, len, "#fafafa", { p: [mid.x, mid.y, mid.z], r: [e.x, e.y, e.z] }, 4);
  }
  p.torus(0.11, 0.006, "#fafafa", { p: [0, 0.08, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 4, 16);
  addMesh(m, p);
  return m;
}

/** A badminton racket (2026-11-29, was tennis): grip, long thin shaft, small oval head. */
export function buildRacket(tint: THREE.Color | null): Made {
  const m = made("racket", 0.66, tint);
  const c = col(tint, "#1e88e5");
  const p = new Parts();
  // Grip at the bottom, then the long shaft and the small head above.
  p.cyl(0.017, 0.019, 0.18, "#37474f", { p: [0, 0.09, 0] }, 8);
  p.cyl(0.006, 0.006, 0.26, "#cfd8dc", { p: [0, 0.31, 0] }, 6);
  p.cyl(0.012, 0.008, 0.04, c, { p: [0, 0.45, 0] }, 6);
  p.torus(0.085, 0.008, c, { p: [0, 0.555, 0], s: [1, 1.25, 1] }, Math.PI * 2, 6, 22);
  for (let i = -3; i <= 3; i++) p.box(0.002, 0.2 * Math.sqrt(1 - (i / 3.6) ** 2), 0.002, "#eceff1", { p: [i * 0.022, 0.555, 0] });
  for (let i = -4; i <= 4; i++) p.box(0.16 * Math.sqrt(1 - (i / 4.6) ** 2), 0.002, 0.002, "#eceff1", { p: [0, 0.555 + i * 0.022, 0] });
  addMesh(m, p);
  return m;
}

/**
 * A shuttlecock: white cork with a skirt of feathers. Origin at the cork; the skirt opens
 * along +y (it flies cork first, so point -y along the flight).
 */
export function buildShuttlecock(): THREE.Group {
  const p = new Parts();
  p.sphere(0.022, "#fafafa", { p: [0, 0, 0], s: [1, 0.8, 1] }, 10, 6);
  p.cyl(0.023, 0.023, 0.012, "#e53935", { p: [0, 0.012, 0] }, 10);
  // The skirt: a ring of feather vanes and two rims.
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    p.box(0.018, 0.075, 0.003, "#ffffff", { p: [Math.sin(a) * 0.035, 0.055, Math.cos(a) * 0.035], r: [Math.cos(a) * 0.35, a, -Math.sin(a) * 0.35] });
  }
  p.torus(0.026, 0.002, "#eceff1", { p: [0, 0.035, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 4, 16);
  p.torus(0.048, 0.002, "#eceff1", { p: [0, 0.09, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 4, 16);
  const g = new THREE.Group();
  g.add(p.mesh(vividMat));
  return g;
}

export function buildBat(tint: THREE.Color | null): Made {
  const m = made("bat", 0.8, tint);
  const c = col(tint, "#c69a6d");
  const p = new Parts();
  // Handle at the bottom, thickening towards the top.
  p.cyl(0.022, 0.022, 0.03, shade(c, 0.7), { p: [0, 0.015, 0] }, 10);
  p.cyl(0.05, 0.018, 0.75, c, { p: [0, 0.405, 0] }, 12);
  p.sphere(0.05, c, { p: [0, 0.78, 0], s: [1, 0.5, 1] }, 10, 6);
  addMesh(m, p);
  return m;
}

/** The small balls people play with (baseball: white). Origin at the centre. */
export function buildPlayBall(color: string, r = 0.05): THREE.Mesh {
  const p = new Parts();
  p.sphere(r, color, {}, 12, 8);
  if (color === "#fafafa") p.torus(r * 0.98, r * 0.08, "#e53935", { r: [0, 0, 0.5] }, Math.PI * 2, 4, 16);
  return p.mesh(vividMat);
}

/** Append the freestanding schoolyard goal to the campus batch, with its mouth facing -X. */
export function addSchoolyardGoal(p: Parts, x: number, z: number) {
  const halfWidth = 1;
  const top = 1.3;
  const depth = 0.6;
  const base = 0.085;
  const shoulder = 0.68;
  const frame = "#ffffff";
  const net = "#e8e8e8";
  const line = 0.012;
  const side = (ax: number, ay: number, bx: number, by: number, dz: number, radius: number) => {
    p.cyl(radius, radius, Math.hypot(bx - ax, by - ay), frame, {
      p: [x + (ax + bx) / 2, (ay + by) / 2, z + dz],
      r: [0, 0, -Math.atan2(bx - ax, by - ay)]
    }, 6);
  };
  const across = (dx: number, y: number, radius: number) =>
    p.cyl(radius, radius, halfWidth * 2, frame, { p: [x + dx, y, z], r: [Math.PI / 2, 0, 0] }, 6);

  across(0, top, 0.05);
  across(depth, base, 0.04);
  for (const dz of [-halfWidth, halfWidth]) {
    side(0, base, 0, top, dz, 0.05);
    side(0, base, depth, base, dz, 0.04);
    side(depth, base, depth, shoulder, dz, 0.035);
    side(depth, shoulder, 0, top, dz, 0.035);
    for (const dx of [0, depth]) p.box(0.096, 0.052, 0.12, "#546e7a", { p: [x + dx, 0.066, z + dz] });
  }

  const backAt = (y: number) => depth * Math.min(1, (top - y) / (top - shoulder));
  for (let strand = 1; strand < 8; strand++) {
    const strandZ = z - halfWidth + strand * halfWidth / 4;
    p.box(line, shoulder - base, line, net, { p: [x + depth, (base + shoulder) / 2, strandZ] });
    p.box(line, Math.hypot(depth, top - shoulder), line, net, {
      p: [x + depth / 2, (top + shoulder) / 2, strandZ],
      r: [0, 0, Math.atan2(depth, top - shoulder)]
    });
  }
  for (const y of [0.27, 0.49, shoulder, 0.89, 1.1]) {
    const dx = backAt(y);
    p.box(line, line, halfWidth * 2, net, { p: [x + dx, y, z] });
    for (const dz of [-halfWidth, halfWidth]) p.box(dx, line, line, net, { p: [x + dx / 2, y, z + dz] });
  }
  for (const dz of [-halfWidth, halfWidth]) for (const fraction of [1 / 3, 2 / 3]) {
    const y = top - fraction * (top - shoulder);
    p.box(line, y - base, line, net, { p: [x + depth * fraction, (y + base) / 2, z + dz] });
  }
}
