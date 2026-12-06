/** Fit engineering parts to the same polygon the renderer extrudes. World y is measured from the road. */
import type { Art } from "../../draw/art.ts";
import { silhouette, type Silhouette } from "../../draw/silhouette.ts";
import type { Point } from "../../recognition/strokes.ts";
import { BUS_LENGTH } from "./busCycle.ts";

export const BUS_MAX_HEIGHT = 2.9;
export const BODY_Y = 0.3;
// Sato: 1.36 × (0.74 head pivot + 0.288 hair radius), plus grounded walking pose clearance.
export const DOOR_MIN_HEIGHT = 1.5;
// The 0.7 m opening minimum also has to clear Sato's 0.59 m head with ears at scale 1.36.
export const DOOR_MIN_WIDTH = 0.82;
export const DOOR_MAX_SILL = 0.45;
export const SUPPORT_MAX = 0.5;
const PREFERRED_HEIGHT = 1.7;
const SUPPORT_WIDTH = 0.14;
const MARGIN = 0.025;
const SAMPLE_STEP = 0.025;

type Span = { low: number; high: number };
type Axle = { x: number; mount: number };
export type BusDoor = { x: number; w: number; h: number; bottom: number };
export interface BusFit {
  scale: number;
  width: number;
  height: number;
  depth: number;
  door: BusDoor;
  wheels: { x: [number, number]; r: number };
  chassis: { bottom: number; top: number; width: number; depth: number };
  supports: { x: number; top: number; width: number }[];
}

const feedback = {
  height: ["Make your bus taller! People need room to get inside!", "バスを もっと たかく してね！"],
  door: ["Make more room for the door!", "ドアの ばしょを もっと ひろく してね！"],
  attachment: ["The wheels need to connect to the bus!", "タイヤを バスに つなげよう！"],
  wheelbase: ["Make the bottom of your bus a little longer!", "バスの したを もうすこし ながく してね！"]
} as const;
export type BusProblem = { code: keyof typeof feedback; at: Point; en: string; ja: string };
export type BusCheck = { ok: true; fit: BusFit; problems: [] } | { ok: false; fit: null; problems: [BusProblem] };

const chassisFeedback = {
  connect: ["Connect the two wheels!", "ふたつの タイヤを つなげよう！"],
  attachment: ["Connect the chassis to the bus!", "フレームを バスに つなげよう！"],
  clearance: ["Make some room under the bus!", "バスの したに すきまを つくろう！"],
  door: ["Keep the door clear!", "ドアの まえを あけよう！"]
} as const;
export type ChassisProblem = { code: keyof typeof chassisFeedback; at: Point; en: string; ja: string };
export type ChassisCheck = { ok: true; problems: [] } | { ok: false; problems: [ChassisProblem] };

/** Front/rear wheel centres in the body's canvas frame; hubs are derived, never saved. */
export function busHubs(body: Art, fit: BusFit): [Point, Point] {
  return fit.wheels.x.map((x): Point => [
    (x + fit.width / 2) / fit.scale, body.h - (fit.wheels.r - BODY_Y) / fit.scale
  ]) as [Point, Point];
}

const pointSegmentDistance = (x: number, y: number, a: Point, b: Point) => {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy);
};

/** Rigid-structure check only: no material or bending simulation.
 * Hub reach allows 35% of a wheel radius (at least 8 cm); gaps between ink edges
 * allow 20% of a radius. Body contact allows 15% of a radius. The lowest actual
 * ink must stay at least 25% of a radius above the road, including pen width.
 * Connectivity uses a thickened raster, while door/road checks use actual ink.
 */
