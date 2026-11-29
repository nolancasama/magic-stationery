/**
 * The two rigid arms of a pair of scissors share one pivot and one entrance (2026-11-29, rework).
 *
 * A scissor arm is a blade plus the handle on the *opposite* side of the screw. The child's drawing is
 * cut by two perpendicular lines through the screw into four sectors; opposite sectors form one arm.
 * The cut is searched, not assumed: the pivot and angle whose cut lines pass through the least ink
 * (for an X-shaped pair, the bisectors through the crossing), so blades and handles are not torn and
 * diagonal drawings work. The snip turns both arms *toward* the scissors' long axis until the blades
 * meet (a drawing drawn wide open really closes), then back to the drawing exactly as drawn.
 */
import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import type { Art } from "../draw/art.ts";
import { animate, ease } from "../world/tween.ts";
import type { Made } from "./made.ts";

interface Point {
  x: number;
  y: number;
}

/** An ink sample; `s` is its stroke, samples of one stroke are in drawing order. */
interface Ink extends Point {
  s: number;
}

/** Arm A's turn (radians) when the blades are closed and when fully open; arm B mirrors it. Rest is 0. */
export interface SnipRange {
  closed: number;
  open: number;
}

export interface ScissorCut {
  /** Normalised canvas coordinates (y down). */
  pivot: Point;
  /** Direction of the first cut line, radians, in y-up drawing space. */
  angle: number;
  /** Each arm as convex polygons in normalised canvas coordinates (y down). */
  arms: [Point[][], Point[][]];
  range: SnipRange;
  /** How open the drawing is: half the angle between the blades, radians. */
  gap: number;
}

const DEG = Math.PI / 180;
/** Total opening of the snip's open pose (both arms together, measured as half-angle). */
const OPEN_HALF = 14 * DEG;

/** Ink sample points in y-up drawing units, every ~1.5% of the drawing's size. */
function inkPoints(art: Art): Ink[] {
  const step = Math.max(art.w, art.h) * 0.015;
  const pts: Ink[] = [];
  art.strokes.forEach((stroke, s) => {
    const p = stroke.p;
    if (p.length === 2) pts.push({ x: p[0], y: art.h - p[1], s });
    for (let i = 2; i + 1 < p.length; i += 2) {
      const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
      for (let k = i === 2 ? 0 : 1; k <= n; k++) pts.push({ x: ax + ((bx - ax) * k) / n, y: art.h - (ay + ((by - ay) * k) / n), s });
    }
  });
  if (pts.length <= 700) return pts;
  const stride = pts.length / 700;
  return Array.from({ length: 700 }, (_, i) => pts[Math.floor(i * stride)]);
}

