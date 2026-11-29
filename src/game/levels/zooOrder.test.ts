import { describe, expect, it } from "vitest";
import type { ZooSlotId } from "../../world/areas/zooLayout.ts";
import { HABITAT_STEPS, zooNext, type HabitatStep } from "./zooOrder.ts";

const state = (steps: HabitatStep[], slots: ZooSlotId[]) =>
  zooNext((s) => steps.includes(s), (s) => slots.includes(s));

describe("zoo habitat order", () => {
  it("offers every habitat at the start", () => {
    const n = state([], []);
    expect(n.resume).toBeNull();
    expect(n.choose.map((c) => c.step)).toEqual(HABITAT_STEPS);
    expect(n.choose.map((c) => c.slot)).toEqual(["elephants", "monkeys", "pandas", "penguins"]);
  });

  it("allows any order: penguins first, then the rest stay open", () => {
    const n = state(["penguins"], ["penguins"]);
    expect(n.choose.map((c) => c.step)).toEqual(["elephants", "monkeys", "pandas"]);
  });

  it("resumes a habitat whose animal is drawn but whose food is not", () => {
    const n = state([], ["monkeys"]);
    expect(n.resume).toBe("monkeys");
    expect(n.choose.map((c) => c.step)).toEqual(["elephants", "pandas", "penguins"]);
  });

  it("resumes an old save stopped before a visitor's question (slot done, step not)", () => {
    const n = state(["elephants", "monkeys"], ["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"]);
    expect(n.resume).toBe("pandas");
  });

  it("is empty when all four habitats are done (the favourite talk comes next)", () => {
    const n = state([...HABITAT_STEPS], []);
    expect(n.resume).toBeNull();
    expect(n.choose).toEqual([]);
  });
});
