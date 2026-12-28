/**
 * The child's waterfall (2026-12-28): painted on the cliff face in landscape mode, fitted to a water mask on a grid
 * over the face, saved as `geography.waterfall` (run-length encoded like the lake), and rebuilt as a falling water
 * sheet that follows the drawing's own shape: two streams stay two falls, a wide top stays wide, a wandering line
 * still wanders. Fitting is forgiving: water that starts below the lip is carried up to it, and water that stops
 * short of the pool is carried down into it (the child is told), because a waterfall must fall from top to bottom.
 */
import { encodeMask } from "../summer/lake.ts";
import { CLIFF, CLIFF_FOOT } from "./valleyLayout.ts";

export interface WaterfallParams { v: 1; cell: number; origin: [x: number, top: number]; cols: number; rows: number; mask: string }
/** A painted dab on the cliff face: x across the face, y up (metres), brush radius. */
export interface FaceDab { x: number; y: number; r: number }

export const FALL_CELL = 0.25;
export const FALL_COLS = Math.round(CLIFF.halfWidth * 2 / FALL_CELL);
export const FALL_ROWS = Math.ceil((CLIFF.top - CLIFF_FOOT) / FALL_CELL);
export const FALL_ORIGIN: [number, number] = [-CLIFF.halfWidth, CLIFF.top];
export const FALL_BRUSH = { normal: 0.42, wide: 0.85 } as const;
/** Rows from the lip a stream may start below before it is carried up (painting slightly low is fine). */
const TOP_GRACE = 2;
const MIN_CELLS = 26;

export class FallMask {
  constructor(readonly params: WaterfallParams, readonly wet: Uint8Array) {}
  get cols() { return this.params.cols; }
  get rows() { return this.params.rows; }
  get cell() { return this.params.cell; }
  at(c: number, r: number) { return c >= 0 && r >= 0 && c < this.cols && r < this.rows ? this.wet[r * this.cols + c] : 0; }
  /** Cell centre on the face: x, and y (row 0 is the top). */
  centre(c: number, r: number) {
    return { x: this.params.origin[0] + (c + 0.5) * this.cell, y: this.params.origin[1] - (r + 0.5) * this.cell };
  }
  /** Wet runs in a row, as cell column ranges [start, end] inclusive. */
  spans(r: number) {
    const out: [number, number][] = [];
    let start = -1;
    for (let c = 0; c <= this.cols; c++) {
      const w = c < this.cols && this.at(c, r);
      if (w && start < 0) start = c;
      if (!w && start >= 0) { out.push([start, c - 1]); start = -1; }
    }
    return out;
  }
  get area() { let n = 0; for (const w of this.wet) n += w; return n * this.cell * this.cell; }
}

export function decodeWaterfall(params: WaterfallParams): FallMask {
  const wet = new Uint8Array(params.cols * params.rows);
  let i = 0, value = 0;
  for (const part of params.mask.split(".")) {
    const n = parseInt(part, 36) || 0;
    if (value) wet.fill(1, i, Math.min(wet.length, i + n));
    i += n; value = 1 - value;
    if (i >= wet.length) break;
  }
  return new FallMask(params, wet);
}

const idx = (c: number, r: number) => r * FALL_COLS + c;
const cellX = (c: number) => FALL_ORIGIN[0] + (c + 0.5) * FALL_CELL;
const cellY = (r: number) => FALL_ORIGIN[1] - (r + 0.5) * FALL_CELL;

/** Wet cells under a chain of dabs (consecutive dabs of one stroke join into a capsule). */
function raster(strokes: readonly (readonly FaceDab[])[]) {
  const wet = new Uint8Array(FALL_COLS * FALL_ROWS);
  const stamp = (a: FaceDab, b: FaceDab) => {
    const r = Math.max(a.r, b.r);
    const c0 = Math.max(0, Math.floor((Math.min(a.x, b.x) - r - FALL_ORIGIN[0]) / FALL_CELL));
    const c1 = Math.min(FALL_COLS - 1, Math.ceil((Math.max(a.x, b.x) + r - FALL_ORIGIN[0]) / FALL_CELL));
    const r0 = Math.max(0, Math.floor((FALL_ORIGIN[1] - Math.max(a.y, b.y) - r) / FALL_CELL));
    const r1 = Math.min(FALL_ROWS - 1, Math.ceil((FALL_ORIGIN[1] - Math.min(a.y, b.y) + r) / FALL_CELL));
    const dx = b.x - a.x, dy = b.y - a.y, len2 = dx * dx + dy * dy || 1;
    for (let row = r0; row <= r1; row++) for (let col = c0; col <= c1; col++) {
      const x = cellX(col), y = cellY(row);
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / len2));
      const rr = a.r + (b.r - a.r) * t;
      if ((x - a.x - dx * t) ** 2 + (y - a.y - dy * t) ** 2 <= rr * rr) wet[idx(col, row)] = 1;
    }
  };
  for (const stroke of strokes) {
    if (stroke.length === 1) stamp(stroke[0], stroke[0]);
    for (let i = 1; i < stroke.length; i++) stamp(stroke[i - 1], stroke[i]);
  }
  return wet;
}

