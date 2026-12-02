import { describe, expect, it } from "vitest";
import type { Design } from "../save.ts";
import { withFreeDesign } from "./designs.ts";

const order: Design = { art: { w: 10, h: 10, lw: 2, strokes: [] }, color: null };
const free = { ...order, free: true, color: "#e53935" };
const next = { ...order, color: "#fdd835" };
const full = [order, free, free, free];

describe("free toy designs", () => {
  it("appends to a shelf with space, keeping the order design and actual art", () => {
    const result = withFreeDesign([order], next, null, false);
    expect(result).toEqual({ designs: [order, { ...next, free: true }], index: 1 });
    expect(result?.designs[1].art).toBe(next.art);
  });

  it("requires a valid explicit selection on a full shelf", () => {
    for (const index of [null, -1, 1.5, 4]) expect(withFreeDesign(full, next, index, false)).toBeNull();
    expect(withFreeDesign(full, next, 2, false)).toEqual({ designs: [order, free, { ...next, free: true }, free], index: 2 });
    expect(full).toEqual([order, free, free, free]);
  });

  it("requires confirmation to replace the customer's toy", () => {
    expect(withFreeDesign(full, next, 0, false)).toBeNull();
    expect(withFreeDesign(full, next, 0, true)?.designs[0]).toEqual({ ...next, free: true });
    expect(withFreeDesign([free, free, free, free], next, 0, false)?.index).toBe(0);
  });
});
