import type { DrawnStroke } from "./drawing.ts";
import type { Point } from "../recognition/strokes.ts";

export type ShapeKind = "line" | "rectangle" | "roundedRectangle" | "square" | "triangle" | "circle";

/** Generate ordinary strokes, including inset scanlines for a solid shape. */
export function shapeStrokes(kind: ShapeKind, a: Point, b: Point, options: { filled: boolean; width: number; color: string }): DrawnStroke[] {
  if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 6) return [];
  let [x1, y1] = a, [x2, y2] = b;
  if (kind === "square" || kind === "circle") {
    const side = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1));
    x2 = x1 + (x2 < x1 ? -side : side);
    y2 = y1 + (y2 < y1 ? -side : side);
  }
  const left = Math.min(x1, x2), right = Math.max(x1, x2), top = Math.min(y1, y2), bottom = Math.max(y1, y2);
  let points: Point[];
  if (kind === "line") points = [a, b];
  else if (kind === "triangle") points = [[(left + right) / 2, top], [right, bottom], [left, bottom], [(left + right) / 2, top]];
  else if (kind === "roundedRectangle") {
    const radius = Math.min(right - left, bottom - top) * 0.18;
    points = [];
    for (const [cx, cy, start] of [
      [right - radius, top + radius, -Math.PI / 2], [right - radius, bottom - radius, 0],
      [left + radius, bottom - radius, Math.PI / 2], [left + radius, top + radius, Math.PI]
    ]) {
      for (let i = 0; i <= 6; i++) {
        const angle = start + i * Math.PI / 12;
        points.push([cx + radius * Math.cos(angle), cy + radius * Math.sin(angle)]);
      }
    }
    points.push(points[0]);
  }
  else if (kind === "circle") points = Array.from({ length: 41 }, (_, i) => {
    const t = i * Math.PI * 2 / 40;
    return [(left + right) / 2 + (right - left) / 2 * Math.cos(t), (top + bottom) / 2 + (bottom - top) / 2 * Math.sin(t)] as Point;
  });
  else points = [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]];
  const stroke = (p: Point[]): DrawnStroke => ({ points: p, color: options.color, width: options.width });
  const result = [stroke(points)];
  if (!options.filled || kind === "line") return result;
  const inset = options.width / 2;
  const interval = (y: number) => {
    const intersections: number[] = [];
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1], [bx, by] = points[i];
      if ((ay <= y && by > y) || (by <= y && ay > y)) intersections.push(ax + (bx - ax) * (y - ay) / (by - ay));
    }
    intersections.sort((a, b) => a - b);
    return intersections.length >= 2 ? intersections : null;
  };
  for (let y = top + inset; y < bottom - inset; y += Math.max(1, options.width * 0.8)) {
    const rows = [interval(y - inset + 0.001), interval(y), interval(y + inset - 0.001)];
    if (rows.some(row => !row)) continue;
    const leftEdge = Math.max(...rows.map(row => row![0])) + inset;
    const rightEdge = Math.min(...rows.map(row => row![1])) - inset;
    if (rightEdge >= leftEdge) result.push(stroke([[leftEdge, y], [rightEdge, y]]));
  }
  return result;
}
