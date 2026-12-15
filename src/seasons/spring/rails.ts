/**
 * Bridge railings (2026-12-15): one rail line per side along the outermost drawn ink over the water, so the
 * railings follow the child's drawing. The same lines are the only sideways barrier: the visible posts and
 * rails are exactly what stops walkers, and the deck's ends stay open. Pure: no canvas or Three.
 *
 * Units: `along` metres from the community end of the crossing, `side` metres from the deck's centre line in
 * the deck frame (art pixel y / 64 − half the frame width), matching `toDeck`.
 */
import type { Art } from "../../draw/art.ts";

const PX = 64, WIDTH = 3.4, OVERRUN = 0.8;
/** Rail line sampling (m). */
export const RAIL_STEP = 0.1;
/** Post spacing along a rail (m). */
export const POST_SPACING = 0.5;
/** Top rail height above the deck (m): waist-high on the children. */
export const RAIL_HEIGHT = 0.7;
/** Between planks, a rail point borrows the nearest ink edge this far along (m). */
const RAIL_REACH = 0.25;
/** A sideways jump in the outer edge larger than this breaks the rail (m). */
const RAIL_JUMP = 0.3;
/** Shorter rail pieces are left out (m). */
const RAIL_MIN = 0.4;
/** Rails run over the water and this far onto each bank, never to the deck's ends (m). */
const RAIL_BANK = 0.35;
const END_CLEAR = 0.15;
/**
 * Railings need a walkway at least this wide between them, with walkable support this deep inward from each
 * rail. A tightrope line, an outline-only drawing or an isolated side stroke gets no railing: one there would
 * stand on the only ink the child can walk on.
 */
export const RAIL_MIN_WIDTH = 0.6;

export interface RailPoint { along: number; offset: number; colour: string }
export interface RailLine { side: 1 | -1; points: RailPoint[] }
export interface BridgeRails {
  readonly lines: readonly RailLine[];
  /**
   * True when a body of `radius` centred at (along, side) would overlap a rail. Inside the rails the clearance
   * shrinks on narrow drawings so a free middle of at least `minFree` either side of centre always remains.
   */
  blocks(along: number, side: number, radius: number, minFree?: number): boolean;
}

/** Exact interval where a round capsule intersects one horizontal texture edge. */
export function capsuleEdge(fixed: number, limit: number, ax: number, ay: number, bx: number, by: number, radius: number): [number, number] | null {
  let low = Infinity, high = -Infinity;
  const include = (a: number, b: number) => {
    a = Math.max(0, a); b = Math.min(limit, b);
    if (a <= b) { low = Math.min(low, a); high = Math.max(high, b); }
  };
  for (const [x, y] of [[ax, ay], [bx, by]]) {
    const square = radius * radius - (fixed - y) ** 2;
    if (square >= 0) { const reach = Math.sqrt(square); include(x - reach, x + reach); }
  }
  const length = Math.hypot(bx - ax, by - ay);
  if (length) {
    const tx = (bx - ax) / length, ty = (by - ay) / length;
    let lo = 0, hi = limit;
    const constrain = (k: number, offset: number, min: number, max: number) => {
      if (Math.abs(k) < 1e-12) { if (offset < min || offset > max) hi = -Infinity; }
      else { const a = (min - offset) / k, b = (max - offset) / k; lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b)); }
    };
    constrain(tx, -tx * ax + ty * (fixed - ay), 0, length);
    constrain(-ty, tx * (fixed - ay) + ty * ax, -radius, radius);
    include(lo, hi);
  }
  return low <= high ? [low, high] : null;
}

interface Column { lo: number; hi: number; loColour: string; hiColour: string }

/**
 * `walkable(along, side)` is the deck's walking support (ink plus step reach, banks); without it (legacy filled
 * silhouettes) all ink between the rails counts as walkway.
 */
