import { describe, expect, it } from "vitest";
import { busFootprint, rectIntersectsCircle } from "../../../game/town/busBody.ts";
import { BUS_WIDTH, DOOR_FROM_CENTRE } from "../../../game/town/busCycle.ts";
import type { XZ } from "../../spring/api.ts";
import { canUnloadSpringBus, springBusExitPath, springServiceBus } from "./busExit.ts";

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
});
