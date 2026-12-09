/**
 * The outline of a child's drawing, for cutting a body out of it (the town bus). DOM-free.
 * Lines and everything they enclose are filled on a small grid and the edge of that area is
 * traced, so the body has exactly the shape that was drawn. An open drawing (no area of its
 * own) gets the outline of a paper cut-out round it instead.
 */
import { rdp, type Point } from "../recognition/strokes.ts";
import type { Art } from "./art.ts";
import { growIntoLines, interior } from "./fill.ts";

export interface Silhouette {
  /** Outer outlines in art units (y down), largest first. */
  outlines: Point[][];
  /** False when the lines enclose too little of the drawing's hull. */
  closed: boolean;
  /** Is this point (art units) part of the body? */
  covers(x: number, y: number): boolean;
}

const GRID = 220;
/** Lines are widened by this many cells while filling, so a small gap in an outline still closes. */
const GAP = 2;
/** Enclosed area below this share of the drawing's hull: an open sketch, not a body. */
const CLOSED_SHARE = 0.45;
/** Detached bits smaller than this share of the biggest piece are not worth their own body. */
const MIN_PIECE = 0.004;

export function silhouette(art: Art, opts: { preservePieces?: boolean } = {}): Silhouette | null {
  const cell = Math.max(art.w, art.h) / GRID;
  const pad = GAP + 2;
  const W = Math.ceil(art.w / cell) + pad * 2, H = Math.ceil(art.h / cell) + pad * 2;
  const thin = new Uint8Array(W * H), fat = new Uint8Array(W * H);
  const ink: Point[] = [];
  const stamp = (mask: Uint8Array, cx: number, cy: number, r: number) => {
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(H - 1, cy + r); y++) {
      const half = Math.sqrt(Math.max(0, r * r - (y - cy) ** 2));
      for (let x = Math.max(0, Math.ceil(cx - half)); x <= Math.min(W - 1, cx + half); x++) mask[y * W + x] = 1;
    }
  };
  for (const s of art.strokes) {
    const r = Math.max(0.75, (s.w ?? art.lw) / 2 / cell);
    for (let i = 0; i + 1 < s.p.length; i += 2) {
      const x = s.p[i] / cell + pad, y = s.p[i + 1] / cell + pad;
      const fromX = i ? s.p[i - 2] / cell + pad : x, fromY = i ? s.p[i - 1] / cell + pad : y;
      const steps = Math.max(1, Math.ceil(Math.hypot(x - fromX, y - fromY) / 0.7));
      for (let k = 1; k <= steps; k++) {
        const px = fromX + (x - fromX) * k / steps, py = fromY + (y - fromY) * k / steps;
        stamp(thin, px, py, r);
        stamp(fat, px, py, r + GAP);
      }
      for (const [dx, dy] of [[-r, 0], [r, 0], [0, -r], [0, r]]) ink.push([x + dx, y + dy]);
    }
  }
  if (!ink.length) return null;
  const inside = growIntoLines(interior(fat, W, H), fat, W, H, GAP + 1);
  let mask = new Uint8Array(W * H);
  let area = 0;
  for (let i = 0; i < mask.length; i++) if (thin[i] || inside[i]) { mask[i] = 1; area++; }
  const around = hull(ink);
  const closed = area >= polygonArea(around) * CLOSED_SHARE;
  // Separate small windows can leave most of the drawing's hull empty.
  if (!closed && !opts.preservePieces) mask = fillPolygon(around, W, H);
  const traced = trace(mask, W, H).map((loop) => ({ loop, area: polygonArea(loop) })).sort((a, b) => b.area - a.area);
  if (!traced.length) return null;
  const outlines = traced.filter((t) => t.area >= traced[0].area * MIN_PIECE && t.area > 4)
    .map((t) => simplify(t.loop).map(([x, y]) => [(x - pad) * cell, (y - pad) * cell] as Point)).filter((l) => l.length >= 3);
  if (!outlines.length) return null;
  return {
    outlines, closed,
    covers: (x, y) => {
      const gx = Math.floor(x / cell + pad), gy = Math.floor(y / cell + pad);
      return gx >= 0 && gy >= 0 && gx < W && gy < H && mask[gy * W + gx] === 1;
    }
  };
}

export function polygonArea(p: Point[]): number {
  let twice = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    twice += x1 * y2 - x2 * y1;
  }
  return Math.abs(twice) / 2;
}

function hull(points: Point[]): Point[] {
  const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const chain = (order: Point[]) => {
    const out: Point[] = [];
    for (const p of order) {
      while (out.length >= 2) {
        const a = out[out.length - 2], b = out[out.length - 1];
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break;
        out.pop();
      }
      out.push(p);
    }
    out.pop();
    return out;
  };
  return chain(sorted).concat(chain(sorted.reverse()));
}

function fillPolygon(p: Point[], W: number, H: number): Uint8Array<ArrayBuffer> {
  const mask = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const xs: number[] = [];
    for (let i = 0; i < p.length; i++) {
      const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
      if ((y1 > y) !== (y2 > y)) xs.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k])); x <= Math.min(W - 1, xs[k + 1]); x++) mask[y * W + x] = 1;
  }
  return mask;
}

/** Closed outer loops round the filled cells (holes are left out), as edge midpoints. Also used for the 2.5D toys. */
export function trace(mask: Uint8Array, W: number, H: number): Point[][] {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && mask[y * W + x] === 1;
  // Directed cell edges with the filled cell on the right hand (y down); right, down, left, up.
  const DIR = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  const left = (x: number, y: number, d: number) => (d === 0 ? at(x, y - 1) : d === 1 ? at(x, y) : d === 2 ? at(x - 1, y) : at(x - 1, y - 1));
  const right = (x: number, y: number, d: number) => (d === 0 ? at(x, y) : d === 1 ? at(x - 1, y) : d === 2 ? at(x - 1, y - 1) : at(x, y - 1));
  const used = new Uint8Array((W + 1) * (H + 1));
  const loops: Point[][] = [];
  for (let y0 = 0; y0 <= H; y0++) for (let x0 = 0; x0 <= W; x0++) {
    // Every outer loop has a top edge running right.
    if (used[y0 * (W + 1) + x0] & 1 || !right(x0, y0, 0) || left(x0, y0, 0)) continue;
    const loop: Point[] = [];
    let x = x0, y = y0, d = 0, twice = 0;
    while (!(used[y * (W + 1) + x] & (1 << d))) {
      used[y * (W + 1) + x] |= 1 << d;
      const nx = x + DIR[d][0], ny = y + DIR[d][1];
      loop.push([(x + nx) / 2, (y + ny) / 2]);
      twice += x * ny - nx * y;
      x = nx; y = ny;
      // Turn right first: cells touching only at a corner stay separate pieces.
      for (const turn of [1, 0, 3]) {
        const next = (d + turn) % 4;
        if (right(x, y, next) && !left(x, y, next)) { d = next; break; }
      }
    }
    if (twice > 0) loops.push(loop);
  }
  return loops;
}

/** Remove the grid's staircase but keep the drawn wobbles and corners. */
export function simplify(loop: Point[]): Point[] {
  let far = 0, best = -1;
  for (let i = 0; i < loop.length; i++) {
    const d = Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]);
    if (d > best) { best = d; far = i; }
  }
  const a = rdp(loop.slice(0, far + 1), 0.8), b = rdp([...loop.slice(far), loop[0]], 0.8);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}
