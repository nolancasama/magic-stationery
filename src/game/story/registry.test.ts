import { describe, expect, it } from "vitest";
import { STORY_ART_IDS_BY_STORY, STORY_IDS, type StoryArtId } from "../postgame.ts";
import { defaultPage } from "./lostBalloon.ts";
import { STORIES, storyById, storyCoverColor } from "./registry.ts";

describe("Bookstore story registry", () => {
  it("has three independently identified five-page stories with distinct covers", () => {
    expect(STORIES.map(({ id }) => id)).toEqual([...STORY_IDS]);
    expect(new Set(STORIES.map(({ id }) => storyCoverColor(id))).size).toBe(3);
    for (const story of STORIES) {
      expect(storyById(story.id)).toBe(story);
      expect(story.pages).toHaveLength(5);
      expect(story.titleJa.length).toBeGreaterThan(0);
    }
  });

  it("draws each reference before it first appears and reuses that drawing", () => {
    for (const story of STORIES) {
      const drawn = new Set<StoryArtId>();
      for (const [index, page] of story.pages.entries()) {
        if (page.draw) {
          expect(drawn.has(page.draw), `${story.id} repeats a drawing request`).toBe(false);
          drawn.add(page.draw);
        }
        for (const item of page.items) {
          expect(drawn.has(item.ref), `${story.id} page ${index + 1}: ${item.ref} not drawn`).toBe(true);
          expect(STORY_ART_IDS_BY_STORY[story.id]).toContain(item.ref);
        }
        const draft = defaultPage(index, story);
        expect(draft.items).toEqual(page.items);
        draft.items[0].x = -1;
        expect(page.items[0].x).toBeGreaterThanOrEqual(0);
      }
      expect([...drawn].sort()).toEqual([...STORY_ART_IDS_BY_STORY[story.id]].sort());
    }
  });

  it("keeps the requested new sentences and the split panda drawing schedule", () => {
    const panda = storyById("hungryPanda.v1");
    expect(panda.pages.map(({ sentence }) => sentence)).toEqual([
      "This is a panda.", "The panda is hungry.", "A monkey has a banana.", "Here you are!", "Thank you! It's yummy!"
    ]);
    expect(panda.pages.map(({ draw }) => draw)).toEqual(["panda", "monkey", "banana", null, null]);
    expect(panda.pages[1].items.map(({ ref }) => ref)).toEqual(["panda"]);
    expect(storyById("catAndBird.v1").pages.map(({ sentence }) => sentence)).toEqual([
      "This is a cat.", "The cat sees a bird.", "The bird is in a tree.", '"Can you fly?" asks the cat.', '"Yes, I can!" The bird flies.'
    ]);
  });
});
