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
  it("covers the interior with inset scanlines", () => {
    const strokes = shapeStrokes("rectangle", [0, 0], [100, 100], { ...options, filled: true });
    expect(strokes.length).toBeGreaterThan(20);
    for (const s of strokes.slice(1)) for (const [x, y] of s.points) {
      expect(x).toBeGreaterThanOrEqual(2.5); expect(x).toBeLessThanOrEqual(97.5);
      expect(y).toBeGreaterThanOrEqual(2.5); expect(y).toBeLessThanOrEqual(97.5);
    }
  });
});
