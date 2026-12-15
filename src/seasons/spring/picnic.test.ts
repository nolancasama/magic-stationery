import { describe, expect, it } from "vitest";
import { unfoldScale } from "./picnic.ts";
import { SETUP_MARKS, SETUP_SECONDS } from "../stories/spring/picnicSetup.ts";
import { PICNIC_BLANKET, PICNIC_SLOTS } from "./picnic.ts";

describe("picnic setup (2026-12-15 §2)", () => {
  it("opens the blanket in two folds from a small bundle to full size", () => {
    expect(unfoldScale(0)).toEqual({ x: 0.125, z: 0.125 });
    expect(unfoldScale(0.15)).toEqual({ x: 0.5, z: 0.5 });
    // First fold: only x opens.
    expect(unfoldScale(0.55)).toEqual({ x: 1, z: 0.5 });
    expect(unfoldScale(1)).toEqual({ x: 1, z: 1 });
    let last = unfoldScale(0);
    for (let t = 0.01; t <= 1; t += 0.01) {
      const s = unfoldScale(t);
      expect(s.x).toBeGreaterThanOrEqual(last.x - 1e-9);
      expect(s.z).toBeGreaterThanOrEqual(last.z - 1e-9);
      last = s;
    }
  });

  it("brings everyone in from off the blanket and plays within 12–18 s", () => {
    const off = ([x, z]: readonly [number, number]) => Math.abs(x) > PICNIC_BLANKET.w / 2 || Math.abs(z) > PICNIC_BLANKET.d / 2;
    for (const mark of [SETUP_MARKS.player, SETUP_MARKS.haru, SETUP_MARKS.ren, SETUP_MARKS.emi]) {
      expect(off(mark.from)).toBe(true);
      expect(off(mark.to)).toBe(true);
    }
    // Emi's plate goes down within an arm's reach of where she stands.
    const [sx, sz] = PICNIC_SLOTS[1], [ex, ez] = SETUP_MARKS.emiPlate;
    expect(Math.hypot(sx - ex, sz - ez)).toBeLessThan(0.6);
    expect(SETUP_SECONDS).toBeGreaterThanOrEqual(12);
    expect(SETUP_SECONDS).toBeLessThanOrEqual(18);
  });
});
