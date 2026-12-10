import { describe, expect, it } from "vitest";
import type { Art } from "../draw/art.ts";
import {
  completeMission, FIRST_SEASON_MISSIONS, loadSeasonsSave, resetSeasonsSave, sanitizeSeasonsSave,
  SEASONS_SAVE_KEY, seasonsDefaults, sanitizeStories, writeSeasonsSave
} from "./save.ts";

const ART: Art = { w: 12, h: 8, lw: 2, strokes: [{ c: "#314159", p: [1, 2, 8, 6], w: 3 }] };

function storageFixture() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); },
    removeItem: (key: string) => { items.delete(key); }
  };
}

describe("Four Seasons save", () => {
  it("starts with fresh, fixed-size slots and a local calendar month", () => {
    const state = seasonsDefaults();
    expect(state).toEqual({
      v: 1, visited: false, firstJourneyDone: false, month: new Date().getMonth() + 1,
      weather: "sun", calendarUnlocked: false, missions: [], houses: [null, null, null, null],
      mountains: [null, null, null], trees: [{}, {}, {}, {}], weatherDrawings: {}, stories: {}, creations: {}, crops: [], fireworks: [], festival: {}
    });
    expect(state.trees[0]).not.toBe(state.trees[1]);
    state.trees[0].spring = ART;
    expect(seasonsDefaults().trees[0]).toEqual({});
  });

  it("leaves an absent key absent and resets just the expansion save", () => {
    const storage = storageFixture();
    storage.setItem("ms.save.v1", "existing progress");
    expect(loadSeasonsSave(storage, 12)).toEqual(seasonsDefaults(12));
    expect(storage.getItem(SEASONS_SAVE_KEY)).toBeNull();

    const state = { ...seasonsDefaults(6), visited: true, firstJourneyDone: true };
    state.houses[1] = { parts: { roof: ART }, params: { depth: 4 } };
    expect(writeSeasonsSave(state, storage)).toBe(true);
    expect(loadSeasonsSave(storage, 12)).toEqual(state);
    expect(resetSeasonsSave(storage)).toBe(true);
    expect(storage.getItem(SEASONS_SAVE_KEY)).toBeNull();
    expect(storage.getItem("ms.save.v1")).toBe("existing progress");
  });

  it("reads known fields and sanitises broken drawings, slots, and values", () => {
    const saved = sanitizeSeasonsSave({
      v: 1, firstJourneyDone: true, visited: "yes", month: 13, weather: "hail", calendarUnlocked: 1,
      missions: ["cal", "unknown", "weather", "cal"], unknownField: true,
      houses: [{ parts: { walls: ART, roof: {}, floor: ART }, params: { width: 4, depth: -3, height: Infinity, shape: 5 }, mesh: "discard" }],
      mountains: [ART, {}, ART, ART],
      trees: [{ spring: ART, summer: null, typhoon: ART }],
      weatherDrawings: { cloud: ART, sun: { ...ART, w: -1 }, hail: ART },
      crops: [ART, false], fireworks: 8, festival: { winter: ART, extra: ART }
    }, 5);
    expect(saved).toEqual({
      ...seasonsDefaults(5),
      visited: true,
      firstJourneyDone: true,
      missions: ["cal", "weather"],
      houses: [{ parts: { walls: ART }, params: { width: 4 } }, null, null, null],
      mountains: [ART, null, ART],
      trees: [{ spring: ART }, {}, {}, {}],
      weatherDrawings: { cloud: ART },
      crops: [ART],
      festival: { winter: ART }
    });
  });

  it("falls back to defaults for corrupt and foreign-version saves", () => {
    const storage = storageFixture();
    for (const text of ["{", "null", '{"v":2,"month":11,"visited":true}']) {
      storage.setItem(SEASONS_SAVE_KEY, text);
      expect(loadSeasonsSave(storage, 4)).toEqual(seasonsDefaults(4));
    }
  });

  it("records each mission once and unlocks when the first season is complete", () => {
    const state = seasonsDefaults(12);
    expect(completeMission(state, "cal")).toBe(true);
    expect(completeMission(state, "cal")).toBe(false);
    expect(state.missions).toEqual(["cal"]);
    for (const mission of ["weather", "mountain", "house"] as const) completeMission(state, mission);
    expect(state.calendarUnlocked).toBe(false);
    completeMission(state, "tree");
    expect(state.missions).toEqual(FIRST_SEASON_MISSIONS);
    expect(state.calendarUnlocked).toBe(true);
    expect(sanitizeSeasonsSave({ ...state, calendarUnlocked: false }).calendarUnlocked).toBe(true);
    expect(sanitizeSeasonsSave({ ...seasonsDefaults(12), calendarUnlocked: true }).calendarUnlocked).toBe(true);
  });

  it("keeps wind art and small registered story progress across reload", () => {
    const data = { visits: 2, food: ["juice", "sandwich"], picnic: { ready: true }, extra: null };
    const state = sanitizeSeasonsSave({ ...seasonsDefaults(3), weather: "wind", weatherDrawings: { wind: ART }, stories: {
      "wind-wish": { stage: "weather", done: false, data, unknown: "discard" },
      "unknown-story": { stage: "complete", done: true }
    } });
    expect(state.weather).toBe("wind");
    expect(state.weatherDrawings).toEqual({ wind: ART });
    expect(state.stories).toEqual({ "wind-wish": { stage: "weather", done: false, data } });
    expect(state.stories["wind-wish"].data).not.toBe(data);
    expect(sanitizeSeasonsSave(state)).toEqual(state);
  });

  it("drops invalid story shapes and malformed JSON data", () => {
    for (const raw of [null, [], 1, { "wind-wish": [] }, { "wind-wish": { stage: "", done: false } },
      { "wind-wish": { stage: "weather", done: "yes" } }, { "wind-wish": { stage: "x".repeat(81), done: false } }]) {
      expect(sanitizeStories(raw)).toEqual({});
    }
    for (const data of [[], null, { score: Infinity }, { value: undefined }, new Date()]) {
      expect(sanitizeStories({ "wind-wish": { stage: "weather", done: false, data } }))
        .toEqual({ "wind-wish": { stage: "weather", done: false } });
    }
    const cyclic: Record<string, unknown> = {};
    cyclic.self = cyclic;
    expect(sanitizeStories({ "wind-wish": { stage: "weather", done: false, data: cyclic } }))
      .toEqual({ "wind-wish": { stage: "weather", done: false } });
  });
});

describe("story creations", () => {
  it("keeps valid drawings under safe keys and drops the rest", async () => {
    const { sanitizeCreations } = await import("./save.ts");
    const art = { w: 40, h: 30, lw: 3, strokes: [{ c: "#000000", p: [0, 0, 20, 20, 40, 30] }] };
    const out = sanitizeCreations({ "hanami-sakura": art, "Bad Key": art, "hanami-food": "nope", __proto__: art });
    expect(Object.keys(out)).toEqual(["hanami-sakura"]);
  });
});