/** Find the screw and the cut, the arms, and how far the arms turn to close. Pure; unit-tested. */
export function cutScissorArt(art: Art): ScissorCut {
  const pts = inkPoints(art);
  const center = { x: 0.5, y: 0.5 };
  const fallback = (): ScissorCut => {
    const arms = armPolygons(center, Math.PI / 2, art);
    return { pivot: center, angle: Math.PI / 2, arms, range: { closed: -8 * DEG, open: 6 * DEG }, gap: 8 * DEG };
  };
  if (pts.length < 8) return fallback();
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const diag = Math.hypot(maxX - minX, maxY - minY) || 1;
  const hole = diag * 0.09;
  const n = pts.length;
  // Score a cut: a stroke crossing a cut line away from the screw would be torn between the arms
  // (bad). Degenerate cuts (a sector with no blade/handle, or very unequal arms) are not scissors.
  const score = (cx: number, cy: number, angle: number) => {
    const ux = Math.cos(angle), uy = Math.sin(angle);
    let torn = 0, near = 0;
    const quad = [0, 0, 0, 0];
    let prev = -1, prevStroke = -1;
    for (const p of pts) {
      const dx = p.x - cx, dy = p.y - cy;
      const a = dx * ux + dy * uy;
      const b = -dx * uy + dy * ux;
      if (a * a + b * b < hole * hole) {
        near++;
        prev = -1;
        continue;
      }
      const q = (a >= 0 ? 0 : 2) + (b >= 0 ? 0 : 1);
      quad[q]++;
      // Moving into the other arm's sector along one stroke = a tear.
      if (prev >= 0 && p.s === prevStroke && (prev === 0 || prev === 3) !== (q === 0 || q === 3)) torn++;
      prev = q;
      prevStroke = p.s;
    }
    const far = n - near || 1;
    const armA = quad[0] + quad[3], armB = quad[1] + quad[2];
    if (Math.min(...quad) / far < 0.05 || Math.min(armA, armB) / Math.max(armA, armB, 1) < 0.4) return Infinity;
    return torn * 0.05 - 0.15 * (near / n);
  };
  // Candidate screws: where strokes cross (the screw of an X), plus a coarse grid over the middle.
  const candidates: { x: number; y: number; crossing: boolean }[] = [];
  for (const c of crossings(art)) {
    if (c.x < minX + (maxX - minX) * 0.15 || c.x > maxX - (maxX - minX) * 0.15) continue;
    if (c.y < minY + (maxY - minY) * 0.15 || c.y > maxY - (maxY - minY) * 0.15) continue;
    candidates.push({ ...c, crossing: true });
  }
  const G = 11;
  for (let gy = 0; gy < G; gy++) {
    for (let gx = 0; gx < G; gx++) {
      candidates.push({
        x: minX + (maxX - minX) * (0.2 + (0.6 * gx) / (G - 1)),
        y: minY + (maxY - minY) * (0.2 + (0.6 * gy) / (G - 1)),
        crossing: false
      });
    }
  }
  let best: { x: number; y: number; angle: number; score: number } | null = null;
  for (const c of candidates) {
    // Two perpendicular cut lines: angles over a quarter turn cover every partition.
    for (let ai = 0; ai < 12; ai++) {
      const angle = (ai * Math.PI) / 24;
      const v = score(c.x, c.y, angle) - (c.crossing ? 0.1 : 0);
      if (!best || v < best.score) best = { x: c.x, y: c.y, angle, score: v };
    }
  }
  if (!best || !Number.isFinite(best.score)) return fallback();
  // Fine angle around the best cut.
  for (let d = -5; d <= 5; d++) {
    const angle: number = best.angle + (d * 1.5 * Math.PI) / 180;
    const v = score(best.x, best.y, angle);
    if (v < best.score) best = { ...best, angle, score: v };
  }

  // Which cut line do the arms hug (the scissors' long axis)? Measure the far ink's angle from it.
  const ux = Math.cos(best.angle), uy = Math.sin(best.angle);
  const sectors: number[][] = [[], [], [], []];
  for (const p of pts) {
    const dx = p.x - best.x, dy = p.y - best.y;
    const a = dx * ux + dy * uy, b = -dx * uy + dy * ux;
    if (Math.hypot(a, b) < diag * 0.18) continue;
    sectors[(a >= 0 ? 0 : 2) + (b >= 0 ? 0 : 1)].push(Math.atan2(Math.abs(b), Math.abs(a)));
  }
  const mean = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : Math.PI / 4);
  const phi = sectors.map(mean);
  const hugsU = mean(phi) < Math.PI / 4;
  const off = hugsU ? phi : phi.map((v) => Math.PI / 2 - v);
  // Ends of the long axis: along u, sectors {0,1} and {2,3}; along n, sectors {0,2} and {1,3}.
  const ends = hugsU ? [[0, 1], [2, 3]] : [[0, 2], [1, 3]];
  const meet = Math.min(...ends.map(([i, j]) => (off[i] + off[j]) / 2));
  const gap = THREE.MathUtils.clamp(meet * 0.9, 2 * DEG, 32 * DEG);
  // Arm A = sectors where a and b share a sign (0 and 3). Closing toward u turns it clockwise (−);
  // toward n, anticlockwise (+).
  const sign = hugsU ? -1 : 1;
  const range: SnipRange = { closed: sign * gap, open: -sign * Math.max(0, OPEN_HALF - gap) };
  const pivot = { x: (best.x) / art.w, y: 1 - best.y / art.h };
  return { pivot, angle: best.angle, arms: armPolygons(pivot, best.angle, art), range, gap };
}

