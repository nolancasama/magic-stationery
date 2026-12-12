import { describe, expect, it } from "vitest";
import { loadSeasonsSave, seasonsDefaults, writeSeasonsSave } from "../../save.ts";
import { nextSpringStage, springStage, SPRING_STAGES } from "./progress.ts";

describe("spring story progress", () => {
  it("opens each beat in story order", () => {
    const stages = ["arrival", "river", "bridge", "arrivals", "houses", "sakura", "strawberries", "hungry",
      "hanami-rain", "picnic", "minigame", "closing", "complete"];
    let stage = springStage();
    for (const expected of stages) {
      expect(stage).toBe(expected);
      stage = nextSpringStage(stage);
    }
    expect(stage).toBe("complete");
  });

  it.each(SPRING_STAGES)("resumes %s and retains its saved checkpoints", (stage) => {
    const state = seasonsDefaults(4);
    state.stories.spring = { stage, done: stage === "complete", data: { growth: 0.2, picked: 0, foodLabel: "apple" } };
    let text: string | null = null;
    const storage = {
      getItem: () => text,
      setItem: (_key: string, value: string) => { text = value; },
      removeItem: () => { text = null; }
    };
    writeSeasonsSave(state, storage);
    const resumed = loadSeasonsSave(storage).stories.spring;
    expect(springStage(resumed)).toBe(stage);
    expect(resumed).toEqual(state.stories.spring);
  });

  it("defaults to arrival and requires completion before leaving closing", () => {
    for (const stage of ["start", "unknown"]) expect(springStage({ stage, done: false })).toBe("arrival");
    expect(springStage({ stage: "complete", done: false })).toBe("closing");
  });
});
