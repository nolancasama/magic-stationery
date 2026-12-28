import { describe, expect, it } from "vitest";
import { CHECKPOINTS, createCheckpointSave } from "../../debugCheckpoints.ts";
import { sanitizeSeasonsSave, sanitizeStories, seasonsDefaults } from "../../save.ts";
import { MAX_SNOWMEN } from "../../winter/layout.ts";
import { EMI, FESTIVAL_TASKS, KAI, LANTERN_COUNT, WINTER_STAGES, YUKI, festivalReady, nextWinterStage,
  resortBuilt, snowmanSlots, winterAvailable, winterMarker, winterStart } from "./progress.ts";

describe("winter progress", () => {
  it("opens after autumn and keeps the resort after construction", () => {
    const save = seasonsDefaults(12);
    expect(winterAvailable("winter", save)).toBe(false);
    save.stories.autumn = { stage: "complete", done: true };
    expect(winterAvailable("winter", save)).toBe(true);
    expect(winterAvailable("spring", save)).toBe(false);
    for (const [index, stage] of WINTER_STAGES.entries()) {
      expect(nextWinterStage(stage)).toBe(WINTER_STAGES[index + 1] ?? "complete");
      expect(resortBuilt({ stage, done: stage === "complete" })).toBe(index >= WINTER_STAGES.indexOf("ski"));
    }
  });

  it("restores the correct guide at every checkpoint and waits for a festival tap", () => {
    for (const entry of CHECKPOINTS.filter(c => c.season === "winter")) {
      const save = sanitizeSeasonsSave(createCheckpointSave(entry, seasonsDefaults(12)));
      const progress = save.stories.winter;
      expect(winterStart(save), entry.id).toBe(entry.stage);
      const expected = entry.stage === "complete" ? null : entry.stage === "sled" ? EMI : entry.stage === "lodge" ? YUKI : KAI;
      expect(winterMarker(progress, false), entry.id).toBe(expected);
      if (entry.id === "winter-festival") expect(festivalReady(progress)).toBe(true);
      if (entry.id === "winter-snowman") expect(festivalReady(progress)).toBe(false);
    }
  });

  it("requires all three tasks and eight distinct valid lanterns, including after reload", () => {
    const lanterns = Array.from({ length: LANTERN_COUNT }, (_, i) => i);
    const progress = { stage: "festival", done: false, data: {
      prepared: [...FESTIVAL_TASKS, "extra"], lanterns: [0, 0, -1, 1.5, 8, "2"], lighting: true, lodgeVisited: "yes", runs: -1
    } };
    const restored = sanitizeStories({ winter: progress }).winter;
    expect(restored.data).toEqual({ prepared: ["sculpture", "snowman"], lanterns: [0], lighting: true });
    expect(winterMarker(restored, false)).toBeNull();
    expect(festivalReady(restored)).toBe(false);
    for (const task of FESTIVAL_TASKS) {
      const data = { prepared: FESTIVAL_TASKS.filter(id => id !== task), lanterns };
      expect(festivalReady({ ...progress, data })).toBe(false);
    }
    expect(festivalReady({ ...progress, data: { prepared: [...FESTIVAL_TASKS], lanterns } })).toBe(true);
  });

  it("reserves the oldest slot only with consent and leaves the original list available on cancel", () => {
    const saved = Array.from({ length: MAX_SNOWMEN }, (_, i) => i);
    expect(snowmanSlots(saved, MAX_SNOWMEN, false)).toBeNull();
    expect(snowmanSlots(saved, MAX_SNOWMEN, true)).toEqual(saved.slice(1));
    expect(saved).toHaveLength(MAX_SNOWMEN);
    expect(snowmanSlots([1], MAX_SNOWMEN, false)).toEqual([1]);
  });
});
