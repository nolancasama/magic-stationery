import { describe, expect, it } from "vitest";
import { foodAttempt, foodGuess } from "./food.ts";
import { withArticle } from "../../../recognition/vocab.ts";

describe("the hungry resident's drawing request", () => {
  it("classifies live food guesses using the submission thresholds", () => {
    expect(foodGuess([{ label: "pizza", p: 0.1 }])).toEqual({ text: withArticle("pizza"), isTarget: false });
    expect(foodGuess([{ label: "pizza", p: 0.2 }])).toEqual({ text: "a pizza", isTarget: true });
    expect(foodGuess([{ label: "car", p: 0.8 }, { label: "pizza", p: 0.1 }])).toMatchObject({ message: "Hmm... draw some food!", isTarget: false });
    expect(foodGuess([{ label: "car", p: 0.1 }])).toBeNull();
    expect(foodGuess([])).toBeNull();
  });
  it("accepts a recognised food outside the suggestions", () => {
    expect(foodAttempt([{ label: "apple", p: 0.68 }], 0)).toEqual({ kind: "accept", label: "apple" });
    expect(foodAttempt([{ label: "peas", p: 0.37 }, { label: "car", p: 0.19 }], 1))
      .toEqual({ kind: "accept", label: "peas" });
  });

  it("reports a confident non-food guess even when a food ranks second", () => {
    expect(foodAttempt([{ label: "car", p: 0.75 }, { label: "apple", p: 0.16 }], 0))
      .toEqual({ kind: "retry", label: "car", misses: 1 });
  });

  it("leaves uncertain guesses and geometric shapes unnamed", () => {
    for (const best of [{ label: "car", p: 0.21 }, { label: "apple", p: 0.14 }, { label: "circle", p: 0.96 }]) {
      expect(foodAttempt([best], 0)).toEqual({ kind: "retry", label: undefined, misses: 1 });
    }
  });

  it("guides the child to a named food after the second miss, including a miss saved before reload", () => {
    const first = foodAttempt([{ label: "tree", p: 0.81 }], 0);
    if (first.kind === "accept") throw new Error("Expected a miss");
    const savedMisses: number = JSON.parse(JSON.stringify(first.misses));
    expect(foodAttempt([{ label: "chair", p: 0.93 }], savedMisses))
      .toEqual({ kind: "guide", label: "chair", misses: 2 });
    expect(foodAttempt([], savedMisses))
      .toEqual({ kind: "guide", label: undefined, misses: 2 });
  });
});
