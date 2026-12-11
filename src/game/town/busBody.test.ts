import { describe, expect, it } from "vitest";
import { BUS_WIDTH, busRootX, newBusCycle } from "./busCycle.ts";
import { BUS_BODY_MARGIN, busFootprint, doorPassage, rectIntersectsCircle, sweptBusIntersectsCircle } from "./busBody.ts";

const fit = { width: 5.6, depth: 0.95, door: { x: -1.5, w: 0.9, h: 1.6, bottom: 0.3 } };

describe("bus body floor geometry", () => {
  it("follows the fitted door offset and fixed south face without allocating when given an output", () => {
    const out = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
    expect(busFootprint(fit, 6.7, 4, out)).toBe(out);
    expect(out.minX).toBeCloseTo(busRootX(6.7, fit.door.x) - fit.width / 2 - BUS_BODY_MARGIN);
    expect(out.maxX - out.minX).toBeCloseTo(fit.width + 2 * BUS_BODY_MARGIN);
    expect(out.minZ).toBeCloseTo(4 + BUS_WIDTH / 2 - fit.depth - BUS_BODY_MARGIN);
    expect(out.maxZ).toBeCloseTo(4 + BUS_WIDTH / 2 + BUS_BODY_MARGIN);
    expect(rectIntersectsCircle(out, 6.7, 4.5, 0.28)).toBe(true);
    expect(rectIntersectsCircle(out, 6.7, 6, 0.28)).toBe(false);
  });

  it("detects a person exactly in a 0.1 s frame's path and ignores a person beside the lane", () => {
    const body = { minX: 0, maxX: 5.6, minZ: 0, maxZ: 1 };
    const step = -7 * 0.1;
    // The person is outside the present body but inside its next frame sweep.
    expect(rectIntersectsCircle(body, -0.5, 0.5, 0.1)).toBe(false);
    expect(sweptBusIntersectsCircle(body, step, 0, -0.5, 0.5, 0.1)).toBe(true);
    expect(sweptBusIntersectsCircle(body, step, 1.5 + 7 * 7 / (2 * 2.2), -0.5, 1.5, 0.28)).toBe(false);
  });

  it("extends only in the travel direction and includes rounded circle contact at corners", () => {
    const body = { minX: 0, maxX: 5, minZ: 0, maxZ: 1 };
    expect(sweptBusIntersectsCircle(body, -0.1, 1.5, -1.5, 0.5, 0.1)).toBe(true);
    expect(sweptBusIntersectsCircle(body, -0.1, 1.5, 6, 0.5, 0.1)).toBe(false);
    expect(sweptBusIntersectsCircle(body, 0.1, 1.5, 6.5, 0.5, 0.1)).toBe(true);
    expect(rectIntersectsCircle(body, -0.3, -0.4, 0.5)).toBe(true);
    expect(rectIntersectsCircle(body, -0.4, -0.4, 0.5)).toBe(false);
  });

  it("permits only a stopped, fully open doorway and a person entirely inside its x-span", () => {
    const cycle = newBusCycle();
    Object.assign(cycle, { phase: "exchange", door: 1, speed: 0 });
    expect(doorPassage(cycle, 4, 0.9, 4, 0.28)).toBe(true);
    expect(doorPassage(cycle, 4, 0.9, 4.2, 0.28)).toBe(false);
    cycle.door = 0.99;
    expect(doorPassage(cycle, 4, 0.9, 4, 0.28)).toBe(false);
    cycle.door = 1;
    cycle.speed = 0.01;
    expect(doorPassage(cycle, 4, 0.9, 4, 0.28)).toBe(false);
    cycle.speed = 0;
    cycle.phase = "doorOpening";
    expect(doorPassage(cycle, 4, 0.9, 4, 0.28)).toBe(false);
  });
});
