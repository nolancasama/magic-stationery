import { describe, expect, it } from "vitest";
import type { Art } from "../draw/art.ts";
import { MAX_DESIGNS, type Design } from "../game/save.ts";
import { isOrderDesign, putFreeDesign } from "./designs.ts";

const art: Art = { w: 30, h: 30, lw: 9, strokes: [{ c: "#2f3a75", p: [5, 5, 25, 25] }] };
const order: Design = { art, color: "#1e88e5" };
const draft: Design = { art, color: "#ec407a" };
const free: Design = { art, color: "#43a047", free: true };

describe("Graphics Shop design storage", () => {
  it("appends free artwork while space remains and keeps the order in place", () => {
    const existing = [order];
    expect(putFreeDesign(existing, draft)).toEqual([order, { ...draft, free: true }]);
    expect(existing).toEqual([order]);
  });

  it("requires an explicit, valid target at capacity and changes only that entry", () => {
    const full = [order, ...Array.from({ length: MAX_DESIGNS - 1 }, () => free)];
    expect(putFreeDesign(full, draft)).toBeNull();
    expect(putFreeDesign(full, draft, { index: MAX_DESIGNS })).toBeNull();
    expect(putFreeDesign(full, draft, { index: 1.5 })).toBeNull();
    expect(putFreeDesign(full, draft, { index: 2 })).toEqual([order, free, { ...draft, free: true }, free]);
    expect(full[2]).toBe(free);
  });

  it("requires confirmation for an edit or replacement of the customer's order", () => {
    expect(isOrderDesign([order, free], 0)).toBe(true);
    expect(putFreeDesign([order, free], draft, { index: 0 })).toBeNull();
    const replaced = putFreeDesign([order, free], draft, { index: 0, confirmedOrder: true })!;
    expect(replaced).toEqual([{ ...draft, free: true }, free]);
    expect(isOrderDesign(replaced, 0)).toBe(false);
  });
});
