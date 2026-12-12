import type { Art } from "../../draw/art.ts";
import { polygonArea, silhouette } from "../../draw/silhouette.ts";
import type { Point } from "../../recognition/strokes.ts";

export interface HouseParts {
  walls: Art;
  roof: Art | null;
  door: Art | null;
  windows: Art | null;
  extras?: Art | null;
  floors?: 1 | 2 | 3;
}

export interface HouseCheckOptions {
  minDoorWidth?: number;
  minDoorHeight?: number;
}

export interface ProfileBounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

interface FittedOutline extends ProfileBounds {
  /** The fitted shape in house-local metres, with +y up. */
  outline: Point[];
  toCanvas(x: number, y: number): Point;
}

export type WindowFit = FittedOutline;

export interface DoorFit extends WindowFit {
  clearance: ProfileBounds;
  mechanism: "hinge" | "slide" | "lift";
  /** Left or right when looking at the drawing. */
  hinge: "left" | "right";
}

const feedback = {
  noWalls: ["Draw a bigger shape for the walls!", "かべを もっと おおきな かたちに かこう！"],
  roofTooSmall: ["The roof is too small to see. Draw it bigger!", "やねが ちいさくて みえないよ。もっと おおきく かこう！"],
  doorTooSmall: ["The door is too small to see. Draw it bigger!", "ドアが ちいさくて みえないよ。もっと おおきく かこう！"],
  windowsTooSmall: ["The windows are too small to see. Draw them bigger!", "まどが ちいさくて みえないよ。もっと おおきく かこう！"],
  doorOutsideWall: ["Draw walls with room for a door!", "ドアが はいる かべを かこう！"],
  windowsOutsideWall: ["Draw walls with room for the windows!", "まどが はいる かべを かこう！"]
} as const;

export interface HouseProblem {
  code: keyof typeof feedback;
  en: string;
  ja: string;
}

export interface HouseCheck {
  ok: boolean;
  problems: HouseProblem[];
  door?: DoorFit;
  windows: WindowFit[];
}

const WALL_HEIGHT = 3;
const MIN_WALL_WIDTH = 2.7;
const MAX_WALL_WIDTH = 4.25;
const ROOF_OVERHANG = 0.18;
const MIN_DOOR_WIDTH = 0.8;
const MIN_DOOR_HEIGHT = 1.5;
// A small reveal below the leaf keeps the cut-out separate from the facade's outer path.
const DOOR_SILL = 0.045;
const SAMPLE_STEP = 0.025;
const EPSILON = 1e-7;

export function bounds(outlines: readonly Point[][]): ProfileBounds {
  let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
  for (const outline of outlines) for (const [x, y] of outline) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  return { left, right, bottom, top };
}

function intersects(a: Point, b: Point, c: Point, d: Point) {
  const cross = ([x, y]: Point, [u, v]: Point, [s, t]: Point) => (u - x) * (t - y) - (v - y) * (s - x);
  if (Math.max(a[0], b[0]) + EPSILON < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) + EPSILON < Math.min(a[0], b[0]) ||
      Math.max(a[1], b[1]) + EPSILON < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) + EPSILON < Math.min(a[1], b[1])) return false;
  return cross(a, b, c) * cross(a, b, d) <= EPSILON ** 2 && cross(c, d, a) * cross(c, d, b) <= EPSILON ** 2;
}

function contains(profile: Point[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = profile.length - 1; i < profile.length; j = i++) {
    const [a, b] = profile[j], [c, d] = profile[i];
    if ((b > y) !== (d > y) && x < a + (c - a) * (y - b) / (d - b)) inside = !inside;
  }
  return inside;
}

function contoursMeet(a: Point[], b: Point[]) {
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    for (let k = 0, l = b.length - 1; k < b.length; l = k++) {
      if (intersects(a[j], a[i], b[l], b[k])) return true;
    }
  }
  return false;
}

export function strictlyInside(outline: Point[], outer: Point[]) {
  return contains(outer, ...outline[0]) && !contoursMeet(outline, outer);
}