export function checkChassis(body: Art, chassis: Art, fit: BusFit): ChassisCheck {
  const { scale, width, wheels, door } = fit;
  const world = (x: number, y: number): Point => [x * scale - width / 2, BODY_Y + (body.h - y) * scale];
  const problem = (code: ChassisProblem["code"], x: number, y: number): ChassisCheck => {
    const [en, ja] = chassisFeedback[code];
    return { ok: false, problems: [{ code, at: [(x + width / 2) / scale, body.h - (y - BODY_Y) / scale], en, ja }] };
  };
  const hubs: [Point, Point] = [[wheels.x[0], wheels.r], [wheels.x[1], wheels.r]];
  const join = wheels.r * 0.2, reach = Math.max(0.08, wheels.r * 0.35), contact = wheels.r * 0.15;
  const clearance = wheels.r * 0.25;
  const segments: { a: Point; b: Point; r: number }[] = [];
  for (const stroke of chassis.strokes) {
    const r = (stroke.w ?? chassis.lw) * scale / 2;
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      const b = world(stroke.p[i], stroke.p[i + 1]);
      const a = i ? world(stroke.p[i - 2], stroke.p[i - 1]) : b;
      segments.push({ a, b, r });
    }
  }
  if (!segments.length) return problem("connect", hubs[0][0], hubs[0][1]);

  // Capsule/rectangle intersection: clip the centre line against the rectangle,
  // then measure its endpoints and the four corners against the round pen edge.
  const left = door.x - door.w / 2, right = door.x + door.w / 2;
  const bottom = door.bottom, top = bottom + door.h;
  const inDoor = (a: Point, b: Point, r: number) => {
    let lo = 0, hi = 1;
    for (const [start, delta, min, max] of [[a[0], b[0] - a[0], left, right], [a[1], b[1] - a[1], bottom, top]]) {
      if (delta === 0) { if (start < min || start > max) { hi = -1; break; } }
      else {
        const u = (min - start) / delta, v = (max - start) / delta;
        lo = Math.max(lo, Math.min(u, v)); hi = Math.min(hi, Math.max(u, v));
      }
    }
    if (lo <= hi) return true;
    const distance = (p: Point) => Math.hypot(Math.max(left - p[0], 0, p[0] - right), Math.max(bottom - p[1], 0, p[1] - top));
    return Math.min(distance(a), distance(b), ...[[left, bottom], [left, top], [right, bottom], [right, top]]
      .map(([x, y]) => pointSegmentDistance(x, y, a, b))) <= r;
  };
  for (const { a, b, r } of segments) {
    const low = a[1] < b[1] ? a : b;
    if (low[1] - r < clearance) return problem("clearance", low[0], low[1] - r);
    if (inDoor(a, b, r)) {
      // Locate the circle on the actual offending ink nearest the doorway.
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const t = Math.max(0, Math.min(1, ((door.x - a[0]) * dx + (bottom + door.h / 2 - a[1]) * dy) / (dx * dx + dy * dy || 1)));
      return problem("door", a[0] + dx * t, a[1] + dy * t);
    }
  }

  let minX = hubs[0][0], maxX = hubs[1][0], minY = wheels.r, maxY = wheels.r;
  for (const { a, b, r } of segments) {
    const pad = r + join;
    minX = Math.min(minX, a[0] - pad, b[0] - pad); maxX = Math.max(maxX, a[0] + pad, b[0] + pad);
    minY = Math.min(minY, a[1] - pad, b[1] - pad); maxY = Math.max(maxY, a[1] + pad, b[1] + pad);
  }
  // About 18 cells per radius, bounded for unusually large imported drawings.
  const cell = Math.max(wheels.r / 18, (maxX - minX) / 700, (maxY - minY) / 700);
  const W = Math.ceil((maxX - minX) / cell) + 3, H = Math.ceil((maxY - minY) / cell) + 3;
  const actual = new Uint8Array(W * H), thick = new Uint8Array(W * H);
  const stamp = (mask: Uint8Array, px: number, py: number, radius: number) => {
    const cx = (px - minX) / cell + 1, cy = (py - minY) / cell + 1;
    const r = radius / cell + Math.SQRT1_2;
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= Math.min(H - 1, Math.floor(cy + r)); y++) {
      const half = Math.sqrt(Math.max(0, r * r - (y - cy) ** 2));
      for (let x = Math.max(0, Math.ceil(cx - half)); x <= Math.min(W - 1, Math.floor(cx + half)); x++) mask[y * W + x] = 1;
    }
  };
  for (const { a, b, r } of segments) {
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 2)));
    for (let i = 0; i <= steps; i++) {
      const x = a[0] + (b[0] - a[0]) * i / steps, y = a[1] + (b[1] - a[1]) * i / steps;
      stamp(actual, x, y, r); stamp(thick, x, y, r + join / 2);
    }
  }
  const shape = silhouette(body);
  const profile = shape ? profileFor(body, shape).profile : [];
  const touches = (x: number, y: number) => contains(profile, x, y) || profile.some((p, i) =>
    pointSegmentDistance(x, y, p, profile[(i + 1) % profile.length]) <= contact);
  const seen = new Uint8Array(thick.length), queue = new Int32Array(thick.length);
  let linked = false;
  let nearest: Point = hubs[0];
  for (let start = 0; start < thick.length; start++) {
    if (!thick[start] || seen[start]) continue;
    let head = 0, tail = 1, front = false, rear = false, attached = false;
    queue[0] = start; seen[start] = 1;
    while (head < tail) {
      const index = queue[head++], gx = index % W, gy = Math.floor(index / W);
      const x = minX + (gx - 1) * cell, y = minY + (gy - 1) * cell;
      if (actual[index]) {
        front ||= Math.hypot(x - hubs[0][0], y - hubs[0][1]) <= reach;
        rear ||= Math.hypot(x - hubs[1][0], y - hubs[1][1]) <= reach;
        if (!attached && touches(x, y)) attached = true;
        nearest = [x, y];
      }
      for (const [nx, ny] of [[gx - 1, gy], [gx + 1, gy], [gx, gy - 1], [gx, gy + 1]]) {
        if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue;
        const next = ny * W + nx;
        if (thick[next] && !seen[next]) { seen[next] = 1; queue[tail++] = next; }
      }
    }
    if (front && rear) {
      linked = true;
      if (attached) return { ok: true, problems: [] };
    }
  }
  return linked ? problem("attachment", nearest[0], nearest[1]) : problem("connect", (hubs[0][0] + hubs[1][0]) / 2, wheels.r);
}