/** 4-connected components of wet cells, each as a list of indices. */
function components(wet: Uint8Array) {
  const seen = new Uint8Array(wet.length), out: number[][] = [];
  for (let i = 0; i < wet.length; i++) {
    if (!wet[i] || seen[i]) continue;
    const stack = [i], cells: number[] = [];
    seen[i] = 1;
    while (stack.length) {
      const k = stack.pop()!;
      cells.push(k);
      const c = k % FALL_COLS, r = (k - c) / FALL_COLS;
      for (const [nc, nr] of [[c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) {
        if (nc < 0 || nr < 0 || nc >= FALL_COLS || nr >= FALL_ROWS) continue;
        const n = idx(nc, nr);
        if (wet[n] && !seen[n]) { seen[n] = 1; stack.push(n); }
      }
    }
    out.push(cells);
  }
  return out;
}

export type WaterfallFit =
  | { ok: true; params: WaterfallParams; extendedUp: boolean; extendedDown: boolean; falls: number }
  | { ok: false; reason: "empty" | "small" };

/**
 * Fit strokes painted on the face. Specks are dropped; every remaining fall is joined to the lip (carried straight
 * up from its highest painted row) and to the pool (carried straight down from its lowest), keeping its own width
 * at that end. Holes inside a fall's rows are bridged so the sheet never breaks mid-air.
 */
export function fitWaterfall(strokes: readonly (readonly FaceDab[])[]): WaterfallFit {
  const wet = raster(strokes);
  const parts = components(wet).filter((cells) => cells.length >= 5);
  if (!parts.length) return { ok: false, reason: "empty" };
  const out = new Uint8Array(wet.length);
  let extendedUp = false, extendedDown = false;
  for (const cells of parts) {
    let top = FALL_ROWS, bottom = -1;
    for (const k of cells) {
      out[k] = 1;
      const r = Math.floor(k / FALL_COLS);
      top = Math.min(top, r); bottom = Math.max(bottom, r);
    }
    // Bridge gaps along each row between this fall's left- and rightmost cells only where rows above and below are
    // wet in that column (a hole in the sheet), never joining two separate falls side by side.
    for (let r = top + 1; r < bottom; r++) for (let c = 0; c < FALL_COLS; c++) {
      if (!out[idx(c, r)] && out[idx(c, r - 1)] && out[idx(c, r + 1)]) out[idx(c, r)] = 1;
    }
    const rowCols = (r: number) => cells.filter((k) => Math.floor(k / FALL_COLS) === r).map((k) => k % FALL_COLS);
    if (top > 0) {
      const cols = rowCols(top);
      if (top > TOP_GRACE) extendedUp = true;
      for (let r = 0; r < top; r++) for (const c of cols) out[idx(c, r)] = 1;
    }
    if (bottom < FALL_ROWS - 1) {
      const cols = rowCols(bottom);
      if (bottom < FALL_ROWS - 1 - TOP_GRACE) extendedDown = true;
      const lo = Math.min(...cols), hi = Math.max(...cols);
      for (let r = bottom + 1; r < FALL_ROWS; r++) {
        // Falling water spreads a little as it drops.
        const spread = Math.floor((r - bottom) / 10);
        for (let c = Math.max(0, lo - spread); c <= Math.min(FALL_COLS - 1, hi + spread); c++) {
          if (cols.includes(c) || c < lo || c > hi) out[idx(c, r)] = 1;
        }
      }
    }
  }
  let cells = 0;
  for (const w of out) cells += w;
  if (cells < MIN_CELLS) return { ok: false, reason: "small" };
  const falls = components(out).length;
  return { ok: true, extendedUp, extendedDown, falls,
    params: { v: 1, cell: FALL_CELL, origin: [...FALL_ORIGIN], cols: FALL_COLS, rows: FALL_ROWS, mask: encodeMask(out) } };
}

/** A pleasant default waterfall (debug checkpoints and fixtures): one broad fall that splits into two near the lip. */
export function defaultWaterfallParams(): WaterfallParams {
  const left: FaceDab[] = [], right: FaceDab[] = [], trunk: FaceDab[] = [];
  for (let t = 0; t <= 1; t += 0.05) {
    left.push({ x: -1.6 + 0.5 * Math.sin(t * 3), y: CLIFF.top - t * 3.6, r: 0.55 });
    right.push({ x: 1.4 + 0.3 * t, y: CLIFF.top - t * 3.6, r: 0.5 });
    trunk.push({ x: -0.1 + 0.6 * Math.sin(t * 2.2), y: CLIFF.top - 3.2 - t * (CLIFF.top - CLIFF_FOOT - 3.2), r: 1 + 0.5 * t });
  }
  const fit = fitWaterfall([left, right, trunk]);
  if (!fit.ok) throw new Error("default waterfall does not fit");
  return fit.params;
}

/** Bottom spans as face x ranges: where the falls hit the pool (splash and foam). */
export function splashSpans(mask: FallMask): { x0: number; x1: number }[] {
  return mask.spans(mask.rows - 1).map(([a, b]) => ({
    x0: mask.params.origin[0] + a * mask.cell, x1: mask.params.origin[0] + (b + 1) * mask.cell
  }));
}

/** Top spans (the lip) as face x ranges. */
export function lipSpans(mask: FallMask): { x0: number; x1: number }[] {
  return mask.spans(0).map(([a, b]) => ({
    x0: mask.params.origin[0] + a * mask.cell, x1: mask.params.origin[0] + (b + 1) * mask.cell
  }));
}