export function bridgeRails(art: Art, span: number, water: number, walkable?: (along: number, side: number) => boolean): BridgeRails {
  const inkWidth = Math.min(span + OVERRUN * 2, art.w / PX), inkHeight = Math.min(WIDTH, art.h / PX);
  const from = Math.max(END_CLEAR, (span - water) / 2 - RAIL_BANK);
  const to = Math.min(span - END_CLEAR, (span + water) / 2 + RAIL_BANK);
  const count = to > from ? Math.floor((to - from) / RAIL_STEP) + 1 : 0;
  const columns: (Column | null)[] = [];
  for (let k = 0; k < count; k++) {
    const x = from + k * RAIL_STEP + OVERRUN;
    let column: Column | null = null;
    if (x >= 0 && x <= inkWidth) for (const stroke of art.strokes) {
      const p = stroke.p;
      if (p.length < 2) continue;
      const radius = Math.max(0, stroke.w ?? art.lw) / (2 * PX);
      for (let j = 0; j < Math.max(2, p.length - 2); j += 2) {
        const ax = p[j] / PX, ay = p[j + 1] / PX;
        const bx = p[Math.min(p.length - 2, j + 2)] / PX, by = p[Math.min(p.length - 1, j + 3)] / PX;
        if (![ax, ay, bx, by].every(Number.isFinite)) continue;
        // Vertical line x = const: swap axes so the horizontal-edge helper returns the y interval.
        const cut = capsuleEdge(x, inkHeight, ay, ax, by, bx, radius);
        if (!cut) continue;
        if (!column) column = { lo: cut[0], hi: cut[1], loColour: stroke.c, hiColour: stroke.c };
        else {
          if (cut[0] < column.lo) { column.lo = cut[0]; column.loColour = stroke.c; }
          if (cut[1] > column.hi) { column.hi = cut[1]; column.hiColour = stroke.c; }
        }
      }
    }
    columns.push(column);
  }
  const reach = Math.round(RAIL_REACH / RAIL_STEP);
  const nearest = (k: number) => {
    if (columns[k]) return columns[k];
    for (let d = 1; d <= reach; d++) {
      const a = columns[k - d], b = columns[k + d];
      if (a || b) return a ?? b ?? null;
    }
    return null;
  };
  const deep = (along: number, edge: number, inward: number) => {
    if (!walkable) return true;
    for (let d = 0.03; d <= RAIL_MIN_WIDTH; d += 1 / 32) if (!walkable(along, edge + inward * d)) return false;
    return true;
  };
  const lines: RailLine[] = [];
  for (const side of [1, -1] as const) {
    let run: RailPoint[] = [];
    const flush = () => {
      if (run.length > 1 && run[run.length - 1].along - run[0].along >= RAIL_MIN) lines.push({ side, points: run });
      run = [];
    };
    for (let k = 0; k < count; k++) {
      const column = nearest(k), along = from + k * RAIL_STEP;
      const edge = column ? (side > 0 ? column.hi : column.lo) - WIDTH / 2 : 0;
      if (!column || column.hi - column.lo < RAIL_MIN_WIDTH || !deep(along, edge, -side)) { flush(); continue; }
      const point = { along, offset: edge, colour: side > 0 ? column.hiColour : column.loColour };
      const previous = run[run.length - 1];
      if (previous && Math.abs(point.offset - previous.offset) > RAIL_JUMP) flush();
      run.push(point);
    }
    flush();
  }
  const offsetAt = (line: RailLine, along: number) => {
    const points = line.points, i = (along - points[0].along) / RAIL_STEP;
    if (i < 0 || i > points.length - 1) return null;
    const k = Math.min(points.length - 2, Math.floor(i)), t = i - k;
    return points[k].offset + (points[k + 1].offset - points[k].offset) * t;
  };
  return {
    lines,
    blocks(along, side, radius, minFree = 1 / 16) {
      if (along < from - 0.01 || along > to + 0.01) return false;
      let hi: number | null = null, lo: number | null = null;
      for (const line of lines) {
        const offset = offsetAt(line, along);
        if (offset === null) continue;
        if (line.side > 0) hi = hi === null ? offset : Math.max(hi, offset);
        else lo = lo === null ? offset : Math.min(lo, offset);
      }
      const free = hi !== null && lo !== null ? Math.max(0, (hi - lo) / 2 - minFree) : Infinity;
      const inset = Math.min(radius, free);
      if (hi !== null && side > hi - inset && side < hi + radius) return true;
      if (lo !== null && side < lo + inset && side > lo - radius) return true;
      return false;
    }
  };
}

/** Post positions along one rail line: every POST_SPACING and at both ends. */
export function railPosts(line: RailLine): RailPoint[] {
  const points = line.points, every = Math.max(1, Math.round(POST_SPACING / RAIL_STEP));
  const posts: RailPoint[] = [];
  for (let k = 0; k < points.length; k += every) posts.push(points[k]);
  const last = points[points.length - 1];
  if (posts[posts.length - 1] !== last) {
    // Avoid a post crowding the previous one at the end.
    if (last.along - posts[posts.length - 1].along < POST_SPACING * 0.4 && posts.length > 1) posts.pop();
    posts.push(last);
  }
  return posts;
}
