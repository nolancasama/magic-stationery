import { describe, expect, it } from "vitest";
import type { Art } from "./art.ts";
import { polygonArea, silhouette } from "./silhouette.ts";

const art = (w: number, h: number, ...strokes: number[][]): Art => ({ w, h, lw: 8, strokes: strokes.map((p) => ({ c: "#1e88e5", p })) });
const ring = (cx: number, cy: number, rx: number, ry: number, n = 40) => Array.from({ length: n + 1 }, (_, i) => [cx + rx * Math.cos(i / n * 2 * Math.PI), cy + ry * Math.sin(i / n * 2 * Math.PI)]).flat();

describe("drawing silhouettes", () => {
  it("a closed box is its own box, with the pen line included", () => {
    const s = silhouette(art(400, 200, [10, 10, 390, 10, 390, 190, 10, 190, 10, 10]))!;
    expect(s.closed).toBe(true);
    expect(s.outlines).toHaveLength(1);
    expect(polygonArea(s.outlines[0])).toBeGreaterThan(388 * 188 * 0.96);
    expect(polygonArea(s.outlines[0])).toBeLessThan(388 * 188 * 1.04);
    expect(s.covers(200, 100)).toBe(true);
    expect(s.covers(2, 2)).toBe(false);
  });

  it("keeps the drawn shape: an ellipse is not boxed in, a step in the roof stays a step", () => {
    const e = silhouette(art(400, 200, ring(200, 100, 190, 90)))!;
    expect(polygonArea(e.outlines[0])).toBeLessThan(400 * 200 * 0.83);
    expect(e.covers(25, 20)).toBe(false);
    const step = silhouette(art(400, 200, [10, 100, 150, 100, 150, 10, 390, 10, 390, 190, 10, 190, 10, 100]))!;
    expect(step.closed).toBe(true);
    expect(step.covers(70, 40)).toBe(false);
    expect(step.covers(250, 40)).toBe(true);
  });

  it("a small gap still closes; a loose decoration is its own piece", () => {
    const s = silhouette(art(400, 260, [14, 70, 390, 70, 390, 250, 10, 250, 10, 72], ring(200, 25, 16, 16)))!;
    expect(s.closed).toBe(true);
    expect(s.covers(200, 160)).toBe(true);
    expect(s.outlines).toHaveLength(2);
  });

  it("an open sketch becomes one cut-out round the drawing, not a box", () => {
    const s = silhouette(art(400, 200, [10, 190, 200, 10, 390, 190]))!;
    expect(s.closed).toBe(false);
    expect(s.outlines).toHaveLength(1);
    expect(s.covers(200, 120)).toBe(true);
    expect(s.covers(30, 30)).toBe(false);
  });

  it("nothing drawn has no silhouette; one dot has", () => {
    expect(silhouette(art(100, 100))).toBeNull();
    expect(silhouette(art(10, 10, [5, 5]))?.outlines).toHaveLength(1);
  });
});
