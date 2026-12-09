import type { Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import type { Point } from "../../recognition/strokes.ts";

export interface HouseParts {
  walls: Art;
  roof: Art | null;
  door: Art | null;
  windows: Art | null;
  extras?: Art | null;
}

export interface HouseCheckOptions {
  minDoorWidth?: number;
  minDoorHeight?: number;
  maxDoorSill?: number;
}

export interface ProfileBounds {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export interface WindowFit extends ProfileBounds {
  /** The opening in house-local metres, with +y up. */
  outline: Point[];
  wall: number;
}

export interface DoorFit extends WindowFit {
  clearance: ProfileBounds;
  /** Small vertical separation from the wall base when the drawn contours touch. */
  sillAdjustment: number;
  mechanism: "hinge" | "slide" | "lift";
  /** Left or right when looking at the drawing. */
  hinge: "left" | "right";
}

const feedback = {
  noWalls: ["Draw the walls first!", "まず、かべを かいてね！"],
  doorTooSmall: ["It's too small!", "ちいさすぎるよ！"],
  doorNotReachable: ["I can't reach the door!", "ドアに とどかないよ！"],
  doorOutsideWall: ["I can't go inside!", "なかに はいれないよ！"]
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
const MIN_DOOR_WIDTH = 0.8;
const MIN_DOOR_HEIGHT = 1.5;
const MAX_DOOR_SILL = 0.25;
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

function overlaps(one: WindowFit, two: WindowFit) {
  if (one.wall !== two.wall || one.right < two.left || two.right < one.left || one.top < two.bottom || two.top < one.bottom) return false;
  return contains(one.outline, ...two.outline[0]) || contains(two.outline, ...one.outline[0]) || contoursMeet(one.outline, two.outline);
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

function assignOpening(outline: Point[], walls: Point[][]): WindowFit | undefined {
  const wall = walls.findIndex((candidate) => strictlyInside(outline, candidate));
  return wall < 0 ? undefined : { ...bounds([outline]), outline, wall };
}

function fitDoor(outline: Point[], walls: Point[][], opts: HouseCheckOptions, problems: HouseProblem[]): DoorFit | undefined {
  const profile = bounds([outline]);
  const reject = (code: HouseProblem["code"]) => {
    const [en, ja] = feedback[code];
    problems.push({ code, en, ja });
    return undefined;
  };
  const clear = clearDoor(outline, profile, opts.minDoorWidth ?? MIN_DOOR_WIDTH, opts.minDoorHeight ?? MIN_DOOR_HEIGHT);
  if (!clear) return reject("doorTooSmall");
  if (profile.bottom > (opts.maxDoorSill ?? MAX_DOOR_SILL)) return reject("doorNotReachable");

  let opening = assignOpening(outline, walls);
  let sillAdjustment = 0;
  // Give a flush sill enough separation for triangulation. The original leaf shape stays intact.
  if (!opening && Math.abs(profile.bottom) <= 0.045) {
    for (const lift of [0.015, 0.03, 0.045, 0.06]) {
      opening = assignOpening(outline.map(([x, y]) => [x, y + lift]), walls);
      if (opening) { sillAdjustment = lift; break; }
    }
  }
  if (!opening) return reject("doorOutsideWall");

  const width = profile.right - profile.left, height = profile.top - profile.bottom;
  const wall = bounds([walls[opening.wall]]);
  return {
    ...opening,
    clearance: { ...clear, bottom: clear.bottom + sillAdjustment, top: clear.top + sillAdjustment },
    sillAdjustment,
    mechanism: height > width * 1.18 ? "hinge" : width > height * 1.35 ? "lift" : "slide",
    hinge: opening.left - wall.left <= wall.right - opening.right ? "left" : "right"
  };
}

export interface HouseProfile {
  walls: Point[][];
  fromCanvas(x: number, y: number): Point;
  toCanvas(x: number, y: number): Point;
  check: HouseCheck;
}

export function houseProfile(parts: HouseParts, opts: HouseCheckOptions = {}): HouseProfile | null {
  const wall = silhouette(parts.walls);
  if (!wall) return null;
  const frame = bounds(wall.outlines);
  if (frame.top <= frame.bottom || frame.right <= frame.left) return null;
  const scale = WALL_HEIGHT / (frame.top - frame.bottom);
  const centre = (frame.left + frame.right) / 2;
  const fromCanvas = (x: number, y: number): Point => [(x - centre) * scale, (frame.top - y) * scale];
  const toCanvas = (x: number, y: number): Point => [x / scale + centre, frame.top - y / scale];
  const walls = wall.outlines.map((outline) => outline.map(([x, y]) => fromCanvas(x, y)));
  const problems: HouseProblem[] = [];
  const windows: WindowFit[] = [];
  let door: DoorFit | undefined;
  if (parts.door) {
    const shape = silhouette(parts.door);
    if (!shape) {
      const [en, ja] = feedback.doorTooSmall;
      problems.push({ code: "doorTooSmall", en, ja });
    } else {
      door = fitDoor(shape.outlines[0].map(([x, y]) => fromCanvas(x, y)), walls, opts, problems);
    }
  }
  if (parts.windows) {
    for (const contour of silhouette(parts.windows, { preservePieces: true })?.outlines ?? []) {
      const window = assignOpening(contour.map(([x, y]) => fromCanvas(x, y)), walls);
      if (window && (!door || !overlaps(window, door)) && !windows.some((placed) => overlaps(window, placed))) windows.push(window);
    }
  }
  return { walls, fromCanvas, toCanvas, check: { ok: !problems.length, problems, door, windows } };
}

export function checkHouse(parts: HouseParts, opts?: HouseCheckOptions): HouseCheck {
  const [en, ja] = feedback.noWalls;
  return houseProfile(parts, opts)?.check ?? { ok: false, problems: [{ code: "noWalls", en, ja }], windows: [] };
}
