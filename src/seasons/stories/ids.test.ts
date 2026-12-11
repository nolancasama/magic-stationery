import { describe, expect, it } from "vitest";
import { SEASONS_STORY_IDS } from "./ids.ts";
import { STORIES } from "./index.ts";

describe("Seasons story ids", () => {
  it("lists exactly the registered stories", () => {
    expect([...SEASONS_STORY_IDS].sort()).toEqual(STORIES.map((story) => story.id).sort());
  });
});
