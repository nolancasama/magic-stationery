/**
 * The summer lake's shape (2026-12-13): pure grid maths, no three.js, so the landscape tool, the water, navigation,
 * spots and tests share it.
 *
 * The child paints water with a round brush inside LAKE_ZONE. Fitting keeps the painting's shape and only makes it
 * work as a lake: tiny gaps close, an outline drawn as a loop is filled in, the largest body of water is kept, and
 * the edge is lightly smoothed. Nothing is rounded into an oval.
 */
import { LAKE_ZONE } from "../layout.ts";
import type { LakeParams, Seat, XZ } from "./api.ts";

export const LAKE_CELL = 0.5;
export const LAKE_COLS = Math.ceil((LAKE_ZONE.maxX - LAKE_ZONE.minX) / LAKE_CELL);
export const LAKE_ROWS = Math.ceil((LAKE_ZONE.maxZ - LAKE_ZONE.minZ) / LAKE_CELL);
/** Smallest lake that works (m²): room to swim and a shore to stand on. */
export const LAKE_MIN_AREA = 24;
/** The painted brush radius (m) in the landscape tool. */
export const LAKE_BRUSH = 1.1;

export interface Dab { x: number; z: number; r: number }

/** A decoded lake: wet cells (1) row-major, z rows by x columns. */
export class LakeMask {
  constructor(readonly params: LakeParams, readonly wet: Uint8Array) {}

  get cols() { return this.params.cols; }
  get rows() { return this.params.rows; }
  get cell() { return this.params.cell; }

  at(col: number, row: number) {
    return col >= 0 && row >= 0 && col < this.cols && row < this.rows ? this.wet[row * this.cols + col] : 0;
  }
  /** Cell centre in world metres. */
  centre(col: number, row: number): XZ {
    return { x: this.params.origin[0] + (col + 0.5) * this.cell, z: this.params.origin[1] + (row + 0.5) * this.cell };
  }
  cellOf(x: number, z: number): [number, number] {
    return [Math.floor((x - this.params.origin[0]) / this.cell), Math.floor((z - this.params.origin[1]) / this.cell)];
  }
  isWater(x: number, z: number) { const [c, r] = this.cellOf(x, z); return this.at(c, r) === 1; }
  get area() { let n = 0; for (const w of this.wet) n += w; return n * this.cell * this.cell; }
  /** Water centroid. */
  centroid(): XZ {
    let sx = 0, sz = 0, n = 0;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.at(c, r)) {
      const p = this.centre(c, r); sx += p.x; sz += p.z; n++;
    }
    return n ? { x: sx / n, z: sz / n } : { x: (LAKE_ZONE.minX + LAKE_ZONE.maxX) / 2, z: (LAKE_ZONE.minZ + LAKE_ZONE.maxZ) / 2 };
  }
  bounds() {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.at(c, r)) {
      const p = this.centre(c, r);
      minX = Math.min(minX, p.x - this.cell / 2); maxX = Math.max(maxX, p.x + this.cell / 2);
      minZ = Math.min(minZ, p.z - this.cell / 2); maxZ = Math.max(maxZ, p.z + this.cell / 2);
    }
    return { minX, maxX, minZ, maxZ };
  }

  /**
   * Distance (m) from each grid node (cols+1 × rows+1 corners) to the shore: positive in water, negative on land.
   * Used for the water shader's shallow edge and the ground carve. Chamfer distance, cheap and smooth enough.
   */
  shoreDistance(): Float32Array {
    const W = this.cols + 1, H = this.rows + 1;
    // A corner is wet when most of its four cells are wet (keeps thin bays and spits).
    const inside = new Uint8Array(W * H);
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      const n = this.at(c - 1, r - 1) + this.at(c, r - 1) + this.at(c - 1, r) + this.at(c, r);
      inside[r * W + c] = n >= 2 ? 1 : 0;
    }
    const field = (wantInside: number) => {
      const d = new Float32Array(W * H).fill(1e6);
      for (let i = 0; i < d.length; i++) if (inside[i] !== wantInside) d[i] = 0;
      const a = 1, b = Math.SQRT2;
      for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
        const i = r * W + c;
        if (c > 0) d[i] = Math.min(d[i], d[i - 1] + a);
        if (r > 0) d[i] = Math.min(d[i], d[i - W] + a);
        if (c > 0 && r > 0) d[i] = Math.min(d[i], d[i - W - 1] + b);
        if (c < W - 1 && r > 0) d[i] = Math.min(d[i], d[i - W + 1] + b);
      }
      for (let r = H - 1; r >= 0; r--) for (let c = W - 1; c >= 0; c--) {
        const i = r * W + c;
        if (c < W - 1) d[i] = Math.min(d[i], d[i + 1] + a);
        if (r < H - 1) d[i] = Math.min(d[i], d[i + W] + a);
        if (c < W - 1 && r < H - 1) d[i] = Math.min(d[i], d[i + W + 1] + b);
        if (c > 0 && r < H - 1) d[i] = Math.min(d[i], d[i + W - 1] + b);
      }
      return d;
    };
    const wet = field(1), dry = field(0);
    const out = new Float32Array(W * H);
    for (let i = 0; i < out.length; i++) out[i] = (inside[i] ? wet[i] - 0.5 : -(dry[i] - 0.5)) * this.cell;
    return out;
  }
}

