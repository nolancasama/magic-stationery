import { describe, expect, it } from "vitest";
import { defaults } from "./save.ts";
import { createTownSpots } from "./townSpots.ts";

describe("town spots", () => {
  it("opens activities after the festival", () => {
    const save = defaults();
    const spots = createTownSpots();
    expect(spots.every((spot) => !spot.available(save))).toBe(true);
    save.gym.steps.push("festival");
    expect(spots.every((spot) => spot.available(save))).toBe(true);
  });
});