/** Where segments of the strokes cross (different strokes, or non-adjacent segments of one stroke). */
function crossings(art: Art): Point[] {
  const segs: { ax: number; ay: number; bx: number; by: number; stroke: number; i: number }[] = [];
  art.strokes.forEach((stroke, si) => {
    const p = stroke.p;
    for (let i = 2; i + 1 < p.length; i += 2) {
      segs.push({ ax: p[i - 2], ay: art.h - p[i - 1], bx: p[i], by: art.h - p[i + 1], stroke: si, i });
    }
  });
  const step = Math.max(1, Math.ceil(segs.length / 400));
  const out: Point[] = [];
  for (let s = 0; s < segs.length; s += step) {
    for (let t = s + 1; t < segs.length; t += step) {
      const A = segs[s], B = segs[t];
      if (A.stroke === B.stroke && Math.abs(A.i - B.i) <= 2) continue;
      const rx = A.bx - A.ax, ry = A.by - A.ay, qx = B.bx - B.ax, qy = B.by - B.ay;
      const den = rx * qy - ry * qx;
      if (Math.abs(den) < 1e-9) continue;
      const u = ((B.ax - A.ax) * qy - (B.ay - A.ay) * qx) / den;
      const v = ((B.ax - A.ax) * ry - (B.ay - A.ay) * rx) / den;
      if (u >= 0 && u <= 1 && v >= 0 && v <= 1) out.push({ x: A.ax + rx * u, y: A.ay + ry * u });
      if (out.length >= 120) return out;
    }
  }
  return out;
}

/** The canvas rectangle clipped to each sector; arm A = sectors 0 and 3, arm B = sectors 1 and 2. */
function armPolygons(pivot: Point, angle: number, art: Art): [Point[][], Point[][]] {
  // Work in y-up drawing units so the angle is a true angle, then return normalised y-down points.
  const c = { x: pivot.x * art.w, y: (1 - pivot.y) * art.h };
  const u = { x: Math.cos(angle), y: Math.sin(angle) };
  const nrm = { x: -u.y, y: u.x };
  const rect: Point[] = [{ x: 0, y: 0 }, { x: art.w, y: 0 }, { x: art.w, y: art.h }, { x: 0, y: art.h }];
  const sector = (su: number, sn: number) => {
    let poly = clip(rect, (p) => su * ((p.x - c.x) * u.x + (p.y - c.y) * u.y));
    poly = clip(poly, (p) => sn * ((p.x - c.x) * nrm.x + (p.y - c.y) * nrm.y));
    return poly.map((p) => ({ x: p.x / art.w, y: 1 - p.y / art.h }));
  };
  return [[sector(1, 1), sector(-1, -1)], [sector(1, -1), sector(-1, 1)]];
}

/** Sutherland–Hodgman: keep the part of a convex polygon where `side(p) >= 0`. */
function clip(poly: Point[], side: (p: Point) => number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const sp = side(p), sq = side(q);
    if (sp >= 0) out.push(p);
    if ((sp >= 0) !== (sq >= 0)) {
      const t = sp / (sp - sq);
      out.push({ x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t });
    }
  }
  return out;
}

export function buildDrawnScissorArms(m: Made, art: Art, w: number, h: number, material: THREE.Material) {
  const cut = cutScissorArt(art);
  const { pivot } = cut;
  const mesh = (polys: Point[][], z: number) => {
    const position: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    for (const poly of polys) {
      if (poly.length < 3) continue;
      const start = position.length / 3;
      for (const { x, y } of poly) {
        position.push((x - pivot.x) * w, (pivot.y - y) * h, z);
        uv.push(x, 1 - y);
      }
      for (let k = 1; k + 1 < poly.length; k++) index.push(start, start + k, start + k + 1);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(position, 3));
    geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geometry.setIndex(index);
    return new THREE.Mesh(geometry, material);
  };
  // Arm B sits a hair in front: where closed blades overlap, they layer instead of flickering.
  setScissorArms(m, { x: (pivot.x - 0.5) * w, y: (1 - pivot.y) * h, z: 0 }, mesh(cut.arms[0], 0), mesh(cut.arms[1], 0.0015), cut.range);
}

