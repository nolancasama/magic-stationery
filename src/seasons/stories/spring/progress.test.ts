import { describe, expect, it } from "vitest";
import { summerCalendar } from "../../calendar.ts";
import { loadSeasonsSave, sanitizeSeasonsSave, seasonsDefaults, writeSeasonsSave } from "../../save.ts";
import { automaticSpringStage, nextSpringStage, savedStrawberryCount, springStage, SPRING_STAGES, strawberryCount } from "./progress.ts";

describe("spring story progress", () => {
  it("opens each beat in story order", () => {
    const stages = ["arrival", "river", "bridge", "arrivals", "houses", "gather", "sakura", "strawberries", "hungry",
      "picnic", "minigame", "finale", "complete"];
    let stage = springStage();
    for (const expected of stages) {
      expect(stage).toBe(expected);
      stage = nextSpringStage(stage);
    }
    expect(stage).toBe("complete");
    expect(SPRING_STAGES.filter(automaticSpringStage)).toEqual(["gather", "finale"]);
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

  it("defaults to arrival and keeps completed saves completed", () => {
    for (const stage of ["start", "unknown"]) expect(springStage({ stage, done: false })).toBe("arrival");
    expect(springStage({ stage: "complete", done: false })).toBe("complete");
  });

  it.each([["hanami-rain", "picnic"], ["closing", "finale"], ["complete", "complete"], ["strawberries", "strawberries"]])(
    "migrates %s to %s and preserves growth and picking checkpoints", (before, after) => {
      const save = seasonsDefaults(4);
      const data = { growth: 0.2, picked: 0.45, harvestCounted: true };
      save.stories.spring = { stage: before, done: before === "complete", data };
      const migrated = sanitizeSeasonsSave(save);
      expect(migrated.stories.spring).toEqual({ stage: after, done: after === "complete", data });
      expect(migrated.calendarUnlocked).toBe(after === "complete");
    }
  );

  it("gathers only once both required houses are saved", () => {
    const save = seasonsDefaults(4);
    save.stories.spring = { stage: "houses", done: false };
    const house = { parts: { walls: { w: 50, h: 50, lw: 3, strokes: [{ c: "#123456", p: [0, 0, 50, 50] }] } }, params: {}, floors: 1 as const };
    save.houses[0] = house;
    expect(sanitizeSeasonsSave(save).stories.spring.stage).toBe("houses");
    save.houses[1] = house;
    expect(sanitizeSeasonsSave(save).stories.spring.stage).toBe("gather");
  });

  it("uses the count in the answer and validates saved counts", () => {
    expect(["onePlease", "twoPlease", "threePlease", "fourPlease", "fivePlease"].map(strawberryCount))
      .toEqual([1, 2, 3, 4, 5]);
    expect(strawberryCount("thankYou")).toBe(0);
    expect([0, 1, 2.5, 4, 6, "3", undefined].map(savedStrawberryCount)).toEqual([0, 1, 0, 4, 0, 0, 0]);
  });

  it("advances day-by-day from the saved spring month and never goes backwards", () => {
    for (const start of [3, 4, 5, 8, 9] as const) {
      const pages = summerCalendar(start);
      expect(pages[0]).toEqual({ month: start, day: 1 });
      expect(pages.at(-1)).toEqual({ month: Math.max(start, 8), day: 1 });
      for (let i = 1; i < pages.length; i++) {
        const prior = pages[i - 1], next = pages[i];
        if (next.month === prior.month) expect(next.day).toBe(prior.day + 1);
        else expect(next).toEqual({ month: prior.month + 1, day: 1 });
      }
    }
  });
});