export function encodeMask(wet: Uint8Array): string {
  const runs: number[] = [];
  let value = 0, run = 0;
  for (const w of wet) {
    if (w === value) { run++; continue; }
    runs.push(run); value = w; run = 1;
  }
  runs.push(run);
  return runs.map((n) => n.toString(36)).join(".");
}

export function decodeLake(params: LakeParams): LakeMask {
  const wet = new Uint8Array(params.cols * params.rows);
  let i = 0, value = 0;
  for (const part of params.mask.split(".")) {
    const n = parseInt(part, 36) || 0;
    if (value) wet.fill(1, i, Math.min(wet.length, i + n));
    i += n; value = 1 - value;
    if (i >= wet.length) break;
  }
  return new LakeMask(params, wet);
}

function params(wet: Uint8Array): LakeParams {
  return { v: 1, cell: LAKE_CELL, origin: [LAKE_ZONE.minX, LAKE_ZONE.minZ], cols: LAKE_COLS, rows: LAKE_ROWS, mask: encodeMask(wet) };
}

const idx = (c: number, r: number) => r * LAKE_COLS + c;
const inGrid = (c: number, r: number) => c >= 0 && r >= 0 && c < LAKE_COLS && r < LAKE_ROWS;
const centreX = (c: number) => LAKE_ZONE.minX + (c + 0.5) * LAKE_CELL;
const centreZ = (r: number) => LAKE_ZONE.minZ + (r + 0.5) * LAKE_CELL;

function neighbours(wet: Uint8Array, c: number, r: number) {
  let n = 0;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!dc && !dr) continue;
    const cc = c + dc, rr = r + dr;
    if (inGrid(cc, rr) && wet[idx(cc, rr)]) n++;
  }
  return n;
}

/** Dry cells not reachable from the grid's border through dry cells are enclosed: they become water. */
function fillEnclosed(wet: Uint8Array) {
  const seen = new Uint8Array(wet.length);
  const stack: number[] = [];
  for (let c = 0; c < LAKE_COLS; c++) for (const r of [0, LAKE_ROWS - 1]) if (!wet[idx(c, r)]) stack.push(idx(c, r));
  for (let r = 0; r < LAKE_ROWS; r++) for (const c of [0, LAKE_COLS - 1]) if (!wet[idx(c, r)]) stack.push(idx(c, r));
  while (stack.length) {
    const i = stack.pop()!;
    if (seen[i] || wet[i]) continue;
    seen[i] = 1;
    const c = i % LAKE_COLS, r = (i / LAKE_COLS) | 0;
    if (c > 0) stack.push(i - 1);
    if (c < LAKE_COLS - 1) stack.push(i + 1);
    if (r > 0) stack.push(i - LAKE_COLS);
    if (r < LAKE_ROWS - 1) stack.push(i + LAKE_COLS);
  }
  for (let i = 0; i < wet.length; i++) if (!wet[i] && !seen[i]) wet[i] = 1;
}

