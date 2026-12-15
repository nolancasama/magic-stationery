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
import { BRIDGE_AT, LAND, RIVER_CORRIDOR, RIVER_OFFSETS, RIVER_SPINE, RIVER_STATIONS_V2, RIVER_WIDTH } from "../layout.ts";
import type { BridgeParams, RiverParams, XZ } from "./api.ts";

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

export function stationS(k: number, stations = RIVER_OFFSETS) { return ACTIVE.s0 + (ACTIVE.s1 - ACTIVE.s0) * k / (stations - 1); }

/** How far sideways the drawing may move the river here: wide on the north–south leg, narrow by the road. */
export function corridorAt(s: number) {
  const p = spineAt(s);
  const eastness = Math.min(1, Math.abs(p.tx) * 1.25);
  return RIVER_CORRIDOR.northSouth + (RIVER_CORRIDOR.east - RIVER_CORRIDOR.northSouth) * eastness;
}

/**
 * Nearest spine sample within the active span (the river beyond the land never takes the drawing). `beyond` is
 * true when the point lies along the spine past either end of that span (paint in the drawing corridor's run-out).
 */
function project(x: number, z: number) {
  let best = SPINE[0], bestD = Infinity, anyS = 0, anyD = Infinity;
  for (const p of SPINE) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2;
    if (d < anyD) { anyD = d; anyS = p.s; }
    if (p.s < ACTIVE.s0 || p.s > ACTIVE.s1) continue;
    if (d < bestD) { bestD = d; best = p; }
  }
  // Normal (-tz, tx) points to the community side on both legs.
  return { s: best.s, d: (x - best.x) * -best.tz + (z - best.z) * best.tx, distance: Math.sqrt(bestD),
    beyond: anyS < ACTIVE.s0 - 0.5 || anyS > ACTIVE.s1 + 0.5 };
}

/**
 * The drawing corridor runs on past the fitted span to beyond the landscape view's top and right edges (2026-12-15
 * second pass: the guide used to stop short inside the screen). Only the guide and the brush clip use the run-out;
 * the fit's stations (and so every saved river) still span ACTIVE, and the built river already continues along the
 * spine past both ends. North it stops on the valley floor, short of the source (RIVER_SOURCE_Z), so the hill is
 * never painted.
 */
const RUN_OUT = { north: 14, east: 18 } as const;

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

// ───────────── v2: painted on the land (2026-12-13) ─────────────

/** One brush dab of the water brush, world metres. */
export interface Dab extends XZ { r: number }
/** The child's widths are kept inside these (narrower is a ditch, wider floods the banks). */
export const WIDTH_V2 = { min: 1.6, max: 3.8 } as const;
/** How far the water may reach from the spine: the v1 corridor plus its widest half-river. */
const reachAt = (s: number) => corridorAt(s) + RIVER_WIDTH.max / 2;

/** Cached painting boundary, sampled from the same variable reach used by the fit. */
const CORRIDOR_POLYGON: XZ[] = (() => {
  const left: XZ[] = [], right: XZ[] = [];
  const from = ACTIVE.s0 - RUN_OUT.north, to = Math.min(SPINE_LENGTH, ACTIVE.s1 + RUN_OUT.east);
  const count = Math.ceil((to - from) / 0.6);
  for (let i = 0; i <= count; i++) {
    const s = from + (to - from) * i / count;
    const p = spineAt(s), length = Math.hypot(p.tx, p.tz), r = reachAt(s);
    const nx = -p.tz / length, nz = p.tx / length;
    left.push({ x: p.x + nx * r, z: p.z + nz * r });
    right.push({ x: p.x - nx * r, z: p.z - nz * r });
  }
  return left.concat(right.reverse());
})();

export function riverCorridor() {
  return { polygon: CORRIDOR_POLYGON, inside: corridorInside, clearance: corridorClearance };
}

function corridorClearance(x: number, z: number) {
  let distance = Infinity;
  for (let i = 0; i < CORRIDOR_POLYGON.length; i++) {
    const a = CORRIDOR_POLYGON[i], b = CORRIDOR_POLYGON[(i + 1) % CORRIDOR_POLYGON.length];
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    distance = Math.min(distance, Math.hypot(x - a.x - t * dx, z - a.z - t * dz));
  }
  return distance;
}

