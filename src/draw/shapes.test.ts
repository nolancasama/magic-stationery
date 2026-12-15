import { describe, expect, it } from "vitest";
import { shapeStrokes } from "./shapes.ts";

const options = { filled: false, width: 5, color: "#123456" };
describe("shape strokes", () => {
  it("constrains squares and circles and bounds their points", () => {
    for (const kind of ["square", "circle"] as const) {
      const points = shapeStrokes(kind, [10, 20], [110, 70], options)[0].points;
      const xs = points.map(p => p[0]), ys = points.map(p => p[1]);
      expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(Math.max(...ys) - Math.min(...ys));
      expect(points.length).toBeLessThanOrEqual(41);
    }
    expect(shapeStrokes("line", [1, 1], [3, 3], options)).toEqual([]);
  });
  it("puts the triangle apex above its base", () => {
    expect(shapeStrokes("triangle", [100, 100], [0, 0], options)[0].points).toEqual([[50, 0], [100, 100], [0, 100], [50, 0]]);
  });
  it("rounds rectangle corners and fills the interior with ordered strokes", () => {
    const outline = shapeStrokes("roundedRectangle", [100, 50], [0, 0], options)[0].points;
    expect(outline).toHaveLength(29);
    expect(outline[0]).toEqual(outline[outline.length - 1]);
    expect(outline[0][0]).toBeCloseTo(91);
    expect(outline[0][1]).toBeCloseTo(0);
    for (const [x, y] of outline) {
      expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(100);
      expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(50);
    }
    const filled = shapeStrokes("roundedRectangle", [0, 0], [100, 50], { ...options, filled: true });
    expect(filled[0].points).toEqual(outline);
    expect(filled.length).toBeGreaterThan(2);
    expect(filled.slice(1).every(s => s.points.length === 2 && s.color === options.color && s.width === options.width)).toBe(true);
  });
  it("covers the interior with inset scanlines", () => {
    const strokes = shapeStrokes("rectangle", [0, 0], [100, 100], { ...options, filled: true });
    expect(strokes.length).toBeGreaterThan(20);
    for (const s of strokes.slice(1)) for (const [x, y] of s.points) {
      expect(x).toBeGreaterThanOrEqual(2.5); expect(x).toBeLessThanOrEqual(97.5);
      expect(y).toBeGreaterThanOrEqual(2.5); expect(y).toBeLessThanOrEqual(97.5);
    }
  });
});
