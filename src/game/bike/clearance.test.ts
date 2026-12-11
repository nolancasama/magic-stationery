import { describe, expect, it } from "vitest";
import { asideSpot, distToPath, samplePath, type P2 } from "./clearance.ts";

const lane = samplePath((d) => ({ x: d, z: 6.9 }), 0, 10);
const anywhere = () => true;

describe("asideSpot", () => {
  it("steps off the way on the person's own side, clear of it", () => {
    const south = asideSpot({ x: 4, z: 7.1 }, lane, anywhere, []);
    expect(south!.z).toBeGreaterThan(6.9);
    expect(distToPath(south!, lane)).toBeGreaterThanOrEqual(1.0);
    const north = asideSpot({ x: 4, z: 6.7 }, lane, anywhere, []);
    expect(north!.z).toBeLessThan(6.9);
  });

  it("goes to the side asked for first, and past walls and other people", () => {
    const wall = (p: P2) => !(p.z < 6 && p.z > 5.5);
    const others = [{ x: 4, z: 5.3 }];
    const spot = asideSpot({ x: 4, z: 7.2 }, lane, wall, others, { side: -1 })!;
    expect(spot.z).toBeLessThan(6.9);
    expect(wall(spot)).toBe(true);
    expect(Math.hypot(spot.x - 4, spot.z - 5.3)).toBeGreaterThanOrEqual(0.75);
  });

  it("respects a keep-out strip and returns null when nothing fits", () => {
    const strip = (p: P2) => p.z > 5.95 && p.z < 10;
    const spot = asideSpot({ x: 4, z: 9.5 }, lane, anywhere, [], { side: -1, keepOut: strip })!;
    expect(strip(spot)).toBe(false);
    expect(asideSpot({ x: 4, z: 6.9 }, lane, () => false, [])).toBeNull();
  });

  it("follows a bend: the spot is clear of every part of the way", () => {
    const bend = samplePath((d) => d < 5 ? { x: d, z: 0 } : { x: 5, z: d - 5 }, 0, 10);
    const spot = asideSpot({ x: 5, z: 0.1 }, bend, anywhere, [])!;
    expect(distToPath(spot, bend)).toBeGreaterThanOrEqual(1.0);
  });
});