export function busScale(w: number, h: number) {
  return Math.min(BUS_LENGTH / w, BUS_MAX_HEIGHT / h);
}

export function wheelRadius(width: number) {
  return Math.min(0.4, Math.max(0.2, width * 0.075));
}

const minWheelbase = (r: number) => Math.max(0.85, 2 * r + 0.15);
const chassisTop = (r: number) => r + 0.02;

function profileFor(art: Art, shape: Silhouette) {
  const scale = busScale(art.w, art.h);
  const width = art.w * scale, height = art.h * scale;
  const profile = shape.outlines[0].map(([x, y]): Point => [x * scale - width / 2, BODY_Y + (art.h - y) * scale]);
  const lowest = profile.reduce((a, b) => b[1] < a[1] ? b : a);
  const highest = profile.reduce((a, b) => b[1] > a[1] ? b : a);
  const left = Math.min(...profile.map(([x]) => x)), right = Math.max(...profile.map(([x]) => x));
  return { scale, width, height, profile, lowest, highest, left, right, depth: shape.closed ? 0.95 : 0.4 };
}

function contains(profile: Point[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
    const [a, b] = profile[j], [c, d] = profile[i];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
  }
  return inside;
}

/** Continuous y intervals where the entire strip is inside a single body profile.
 * Any edge in the strip rules out its full projected y range, including concave notches.
 */
function clearSpans(profile: Point[], left: number, right: number): Span[] {
  const edges: Span[] = [];
  for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
    let [x0, y0] = profile[j], [x1, y1] = profile[i];
    if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
    if (x1 < left || x0 > right) continue;
    const slope = x1 === x0 ? 0 : (y1 - y0) / (x1 - x0);
    const a = y0 + Math.max(0, left - x0) * slope;
    const b = x1 === x0 ? y1 : y1 - Math.max(0, x1 - right) * slope;
    edges.push({ low: Math.min(a, b), high: Math.max(a, b) });
  }
  edges.sort((a, b) => a.low - b.low);
  const spans: Span[] = [];
  let high = Infinity;
  for (const edge of edges) {
    if (edge.low > high && contains(profile, (left + right) / 2, (high + edge.low) / 2)) {
      spans.push({ low: high, high: edge.low });
    }
    high = high === Infinity ? edge.high : Math.max(high, edge.high);
  }
  return spans;
}

function sample(min: number, max: number, step = SAMPLE_STEP): number[] {
  if (max < min) return [];
  const count = Math.max(1, Math.ceil((max - min) / step));
  return Array.from({ length: count + 1 }, (_, i) => min + (max - min) * i / count);
}

function buildFit(body: ReturnType<typeof profileFor>, door: BusDoor, axles: [Axle, Axle], r: number): BusFit {
  const { scale, width, height, depth } = body;
  const top = chassisTop(r);
  return {
    scale, width, height, depth, door, wheels: { x: [axles[0].x, axles[1].x], r },
    chassis: { bottom: top - 0.14, top, width: axles[1].x - axles[0].x + r * 0.8, depth: depth - 0.16 },
    supports: axles.filter((a) => a.mount > top).map((a) => ({ x: a.x, top: a.mount, width: SUPPORT_WIDTH }))
  };
}

