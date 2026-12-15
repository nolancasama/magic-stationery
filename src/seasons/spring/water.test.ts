import { describe, expect, it } from "vitest";
import { RIVER_SOURCE_Z } from "../layout.ts";
import { defaultRiverParams, RiverShape } from "./river.ts";
import { riverBends, riverFrontCurve } from "./water.ts";

describe("river creation front (2026-12-15)", () => {
  const keys: [number, number][] = [[0, 10], [1.6, 33], [3.2, 38], [6.4, 50], [8.6, 110]];
  const front = riverFrontCurve(keys);

  it("passes through every key and never runs back", () => {
    for (const [t, s] of keys) expect(front(t)).toBeCloseTo(s);
    let last = -Infinity;
    for (let t = 0; t <= 8.6; t += 0.01) {
      const s = front(t);
      expect(s).toBeGreaterThanOrEqual(last - 1e-9);
      last = s;
    }
  });

  it("is slow where the two watch and changes speed smoothly", () => {
    const speed = (t: number) => (front(t + 0.01) - front(t)) / 0.01;
    expect(speed(4.8)).toBeLessThan(5);
    expect(speed(0.5)).toBeGreaterThan(speed(4.8) * 2);
    for (let t = 0.02; t < 8.5; t += 0.02) expect(Math.abs(speed(t + 0.02) - speed(t))).toBeLessThan(2.5);
  });
});

describe("river source and bends (2026-12-15)", () => {
  it("bends are bounded and the north-south leg's turn to the east registers", () => {
    const shape = new RiverShape(defaultRiverParams());
    const bends = riverBends(shape);
    expect(bends).toHaveLength(shape.points.length);
    for (const b of bends) expect(Math.abs(b)).toBeLessThanOrEqual(1);
    expect(Math.max(...bends.map(Math.abs))).toBeGreaterThan(0.3);
    // The source is on the valley floor south of the northern hill.
    expect(RIVER_SOURCE_Z).toBeGreaterThan(-51);
  });
});
