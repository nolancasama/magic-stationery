/**
 * The child's river as geometry (2026-12-12). Pure maths, no three.js: unit-tested.
 *
 * A fixed designer spine runs from the north (the future autumn valley) to the east edge. The drawing only moves
 * the river sideways along it: drawn points are projected onto the spine (arc length s, signed offset d), binned
 * into RIVER_OFFSETS stations, smoothed, curvature-limited and clamped to a corridor. So the child's meanders
 * survive while the farm stays separated and the bus stop, road and lots are never touched.
 *
 * Signed offsets are positive toward the community side (west of the north–south leg, south of the east leg).
 */
import { BRIDGE_AT, LAND, RIVER_CORRIDOR, RIVER_OFFSETS, RIVER_SPINE, RIVER_WIDTH } from "../layout.ts";
import type { RiverParams, XZ } from "./api.ts";

/** Water edge to the top of the bank, where the ground is level again and walking is blocked. */
export const BANK = 0.75;
/** Water surface and channel floor, below the level ground at y = 0. */
export const WATER_Y = -0.2;
export const BED_Y = -0.62;
const STEP = 0.3;

interface Sample { x: number; z: number; s: number; tx: number; tz: number }

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  const t2 = t * t, t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/** Dense, evenly spaced samples along a smooth curve through the points. */
function resample(points: readonly (readonly [number, number])[], step = STEP): Sample[] {
  const fine: [number, number][] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    const n = Math.max(2, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.1));
    for (let k = 0; k < n; k++) fine.push([catmull(p0[0], p1[0], p2[0], p3[0], k / n), catmull(p0[1], p1[1], p2[1], p3[1], k / n)]);
  }
  fine.push([points[points.length - 1][0], points[points.length - 1][1]]);
  const out: Sample[] = [];
  let s = 0, next = 0;
  for (let i = 0; i < fine.length; i++) {
    if (i) s += Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]);
    if (s + 1e-9 >= next || i === fine.length - 1) { out.push({ x: fine[i][0], z: fine[i][1], s, tx: 0, tz: 0 }); next += step; }
  }
  for (let i = 0; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    out[i].tx = (b.x - a.x) / len; out[i].tz = (b.z - a.z) / len;
  }
  return out;
}

const SPINE = resample(RIVER_SPINE);
const SPINE_LENGTH = SPINE[SPINE.length - 1].s;

/** Arc length where the spine enters (north edge) and leaves (east edge) the land, with a little run-out. */
function activeSpan() {
  let s0 = 0, s1 = SPINE_LENGTH;
  for (const p of SPINE) if (p.z <= LAND.minZ - 2) s0 = p.s;
  for (const p of SPINE) if (p.x >= LAND.maxX + 2) { s1 = p.s; break; }
  return { s0, s1 };
}
export const ACTIVE = activeSpan();

function spineAt(s: number): Sample {
  const f = Math.max(0, Math.min(SPINE.length - 1, s / STEP));
  const i = Math.min(SPINE.length - 2, Math.floor(f)), t = f - i;
  const a = SPINE[i], b = SPINE[i + 1];
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, s, tx: a.tx + (b.tx - a.tx) * t, tz: a.tz + (b.tz - a.tz) * t };
}

export function stationS(k: number) { return ACTIVE.s0 + (ACTIVE.s1 - ACTIVE.s0) * k / (RIVER_OFFSETS - 1); }

/** How far sideways the drawing may move the river here: wide on the north–south leg, narrow by the road. */
export function corridorAt(s: number) {
  const p = spineAt(s);
  const eastness = Math.min(1, Math.abs(p.tx) * 1.25);
  return RIVER_CORRIDOR.northSouth + (RIVER_CORRIDOR.east - RIVER_CORRIDOR.northSouth) * eastness;
}

/** Nearest spine sample within the active span (the river beyond the land never takes the drawing). */
function project(x: number, z: number) {
  let best = SPINE[0], bestD = Infinity;
  for (const p of SPINE) {
    if (p.s < ACTIVE.s0 || p.s > ACTIVE.s1) continue;
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < bestD) { bestD = d; best = p; }
  }
  // Normal (-tz, tx) points to the community side on both legs.
  return { s: best.s, d: (x - best.x) * -best.tz + (z - best.z) * best.tx, distance: Math.sqrt(bestD) };
}

export type RiverFit = { ok: true; params: RiverParams; coverage: number } | { ok: false; coverage: number };

/**
 * Fits drawn points (world x/z, in drawing order or not) to river offsets. Forgiving: gaps are interpolated,
 * wobbles smoothed, bends limited, sideways overshoot clamped. Refuses only a drawing that covers too little
 * of the way from the hills to the side (`coverage` < 0.45).
 */