/** Problem locations use the supplied Art's canvas coordinates (including its crop padding). */
export function checkBus(art: Art, shape: Silhouette | null): BusCheck {
  if (!shape) return { ok: false, fit: null, problems: [{ code: "door", at: [art.w / 2, art.h / 2], en: feedback.door[0], ja: feedback.door[1] }] };
  const body = profileFor(art, shape);
  const { profile, scale, width, left, right, lowest, highest } = body;
  const problem = (code: BusProblem["code"], x: number, y: number): BusCheck => {
    const [en, ja] = feedback[code];
    return { ok: false, fit: null, problems: [{ code, at: [(x + width / 2) / scale, art.h - (y - BODY_Y) / scale], en, ja }] };
  };
  const front = (left + Math.min(0, right)) / 2;
  if (highest[1] - lowest[1] < DOOR_MIN_HEIGHT + 2 * MARGIN) return problem("height", front, highest[1]);
  if (!shape.closed) return problem("door", front, lowest[1] + DOOR_MIN_HEIGHT / 2);
  const r = wheelRadius(width);
  const spacing = minWheelbase(r);
  if (right - left < spacing + 2 * r) return problem("wheelbase", (left + right) / 2, lowest[1]);

  const top = chassisTop(r);
  const axles: Axle[] = [];
  const maxMount = Math.min(top + SUPPORT_MAX, 2 * r + 0.18 + MARGIN);
  let missedAt = lowest[0], missedY = -Infinity;
  for (const x of sample(left + r, right - r)) {
    const span = clearSpans(profile, x - SUPPORT_WIDTH / 2, x + SUPPORT_WIDTH / 2)[0];
    if (!span || span.low + MARGIN > maxMount || span.high - span.low < 2 * MARGIN) {
      if (span && span.low > missedY) { missedAt = x; missedY = span.low; }
      continue;
    }
    axles.push({ x, mount: span.low + MARGIN });
  }
  if (!axles.length || axles[axles.length - 1].x - axles[0].x < spacing || lowest[1] < 0) {
    return problem("attachment", missedAt, Number.isFinite(missedY) ? missedY : lowest[1]);
  }

  // Prefer headroom, then width, then the first opening towards the front.
  for (const h of [PREFERRED_HEIGHT, DOOR_MIN_HEIGHT]) {
    for (const w of [0.9, DOOR_MIN_WIDTH]) {
      for (const x of sample(left + w / 2 + MARGIN, Math.min(-w / 4, right - w / 2 - MARGIN))) {
        const lo = x - w / 2 - MARGIN, hi = x + w / 2 + MARGIN;
        for (const span of clearSpans(profile, lo, hi)) {
          const sill = Math.max(span.low + MARGIN, BODY_Y + MARGIN, top + MARGIN);
          // On a short body a low wheel may fit below the step, with the opening above it.
          for (const bottom of [sill, Math.max(sill, 2 * r + MARGIN)]) {
            if (bottom > DOOR_MAX_SILL || bottom + h + MARGIN > span.high) continue;
            const usable = axles.filter((a) => {
              const clear = (half: number) => a.x + half <= lo || a.x - half >= hi;
              return (clear(r) || 2 * r + MARGIN <= bottom) &&
                (clear(SUPPORT_WIDTH / 2) || a.mount <= bottom);
            });
            const first = usable[0], last = usable[usable.length - 1];
            if (first && last.x - first.x >= spacing) {
              return { ok: true, fit: buildFit(body, { x, w, h, bottom }, [first, last], r), problems: [] };
            }
          }
        }
      }
    }
  }
  return problem("door", front, lowest[1] + DOOR_MIN_HEIGHT / 2);
}

/** Retain the old forward search and wheel placement for saved sketches. Every candidate
 * is clipped to an unbroken strip of the drawing, even if a passenger could never fit.
 */
export function legacyBusFit(art: Art, shape: Silhouette): BusFit {
  const body = profileFor(art, shape);
  const { profile, left, right, width, height } = body;
  const r = Math.min(wheelRadius(width), (right - left) / 4.2);
  const preferredWidth = Math.min(0.9, width * 0.3);
  let door: BusDoor = { x: (left + right) / 2, w: 0, h: 0, bottom: BODY_Y };
  const widths = Array.from({ length: 7 }, (_, i) => preferredWidth / 2 ** i);
  for (const w of widths) {
    for (const x of sample(left + w / 2, Math.min(right - w / 2, w / 2), 0.05)) {
      for (const span of clearSpans(profile, x - w / 2, x + w / 2)) {
        const inset = Math.min(MARGIN, (span.high - span.low) / 4, w / 4);
        const bottom = Math.min(Math.max(span.low + inset, BODY_Y + 0.06), span.high - 2 * inset);
        const h = Math.min(PREFERRED_HEIGHT, span.high - inset - bottom);
        if (h * (w - 2 * inset) <= door.h * door.w) continue;
        door = { x, w: w - 2 * inset, h, bottom };
      }
      if (door.h >= Math.min(1.55, height * 0.75) && door.w >= w - 2 * MARGIN) break;
    }
  }
  const rear = right - Math.max(r * 1.1, width * 0.16);
  const behindDoor = door.x + door.w / 2 + r + 0.1;
  const xs = rear - behindDoor > r * 2.4 ? [behindDoor, rear] : [left + r, right - r];
  const axle = (x: number) => {
    const span = clearSpans(profile, x - SUPPORT_WIDTH / 2, x + SUPPORT_WIDTH / 2)[0];
    return { x, mount: span ? span.low + Math.min(MARGIN, (span.high - span.low) / 2) : chassisTop(r) };
  };
  return buildFit(body, door, [axle(xs[0]), axle(xs[1])], r);
}
