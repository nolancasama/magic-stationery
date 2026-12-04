import type { Art } from "../../draw/art.ts";
import type { P, WheelDesign } from "../postgame.ts";

/** A hand-drawn seam can be joined across this fraction of the wheel's diameter. */
export const WHEEL_GAP_RATIO = 0.08;
const MIN_AREA_RATIO = 0.00001;
const MAX_SAMPLES = 256;
const MIN_SAMPLES = 48;

type OutlineFailure = { ok: false; reason: "missing" | "open" | "area"; at: P };
interface Outline {
  ok: true;
  /** Centroid, contour and original corners, all in canvas coordinates. */
  centroid: P;
  contour: P[];
  vertices: P[];
  area: number;
}

export interface WheelContour {
  ok: true;
  /** Hub and outline centroid in the saved canvas coordinate frame. */
  hub: P;
  centroid: P;
  /** Relative to the hub, in metres, with +y up. */
  contour: P[];
  hull: P[];
  effectiveRadius: number;
  minRadius: number;
  maxRadius: number;
  /** Peak-to-peak radius, in metres. */
  radiusVariation: number;
  /** Outline area in square metres. */
  area: number;
}

export type WheelContourResult = WheelContour | OutlineFailure | { ok: false; reason: "hub"; at: P; centroid: P };

const distance = (a: P, b: P) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: P, b: P, c: P) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const middle = (a: P, b: P) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

function span(points: P[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of points) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  return Math.max(maxX - minX, maxY - minY);
}

function signedAreaAndCentroid(points: P[]) {
  // Accumulate around a local origin so a small wheel can sit anywhere on the board.
  const origin = points[0];
  let twiceArea = 0, x = 0, y = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const wedge = cross(origin, a, b);
    twiceArea += wedge;
    x += (a.x + b.x - 2 * origin.x) * wedge;
    y += (a.y + b.y - 2 * origin.y) * wedge;
  }
  return {
    area: Math.abs(twiceArea) / 2,
    centroid: { x: origin.x + x / (3 * twiceArea), y: origin.y + y / (3 * twiceArea) }
  };
}

function strokePoints(art: Art) {
  return art.strokes.map(({ p }) => {
    const points: P[] = [];
    for (let i = 0; i + 1 < p.length; i += 2) {
      if (Number.isFinite(p[i]) && Number.isFinite(p[i + 1])) points.push({ x: p[i], y: p[i + 1] });
    }
    return points;
  }).filter((points) => points.length);
}

function filterNoise(points: P[]) {
  const minimumSpacing = Math.min(0.75, span(points) / 128);
  const filtered = [points[0]];
  for (let i = 1; i < points.length; i++) {
    const separation = distance(points[i], filtered[filtered.length - 1]);
    if (separation > minimumSpacing || (i === points.length - 1 && separation > 0)) filtered.push(points[i]);
  }
  return filtered;
}

function isClosed(points: P[]) {
  return points.length >= 3 && distance(points[0], points[points.length - 1]) <= WHEEL_GAP_RATIO * span(points);
}

/** Extend either end. A second outline already closed on its own remains separate. */
function stitch(seed: P[], remaining: P[][], limit: number) {
  let points = seed;
  while (points.length >= 2 && !isClosed(points)) {
    let bestIndex = -1, bestGap = limit, prepend = false, reverse = false;
    const start = points[0], end = points[points.length - 1];
    for (let i = 0; i < remaining.length; i++) {
      const other = remaining[i];
      if (other.length < 2 || isClosed(other)) continue;
      const first = other[0], last = other[other.length - 1];
      const gaps = [distance(end, first), distance(end, last), distance(start, last), distance(start, first)];
      for (let join = 0; join < gaps.length; join++) {
        if (gaps[join] >= bestGap) continue;
        bestGap = gaps[join];
        bestIndex = i;
        prepend = join >= 2;
        reverse = join % 2 === 1;
      }
    }
    if (bestIndex < 0) break;
    const [other] = remaining.splice(bestIndex, 1);
    if (reverse) other.reverse();
    points = prepend ? other.concat(points) : points.concat(other);
  }
  return points;
}

