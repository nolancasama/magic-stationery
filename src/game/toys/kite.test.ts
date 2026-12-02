import { describe, expect, it } from "vitest";
import { KITE } from "../../world/areas/townLayout.ts";
import { KITE_RINGS, kiteWind, startKite, stepKite, type KiteFlight } from "./kite.ts";

function fly(state: KiteFlight, seconds: number, steer: -1 | 0 | 1) {
  for (let frame = 0; frame < Math.round(seconds * 60); frame++) state = stepKite(state, steer);
  return state;
}

describe("kite flight", () => {
  it("steers both ways and stays inside the plane even under a gust", () => {
    const start = startKite();
    const left = fly(start, 8, -1);
    expect(left.x).toBeLessThan(start.x);
    expect(left.x).toBeGreaterThanOrEqual(KITE.plane.minX);
    expect(left.y).toBeGreaterThan(start.y);
    const right = fly(left, 10, 1);
    expect(right.x).toBeGreaterThan(start.x);
    expect(right.x).toBeLessThanOrEqual(KITE.plane.maxX);
    expect(right.y).toBeLessThanOrEqual(KITE.plane.maxY);
    expect(fly(right, 1, -1).x).toBeLessThan(right.x);
  });

  it("warns before gusts, alternates their direction and permits steering against them", () => {
    expect(kiteWind(0)).toBeNull();
    expect(kiteWind(4)).toMatchObject({ phase: "warning", direction: 1 });
    expect(kiteWind(5)).toMatchObject({ phase: "gust", direction: 1 });
    expect(kiteWind(8)).toBeNull();
    expect(kiteWind(12.4)).toMatchObject({ phase: "gust", direction: -1 });
    const inWind = { ...startKite(), elapsed: 5 };
    expect(fly(inWind, 0.5, 0).x).toBeGreaterThan(inWind.x);
    expect(fly(inWind, 0.5, -1).x).toBeLessThan(inWind.x);
  });

  it("waits at the current ring and registers the targets in order", () => {
    const missedFirst = fly(startKite(), 8, 1);
    expect(missedFirst.target).toBe(0);
    expect(missedFirst.y).toBe(KITE_RINGS[0].y);
    let state = missedFirst;
    const hits: number[] = [];
    for (let frame = 0; frame < 60 * 40 && state.phase === "flying"; frame++) {
      const dx = KITE_RINGS[state.target].x - state.x;
      const next = stepKite(state, dx < -0.18 ? -1 : dx > 0.18 ? 1 : 0);
      if (next.target !== state.target) hits.push(next.target);
      state = next;
    }
    expect(hits).toEqual([1, 2, 3]);
    expect(state.phase).toBe("won");
    expect(stepKite(state, 1)).toBe(state);
  });

  it("ends a missed run after a minute and can start over", () => {
    const missed = fly(startKite(), 60, 1);
    expect(missed.phase).toBe("miss");
    expect(missed.target).toBe(0);
    expect(missed.elapsed).toBeCloseTo(60);
    expect(startKite()).toMatchObject({ phase: "flying", target: 0, elapsed: 0 });
  });
});
