import { CANVAS_LINE, type ArtStroke } from "../../draw/art.ts";
import { YUKATA_TEMPLATE, type YukataDesign } from "./api.ts";

type Point = [number, number];
type Box = { x: number; y: number; w: number; h: number };
const { body, sleeves, obi } = YUKATA_TEMPLATE;
const shoulder = sleeves[0].y;
const sleeveEnd = shoulder + sleeves[0].h;
const obiEnd = obi.y + obi.h;
const hem = body.y + body.h;
const across = sleeves[1].x + sleeves[1].w - sleeves[0].x;

// Disjoint interiors form one paint mask. The small gap at the obi edges keeps saved points off the band.
export const PAINT_REGIONS: readonly Box[] = [
  { ...body, h: shoulder - body.y },
  { x: sleeves[0].x, y: shoulder, w: across, h: obi.y - shoulder - 0.01 },
  { ...sleeves[0], y: obi.y - 0.01, w: sleeves[0].w - 0.01, h: sleeveEnd - obi.y + 0.01 },
  { ...sleeves[1], x: sleeves[1].x + 0.01, y: obi.y - 0.01, w: sleeves[1].w - 0.01, h: sleeveEnd - obi.y + 0.01 },
  { ...body, y: obiEnd + 0.01, h: hem - obiEnd - 0.01 }
];

export function isPaintPoint(x: number, y: number, boxes = PAINT_REGIONS): boolean {
  return boxes.some((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
}

// Clip by intersecting the segment parameter range with the x and y ranges of a rectangle.
function segmentInBox(a: Point, b: Point, box: Box): Point | null {
  let enter = 0, exit = 1;
  for (const [start, end, min, max] of [
    [a[0], b[0], box.x, box.x + box.w],
    [a[1], b[1], box.y, box.y + box.h]
  ]) {
    const delta = end - start;
    if (!delta) {
      if (start < min || start > max) return null;
      continue;
    }
    const lo = (min - start) / delta, hi = (max - start) / delta;
    enter = Math.max(enter, Math.min(lo, hi));
    exit = Math.min(exit, Math.max(lo, hi));
    if (enter > exit) return null;
  }
  return [enter, exit];
}

function pointAt(a: Point, b: Point, t: number): Point {
  if (t === 0) return a;
  if (t === 1) return b;
  // Avoid interpolated edge points drifting beyond the rectangle by floating-point noise.
  const interpolate = (from: number, to: number) => Number((from + (to - from) * t).toFixed(8));
  return [interpolate(a[0], b[0]), interpolate(a[1], b[1])];
}

export function clipStroke(stroke: ArtStroke, boxes = PAINT_REGIONS): ArtStroke[] {
  const { p } = stroke;
  if (p.length < 4) return isPaintPoint(p[0], p[1], boxes) ? [{ ...stroke, p: p.slice() }] : [];
  const parts: ArtStroke[] = [];
  let current: number[] | undefined;
  for (let i = 2; i + 1 < p.length; i += 2) {
    const a: Point = [p[i - 2], p[i - 1]], b: Point = [p[i], p[i + 1]];
    const ranges = boxes.map((box) => segmentInBox(a, b, box))
      .filter((range): range is Point => range !== null).sort(([a], [b]) => a - b);
    const joined: Point[] = [];
    for (const range of ranges) {
      const previous = joined.at(-1);
      if (previous && range[0] <= previous[1]) previous[1] = Math.max(previous[1], range[1]);
      else joined.push(range);
    }
    for (const [start, end] of joined) {
      if (!current || start > 0) {
        current = pointAt(a, b, start).slice();
        parts.push({ ...stroke, p: current });
      }
      if (end > start) current.push(...pointAt(a, b, end));
      if (end < 1) current = undefined;
    }
    if (!joined.length) current = undefined;
  }
  return parts;
}

function arc(x: number, y: number, r: number, from: number, to: number, steps: number): number[] {
  const p: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const angle = from + (to - from) * i / steps;
    p.push(x + r * Math.cos(angle), y + r * Math.sin(angle));
  }
  if (to - from === 2 * Math.PI) p.splice(-2, 2, p[0], p[1]);
  return p;
}

const star: number[] = [];
for (let i = 0; i < 10; i++) {
  const a = i * Math.PI / 5 - Math.PI / 2;
  const r = i % 2 ? 6 : 16;
  star.push(r * Math.cos(a), r * Math.sin(a));
}
star.push(star[0], star[1]);

const motifs = {
  dots: [[-10, -8], [9, -4], [-2, 10]],
  star: [star],
  flower: Array.from({ length: 5 }, (_, i) => {
    const a = i * Math.PI * 2 / 5 - Math.PI / 2;
    return arc(9 * Math.cos(a), 9 * Math.sin(a), 5.5, 0, 2 * Math.PI, 10);
  }),
  wave: [7, 12, 17].map((r) => arc(0, 7, r, Math.PI, 2 * Math.PI, 12)),
  stripe: [[-13, 5, -1, -9], [-10, 11, 10, -11], [1, 9, 13, -5]],
  heart: [[0, 13, -13, 1, -15, -6, -11, -12, -5, -12, 0, -7, 5, -12, 11, -12, 15, -6, 13, 1, 0, 13]]
};

export type YukataMotif = keyof typeof motifs;

export function stampStrokes(motif: YukataMotif, x: number, y: number, c: string, rotation: number, boxes = PAINT_REGIONS): ArtStroke[] {
  if (!isPaintPoint(x, y, boxes)) return [];
  const cos = Math.cos(rotation), sin = Math.sin(rotation);
  return motifs[motif].flatMap((shape) => {
    const p: number[] = [];
    for (let i = 0; i < shape.length; i += 2) {
      const dx = shape[i], dy = shape[i + 1];
      p.push(x + cos * dx - sin * dy, y + sin * dx + cos * dy);
    }
    return clipStroke({ c, p, w: motif === "dots" ? 8 : 3.5 }, boxes);
  });
}

export class YukataDraft {
  base: string;
  obi: string;
  readonly lw: number;
  private groups: ArtStroke[][] = [];

  constructor(initial?: YukataDesign | null) {
    this.base = initial?.base ?? "#3f5fa8";
    this.obi = initial?.obi ?? "#e0a33a";
    this.lw = initial?.art.lw ?? CANVAS_LINE;
    if (initial) this.add(initial.art.strokes.flatMap((stroke) => clipStroke(stroke)));
  }

  get groupCount(): number { return this.groups.length; }
  *strokes(): IterableIterator<ArtStroke> {
    for (const group of this.groups) yield* group;
  }
  add(strokes: ArtStroke[]) { if (strokes.length) this.groups.push(strokes); }
  undo() { this.groups.pop(); }
  clear() { this.groups.length = 0; }

  design(): YukataDesign {
    const { w, h } = YUKATA_TEMPLATE;
    return { v: 1, base: this.base, obi: this.obi, art: { w, h, lw: this.lw, strokes: [...this.strokes()] } };
  }
}