function corridorInside(x: number, z: number) {
  let inside = false;
  for (let i = 0, j = CORRIDOR_POLYGON.length - 1; i < CORRIDOR_POLYGON.length; j = i++) {
    const a = CORRIDOR_POLYGON[i], b = CORRIDOR_POLYGON[j];
    if ((a.z > z) !== (b.z > z) && x < (b.x - a.x) * (z - a.z) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside || corridorClearance(x, z) < 1e-8;
}
const MAX_BEND_V2 = 0.84;
const MAX_WIDTH_STEP = 0.32;
const END_EASE = 5;

/**
 * Fits painted dabs to a v2 river: per station, the painted span across the spine gives the centre and the width.
 * Kept: bends (bend limit twice v1's), width changes, small irregularities. Corrected: gaps (linear), the ends
 * (eased into the fixed entry and exit), and anything beyond the corridor.
 */
export function fitRiverV2(dabs: readonly Dab[]): RiverFit {
  const n = RIVER_STATIONS_V2;
  const lo = new Float64Array(n).fill(Infinity), hi = new Float64Array(n).fill(-Infinity);
  const spacing = (ACTIVE.s1 - ACTIVE.s0) / (n - 1);
  for (const { x, z, r } of dabs) {
    const p = project(x, z);
    if (p.distance > reachAt(p.s) * 2 + 3) continue; // a stray mark far from any river: ignore, don't distort
    // Paint in the run-out past the land: the river there follows the spine (and eases into it), never the ends.
    if (p.beyond) continue;
    // Only the dab's middle counts: its rim would read as a narrow river where the stroke merely ended.
    const f = (p.s - ACTIVE.s0) / spacing, reach = r * 0.7 / spacing;
    for (let k = Math.ceil(f - reach); k <= Math.floor(f + reach); k++) {
      if (k < 0 || k >= n) continue;
      const along = (k - f) * spacing, half = Math.sqrt(Math.max(0, r * r - along * along));
      lo[k] = Math.min(lo[k], p.d - half);
      hi[k] = Math.max(hi[k], p.d + half);
    }
  }
  const known: number[] = [];
  for (let k = 0; k < n; k++) if (Number.isFinite(lo[k])) known.push(k);
  const coverage = known.length / n;
  if (coverage < 0.45) return { ok: false, coverage };
  const centre = Array.from({ length: n }, (_, k) => Number.isFinite(lo[k]) ? (lo[k] + hi[k]) / 2 : NaN);
  const width = Array.from({ length: n }, (_, k) => Number.isFinite(lo[k]) ? hi[k] - lo[k] : NaN);
  for (const list of [centre, width]) {
    for (let k = 0; k < n; k++) {
      if (!Number.isNaN(list[k])) continue;
      const prev = known.filter((i) => i < k).pop(), next = known.find((i) => i > k);
      list[k] = prev === undefined ? list[next!] : next === undefined ? list[prev] : list[prev] + (list[next] - list[prev]) * (k - prev) / (next - prev);
    }
  }
  const { offsets, widths } = shapeV2(centre, width);
  return { ok: true, params: { v: 2, offsets, widths }, coverage };
}

/** Clamp, ease the ends and limit bends and width steps. Safe to re-run on load. */
export function shapeV2(centre: readonly number[], width: readonly number[]) {
  const n = centre.length;
  const mid = (RIVER_WIDTH.min + RIVER_WIDTH.max) / 2;
  const ease = (k: number) => {
    const edge = Math.min(k, n - 1 - k) / END_EASE;
    return edge >= 1 ? 1 : edge * edge * (3 - 2 * edge);
  };
  const w = width.map((value, k) => {
    const e = ease(k), v = Number.isFinite(value) ? value : mid;
    return Math.max(WIDTH_V2.min, Math.min(WIDTH_V2.max, mid + (v - mid) * e));
  });
  for (let pass = 0; pass < 4; pass++) {
    for (let k = 1; k < n; k++) w[k] = Math.max(w[k - 1] - MAX_WIDTH_STEP, Math.min(w[k - 1] + MAX_WIDTH_STEP, w[k]));
    for (let k = n - 2; k >= 0; k--) w[k] = Math.max(w[k + 1] - MAX_WIDTH_STEP, Math.min(w[k + 1] + MAX_WIDTH_STEP, w[k]));
  }
  let o = centre.map((value) => Number.isFinite(value) ? value : 0);
  for (let pass = 0; pass < 24; pass++) {
    for (let k = 0; k < n; k++) {
      const s = stationS(k, n);
      const limit = Math.max(0, Math.min(corridorAt(s) * 1.15, reachAt(s) - w[k] / 2)) * ease(k);
      o[k] = Math.max(-limit, Math.min(limit, o[k]));
    }
    let calm = true;
    for (let k = 1; k < n - 1; k++) {
      const bend = o[k - 1] - 2 * o[k] + o[k + 1];
      if (Math.abs(bend) > MAX_BEND_V2) { o[k] += (bend - Math.sign(bend) * MAX_BEND_V2) * 0.5; calm = false; }
    }
    if (calm && pass > 2) break;
  }
  o = o.map((value) => Math.round(value * 1000) / 1000);
  return { offsets: o, widths: w.map((value) => Math.round(value * 1000) / 1000) };
}

export interface RiverPoint { x: number; z: number; s: number; tx: number; tz: number; nx: number; nz: number; width: number }

/** Station values along the river (offsets or widths); `outside` beyond the land. */
function stationAt(values: readonly number[], s: number, outside: number, smoothstep = true) {
  if (s <= ACTIVE.s0 || s >= ACTIVE.s1) return outside;
  const f = (s - ACTIVE.s0) / (ACTIVE.s1 - ACTIVE.s0) * (values.length - 1);
  const i = Math.min(values.length - 2, Math.floor(f)), t = f - i;
  const u = smoothstep ? t * t * (3 - 2 * t) : t;
  return values[i] + (values[i + 1] - values[i]) * u;
}
const offsetAt = (offsets: readonly number[], s: number) => stationAt(offsets, s, 0);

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
  /** Widest water anywhere (carving and nav reach). */
  readonly maxWidth: number;
  private readonly grid = new Map<number, number[]>();

  constructor(readonly params: RiverParams) {
    const seed = params.offsets.reduce((a, b, i) => a + b * (i + 1), 0) % 6.283;
    const raw: [number, number][] = [];
    for (let s = 0; s <= SPINE_LENGTH; s += STEP) {
      const p = spineAt(s), d = offsetAt(params.offsets, s);
      raw.push([p.x - p.tz * d, p.z + p.tx * d]);
    }
    const centre = resample(raw, 0.35);
    const mid = (RIVER_WIDTH.min + RIVER_WIDTH.max) / 2;
    for (const c of centre) {
      // The resampled centre's s is close to the spine's (offsets are small against the spine's length).
      const width = params.v === 2 ? stationAt(params.widths, c.s, mid, false) : widthAt(c.s, seed);
      this.points.push({ ...c, nx: -c.tz, nz: c.tx, width });
    }
    this.length = centre[centre.length - 1].s;
    this.maxWidth = Math.max(...this.points.map((p) => p.width));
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
    const near = this.nearest(x, z, this.maxWidth / 2 + BANK + 0.6);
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
    // Resampling crosses a distance threshold; samples are not exactly 0.35 m apart.
    let lo = 0, hi = this.points.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (this.points[mid].s < s) lo = mid + 1; else hi = mid;
    }
    return lo && s - this.points[lo - 1].s < this.points[lo].s - s ? this.points[lo - 1] : this.points[lo];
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

  /** The v1 fixed crossing: the river point nearest BRIDGE_AT. */
  bridgeSite() {
    let best = this.points[0], bestD = Infinity;
    for (const p of this.points) {
      const d = (p.x - BRIDGE_AT.x) ** 2 + (p.z - BRIDGE_AT.z) ** 2;
      if (d < bestD) { bestD = d; best = p; }
    }
    // v1's fixed crossing predates the arc-coordinate fix. Keep its world location.
    return this.legacySiteAt(best.s);
  }

  /** A crossing at arc length s; its ends are on level ground just past each bank. */
  siteAt(s: number, angle = 0) { return this.siteFor(this.at(s), angle); }

  /** Exact pre-fix lookup, exclusively for existing bridges and their repairs. */
  legacySiteAt(s: number) {
    const index = Math.round(Math.max(0, Math.min(this.points.length - 1, s / 0.35)));
    return this.siteFor(this.points[index]);
  }

  private siteFor(best: RiverPoint, angle = 0) {
    const c = Math.cos(angle), sn = Math.sin(angle);
    const nx = best.nx * c - best.nz * sn, nz = best.nx * sn + best.nz * c;
    const reach = (best.width / 2 + BANK + 0.55) / c;
    return {
      s: best.s,
      centre: { x: best.x, z: best.z },
      /** Unit vector across the river, pointing to the community side. */
      across: { x: nx, z: nz },
      span: reach * 2,
      water: best.width,
      community: { x: best.x + nx * reach, z: best.z + nz * reach },
      farm: { x: best.x - nx * reach, z: best.z - nz * reach }
    };
  }

  /** Points on the community bank of the north–south leg between two z values, `back` metres from the water. */
  bank(fromZ: number, toZ: number, back: number, step = 0.5): RiverPoint[] {
    return this.points.filter((p, i) => i % Math.max(1, Math.round(step / 0.35)) === 0 && p.z >= fromZ && p.z <= toZ && Math.abs(p.tz) > 0.6)
      .map((p) => ({ ...p, x: p.x + p.nx * (p.width / 2 + BANK + back), z: p.z + p.nz * (p.width / 2 + BANK + back) }));
  }
}

/** Loading and repairing never reselect a crossing or migrate its saved coordinate. */
export function savedBridgeSite(shape: RiverShape, params: BridgeParams | null) {
  if (!params || params.v === 1) return shape.bridgeSite();
  return params.v === 3 && params.arc ? shape.siteAt(params.s, params.angle) : shape.legacySiteAt(params.s);
}

/** A straight-down-the-spine river: the default when nothing usable was drawn (never shown before creation). */
export function defaultRiverParams(): RiverParams { return { v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) }; }
