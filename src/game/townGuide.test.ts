import { afterEach, describe, expect, it } from "vitest";
import {
  CLOCK_KEYS, debugUnlock, defaults, GYM_SLOT_KEYS, LETTER_KEYS,
  MARKET_SLOT_KEYS, SLOT_KEYS, ZOO_SLOT_KEYS, type SaveData
} from "./save.ts";
import { completePlace } from "./debug.ts";
import { townGuide, townGuideSuggestion } from "./townGuide.ts";

function middleSave(): SaveData {
  const save = defaults();
  for (const key of SLOT_KEYS) save.store.slots[key] = { tints: [null] };
  save.store.steps.push("taro");
  return save;
}

function festivalSave(): SaveData {
  const save = middleSave();
  save.school.slots = { desks: { tints: [null] }, chairs: { tints: [null] } };
  for (const key of [...CLOCK_KEYS, ...LETTER_KEYS]) {
    save.school.glyphs[key] = { w: 1, h: 1, lw: 1, strokes: [] };
  }
  save.school.steps.push("bell");
  for (const key of ZOO_SLOT_KEYS) save.zoo.slots[key] = { tints: [null] };
  save.zoo.steps.push("favorite");
  for (const key of MARKET_SLOT_KEYS) save.market.slots[key] = { tints: [null] };
  save.market.steps.push("shopping");
  return save;
}

afterEach(() => { debugUnlock.all = false; });

describe("town guide", () => {
  it("points new players to the store and waits for Taro's store finale", () => {
    expect(townGuide(defaults())).toEqual({
      stage: "START",
      lines: [
        { en: "Hi! Let's go to the **stationery store**!", ja: "ぶんぼうぐやに いこう！" },
        { en: "You need a **magic pen**!", ja: "まほうの ペンが いるよ！" }
      ],
      places: []
    });
    const save = middleSave();
    save.store.steps = [];
    expect(townGuide(save).stage).toBe("START");
  });

  it("offers all open unfinished middle places without choosing a mandatory destination", () => {
    const save = middleSave();
    const before = JSON.stringify(save);
    expect(townGuide(save)).toEqual({
      stage: "MIDDLE",
      lines: [{ en: "Where do you want to go?", ja: "どこに いく？" }],
      places: ["school", "zoo", "market", "gym"]
    });
    expect(JSON.stringify(save)).toBe(before);
  });

  it("omits finished places and the gym when only its festival remains", () => {
    const save = middleSave();
    for (const key of ZOO_SLOT_KEYS) save.zoo.slots[key] = { tints: [null] };
    save.zoo.steps.push("favorite");
    for (const key of GYM_SLOT_KEYS) save.gym.slots[key] = { tints: [null] };
    expect(townGuide(save).places).toEqual(["school", "market"]);
    delete save.gym.slots.bats;
    expect(townGuide(save).places).toEqual(["school", "market", "gym"]);
  });

  it("keeps partly restored places available until all their units are done", () => {
    const save = middleSave();
    for (const key of ZOO_SLOT_KEYS) save.zoo.slots[key] = { tints: [null] };
    expect(townGuide(save).places).toContain("zoo");
    save.zoo.steps.push("favorite");
    expect(townGuide(save).places).not.toContain("zoo");
  });

  it("points to the festival when the other places are restored", () => {
    const guide = townGuide(festivalSave());
    expect(guide.stage).toBe("FESTIVAL");
    expect(guide.lines.map((line) => line.en)).toEqual(["Great! Let's go to the **gym**!", "It's time for the **festival**!"]);
    expect(guide.places).toEqual([]);
  });

  it("recognizes the saved festival ending before suggesting another place", () => {
    const save = middleSave();
    save.gym.steps.push("festival");
    const back = { en: "We did it! The town is back!", ja: "やったね！ まちが もどったよ！" };
    expect(townGuide(save)).toEqual({ stage: "DONE", places: [], lines: [
      back, { en: "Let's visit the **toy store** and the **graphics shop** and the **pet shop**!", ja: "おもちゃやと グラフィックショップと ペットショップに いってみよう！" }
    ] });
    // Only shops that still need help are named.
    completePlace(save, "toys");
    expect(townGuide(save).lines[1].en).toBe("Let's visit the **graphics shop** and the **pet shop**!");
    completePlace(save, "graphics");
    expect(townGuide(save).lines[1].en).toBe("Let's visit the **pet shop**!");
    completePlace(save, "pets");
    expect(townGuide(save).lines).toEqual([back]);
  });

  it("respects the existing debug unlock progression functions", () => {
    debugUnlock.all = true;
    expect(townGuide(defaults()).stage).toBe("FESTIVAL");
  });

  it("gives short bilingual suggestions", () => {
    expect(townGuideSuggestion("zoo")).toEqual({ en: "Let's help the **zoo**!", ja: "どうぶつえんを たすけよう！" });
    expect(townGuideSuggestion("school").en).toContain("**classroom**");
  });
});
