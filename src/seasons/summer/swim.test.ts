import { describe, expect, it } from "vitest";
import type { NavMap } from "../../world/nav.ts";
import { shoreExit, swimmingAt, swimSpeedScale, useSwimNav } from "./swim.ts";

describe("player swimming", () => {
  it("slows smoothly and restores walking speed on land", () => {
    expect(swimSpeedScale(0)).toBe(1);
    expect(swimSpeedScale(0.3)).toBeCloseTo(0.8);
    expect(swimSpeedScale(0.6)).toBeCloseTo(0.6);
    expect(swimSpeedScale(2)).toBeCloseTo(0.6);
  });
  it("uses separate entry and exit depths", () => {
    expect(swimmingAt(false, 0.42)).toBe(false);
    expect(swimmingAt(false, 0.43)).toBe(true);
    expect(swimmingAt(true, 0.3)).toBe(true);
    expect(swimmingAt(true, 0.29)).toBe(false);
  });
  it("finds a dry, unblocked shore", () => {
    const depth = (x: number, z: number) => Math.hypot(x, z) < 2 ? 0.6 : 0;
    const blocked = (x: number) => x < 0;
    const point = shoreExit(0, 0, depth, blocked)!;
    expect(depth(...point)).toBe(0);
    expect(blocked(point[0])).toBe(false);
    expect(Math.hypot(...point)).toBeLessThan(2.3);
  });
  it("selects the swim map only while enabled and available", () => {
    const nav = {} as NavMap;
    expect(useSwimNav(true, nav)).toBe(true);
    expect(useSwimNav(false, nav)).toBe(false);
    expect(useSwimNav(true, null)).toBe(false);
  });
});
