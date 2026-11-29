import { describe, expect, it } from "vitest";
import { MARKET_GROUPS } from "./market.ts";
import { placeNext } from "./placeOrder.ts";

type Step = typeof MARKET_GROUPS[number]["step"];
type Slot = typeof MARKET_GROUPS[number]["slots"][number];

const state = (steps: Step[], slots: Slot[]) =>
  placeNext(MARKET_GROUPS, (step) => steps.includes(step), (slot) => slots.includes(slot));

describe("market display order", () => {
  it("can complete the fridge, vegetables, oranges and apples in that order", () => {
    const steps: Step[] = [];
    const slots: Slot[] = [];
    for (const [step, firstSlot] of [["fridge", "milk"], ["vegetables", "carrots"], ["oranges", "oranges"], ["apples", "apples"]] as const) {
      expect(state(steps, slots).choose).toContainEqual({ step, slot: firstSlot });
      const display = MARKET_GROUPS.find((group) => group.step === step)!;
      slots.push(...display.slots);
      expect(state(steps, slots).resume).toBe(step);
      steps.push(step);
    }
    expect(state(steps, slots)).toEqual({ resume: null, choose: [] });
  });

  it("finishes partially drawn old saves before offering unstarted displays", () => {
    expect(state(["fridge"], ["milk", "eggs", "carrots"])).toEqual({
      resume: "vegetables",
      choose: [{ step: "apples", slot: "apples" }, { step: "oranges", slot: "oranges" }]
    });
    expect(state(["vegetables", "oranges"], ["carrots", "tomatoes", "oranges", "eggs"])).toEqual({
      resume: "fridge",
      choose: [{ step: "apples", slot: "apples" }]
    });
  });
});
