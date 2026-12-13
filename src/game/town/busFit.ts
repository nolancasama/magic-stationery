/** Fit engineering parts to the same polygon the renderer extrudes. World y is measured from the road. */
import type { Art } from "../../draw/art.ts";
import { silhouette, type Silhouette } from "../../draw/silhouette.ts";
import type { Point } from "../../recognition/strokes.ts";
import { BUS_LENGTH } from "./busCycle.ts";

export const BUS_MAX_HEIGHT = 2.9;
export const BODY_Y = 0.3;
// Sato: 1.36 × (0.74 head pivot + 0.288 hair radius), plus grounded walking pose clearance.
export const DOOR_MIN_HEIGHT = 1.5;
// Clear Sato's 0.59 m head with ears at scale 1.36.
export const DOOR_MIN_WIDTH = 0.82;
export const DOOR_MAX_SILL = 0.45;
const PREFERRED_HEIGHT = 1.7;
/** Body kept ahead of the doorway over its whole height, so the child's nose, front outline and
 * windscreen stay (2026-12-08: the door used to be cut 2.5 cm behind the nose). */
export const DOOR_FRONT_PILLAR = 0.3;
/** The design paper's door guide starts this share of the guide's length behind the front. */
export const DOOR_GUIDE_SHARE = 0.16;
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
  wheels: { x: [number, number]; mounts: [number, number]; r: number };
  chassis: { bottom: number; top: number; width: number; depth: number };
  supports: { x: number; top: number; width: number }[];
}

const feedback = {
  height: ["Make your bus taller! People need room to get inside!", "バスを もっと たかく してね！"],
  door: ["Make more room for the door!", "ドアの ばしょを もっと ひろく してね！"],
  attachment: ["Connect your bus to both wheels!", "バスを ふたつの タイヤに つなげよう！"],
  wheelbase: ["Make the bottom longer!", "バスの したを もっと ながく してね！"],
  wheels: ["Make room for the wheels!", "タイヤの ばしょを あけてね！"]
} as const;
export type BusProblem = { code: keyof typeof feedback; at: Point; en: string; ja: string };
export type BusCheck = { ok: true; fit: BusFit; problems: [] } | { ok: false; fit: null; problems: [BusProblem] };

/** The bus body's outline. A detached detail drawn close to the body (a headlight, a bumper) is bridged onto it. */
export function busSilhouette(art: Art): Silhouette | null {
  return silhouette(art, { attach: 0.05 });
}

/** Front/rear wheel centres in the body's canvas frame; hubs are derived, never saved. */
export function busHubs(body: Art, fit: BusFit): [Point, Point] {
  return fit.wheels.x.map((x): Point => [
    (x + fit.width / 2) / fit.scale, body.h - (fit.wheels.r - BODY_Y) / fit.scale
  ]) as [Point, Point];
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
    scale, width, height, depth, door,
    wheels: { x: [axles[0].x, axles[1].x], mounts: [axles[0].mount, axles[1].mount], r },
    chassis: { bottom: top - 0.14, top, width: axles[1].x - axles[0].x + r * 0.8, depth: depth - 0.16 },
    supports: axles.filter((a) => a.mount > top).map((a) => ({ x: a.x, top: a.mount, width: SUPPORT_WIDTH }))
  };
}

/** Where the door may go: `pillar` metres of body ahead of it; "guide" prefers the paper's door guide, "front" the nose. */
type DoorRule = { pillar: number; prefer: "guide" | "front" };
const NEW_DOOR: DoorRule = { pillar: DOOR_FRONT_PILLAR, prefer: "guide" };
/** Before 2026-12-08: the first opening from the nose, with only the margin ahead of it. */
const OLD_DOOR: DoorRule = { pillar: MARGIN, prefer: "front" };

/** Problem locations use the supplied Art's canvas coordinates (including its crop padding). */
export function checkBus(art: Art, shape: Silhouette | null): BusCheck {
  return fitBus(art, shape, (r) => 2 * r + 0.1, NEW_DOOR);
}