export function fitRiver(points: readonly XZ[]): RiverFit {
  const sum = new Float64Array(RIVER_OFFSETS), weight = new Float64Array(RIVER_OFFSETS);
  const spacing = (ACTIVE.s1 - ACTIVE.s0) / (RIVER_OFFSETS - 1);
  for (const { x, z } of points) {
    const p = project(x, z);
    const limit = corridorAt(p.s);
    if (Math.abs(p.d) > limit * 3 + 2) continue; // far from any sensible river: ignore, don't distort
    const f = (p.s - ACTIVE.s0) / spacing;
    for (let k = Math.floor(f) - 1; k <= Math.ceil(f) + 1; k++) {
      if (k < 0 || k >= RIVER_OFFSETS) continue;
      const w = Math.max(0, 1 - Math.abs(f - k) / 1.5);
      sum[k] += Math.max(-limit * 1.4, Math.min(limit * 1.4, p.d)) * w;
      weight[k] += w;
    }
  }
  const known: number[] = [];
  for (let k = 0; k < RIVER_OFFSETS; k++) if (weight[k] > 0.05) known.push(k);
  const coverage = known.length / RIVER_OFFSETS;
  if (coverage < 0.45) return { ok: false, coverage };
  const raw = Array.from({ length: RIVER_OFFSETS }, (_, k) => weight[k] > 0.05 ? sum[k] / weight[k] : NaN);
  // Gaps: linear between known stations; ends hold the nearest known value (then ease to the fixed entry/exit).
  for (let k = 0; k < RIVER_OFFSETS; k++) {
    if (!Number.isNaN(raw[k])) continue;
    const prev = known.filter((i) => i < k).pop(), next = known.find((i) => i > k);
    raw[k] = prev === undefined ? raw[next!] : next === undefined ? raw[prev] : raw[prev] + (raw[next] - raw[prev]) * (k - prev) / (next - prev);
  }
  return { ok: true, params: { v: 1, offsets: shapeOffsets(raw) }, coverage };
}

/** Smooth, limit curvature, clamp to the corridor and ease the ends to zero. Idempotent enough to re-run on load. */
export function shapeOffsets(raw: readonly number[]): number[] {
  let o = raw.map((value) => Number.isFinite(value) ? value : 0);
  for (let pass = 0; pass < 2; pass++) {
    o = o.map((value, k) => k === 0 || k === o.length - 1 ? value : (o[k - 1] + 2 * value + o[k + 1]) / 4);
  }
  const ease = (k: number) => {
    const edge = Math.min(k, RIVER_OFFSETS - 1 - k) / 4;
    return edge >= 1 ? 1 : edge * edge * (3 - 2 * edge);
  };
  for (let pass = 0; pass < 24; pass++) {
    for (let k = 0; k < o.length; k++) {
      const limit = corridorAt(stationS(k)) * ease(k);
      o[k] = Math.max(-limit, Math.min(limit, o[k]));
    }
    // Bend limit: a second difference above MAX_BEND is relaxed toward its neighbours.
    let calm = true;
    for (let k = 1; k < o.length - 1; k++) {
      const bend = o[k - 1] - 2 * o[k] + o[k + 1];
      if (Math.abs(bend) > MAX_BEND) { o[k] += (bend - Math.sign(bend) * MAX_BEND) * 0.5; calm = false; }
    }
    if (calm && pass > 2) break;
  }
  return o.map((value) => Math.round(value * 1000) / 1000);
}
const MAX_BEND = 0.42;

export interface RiverPoint { x: number; z: number; s: number; tx: number; tz: number; nx: number; nz: number; width: number }

function offsetAt(offsets: readonly number[], s: number) {
  if (s <= ACTIVE.s0 || s >= ACTIVE.s1) return 0;
  const f = (s - ACTIVE.s0) / (ACTIVE.s1 - ACTIVE.s0) * (RIVER_OFFSETS - 1);
  const i = Math.min(RIVER_OFFSETS - 2, Math.floor(f)), t = f - i;
  const u = t * t * (3 - 2 * t);
  return offsets[i] + (offsets[i + 1] - offsets[i]) * u;
}

/** Gentle seeded width variation (2.2–3.0 m), narrower where the river runs close to the road. */
function widthAt(s: number, seed: number) {
  const mid = (RIVER_WIDTH.min + RIVER_WIDTH.max) / 2, amp = (RIVER_WIDTH.max - RIVER_WIDTH.min) / 2;
  const wave = Math.sin(s * 0.19 + seed) * 0.65 + Math.sin(s * 0.47 + seed * 2.3) * 0.35;
  const near = spineAt(s).tx > 0.8 ? 0.88 : 1;
  return (mid + amp * wave) * near;
}