/** Intervals where none of the outline's edges cross the requested width. */
function clearStrip(outline: Point[], left: number, right: number, height: number): ProfileBounds | undefined {
  const edges: { low: number; high: number }[] = [];
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    let [x0, y0] = outline[j], [x1, y1] = outline[i];
    if (x0 > x1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
    if (x1 < left || x0 > right) continue;
    const slope = x1 === x0 ? 0 : (y1 - y0) / (x1 - x0);
    const a = y0 + Math.max(0, left - x0) * slope;
    const b = y1 - Math.max(0, x1 - right) * slope;
    edges.push({ low: Math.min(a, b), high: Math.max(a, b) });
  }
  edges.sort((a, b) => a.low - b.low);
  let bottom = Infinity;
  for (const edge of edges) {
    if (edge.low - bottom >= height && contains(outline, (left + right) / 2, (bottom + edge.low) / 2)) {
      return { left, right, bottom, top: edge.low };
    }
    bottom = bottom === Infinity ? edge.high : Math.max(bottom, edge.high);
  }
  return undefined;
}

function clearDoor(outline: Point[], profile: ProfileBounds, width: number, height: number) {
  const room = profile.right - profile.left - width;
  if (room < -EPSILON || profile.top - profile.bottom < height) return undefined;
  const steps = Math.max(2, Math.ceil(room / SAMPLE_STEP / 2) * 2);
  // Prefer the centre of the drawn leaf, including when there is barely enough width.
  for (let i = 0; i <= steps; i++) {
    const offset = (i % 2 ? 1 : -1) * Math.ceil(i / 2) / steps;
    const left = profile.left + room * (0.5 + offset);
    const clear = clearStrip(outline, left, left + width, height);
    if (clear) return clear;
  }
  return undefined;
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));
const width = (box: ProfileBounds) => box.right - box.left;
const height = (box: ProfileBounds) => box.top - box.bottom;
const midX = (box: ProfileBounds) => (box.left + box.right) / 2;
const midY = (box: ProfileBounds) => (box.bottom + box.top) / 2;
const span = (box: ProfileBounds) => Math.max(width(box), height(box));
const distance = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function points(flat: number[]) {
  const path: Point[] = [];
  for (let i = 0; i + 1 < flat.length; i += 2) path.push([flat[i], flat[i + 1]]);
  return path;
}

function visible(box: ProfileBounds, art: Art) {
  // Inspect the actual marks, since a thick pen can give even a tap a large silhouette.
  return span(box) >= Math.max(3, Math.max(art.w, art.h) * 0.018);
}

function movingStrokes(art: Art): Art {
  return { ...art, strokes: art.strokes.filter(({ p }) => span(bounds([points(p)])) > 0.5) };
}

/** Bridge nearby stroke ends on a temporary tracing layer. The texture and save keep the original ink. */
function closeGaps(art: Art, box: ProfileBounds, closeBase: boolean): Art {
  const gap = span(box) * 0.055;
  const ends = art.strokes.flatMap(({ p, c, w }) => {
    if (p.length < 4) return [];
    const first: Point = [p[0], p[1]], last: Point = [p[p.length - 2], p[p.length - 1]];
    return distance(first, last) <= 0.5 ? [] : [{ point: first, c, w }, { point: last, c, w }];
  });
  const bridges: Art["strokes"] = [];
  const joined = new Set<number>();
  for (const [index, from] of ends.entries()) {
    if (joined.has(index)) continue;
    let nearest = -1, reach = gap;
    for (let j = index + 1; j < ends.length; j++) {
      if (joined.has(j)) continue;
      const separation = distance(from.point, ends[j].point);
      if (separation <= reach) { reach = separation; nearest = j; }
    }
    if (nearest < 0) continue;
    bridges.push({ c: from.c, w: from.w, p: [...from.point, ...ends[nearest].point] });
    joined.add(index);
    joined.add(nearest);
  }
  if (closeBase && height(box) > gap) {
    // A pitched roof without an eave line (or a three-sided door) still encloses a face.
    const lowEnds = ends.filter(({ point }, index) => !joined.has(index) && point[1] >= box.top - height(box) * 0.3)
      .sort((a, b) => a.point[0] - b.point[0]);
    const left = lowEnds[0], right = lowEnds.at(-1);
    if (left && right && right.point[0] - left.point[0] > width(box) * 0.6) {
      bridges.push({ c: left.c, w: left.w, p: [...left.point, left.point[0], box.top, right.point[0], box.top, ...right.point] });
    }
  }
  return bridges.length ? { ...art, strokes: [...art.strokes, ...bridges] } : art;
}

