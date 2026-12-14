/** The v3 deck's walking surface. No canvas, Three, filled silhouettes or runtime drawing dependencies. */
import type { Art } from "../../draw/art.ts";
import type { XZ } from "./api.ts";
import type { BridgeSite } from "./bridge.ts";

export const STEP_REACH = 0.2;
/** Four drawing pixels at the deck's 64 pixels per metre. */
export const SUPPORT_CELL = 1 / 16;
// These are the deck frame, not the art's bounding box: drawing strokes never change the world scale.
const PX = 64, WIDTH = 3.4, OVERRUN = 0.8;

/** Exact interval where a round capsule intersects one horizontal texture edge. */
function capsuleEdge(fixed: number, limit: number, ax: number, ay: number, bx: number, by: number, radius: number): [number, number] | null {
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

export interface BridgeSupport {
  contains(x: number, z: number): boolean;
  supportedAt(x: number, z: number): boolean;
  /** Supported cells connected to the verified crossing, including its full drawn width. */
  reachableAt(x: number, z: number): boolean;
  /** Community to farm; null if ink and banks do not connect. Computed once, not during movement. */
  route(): XZ[] | null;
  classify(x: number, z: number): "gap" | "short";
}

/** Precompute support from the actual round stroke capsules, enlarged only by the child's step reach. */
export function createBridgeSupport(art: Art, site: BridgeSite, isWater: (x: number, z: number) => boolean): BridgeSupport {
  const length = site.span + OVERRUN * 2;
  const inkWidth = Math.min(length, art.w / PX), inkHeight = Math.min(WIDTH, art.h / PX);
  const cols = Math.ceil(length / SUPPORT_CELL), rows = Math.ceil(WIDTH / SUPPORT_CELL);
  const grid = new Uint8Array(cols * rows);
  let farthestInk = -Infinity;
  const world = (along: number, side: number): XZ => ({
    x: site.community.x - site.across.x * (along - OVERRUN) - site.across.z * (side - WIDTH / 2),
    z: site.community.z - site.across.z * (along - OVERRUN) + site.across.x * (side - WIDTH / 2)
  });
  const alongAt = (x: number, z: number) => -(x - site.community.x) * site.across.x - (z - site.community.z) * site.across.z + OVERRUN;
  const sideAt = (x: number, z: number) => -(x - site.community.x) * site.across.z + (z - site.community.z) * site.across.x + WIDTH / 2;
  const cellAlong = (c: number) => Math.min(length, (c + 0.5) * SUPPORT_CELL);
  const cellSide = (r: number) => Math.min(WIDTH, (r + 0.5) * SUPPORT_CELL);
  const contains = (x: number, z: number) => {
    const a = alongAt(x, z), b = sideAt(x, z);
    return a >= 0 && a <= length && b >= 0 && b <= WIDTH;
  };
  const indexAt = (x: number, z: number) => {
    const a = alongAt(x, z), b = sideAt(x, z);
    if (a < 0 || a > length || b < 0 || b > WIDTH) return -1;
    return Math.min(rows - 1, Math.floor(b / SUPPORT_CELL)) * cols + Math.min(cols - 1, Math.floor(a / SUPPORT_CELL));
  };
  const supportedAt = (x: number, z: number) => {
    const i = indexAt(x, z);
    return i >= 0 && grid[i] === 1;
  };

  // Query the real river at every cell, including its bends at the deck's sides.
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const p = world(cellAlong(c), cellSide(r));
    if (!isWater(p.x, p.z)) grid[r * cols + c] = 1;
  }
  for (const stroke of art.strokes) {
    const p = stroke.p;
    if (p.length < 2) continue;
    const inkRadius = Math.max(0, stroke.w ?? art.lw) / (2 * PX), reach = inkRadius + STEP_REACH;
    // Single-point strokes are round dots, matching drawing/rendering line caps.
    for (let j = 0; j < Math.max(2, p.length - 2); j += 2) {
      const ax = p[j] / PX, ay = p[j + 1] / PX;
      const bx = p[Math.min(p.length - 2, j + 2)] / PX, by = p[Math.min(p.length - 1, j + 3)] / PX;
      if (![ax, ay, bx, by].every(Number.isFinite)) continue;
      // A stroke can continue off the drawing canvas. Its invisible portion must never support a footstep.
      // When the nearest capsule point is clipped, the nearest visible ink is on one of these edge intervals.
      const edges: [number, number, number, number][] = [];
      for (const y of [0, inkHeight]) {
        const interval = capsuleEdge(y, inkWidth, ax, ay, bx, by, inkRadius);
        if (interval) edges.push([interval[0], y, interval[1], y]);
      }
      for (const x of [0, inkWidth]) {
        const interval = capsuleEdge(x, inkHeight, ay, ax, by, bx, inkRadius);
        if (interval) edges.push([x, interval[0], x, interval[1]]);
      }
      // The rightmost visible point is either a capsule's right cap or a texture-edge intersection.
      for (const edge of edges) farthestInk = Math.max(farthestInk, edge[0], edge[2]);
      for (const [x, y] of [[ax, ay], [bx, by]]) {
        if (y >= 0 && y <= inkHeight && x + inkRadius >= 0 && x + inkRadius <= inkWidth) farthestInk = Math.max(farthestInk, x + inkRadius);
      }
      const c0 = Math.max(0, Math.floor((Math.min(ax, bx) - reach) / SUPPORT_CELL));
      const c1 = Math.min(cols - 1, Math.floor((Math.max(ax, bx) + reach) / SUPPORT_CELL));
      const r0 = Math.max(0, Math.floor((Math.min(ay, by) - reach) / SUPPORT_CELL));
      const r1 = Math.min(rows - 1, Math.floor((Math.max(ay, by) + reach) / SUPPORT_CELL));
      const dx = bx - ax, dy = by - ay, dd = dx * dx + dy * dy;
      for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
        const x = cellAlong(c), y = cellSide(r);
        // Clip to the drawing texture as well as the deck frame.
        if (x > inkWidth || y > inkHeight) continue;
        const t = dd ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / dd)) : 0;
        const cx = ax + t * dx, cy = ay + t * dy, distance = Math.hypot(x - cx, y - cy);
        if (distance > reach) continue;
        if (distance <= inkRadius) { grid[r * cols + c] = 1; continue; }
        const nearestX = cx + (x - cx) * inkRadius / distance, nearestY = cy + (y - cy) * inkRadius / distance;
        if (nearestX >= 0 && nearestX <= inkWidth && nearestY >= 0 && nearestY <= inkHeight) {
          grid[r * cols + c] = 1;
          continue;
        }
        for (const edge of edges) {
          const ex = Math.max(edge[0], Math.min(edge[2], x)), ey = Math.max(edge[1], Math.min(edge[3], y));
          if ((x - ex) ** 2 + (y - ey) ** 2 <= STEP_REACH * STEP_REACH) { grid[r * cols + c] = 1; break; }
        }
      }
    }
  }

  // Eight neighbours, without cutting across an unsupported diagonal corner.
  const start = indexAt(site.community.x, site.community.z), goal = indexAt(site.farm.x, site.farm.z);
  const parents = new Int32Array(grid.length).fill(-1), queue = new Int32Array(grid.length);
  let head = 0, tail = 0;
  if (start >= 0 && goal >= 0 && grid[start] && grid[goal]) {
    parents[start] = start; queue[tail++] = start;
    // Finish the flood after reaching the farm: navigation also opens branches and wide ink beside the route.
    while (head < tail) {
      const i = queue[head++], c = i % cols, r = Math.floor(i / cols);
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        if ((!dc && !dr) || c + dc < 0 || c + dc >= cols || r + dr < 0 || r + dr >= rows) continue;
        const next = i + dr * cols + dc;
        if (parents[next] >= 0 || !grid[next]) continue;
        if (dr && dc && (!grid[i + dc] || !grid[i + dr * cols])) continue;
        parents[next] = i; queue[tail++] = next;
      }
    }
  }
  let waypoints: XZ[] | null = null;
  if (goal >= 0 && parents[goal] >= 0) {
    const cells: number[] = [];
    for (let i = goal; ; i = parents[i]) { cells.push(i); if (i === start) break; }
    cells.reverse();
    const points = cells.map((i) => world(cellAlong(i % cols), cellSide(Math.floor(i / cols))));
    points.unshift({ ...site.community }); points.push({ ...site.farm });
    const clear = (a: XZ, b: XZ) => {
      const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (SUPPORT_CELL / 4)));
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        if (!supportedAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)) return false;
      }
      return true;
    };
    waypoints = [points[0]];
    // Keep only visible waypoints, checking the complete segment against support so bends retain their shape.
    for (let i = 0; i < points.length - 1;) {
      let next = points.length - 1;
      while (next > i + 1 && !clear(points[i], points[next])) next--;
      waypoints.push(points[next]); i = next;
    }
  }
  return {
    contains, supportedAt,
    reachableAt: (x, z) => {
      const i = indexAt(x, z);
      return waypoints !== null && i >= 0 && parents[i] >= 0;
    },
    route: () => waypoints,
    classify: (x, z) => alongAt(x, z) > farthestInk ? "short" : "gap"
  };
}
