import { describe, expect, it } from "vitest";
import { seatedOffset } from "./seatedOffset.ts";

describe("ground seated offset", () => {
  it.each([0.7, 0.8, 0.9, 1, 1.1, 1.2])("rests the feet on the blanket at scale %s", (scale) => {
    const top = 0.026, hip = 0.355, foot = -0.09;
    const offset = seatedOffset(top, 0, scale, 0.33, hip, foot);
    expect(offset + (hip + foot) * scale).toBeCloseTo(top);
    expect(offset + 0.33 * scale).toBeGreaterThanOrEqual(top);
  });

  it("uses a lower pelvis instead of pushing it through the surface", () => {
    const offset = seatedOffset(0.026, 0, 0.85, 0.24, 0.355, -0.09);
    expect(offset + 0.24 * 0.85).toBeCloseTo(0.026);
    expect(offset + (0.355 - 0.09) * 0.85).toBeGreaterThan(0.026);
  });

  it("is relative to the surface and root rather than an absolute constant", () => {
    const low = seatedOffset(0.026, 0, 1, 0.33, 0.355, -0.09);
    expect(seatedOffset(0.326, 0.3, 1, 0.33, 0.355, -0.09)).toBeCloseTo(low);
    expect(seatedOffset(0.126, 0, 1, 0.33, 0.355, -0.09) - low).toBeCloseTo(0.1);
  });
});
