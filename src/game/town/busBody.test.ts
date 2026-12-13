import { describe, expect, it } from "vitest";
import { BUS_WIDTH, busRootX, newBusCycle } from "./busCycle.ts";
import { BUS_BODY_MARGIN, busFootprint, doorPassage, rectIntersectsCircle, sweptBusIntersectsCircle } from "./busBody.ts";
import { busSilhouette, checkBus } from "./busFit.ts";
import type { Art } from "../../draw/art.ts";

const fit = { width: 5.6, depth: 0.95, door: { x: -1.5, w: 0.9, h: 1.6, bottom: 0.3 } };

describe("bus body floor geometry", () => {
  it("covers the entire irregular drawing, including body behind the rear tyre, at each stop", () => {
    const art: Art = { w: 530, h: 235, lw: 9, strokes: [{ c: "#20659e", p: [
      8, 18, 158, 8, 348, 27, 505, 57, 522, 125, 464, 180, 450, 219, 392, 227,
      247, 201, 174, 219, 104, 227, 8, 224, 8, 18
    ] }] };
    const shape = busSilhouette(art)!;
    const fitted = checkBus(art, shape).fit!;
    // Original-town and Four Seasons parking use different cycle-space coordinates.
    for (const [x, z] of [[6.7, 4], [-12, 6]]) {
      const root = busRootX(x, fitted.door.x);
      const rect = busFootprint(fitted, x, z);
      for (const outline of shape.outlines) for (const [px] of outline) {
        const world = root + px * fitted.scale - fitted.width / 2;
        expect(world).toBeGreaterThanOrEqual(rect.minX);
        expect(world).toBeLessThanOrEqual(rect.maxX);
      }
      const rearBody = root + Math.max(...shape.outlines.flat().map(([px]) => px)) * fitted.scale - fitted.width / 2;
      const rearTyre = root + fitted.wheels.x[1] + fitted.wheels.r;
      expect(rearBody - rearTyre).toBeGreaterThan(0.1);
      expect(rectIntersectsCircle(rect, (rearBody + rearTyre) / 2, z, 0.1)).toBe(true);
      expect(sweptBusIntersectsCircle(rect, 0.5, 0, rearBody + 0.4, z, 0.1)).toBe(true);
    }
  });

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
