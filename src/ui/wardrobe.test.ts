import { describe, expect, it } from "vitest";
import { defaults } from "../game/save.ts";
import { chooseShirt, normalizeBodyClothes, toggleWardrobeReward } from "./wardrobe.ts";

function outfit() {
  const save = defaults();
  save.rewards = { earned: ["pencilHat", "starBadge", "shopApron"], worn: ["pencilHat", "starBadge", "shopApron"] };
  save.graphics.designs.tshirt = [{ art: { w: 1, h: 1, lw: 9, strokes: [] }, color: null, free: true }];
  return save;
}

describe("wardrobe body slot", () => {
  it("wears either a printed shirt or the apron, preserving hat and badge", () => {
    const save = outfit();
    chooseShirt(save, 0);
    expect(save.graphics.shirt).toBe(0);
    expect(save.rewards?.worn).toEqual(["pencilHat", "starBadge"]);
    toggleWardrobeReward(save, "shopApron");
    expect(save.graphics.shirt).toBeNull();
    expect(save.rewards?.worn).toEqual(["pencilHat", "starBadge", "shopApron"]);
    chooseShirt(save, null);
    expect(save.rewards?.worn).toEqual(["pencilHat", "starBadge"]);
  });

  it("ignores a missing design and restores a saved shirt when an old outfit has both", () => {
    const save = outfit();
    chooseShirt(save, 1);
    expect(save.graphics.shirt).toBeNull();
    expect(save.rewards?.worn).toContain("shopApron");
    save.graphics.shirt = 0;
    normalizeBodyClothes(save);
    expect(save.graphics.shirt).toBe(0);
    expect(save.rewards?.worn).toEqual(["pencilHat", "starBadge"]);
  });
});