function largestComponent(wet: Uint8Array) {
  const label = new Int32Array(wet.length).fill(-1);
  let best = -1, bestSize = 0, next = 0;
  for (let start = 0; start < wet.length; start++) {
    if (!wet[start] || label[start] >= 0) continue;
    const id = next++;
    let size = 0;
    const stack = [start];
    while (stack.length) {
      const i = stack.pop()!;
      if (label[i] >= 0 || !wet[i]) continue;
      label[i] = id; size++;
      const c = i % LAKE_COLS, r = (i / LAKE_COLS) | 0;
      if (c > 0) stack.push(i - 1);
      if (c < LAKE_COLS - 1) stack.push(i + 1);
      if (r > 0) stack.push(i - LAKE_COLS);
      if (r < LAKE_ROWS - 1) stack.push(i + LAKE_COLS);
    }
    if (size > bestSize) { bestSize = size; best = id; }
  }
  for (let i = 0; i < wet.length; i++) wet[i] = label[i] === best ? 1 : 0;
}

/** Paints dabs (world metres) onto the lake grid. Cells outside the zone are ignored. */
export function rasterDabs(dabs: readonly Dab[]): Uint8Array {
  const wet = new Uint8Array(LAKE_COLS * LAKE_ROWS);
  for (const { x, z, r } of dabs) {
    const c0 = Math.floor((x - r - LAKE_ZONE.minX) / LAKE_CELL), c1 = Math.ceil((x + r - LAKE_ZONE.minX) / LAKE_CELL);
    const r0 = Math.floor((z - r - LAKE_ZONE.minZ) / LAKE_CELL), r1 = Math.ceil((z + r - LAKE_ZONE.minZ) / LAKE_CELL);
    for (let rr = Math.max(0, r0); rr <= Math.min(LAKE_ROWS - 1, r1); rr++) {
      for (let cc = Math.max(0, c0); cc <= Math.min(LAKE_COLS - 1, c1); cc++) {
        if (Math.hypot(centreX(cc) - x, centreZ(rr) - z) <= r) wet[idx(cc, rr)] = 1;
      }
    }
  }
  return wet;
}

export type LakeFit = { ok: true; params: LakeParams; area: number } | { ok: false; reason: "small" | "empty"; area: number };

/**
 * The painting → a working lake. Closes one-cell gaps (so a loop drawn with small breaks still closes), fills what
 * the loop encloses, keeps the largest body of water, smooths one cell of jaggedness, and keeps a dry margin at the
 * zone's edge so the shore is walkable all round.
 */