/** A saved body: the current fit, or, for one accepted under the older door rule, that rule rather than the legacy platform. */
export function savedBusFit(art: Art, shape: Silhouette): BusCheck {
  const now = checkBus(art, shape);
  return now.ok ? now : fitBus(art, shape, (r) => 2 * r + 0.1, OLD_DOOR);
}

/** Saved chassis art is drawn around the earlier fit's hubs and door. */
export function savedChassisBusFit(art: Art, shape: Silhouette): BusCheck {
  return fitBus(art, shape, (r) => Math.min(chassisTop(r) + 0.5, 2 * r + 0.18 + MARGIN), OLD_DOOR, true);
}

function fitBus(art: Art, shape: Silhouette | null, mountLimit: (r: number) => number, rule: DoorRule, preserveChassisHubs = false): BusCheck {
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
  const maxMount = mountLimit(r);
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

  // Prefer headroom, then width, then the opening nearest the paper's door guide (old rule: nearest the front).
  // The strip tested for body includes the front pillar, so the door never eats the nose.
  const guideEdge = left + Math.max(rule.pillar, Math.min(0.9, (right - left) * DOOR_GUIDE_SHARE));
  let blockedDoor: Point | null = null;
  for (const h of [PREFERRED_HEIGHT, DOOR_MIN_HEIGHT]) {
    for (const w of [0.9, DOOR_MIN_WIDTH]) {
      const xs = sample(left + w / 2 + rule.pillar, Math.min(-w / 4, right - w / 2 - MARGIN));
      if (rule.prefer === "guide") xs.sort((a, b) => Math.abs(a - w / 2 - guideEdge) - Math.abs(b - w / 2 - guideEdge));
      for (const x of xs) {
        const lo = x - w / 2 - MARGIN, hi = x + w / 2 + MARGIN;
        for (const span of clearSpans(profile, x - w / 2 - rule.pillar, hi)) {
          const sill = Math.max(span.low + MARGIN, BODY_Y + MARGIN, top + MARGIN);
          // On a short body a low wheel may fit below the step, with the opening above it.
          for (const bottom of [sill, Math.max(sill, 2 * r + MARGIN)]) {
            if (bottom > DOOR_MAX_SILL || bottom + h + MARGIN > span.high) continue;
            blockedDoor ??= [x, bottom];
            const usable = axles.filter((a) => {
              const clear = (half: number) => a.x + half <= lo || a.x - half >= hi;
              return (clear(r) || 2 * r + MARGIN <= bottom) &&
                (clear(SUPPORT_WIDTH / 2) || a.mount <= bottom);
            });
            // Keep actual body behind the whole rear tyre, not just behind its centre.
            // Chassis drawings were inked around the old hubs, so retain those exact hubs.
            const rearClearance = Math.min(0.12, (right - left) * 0.035);
            const rearAxles = preserveChassisHubs ? usable : usable.filter((a) => a.x + r + rearClearance <= right);
            const last = rearAxles[rearAxles.length - 1];
            if (!last) continue;
            // As on the paper's guide, the front wheel goes behind the door when the wheelbase allows,
            // so it does not cover a headlight or bumper drawn at the nose.
            const behind = rule.prefer === "guide" ? usable.find((a) => a.x - r >= hi && last.x - a.x >= spacing) : undefined;
            const first = behind ?? usable[0];
            if (first && last.x - first.x >= spacing) {
              // Use the existing front overhang as a reference, with a shorter rear that
              // still leaves a useful wheelbase. Move hardware only; never stretch the art.
              const rearInset = Math.max(r * 1.75, Math.min((first.x - left) * 0.6, (right - left) * 0.22));
              const target = right - rearInset;
              const rear = preserveChassisHubs ? last : rearAxles.filter((a) => a.x - first.x >= spacing)
                .reduce((best, a) => Math.abs(a.x - target) < Math.abs(best.x - target) ? a : best, last);
              return { ok: true, fit: buildFit(body, { x, w, h, bottom }, [first, rear], r), problems: [] };
            }
          }
        }
      }
    }
  }
  if (blockedDoor) return problem("wheels", ...blockedDoor);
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
