import { describe, expect, it } from "vitest";
import { busFootprint, rectIntersectsCircle } from "../../../game/town/busBody.ts";
import { BUS_WIDTH, DOOR_FROM_CENTRE } from "../../../game/town/busCycle.ts";
import type { XZ } from "../../spring/api.ts";
import { canUnloadSpringBus, inBusDoorway, springBusExitPath, springServiceBus } from "./busExit.ts";

describe("spring bus exit", () => {
  const service = springServiceBus();
  if (!service) throw new Error("The temporary service bus must have a valid fit");
  const { fit } = service;

  it("requires a clear, usable door, including on saved buses", () => {
    expect(canUnloadSpringBus(fit)).toBe(true);
    expect(canUnloadSpringBus({ ...fit, door: { ...fit.door, w: 0 } })).toBe(false);
    expect(canUnloadSpringBus({ ...fit, depth: 0.4 })).toBe(false);
    expect(canUnloadSpringBus({ ...fit, wheels: { ...fit.wheels, x: [fit.door.x, fit.wheels.x[1]], r: 0.3 } })).toBe(false);
  });

  it.each([0, Math.PI / 3, -Math.PI / 2])("leaves the bus only through its doorway at heading %f", (heading) => {
    const door = { x: -5.45, z: 7, y: fit.door.bottom };
    const radius = 0.26;
    const footprint = busFootprint(fit, fit.door.x - DOOR_FROM_CENTRE, 0);
    const local = ({ x, z }: XZ) => ({
      x: fit.door.x + (x - door.x) * Math.cos(heading) - (z - door.z) * Math.sin(heading),
      z: BUS_WIDTH / 2 + (x - door.x) * Math.sin(heading) + (z - door.z) * Math.cos(heading)
    });
    const first = springBusExitPath(door, heading, fit.door.w, radius, 0);
    const second = springBusExitPath(door, heading, fit.door.w, radius, 1);
    const inside = local(first.inside), clear = local(first.clear);
    expect(rectIntersectsCircle(footprint, inside.x, inside.z, radius)).toBe(true);
    expect(first.heightAt(door.x, door.z)).toBeCloseTo(door.y);
    expect(first.heightAt(first.clear.x, first.clear.z)).toBe(0);
    for (let i = 0; i <= 20; i++) {
      const z = inside.z + (clear.z - inside.z) * i / 20;
      if (rectIntersectsCircle(footprint, inside.x, z, radius)) {
        expect(Math.abs(inside.x - fit.door.x) + radius).toBeLessThan(fit.door.w / 2);
        expect(z).toBeGreaterThan(footprint.minZ + radius);
      }
    }
    for (const path of [first, second]) {
      const waiting = local(path.waiting);
      expect(waiting.z).toBeCloseTo(clear.z);
      for (let i = 0; i <= 20; i++) {
        const x = clear.x + (waiting.x - clear.x) * i / 20;
        expect(rectIntersectsCircle(footprint, x, waiting.z, radius)).toBe(false);
      }
      expect(Math.abs(waiting.x - fit.door.x)).toBeGreaterThan(2 * radius);
    }
    expect(local(first.waiting).x).toBeLessThan(local(second.waiting).x);
  });

  describe("the child at the bus stop (2026-12-15 §4)", () => {
    const door = { x: 0, z: 0, y: fit.door.bottom }, heading = 0, radius = 0.26, child = 0.26;
    const walker = (path: ReturnType<typeof springBusExitPath>) => [path.inside, path.clear, path.waiting];
    const segmentDistance = (p: XZ, a: XZ, b: XZ) => {
      const dx = b.x - a.x, dz = b.z - a.z, dd = dx * dx + dz * dz;
      const t = dd ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / dd)) : 0;
      return Math.hypot(p.x - a.x - dx * t, p.z - a.z - dz * t);
    };

    it("only the doorway strip counts as in the way; beside or behind it the child stays put", () => {
      expect(inBusDoorway(door, heading, fit.door.w, radius, { x: 0, z: 0.8 }, child)).toBe(true);
      expect(inBusDoorway(door, heading, fit.door.w, radius, { x: 0.3, z: 0.4 }, child)).toBe(true);
      // Beside the door along the pavement, and a few steps out: free to stand and watch.
      expect(inBusDoorway(door, heading, fit.door.w, radius, { x: 1.6, z: 0.9 }, child)).toBe(false);
      expect(inBusDoorway(door, heading, fit.door.w, radius, { x: 0, z: 2.2 }, child)).toBe(false);
      expect(inBusDoorway(door, heading, fit.door.w, radius, { x: 0, z: -1 }, child)).toBe(false);
    });

    it.each([[1.4, 0.95], [-1.4, 0.95], [1.25, 1.1], [-2.2, 1.0]])("residents go round a child standing at (%f, %f)", (x, z) => {
      const at = { x, z };
      expect(inBusDoorway(door, heading, fit.door.w, radius, at, child)).toBe(false);
      for (const index of [0, 1]) {
        const points = walker(springBusExitPath(door, heading, fit.door.w, radius, index, at, child));
        for (let i = 1; i < points.length; i++) {
          expect(segmentDistance(at, points[i - 1], points[i])).toBeGreaterThan(radius + child);
        }
      }
    });
  });
});
