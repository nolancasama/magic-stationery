import { describe, expect, it } from "vitest";
import { BUS_RECESS, PAVEMENT, STREET, townNav } from "../../world/areas/townLayout.ts";
import { bendFactor, bikeRoute, parkingHub } from "./townRoute.ts";

describe("Hana's bicycle route", () => {
  const wheelbase = 1.05;
  const curve = bikeRoute(wheelbase);
  const length = curve.getLength();
  const nav = townNav(false);
  const samples = Array.from({ length: 400 }, (_, i) => curve.getPointAt(i / 399));

  it("leaves the spot facing east and comes back into it facing west", () => {
    const out = parkingHub(wheelbase, 1), home = parkingHub(wheelbase, -1);
    expect(Math.hypot(samples[0].x - out.x, samples[0].z - out.z)).toBeLessThan(0.01);
    expect(Math.hypot(samples[399].x - home.x, samples[399].z - home.z)).toBeLessThan(0.01);
    expect(curve.getTangentAt(0).x).toBeGreaterThan(0.9);
    expect(curve.getTangentAt(1).x).toBeLessThan(-0.9);
  });

  it("never touches buildings, poles or furniture (rear hub and front hub)", () => {
    for (let i = 0; i < samples.length; i++) {
      const u = i / (samples.length - 1);
      const p = curve.getPointAt(u), t = curve.getTangentAt(u);
      const front = { x: p.x + t.x * wheelbase, z: p.z + t.z * wheelbase };
      // Leave the parked spot itself out (that is where the bike lives).
      if (Math.hypot(p.x - (samples[0].x + wheelbase / 2), p.z - samples[0].z) < 1.0) continue;
      expect(nav.collides(p.x, p.z, 0.22), `rear at ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`).toBe(false);
      expect(nav.collides(front.x, front.z, 0.22), `front at ${front.x.toFixed(2)}, ${front.z.toFixed(2)}`).toBe(false);
    }
  });

  it("rides the road, never the bus-stop recess or the south pavement", () => {
    for (const p of samples) {
      expect(p.z).toBeLessThan(PAVEMENT.south.minZ - 0.3);
      expect(p.z < BUS_RECESS.minZ || p.x < BUS_RECESS.minX || p.x > BUS_RECESS.maxX).toBe(true);
      if (p.z > STREET.minZ + 0.2) expect(p.z).toBeLessThan(STREET.maxZ);
    }
  });

  it("turns smoothly and slows in bends", () => {
    for (let i = 1; i < 200; i++) {
      const a = curve.getTangentAt((i - 1) / 200), b = curve.getTangentAt(i / 200);
      expect(Math.acos(Math.min(1, a.dot(b)))).toBeLessThan(0.6);
    }
    const straight = samples.findIndex((p) => p.x > 7 && p.z < 7.2);
    expect(bendFactor(curve, (straight / 399) * length, length)).toBeGreaterThan(0.9);
    const uTurn = samples.reduce((best, p, i) => (p.x > samples[best].x ? i : best), 0);
    expect(bendFactor(curve, (uTurn / 399) * length - 0.9, length)).toBeLessThan(0.8);
  });
});