/** Opening keys: 1 = open pose, 0 = closed pose; the last key returns to the drawing as drawn. */
const KEYS = [
  [0, 0.6, "closing"],
  [0.16, 0, "closed"],
  [0.22, 0, "opening"],
  [0.42, 1, "closing"],
  [0.58, 0, "closed"],
  [0.64, 0, "opening"],
  [0.84, 1, "closing"],
  [1, 0, "closed"],
  [1.06, 0, "opening"],
  [1.26, 0.8, "settling"],
  [1.52, -1, "rest"]
] as const;

export const SNIP_DURATION = KEYS[KEYS.length - 1][0];
const closes = KEYS.filter((key) => key[2] === "closed").map((key) => key[0]);
const currentProgress = new WeakMap<Made, number>();

/** Models mode: the model rests closed; it opens 12° per arm and closes back to rest. */
export const MODEL_SNIP: SnipRange = { closed: 0, open: 12 * DEG };

/** Arm A's turn for an opening key (-1 = rest, as drawn). */
function keyAngle(v: number, range: SnipRange) {
  return v < 0 ? 0 : THREE.MathUtils.lerp(range.closed, range.open, v);
}

/** Sample the same timing in both modes. `opening`: 1 open … 0 closed, -1 rest; `angle`: arm A's turn. */
export function snipPose(progress: number | null, range: SnipRange = MODEL_SNIP) {
  const time = THREE.MathUtils.clamp(progress ?? 1, 0, 1) * SNIP_DURATION;
  const next = KEYS.findIndex(([at]) => at > time + 1e-8);
  if (next < 0) return { progress, opening: -1, angle: 0, phase: "rest" as const };
  const [start, from, phase] = KEYS[next - 1];
  const [end, to] = KEYS[next];
  const k = ease.inOut(Math.max(0, (time - start) / (end - start)));
  const angle = THREE.MathUtils.lerp(keyAngle(from, range), keyAngle(to, range), k);
  const opening = to < 0 ? -1 : THREE.MathUtils.lerp(from, to, k);
  return { progress, opening, angle, phase };
}

/** Both meshes are already expressed in pivot-local space. */
export function setScissorArms(m: Made, pivot: THREE.Vector3Like, meshA: THREE.Mesh, meshB: THREE.Mesh, range: SnipRange = MODEL_SNIP) {
  const armA = new THREE.Group();
  const armB = new THREE.Group();
  armA.name = "scissors-arm-a";
  armB.name = "scissors-arm-b";
  armA.position.copy(pivot);
  armB.position.copy(pivot);
  armA.add(meshA);
  armB.add(meshB);
  m.inner.add(armA, armB);
  m.parts.armA = armA;
  m.parts.armB = armB;
  m.root.userData.snipRange = range;
  Object.defineProperty(m.root.userData, "snipState", { get: () => snipPose(currentProgress.get(m) ?? null, range) });
}

export async function snip(m: Made) {
  const { armA, armB } = m.parts;
  const range: SnipRange = m.root.userData.snipRange ?? MODEL_SNIP;
  const pose = (progress: number) => {
    currentProgress.set(m, progress);
    const angle = snipPose(progress, range).angle;
    armA.rotation.z = angle;
    armB.rotation.z = -angle;
  };
  pose(0);
  let close = 0;
  await animate(SNIP_DURATION, (progress) => {
    pose(progress);
    while (close < closes.length && progress * SNIP_DURATION >= closes[close]) {
      close++;
      audio.snip();
    }
  });
  armA.rotation.z = armB.rotation.z = 0;
  currentProgress.delete(m);
}
