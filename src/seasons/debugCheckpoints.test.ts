import { describe, expect, it } from "vitest";
import { CHECKPOINTS, createCheckpointSave } from "./debugCheckpoints.ts";
import { sanitizeSeasonsSave, seasonsDefaults } from "./save.ts";
import { SUMMER_STAGES } from "./stories/summer/progress.ts";

const target = (id: string) => CHECKPOINTS.find((entry) => entry.id === id)!;

describe("seasonal debug checkpoint saves", () => {
  it("all checkpoints round-trip with their stage, season month and prerequisites", () => {
    expect(new Set(CHECKPOINTS.map((entry) => entry.id)).size).toBe(CHECKPOINTS.length);
    for (const entry of CHECKPOINTS) {
      const save = sanitizeSeasonsSave(createCheckpointSave(entry, seasonsDefaults(4)));
      expect(save.stories[entry.season].stage, entry.id).toBe(entry.stage);
      expect(save.month, entry.id).toBe(entry.season === "spring" ? 4 : 8);
      expect(save.weather).toBe("sun");
      if (entry.season === "summer") {
        expect(save.stories.spring.done).toBe(true);
        expect(save.geography.river?.v).toBe(2);
        expect(save.houses.slice(0, 2).every(Boolean)).toBe(true);
      }
    }
    for (const stage of SUMMER_STAGES) expect(CHECKPOINTS.some((entry) => entry.season === "summer" && entry.stage === stage)).toBe(true);
  });

  it("projects only prerequisites, preserves original art, and leaves the source untouched", () => {
    const source = createCheckpointSave(target("summer-complete"), seasonsDefaults(4));
    source.creations["spring-river"].lw = 23;
    source.creations["spring-food"].lw = 27;
    source.stories.spring.data!.foodLabel = "sandwich";
    const before = JSON.stringify(source);
    const first = createCheckpointSave(target("spring-first-house"), source);
    expect(first.creations["spring-river"]).toEqual(source.creations["spring-river"]);
    expect(first.houses[0]).toBeNull();
    expect(first.creations["spring-sakura"]).toBeUndefined();
    const picnic = createCheckpointSave(target("spring-picnic-arrival"), source);
    expect(picnic.creations["spring-food"]).toEqual(source.creations["spring-food"]);
    expect(picnic.stories.spring.data?.foodLabel).toBe("sandwich");
    expect(picnic.stories.spring.data?.picnicLaid).toBe(false);
    expect(JSON.stringify(source)).toBe(before);
    picnic.creations["spring-food"].lw = 1;
    expect(source.creations["spring-food"].lw).toBe(27);
  });

  it("separates crossing verification, harvested handover, and resumable cinematic boundaries", () => {
    const source = createCheckpointSave(target("spring-complete"), seasonsDefaults(4));
    expect(createCheckpointSave(target("spring-bridge-test"), source).geography.bridge).toMatchObject({ v: 3, verified: false });
    expect(createCheckpointSave(target("spring-haru-crossing"), source).geography.bridge).toMatchObject({ v: 3, verified: true });
    expect(createCheckpointSave(target("spring-strawberry-handover"), source).stories.spring.data).toMatchObject({
      growth: 1, picked: 1, harvestCount: 3, handedOver: false
    });
    const riverReplay = createCheckpointSave(target("spring-river-cinematic"), source);
    expect(riverReplay.geography.river).toBeUndefined();
    expect(target("spring-river-cinematic").label).toContain("from river drawing");
    expect(target("spring-picnic-celebration").stage).toBe("minigame");
    expect(target("spring-sunshine").data.sunshine).toBe(false);
    expect(target("spring-transition").data.summerAccepted).toBe(true);
  });

  it("retains summer art metadata while removing later completion flags on rewind", () => {
    const source = createCheckpointSave(target("summer-complete"), seasonsDefaults(4));
    Object.assign(source.stories.summer.data!, { food0: "apple", food1: "juice", yukataBase: "#123456", sunshine: true });
    const food = createCheckpointSave(target("summer-fireworks"), source);
    expect(food.stories.summer.data).toMatchObject({ food0: "apple", food1: "juice", yukataBase: "#123456" });
    expect(food.stories.summer.data?.fireworksDone).toBeUndefined();
    expect(food.stories.summer.data?.sunshine).toBeUndefined();
    expect(createCheckpointSave(target("summer-swim"), source).creations["summer-ring"]).toBeUndefined();
    expect(createCheckpointSave(target("summer-swimming"), source).stories.summer.data?.ringMade).toBe(true);
  });
});
