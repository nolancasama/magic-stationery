import { describe, expect, it } from "vitest";
import { FESTIVAL_ZONE, LAKE_ZONE } from "../layout.ts";
import { BENCHES, goldfishCapsule, goldfishFront, goldfishKeeper, LANE, LANTERN_ROWS, launchCapsule, launchFront, launchKeeper,
  LAUNCH_STATION, STALLS, stallCapsule, stallFront, stallKeeper } from "./festivalPlan.ts";

const segDist = (x: number, z: number, c: { ax: number; az: number; bx: number; bz: number }) => {
  const dx = c.bx - c.ax, dz = c.bz - c.az, t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t);
};
const PLAYER = 0.28;

describe("east festival grounds (2026-12-16)", () => {
  const capsules = [...STALLS.map((_, i) => stallCapsule(i)), goldfishCapsule(), launchCapsule()];
  const standing = [...STALLS.map((_, i) => stallFront(i)), ...STALLS.map((_, i) => stallKeeper(i)), goldfishFront(), goldfishKeeper(), launchFront(), launchKeeper()];

  it("keeps every place to stand clear of every counter", () => {
    for (const p of standing) for (const c of capsules) expect(segDist(p.x, p.z, c)).toBeGreaterThan(c.r + PLAYER - 0.02);
  });

  it("puts the stalls on the lane's east side and the launch station between the lake and the lane, inside the grounds", () => {
    for (const s of STALLS) expect(s.x).toBeGreaterThan(LANE.x + LANE.width / 2);
    expect(LAUNCH_STATION.x).toBeGreaterThan(LAKE_ZONE.maxX - 0.2);
    expect(LAUNCH_STATION.x + 1).toBeLessThan(LANTERN_ROWS[0][0].x);
    for (const s of [...STALLS, LAUNCH_STATION]) {
      expect(s.z).toBeGreaterThan(FESTIVAL_ZONE.minZ);
      expect(s.z).toBeLessThan(FESTIVAL_ZONE.maxZ);
    }
  });

  it("keeps the stall-side lantern poles out of every counter's front (standing spot to counter)", () => {
    const fronts = [...STALLS.map((_, i) => stallFront(i)), goldfishFront()];
    for (const p of LANTERN_ROWS[1]) for (const f of fronts) expect(Math.abs(p.z - f.z)).toBeGreaterThan(0.9);
  });

  it("faces the launch control and the benches towards the lake (west / north)", () => {
    const f = launchFront();
    expect(f.look.x).toBeLessThan(f.x);
    for (const b of BENCHES) expect(b.look.z <= b.z || b.look.x < b.x).toBe(true);
  });
});