function tracePart(art: Art, closeBase = false) {
  const traced = movingStrokes(art);
  const box = bounds(traced.strokes.map(({ p }) => points(p)));
  if (!visible(box, art)) return;
  return silhouette(closeGaps(traced, box, closeBase))?.outlines[0];
}

function traceWindows(art: Art) {
  // Trace independently closed loops separately so overlapping windows can be pulled apart.
  const loops = art.strokes.filter(({ p }) => {
    const path = points(p), box = bounds([path]);
    return path.length > 2 && visible(box, art) &&
      distance(path[0], path[path.length - 1]) < span(box) * 0.22 &&
      polygonArea(path) >= width(box) * height(box) * 0.15 && height(box) > 1 && width(box) > 1;
  });
  const separate = loops.map((loop) => tracePart({ ...art, strokes: [loop] })).filter((outline) => outline !== undefined);
  if (separate.length >= 2) return separate.sort((a, b) => polygonArea(b) - polygonArea(a));
  const traced = movingStrokes(art);
  const box = bounds(traced.strokes.map(({ p }) => points(p)));
  if (!visible(box, art)) return [];
  return silhouette(closeGaps(traced, box, false), { preservePieces: true })?.outlines ?? [];
}

/** Each corrected component retains its own inverse transform for the unmodified art texture. */
function fitOutline(outline: Point[], target: ProfileBounds): FittedOutline {
  const source = bounds([outline]);
  const sx = width(target) / width(source), sy = height(target) / height(source);
  return {
    ...target,
    outline: outline.map(([x, y]) => [target.left + (x - source.left) * sx, target.bottom + (source.top - y) * sy]),
    toCanvas: (x, y) => [source.left + (x - target.left) / sx, source.top - (y - target.bottom) / sy]
  };
}

/** Extend the fitted upper silhouette down to one continuous eave across the facade. */
function seatRoof(roof: FittedOutline) {
  const contour = roof.outline;
  const columns = [...new Set(contour.map(([x]) => x))].sort((a, b) => a - b);
  const upper = columns.map((x): Point => {
    let y = roof.bottom;
    for (let i = 0, j = contour.length - 1; i < contour.length; j = i++) {
      const [x0, y0] = contour[j], [x1, y1] = contour[i];
      if (x < Math.min(x0, x1) || x > Math.max(x0, x1)) continue;
      y = Math.max(y, x0 === x1 ? Math.max(y0, y1) : y0 + (y1 - y0) * (x - x0) / (x1 - x0));
    }
    return [x, y];
  });
  if (upper[0][1] > roof.bottom) upper.unshift([roof.left, roof.bottom]);
  if (upper[upper.length - 1][1] > roof.bottom) upper.push([roof.right, roof.bottom]);
  roof.outline = upper;
}

/** Widen only a narrow facade or opening that cannot contain a standing character. Keep its side contours. */
function supportProfile(outline: Point[], halfWidth: (y: number) => number, extraLevels: number[] = []): Point[] {
  const box = bounds([outline]);
  const xs = (y: number) => {
    const crossings: number[] = [];
    for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
      const [x0, y0] = outline[j], [x1, y1] = outline[i];
      if (y < Math.min(y0, y1) || y > Math.max(y0, y1)) continue;
      if (y0 === y1) crossings.push(x0, x1);
      else crossings.push(x0 + (x1 - x0) * (y - y0) / (y1 - y0));
    }
    return [Math.min(midX(box) - halfWidth(y), ...crossings), Math.max(midX(box) + halfWidth(y), ...crossings)];
  };
  const levels = [...new Set([...extraLevels, ...outline.map(([, y]) => y)])].sort((a, b) => a - b);
  const sides = levels.map((y) => ({ y, sides: xs(y) }));
  return [
    ...sides.map(({ y, sides: [x] }): Point => [x, y]),
    ...sides.reverse().map(({ y, sides: [, x] }): Point => [x, y])
  ].filter(([x, y], i, path) => i === 0 || x !== path[i - 1][0] || y !== path[i - 1][1]);
}