function samplesOnLoop(points: P[], count?: number) {
  const lengths = points.map((p, i) => distance(p, points[(i + 1) % points.length]));
  const perimeter = lengths.reduce((total, length) => total + length, 0);
  const samples = count ?? Math.max(MIN_SAMPLES, Math.min(MAX_SAMPLES, Math.ceil(perimeter / 2)));
  let edge = 0, start = 0;
  return Array.from({ length: samples }, (_, i) => {
    const length = perimeter * i / samples;
    while (edge < lengths.length - 1 && start + lengths[edge] <= length) start += lengths[edge++];
    const a = points[edge], b = points[(edge + 1) % points.length];
    const fraction = lengths[edge] > 0 ? (length - start) / lengths[edge] : 0;
    return { x: a.x + (b.x - a.x) * fraction, y: a.y + (b.y - a.y) * fraction };
  });
}

function distanceToSegment(p: P, a: P, b: P) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSquared));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function contains(outline: P[], p: P, edgeMargin = 0) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const a = outline[j], b = outline[i];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside;
    if (distanceToSegment(p, a, b) <= edgeMargin) return edgeMargin > 0;
  }
  return inside;
}

/** Join pen strokes without altering their saved art. Interior marks may decorate the rim. */
export function wheelOutline(art: Art): Outline | OutlineFailure {
  const strokes = strokePoints(art).map(filterNoise).sort((a, b) => span(b) - span(a));
  if (!strokes.length) return { ok: false, reason: "missing", at: { x: art.w / 2, y: art.h / 2 } };
  const limit = WHEEL_GAP_RATIO * span(strokes.flat());
  const paths: P[][] = [];
  let largest: { vertices: P[]; area: number; centroid: P } | undefined;
  while (strokes.length) {
    const points = stitch(strokes.shift()!, strokes, limit);
    paths.push(points);
    if (!isClosed(points)) continue;
    const { area, centroid } = signedAreaAndCentroid(points);
    if (area <= span(points) ** 2 * MIN_AREA_RATIO) continue;
    if (!largest || area > largest.area) largest = { vertices: points, area, centroid };
  }
  if (!largest) {
    const first = paths[0];
    const at = middle(first[0], first[first.length - 1]);
    const reason = first.length < 3 || isClosed(first) ? "area" : "open";
    return { ok: false, reason, at };
  }
  // A detached exterior line cannot count as an outline or silently disappear from the wheel.
  const inkMargin = Math.min(art.lw / 2, span(largest.vertices) * WHEEL_GAP_RATIO);
  for (const path of paths) {
    if (path === largest.vertices) continue;
    const exterior = path.find((p) => !contains(largest.vertices, p, inkMargin));
    if (exterior) return { ok: false, reason: "open", at: exterior };
  }
  return { ok: true, ...largest, contour: samplesOnLoop(largest.vertices) };
}

function convexHull(points: P[]) {
  const sorted = points.slice().sort((a, b) => a.x - b.x || a.y - b.y);
  if (sorted.length < 3) return sorted;
  const chain = (order: P[]) => {
    const edge: P[] = [];
    for (const p of order) {
      while (edge.length >= 2 && cross(edge[edge.length - 2], edge[edge.length - 1], p) <= 0) edge.pop();
      edge.push(p);
    }
    edge.pop();
    return edge;
  };
  return chain(sorted).concat(chain(sorted.reverse()));
}

export function wheelContour(wheel: WheelDesign, metresPerUnit: number): WheelContourResult {
  const outline = wheelOutline(wheel.art);
  if (!outline.ok) return outline;
  const { hub } = wheel;
  if (!contains(outline.vertices, hub)) return { ok: false, reason: "hub", at: hub, centroid: outline.centroid };
  const toMetres = (p: P) => ({ x: (p.x - hub.x) * metresPerUnit, y: (hub.y - p.y) * metresPerUnit });
  const contour = outline.contour.map(toMetres);
  // Preserve the corners between samples. Flat ground bridges any dent and touches the convex hull.
  const hull = convexHull(outline.vertices.map(toMetres));
  const origin = { x: 0, y: 0 };
  let minRadius = Infinity, maxRadius = 0;
  for (let i = 0; i < hull.length; i++) {
    minRadius = Math.min(minRadius, distanceToSegment(origin, hull[i], hull[(i + 1) % hull.length]));
    maxRadius = Math.max(maxRadius, distance(origin, hull[i]));
  }
  const radialSamples = samplesOnLoop(hull, MAX_SAMPLES);
  const effectiveRadius = radialSamples.reduce((sum, p) => sum + distance(origin, p), 0) / radialSamples.length;
  return {
    ok: true, hub, centroid: outline.centroid, contour, hull, effectiveRadius, minRadius, maxRadius,
    radiusVariation: maxRadius - minRadius, area: outline.area * metresPerUnit ** 2
  };
}
