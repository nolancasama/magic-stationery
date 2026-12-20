import { afterEach, describe, expect, it } from "vitest";
import { debugUnlock, defaults, petActivitiesOpen } from "../save.ts";
import { isBuilt, isOpen, LEVELS } from "./index.ts";
import { runPetShop } from "./petShop.ts";

describe("Pet Shop level registry", () => {
  afterEach(() => { debugUnlock.all = false; });

  it.each([
    [false, false, false],
    [true, false, true],
    [false, true, false],
    [true, true, true]
  ])("festival=%s, cat restored=%s opens=%s", (festival, catRestored, open) => {
    const save = defaults();
    if (festival) save.gym.steps.push("festival");
    save.postgame.cat.restored = catRestored;
    expect(isBuilt("pets")).toBe(true);
    expect(isOpen("pets", save)).toBe(open);
    expect(petActivitiesOpen(save)).toBe(festival);
  });

  it("opens activities with debug unlock-all", () => {
    debugUnlock.all = true;
    const save = defaults();
    expect(isOpen("pets", save)).toBe(true);
    expect(petActivitiesOpen(save)).toBe(true);
  });

  it("registers the room greeting and animal-language focus", () => {
    expect(LEVELS.pets.run).toBe(runPetShop);
    expect(LEVELS.pets.focus).toBe("What animal do you like? I like dogs. Can you draw a dog? Yes, I can.");
  });
});