function fitDoor(source: Point[], wall: Point[], drawn: ProfileBounds, opts: HouseCheckOptions, groundHeight: number): DoorFit | undefined {
  const frame = bounds([wall]);
  const clearanceW = opts.minDoorWidth ?? MIN_DOOR_WIDTH, clearanceH = opts.minDoorHeight ?? MIN_DOOR_HEIGHT;
  const maxW = Math.min(width(frame) - 0.16, Math.max(width(frame) * 0.63, clearanceW + 0.16));
  const maxH = Math.min(height(frame) - 0.23, groundHeight - DOOR_SILL - 0.05);
  if (maxW < clearanceW || maxH < clearanceH) return;
  const initialW = clamp(width(drawn), clearanceW + 0.12, maxW);
  const initialH = clamp(height(drawn), clearanceH + 0.14, maxH);
  const centres = [midX(drawn), ...Array.from({ length: 21 }, (_, i) => frame.left + width(frame) * i / 20)]
    .sort((a, b) => Math.abs(a - midX(drawn)) - Math.abs(b - midX(drawn)));
  for (const scale of [0, 0.3, 0.6, 1, 1.1]) {
    const w = initialW + (maxW - initialW) * Math.min(1, scale), h = initialH + (maxH - initialH) * Math.min(1, scale);
    const leaf = fitOutline(source, { left: -w / 2, right: w / 2, bottom: DOOR_SILL, top: DOOR_SILL + h });
    if (scale > 1) {
      const top = DOOR_SILL + h;
      const shoulder = Math.min(top, DOOR_SILL + clearanceH + 0.035);
      leaf.outline = supportProfile(leaf.outline, (y) =>
        (clearanceW / 2 + 0.02) * clamp((top - y) / Math.max(EPSILON, top - shoulder), 0, 1), [shoulder]);
    }
    const clear = clearDoor(leaf.outline, bounds([leaf.outline]), clearanceW, clearanceH);
    if (!clear || clear.bottom > DOOR_SILL + 0.2) continue;
    for (const proposed of centres) {
      const x = clamp(proposed, frame.left + w / 2 + 0.045, frame.right - w / 2 - 0.045);
      const outline = leaf.outline.map(([px, y]): Point => [px + x, y]);
      if (!strictlyInside(outline, wall)) continue;
      const opening = bounds([outline]);
      const ratio = height(drawn) / width(drawn);
      return {
        ...opening, outline,
        toCanvas: (px, y) => leaf.toCanvas(px - x, y),
        clearance: { ...clear, left: clear.left + x, right: clear.right + x },
        mechanism: ratio > 1.18 ? "hinge" : ratio < 1 / 1.35 ? "lift" : "slide",
        hinge: opening.left - frame.left <= frame.right - opening.right ? "left" : "right"
      };
    }
  }
}

function fitWindows(sources: Point[][], wall: Point[], door: DoorFit | undefined, fromCanvas: HouseProfile["fromCanvas"]) {
  const frame = bounds([wall]);
  const windows: WindowFit[] = [];
  for (const source of sources) {
    const drawn = bounds([source.map(([x, y]) => fromCanvas(x, y))]);
    const x = midX(drawn), y = midY(drawn);
    const candidates: Point[] = [[x, y]];
    for (let py = 0.24; py < frame.top; py += 0.19) {
      for (let px = frame.left + 0.24; px < frame.right; px += 0.19) candidates.push([px, py]);
    }
    candidates.sort((a, b) => (a[0] - x) ** 2 + (a[1] - y) ** 2 - (b[0] - x) ** 2 - (b[1] - y) ** 2);
    const occupied = door ? [door, ...windows] : windows;
    let window: WindowFit | undefined;
    for (const scale of [1, 0.8, 0.6, 0.42, 0.28]) {
      const w = clamp(width(drawn), 0.32, 1.15) * scale, h = clamp(height(drawn), 0.32, 1) * scale;
      for (const [cx, cy] of candidates) {
        // A small gap leaves room for the frame even after moving a window close to another opening.
        const target = { left: cx - w / 2, right: cx + w / 2, bottom: cy - h / 2, top: cy + h / 2 };
        if (occupied.some((opening) => target.left < opening.right + 0.07 && target.right > opening.left - 0.07 &&
          target.top > opening.bottom - 0.07 && target.bottom < opening.top + 0.07)) continue;
        const fit = fitOutline(source, target);
        if (strictlyInside(fit.outline, wall)) { window = fit; break; }
      }
      if (window) { windows.push(window); break; }
    }
  }
  return windows;
}

