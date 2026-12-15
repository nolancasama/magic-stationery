import { describe, expect, it } from "vitest";
import { RIVER_SOURCE_Z } from "../layout.ts";
import { defaultRiverParams, RiverShape } from "./river.ts";
import { riverBends, riverFillKeys, riverFrontCurve } from "./water.ts";

describe("river fill beats (2026-12-15 second pass)", () => {
  // The default river's real numbers (head on the valley floor, rush camera 9 m above the two, east exit).
  const start = 21.8, rushAt = 48.5, at = 57.5, end = 98.9;
  const keys = riverFillKeys(start, rushAt, at, end);
  const front = riverFrontCurve(keys);
  const when = (s: number) => { let t = 0; while (front(t) < s && t < 20) t += 0.01; return t; };

  it("reaches the low camera, then the two on the bank, then the exit, in order and never running back", () => {
    let last = -Infinity;
    for (let t = 0; t <= keys[keys.length - 1][0]; t += 0.02) { expect(front(t)).toBeGreaterThanOrEqual(last - 1e-9); last = front(t); }
    expect(when(rushAt)).toBeLessThan(when(at));
    expect(front(keys[keys.length - 1][0])).toBeCloseTo(end);
  });

  it("is brisker than the 12-14 fill: no slow crawl past the two and a shorter whole", () => {
    // 12-14: 8.6 s, and 3.75 m/s from 7 m before the two to 5 m past them.
    expect(keys[keys.length - 1][0]).toBeLessThan(8);
    expect(12 / (when(at + 5) - when(at - 7))).toBeGreaterThan(5.5);
    // The cut at the camera finds the front about a second short of the two (time for the cut to read).
    expect(when(at - 1) - when(rushAt)).toBeGreaterThan(0.7);
    expect(when(at - 1) - when(rushAt)).toBeLessThan(1.8);
  });
});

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
