import { describe, expect, it } from "vitest";
import { deckArch, deckArchRise } from "./deck.ts";

describe("bridge deck arch (2026-12-13)", () => {
  it("rises gently in the middle and is level at both banks", () => {
    const span = 3.2, rise = deckArchRise(span);
    expect(rise).toBeGreaterThan(0.2);
    expect(rise).toBeLessThanOrEqual(0.35);
    expect(deckArch(0, span, rise)).toBe(0);
    expect(deckArch(span, span, rise)).toBe(0);
    expect(deckArch(span / 2, span, rise)).toBeCloseTo(rise);
    expect(deckArch(-0.3, span, rise)).toBe(0);
  });

  it("is smaller on short spans", () => {
    expect(deckArchRise(1.5)).toBeLessThan(deckArchRise(3));
  });
});