export interface HouseProfile {
  walls: Point[][];
  roof?: FittedOutline;
  fromCanvas(x: number, y: number): Point;
  toCanvas(x: number, y: number): Point;
  check: HouseCheck;
}

export function houseProfile(parts: HouseParts, opts: HouseCheckOptions = {}): HouseProfile | null {
  const wall = tracePart(parts.walls);
  if (!wall) return null;
  const frame = bounds([wall]);
  const floors = parts.floors === 2 || parts.floors === 3 ? parts.floors : 1;
  const wallHeight = WALL_HEIGHT * [1, 1.7, 2.3][floors - 1];
  const scaleY = wallHeight / height(frame);
  const wallWidth = clamp(width(frame) * WALL_HEIGHT / height(frame), MIN_WALL_WIDTH, MAX_WALL_WIDTH);
  const scaleX = wallWidth / width(frame);
  const fromCanvas = (x: number, y: number): Point => [(x - midX(frame)) * scaleX, (frame.top - y) * scaleY];
  const toCanvas = (x: number, y: number): Point => [x / scaleX + midX(frame), frame.top - y / scaleY];
  let facade = wall.map(([x, y]) => fromCanvas(x, y));
  const problems: HouseProblem[] = [];
  const roofSource = parts.roof && tracePart(parts.roof, true);
  const doorSource = parts.door && tracePart(parts.door, true);
  const windowSources = parts.windows ? traceWindows(parts.windows) : [];
  const doorSize = doorSource ? bounds([doorSource.map(([x, y]) => fromCanvas(x, y))]) : undefined;
  let door = doorSource && doorSize ? fitDoor(doorSource, facade, doorSize, opts, wallHeight / floors) : undefined;
  let windows = fitWindows(windowSources, facade, door, fromCanvas);
  if ((doorSource && !door) || windows.length < windowSources.length) {
    // A strong taper may leave no room for the openings. Widen the silhouette around a central core.
    facade = supportProfile(facade, () => wallWidth * 0.44);
    door = doorSource && doorSize ? fitDoor(doorSource, facade, doorSize, opts, wallHeight / floors) : undefined;
    windows = fitWindows(windowSources, facade, door, fromCanvas);
  }
  let roof: FittedOutline | undefined;
  if (roofSource) {
    const drawn = bounds([roofSource.map(([x, y]) => fromCanvas(x, y))]);
    const half = wallWidth / 2 + ROOF_OVERHANG;
    roof = fitOutline(roofSource, {
      left: -half, right: half, bottom: wallHeight, top: wallHeight + clamp(height(drawn) * WALL_HEIGHT / wallHeight, 0.15, 2.25)
    });
    seatRoof(roof);
  }
  if (parts.roof && !roof) problems.push(problem("roofTooSmall"));
  if (parts.door && !door) problems.push(problem(doorSource ? "doorOutsideWall" : "doorTooSmall"));
  if (parts.windows && !windowSources.length) problems.push(problem("windowsTooSmall"));
  if (windows.length < windowSources.length) problems.push(problem("windowsOutsideWall"));
  return { walls: [facade], roof, fromCanvas, toCanvas, check: { ok: !problems.length, problems, door, windows } };
}

function problem(code: HouseProblem["code"]): HouseProblem {
  const [en, ja] = feedback[code];
  return { code, en, ja };
}

export function checkHouse(parts: HouseParts, opts?: HouseCheckOptions): HouseCheck {
  return houseProfile(parts, opts)?.check ?? { ok: false, problems: [problem("noWalls")], windows: [] };
}
