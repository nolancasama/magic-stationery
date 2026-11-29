import { describe, expect, it } from "vitest";
import { STAGE_R, inStage, pickAside, segDist } from "./staging.ts";

describe("stage clearing", () => {
  it("measures distance to a segment", () => {
    expect(segDist({ x: 0, z: 1 }, { x: -1, z: 0 }, { x: 1, z: 0 })).toBeCloseTo(1);
    expect(segDist({ x: 3, z: 0 }, { x: -1, z: 0 }, { x: 1, z: 0 })).toBeCloseTo(2);
  });

  it("treats the walk path and the player's place as the stage", () => {
    const path = [{ x: 4, z: 1.7 }, { x: 0, z: 1.5 }, { x: -1, z: 1.6 }];
    expect(inStage({ x: 2, z: 1.9 }, path)).toBe(true);
    expect(inStage({ x: 2, z: -1.5 }, path)).toBe(false);
    expect(inStage({ x: 0, z: 0 }, [{ x: 0, z: 0.5 }])).toBe(true);
  });

  it("steps aside to a free place off the stage, away from it", () => {
    const path = [{ x: 3, z: 0 }, { x: -3, z: 0 }];
    const p = pickAside({ x: 0, z: 0.3 }, path, () => true)!;
    expect(p).not.toBeNull();
    expect(inStage(p, path)).toBe(false);
    expect(p.z).toBeGreaterThan(0);
    expect(Math.hypot(p.x, p.z - 0.3)).toBeLessThanOrEqual(STAGE_R + 1.5);
  });

  it("respects walls (the free check) and gives up when there is no room", () => {
    const path = [{ x: 3, z: 0 }, { x: -3, z: 0 }];
    // A wall just north: the only free side is south.
    const p = pickAside({ x: 0, z: 0.3 }, path, (q) => q.z < 0.5)!;
    expect(p.z).toBeLessThan(-STAGE_R);
    expect(pickAside({ x: 0, z: 0.3 }, path, () => false)).toBeNull();
  });
});
