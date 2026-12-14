import { describe, expect, it } from "vitest";
import { defaults } from "./save.ts";
import { CAT_OWNER_STATION, createTownSpots } from "./townSpots.ts";

describe("Mrs. Neko's street station", () => {
  it("is available for the cat quest until the Pet Shop opens", () => {
    const spots = createTownSpots(() => CAT_OWNER_STATION);
    const cat = spots.find((spot) => spot.id === "cat")!;
    const save = defaults();
    expect(cat.available(save)).toBe(false);
    save.gym.steps.push("festival");
    expect(cat.available(save)).toBe(true);
    save.postgame.cat.restored = true;
    expect(cat.available(save)).toBe(false);
    expect(spots.find((spot) => spot.id === "bus")!.available(save)).toBe(true);
  });
});