export function fitLake(dabs: readonly Dab[]): LakeFit {
  const wet = rasterDabs(dabs);
  if (!wet.some(Boolean)) return { ok: false, reason: "empty", area: 0 };
  // Close: dilate then erode by one cell.
  const grown = wet.slice();
  for (let r = 0; r < LAKE_ROWS; r++) for (let c = 0; c < LAKE_COLS; c++) if (!wet[idx(c, r)] && neighbours(wet, c, r) >= 1) grown[idx(c, r)] = 1;
  fillEnclosed(grown);
  const closed = grown.slice();
  for (let r = 0; r < LAKE_ROWS; r++) for (let c = 0; c < LAKE_COLS; c++) {
    // Erode only cells the original painting did not wet (the child's own strokes stay water).
    if (grown[idx(c, r)] && !wet[idx(c, r)] && neighbours(grown, c, r) < 8) closed[idx(c, r)] = 0;
  }
  fillEnclosed(closed);
  // Light smoothing: lone notches fill, lone spikes go.
  const smooth = closed.slice();
  for (let r = 0; r < LAKE_ROWS; r++) for (let c = 0; c < LAKE_COLS; c++) {
    const n = neighbours(closed, c, r);
    if (!closed[idx(c, r)] && n >= 6) smooth[idx(c, r)] = 1;
    if (closed[idx(c, r)] && n <= 2) smooth[idx(c, r)] = 0;
  }
  // A dry ring at the zone's edge: the shore path goes all round.
  for (let r = 0; r < LAKE_ROWS; r++) for (let c = 0; c < LAKE_COLS; c++) {
    if (c < 2 || r < 2 || c >= LAKE_COLS - 2 || r >= LAKE_ROWS - 2) smooth[idx(c, r)] = 0;
  }
  largestComponent(smooth);
  let cells = 0;
  for (const w of smooth) cells += w;
  const area = cells * LAKE_CELL * LAKE_CELL;
  if (!cells) return { ok: false, reason: "empty", area: 0 };
  if (area < LAKE_MIN_AREA) return { ok: false, reason: "small", area };
  return { ok: true, params: params(smooth), area };
}

/** A pleasant default lake (debug, fixtures): an uneven bean across the expanded zone (2026-12-16). */
export function defaultLakeParams(): LakeParams {
  const dabs: Dab[] = [];
  for (let t = 0; t <= 1; t += 0.04) {
    dabs.push({ x: 24.2 + 15.6 * t, z: -18.6 + 3 * Math.sin(t * Math.PI) + 1.2 * t, r: 3.3 + 1.1 * Math.sin(t * Math.PI * 2 + 0.4) });
  }
  const fit = fitLake(dabs);
  if (!fit.ok) throw new Error("default lake does not fit");
  return fit.params;
}

const seatTo = (p: XZ, look: XZ): Seat => ({ x: p.x, z: p.z, look: { x: look.x, z: look.z } });

/**
 * Points around the shore: walking round the boundary in angle order from the centroid, each `step` metres apart,
 * standing `out` metres from the water on dry land.
 */
export function shoreRing(mask: LakeMask, out: number, count: number): { stand: XZ; water: XZ }[] {
  const centre = mask.centroid();
  const result: { stand: XZ; water: XZ }[] = [];
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2;
    const dx = Math.cos(a), dz = Math.sin(a);
    // March out from the centre to the last wet point along the ray.
    let edge = 0;
    for (let d = 0; d < 20; d += mask.cell * 0.5) {
      if (mask.isWater(centre.x + dx * d, centre.z + dz * d)) edge = d;
      else if (d > edge + 1.5) break;
    }
    const water = { x: centre.x + dx * (edge - 0.6), z: centre.z + dz * (edge - 0.6) };
    const stand = { x: centre.x + dx * (edge + out), z: centre.z + dz * (edge + out) };
    result.push({ stand, water });
  }
  return result;
}

export function lakeSeats(mask: LakeMask) {
  const centre = mask.centroid();
  const ring = shoreRing(mask, 0.9, 16);
  const lakeShore = ring.map(({ stand }) => seatTo(stand, centre));
  const lakeSit = shoreRing(mask, 1.6, 10).map(({ stand }) => seatTo(stand, centre));
  const lakeWalk = shoreRing(mask, 1.4, 20).map(({ stand }) => stand);
  // Swimmers in the shallows on the south and west sides (facing the camera's usual direction).
  const south = ring.map((p, i) => ({ ...p, i })).filter(({ stand }) => stand.z > centre.z - 0.5)
    .sort((a, b) => b.stand.z - a.stand.z).slice(0, 4);
  return { lakeShore, lakeSit, lakeWalk, swim: south.map((p) => p.water), entry: south.map((p) => p.stand), centre };
}
