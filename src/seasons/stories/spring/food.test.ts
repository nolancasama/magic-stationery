import { describe, expect, it } from "vitest";
import { foodAttempt } from "./food.ts";

describe("the hungry resident's drawing request", () => {
  it("accepts any edible top-ranked label", () => {
    expect(foodAttempt([{ label: "apple" }], 0)).toEqual({ kind: "accept", label: "apple" });
    expect(foodAttempt([{ label: "sandwich" }, { label: "car" }], 1)).toEqual({ kind: "accept", label: "sandwich" });
  });

  it("reports the best non-food guess even when a food ranks second", () => {
    expect(foodAttempt([{ label: "car" }, { label: "apple" }], 0))
      .toEqual({ kind: "retry", label: "car", misses: 1 });
  });

  it("guides the child to a named food after the second miss, including a miss saved before reload", () => {
    const first = foodAttempt([{ label: "tree" }], 0);
    if (first.kind === "accept") throw new Error("Expected a miss");
    const savedMisses: number = JSON.parse(JSON.stringify(first.misses));
    expect(foodAttempt([{ label: "chair" }], savedMisses))
      .toEqual({ kind: "guide", label: "chair", misses: 2 });
    expect(foodAttempt([], savedMisses))
      .toEqual({ kind: "guide", label: undefined, misses: 2 });
  });
});
