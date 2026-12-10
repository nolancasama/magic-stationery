import { describe, expect, it } from "vitest";
import { artFromDrawing } from "../../draw/art.ts";
import { PARK } from "../layout.ts";
import { avenuePlacements, isRiceBall } from "./hanamiGeometry.ts";

describe("hanami geometry", () => {
  it("places a deterministic, varied avenue beside the park path", () => {
    const trees = avenuePlacements();
    expect(trees).toEqual(avenuePlacements());
    expect(trees).not.toEqual(avenuePlacements(128));
    expect(trees).toHaveLength(8);
    for (const tree of trees) {
      expect(tree.x).toBeGreaterThan(PARK.minX);
      expect(tree.x).toBeLessThan(PARK.maxX);
      expect(tree.z).toBeGreaterThan(PARK.minZ);
      expect(tree.z).toBeLessThan(PARK.maxZ);
      expect(Math.abs(tree.x - 5.6)).toBeGreaterThan(0.565);
      expect(Math.abs(tree.x - 5.6)).toBeLessThan(1.1);
      expect(Math.abs(tree.lean)).toBeLessThanOrEqual(0.06);
      const row = Math.floor(trees.indexOf(tree) / 2);
      expect(Math.abs(tree.z - (-15.1 + row * 2.15))).toBeLessThanOrEqual(0.1);
      expect(tree.scale).toBeGreaterThanOrEqual(0.85);
      expect(tree.scale).toBeLessThanOrEqual(1.15);
    }
  });

  it("accepts closed triangles and rounds but rejects open lines and tiny shapes", () => {
    const art = (points: [number, number][]) => artFromDrawing({ strokes: [{ color: "#000000", points }] });
    expect(isRiceBall(art([[30, 180], [120, 40], [210, 180], [30, 180]]))).toBe(true);
    expect(isRiceBall(art([[30, 100], [60, 40], [150, 40], [200, 100], [150, 170], [60, 170], [30, 100]]))).toBe(true);
    expect(isRiceBall(art([[30, 180], [120, 40], [210, 180]]))).toBe(false);
    expect(isRiceBall(art([[10, 10], [15, 10], [15, 15], [10, 10]]))).toBe(false);
    expect(isRiceBall(art([[30, 30], [180, 30], [180, 180], [30, 180], [30, 30]]))).toBe(false);
    expect(isRiceBall(art([[30, 30], [180, 180], [30, 180], [180, 30], [30, 30]]))).toBe(false);
    expect(isRiceBall(art([[30, 30], [35, 30], [35, 210], [30, 210], [30, 30]]))).toBe(false);
  });
});
