import { describe, expect, it } from "vitest";
import { ALPHABET_LETTERS } from "./alphabet/letters.ts";
import { completePlace } from "./debug.ts";
import { STORY_IDS, storyProgressDefaults } from "./postgame.ts";
import { PET_IDS } from "./pets.ts";
import { worldRestoration } from "./progress.ts";
import { defaults, sanitize } from "./save.ts";

const art = { w: 10, h: 10, lw: 1, strokes: [{ c: "#000000", p: [0, 0, 10, 10] }] };

describe("world restoration", () => {
  it("starts at zero and reaches exactly 100 percent", () => {
    const save = defaults();
    expect(worldRestoration(save)).toEqual({ done: 0, total: 60, percent: 0 });
    for (const place of ["store", "school", "zoo", "market", "gym", "toys", "graphics", "pets"] as const) completePlace(save, place);
    for (const id of STORY_IDS) {
      const story = storyProgressDefaults();
      story.finished = true;
      save.postgame.bookstore.stories[id] = story;
    }
    for (const letter of ALPHABET_LETTERS) save.postgame.bookstore.alphabet.pages[letter.id] = { word: letter.choices[0].word, art };
    save.postgame.flowers.beds = [0, 0, 0, 0, 0, 0];
    save.postgame.bus.restored = save.postgame.bike.restored = true;
    expect(worldRestoration(save)).toEqual({ done: 60, total: 60, percent: 100 });
  });

  it("loads older saves without newer sections", () => {
    const old = sanitize({ v: 1, store: { slots: { pencilCup: { tints: [null] } }, steps: [] } });
    expect(worldRestoration(old)).toEqual({ done: 1, total: 60, percent: 2 });
  });

  it("does not count pet redraws or releases again", () => {
    const save = defaults();
    save.postgame.pets.dog.art = art;
    const first = worldRestoration(save);
    save.postgame.pets.dog.art = { ...art, lw: 2 };
    save.postgame.pets.dog.released = true;
    expect(worldRestoration(save)).toEqual(first);
    expect(PET_IDS).toHaveLength(4);
  });
});