/** The built river: dense centre line, widths, queries for ground carving, navigation, bridge and banks. */
export class RiverShape {
  readonly points: RiverPoint[] = [];
  readonly length: number;
  private readonly grid = new Map<number, number[]>();

  constructor(readonly params: RiverParams) {
    const seed = params.offsets.reduce((a, b, i) => a + b * (i + 1), 0) % 6.283;
    const raw: [number, number][] = [];
    for (let s = 0; s <= SPINE_LENGTH; s += STEP) {
      const p = spineAt(s), d = offsetAt(params.offsets, s);
      raw.push([p.x - p.tz * d, p.z + p.tx * d]);
    }
    const centre = resample(raw, 0.35);
    for (const c of centre) {
      this.points.push({ ...c, nx: -c.tz, nz: c.tx, width: widthAt(c.s, seed) });
    }
    this.length = centre[centre.length - 1].s;
    this.points.forEach((p, i) => {
      const key = this.cell(p.x, p.z);
      (this.grid.get(key) ?? this.grid.set(key, []).get(key)!).push(i);
    });
  }

  private cell(x: number, z: number) { return Math.floor(x / 4) * 100003 + Math.floor(z / 4); }

  /** Nearest centre point and signed distance from it (positive = community side). Null beyond `reach`. */
  nearest(x: number, z: number, reach = 6): { point: RiverPoint; d: number; distance: number } | null {
    let best = -1, bestD = reach * reach;
    const r = Math.ceil(reach / 4);
    const cx = Math.floor(x / 4), cz = Math.floor(z / 4);
    for (let i = -r; i <= r; i++) for (let j = -r; j <= r; j++) {
      for (const index of this.grid.get((cx + i) * 100003 + cz + j) ?? []) {
        const p = this.points[index], d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestD) { bestD = d; best = index; }
      }
    }
    if (best < 0) return null;
    const point = this.points[best];
    return { point, d: (x - point.x) * point.nx + (z - point.z) * point.nz, distance: Math.sqrt(bestD) };
  }

  /** Ground height for the carved channel: level ground, a soft bank, then the bed. */
  carve(x: number, z: number): number {
    const near = this.nearest(x, z, RIVER_WIDTH.max / 2 + BANK + 0.6);
    if (!near) return 0;
    const half = near.point.width / 2;
    const t = (near.distance - (half - 0.35)) / (BANK + 0.35);
    if (t >= 1) return 0;
    if (t <= 0) return BED_Y;
    const u = t * t * (3 - 2 * t);
    return BED_Y * (1 - u);
  }

  /** Point on the river at arc length s. */
  at(s: number): RiverPoint {
    const f = Math.max(0, Math.min(this.points.length - 1, s / 0.35));
    return this.points[Math.round(f)];
  }

  /** Walking stops at the top of the bank. Segments thinned to ~1 m, radius = half width + bank. */
  capsules(): { ax: number; az: number; bx: number; bz: number; r: number }[] {
    const out = [];
    for (let i = 0; i + 3 < this.points.length; i += 3) {
      const a = this.points[i], b = this.points[i + 3];
      out.push({ ax: a.x, az: a.z, bx: b.x, bz: b.z, r: Math.max(a.width, b.width) / 2 + BANK - 0.1 });
    }
    return out;
  }

  /** The fixed crossing: the river point nearest BRIDGE_AT; ends are on level ground past each bank. */
  bridgeSite() {
    let best = this.points[0], bestD = Infinity;
    for (const p of this.points) {
      const d = (p.x - BRIDGE_AT.x) ** 2 + (p.z - BRIDGE_AT.z) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    const reach = best.width / 2 + BANK + 0.55;
    return {
      centre: { x: best.x, z: best.z },
      /** Unit vector across the river, pointing to the community side. */
      across: { x: best.nx, z: best.nz },
      span: reach * 2,
      water: best.width,
      community: { x: best.x + best.nx * reach, z: best.z + best.nz * reach },
      farm: { x: best.x - best.nx * reach, z: best.z - best.nz * reach }
    };
  }

  /** Points on the community bank of the north–south leg between two z values, `back` metres from the water. */
  bank(fromZ: number, toZ: number, back: number, step = 0.5): RiverPoint[] {
    return this.points.filter((p, i) => i % Math.max(1, Math.round(step / 0.35)) === 0 && p.z >= fromZ && p.z <= toZ && Math.abs(p.tz) > 0.6)
      .map((p) => ({ ...p, x: p.x + p.nx * (p.width / 2 + BANK + back), z: p.z + p.nz * (p.width / 2 + BANK + back) }));
  }
}

/** A straight-down-the-spine river: the default when nothing usable was drawn (never shown before creation). */
export function defaultRiverParams(): RiverParams { return { v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) }; }
