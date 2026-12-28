import { WINTER_STAGES } from "./stories/winter/progress.ts";
import { describe, expect, it } from "vitest";
import { CHECKPOINTS, createCheckpointSave } from "./debugCheckpoints.ts";
import { sanitizeSeasonsSave, seasonsDefaults } from "./save.ts";
import { summerStalls } from "./stories/summer/food.ts";
import { SUMMER_STAGES } from "./stories/summer/progress.ts";
import { defaultLakeParams } from "./summer/lake.ts";

const target = (id: string) => CHECKPOINTS.find((entry) => entry.id === id)!;
const lake = ["summer-lake"];
const ring = [...lake, "summer-ring"];
const grounds = [...ring, "summer-yukata", "summer-food-0"];
const matsuri = [...grounds, "summer-food-1", "summer-firework-0"];
const goldfish = [...matsuri, "summer-goldfish"];

const summerActivities = [
  { id: "lake-draw", stage: "lake", art: [] },
  { id: "lake-done", stage: "lake", art: lake },
  { id: "ring", stage: "swim", art: lake },
  { id: "player-swim", stage: "festival", art: ring, placed: true },
  { id: "prep", stage: "festival", art: ring },
  { id: "grounds", stage: "stalls", art: grounds, placed: true },
  { id: "yukata", stage: "yukata", art: ring },
  { id: "goldfish-draw", stage: "matsuri", art: matsuri, placed: true },
  { id: "goldfish-play", stage: "matsuri", art: goldfish, placed: true },
  { id: "food-order", stage: "matsuri", art: matsuri, placed: true },
  { id: "food-carry", stage: "matsuri", art: matsuri, placed: true },
  { id: "food-eat", stage: "matsuri", art: matsuri, placed: true },
  { id: "evening", stage: "evening", art: matsuri },
  { id: "launch", stage: "matsuri", art: matsuri, placed: true },
  { id: "finale", stage: "finale", art: matsuri, placed: true },
  { id: "free", stage: "complete", art: goldfish }
];

describe("seasonal debug checkpoint saves", () => {
  it("all checkpoints round-trip with their stage, season month and prerequisites", () => {
    expect(new Set(CHECKPOINTS.map((entry) => entry.id)).size).toBe(CHECKPOINTS.length);
    for (const entry of CHECKPOINTS) {
      const save = sanitizeSeasonsSave(createCheckpointSave(entry, seasonsDefaults(4)));
      expect(save.stories[entry.season].stage, entry.id).toBe(entry.stage);
      expect(save.month, entry.id).toBe(entry.month);
      expect(entry.month, entry.id).toBe(entry.season === "spring" ? 4 : entry.season === "autumn" ? 10 : entry.season === "winter"
        ? (entry.stage === "complete" ? 1 : 12) : 8);
      expect(save.weather).toBe(entry.season === "winter" ? entry.weather : "sun");
      if (entry.season === "autumn" || entry.season === "winter") expect(save.stories.summer.done, entry.id).toBe(true);
      if (entry.season === "winter") expect(save.stories.autumn.done, entry.id).toBe(true);
      if (entry.season === "summer" || entry.season === "autumn") {
        expect(save.stories.spring.done).toBe(true);
        expect(save.geography.river?.v).toBe(2);
        expect(save.houses.slice(0, 2).every(Boolean)).toBe(true);
      }
    }
    for (const stage of SUMMER_STAGES) expect(CHECKPOINTS.some((entry) => entry.season === "summer" && entry.stage === stage)).toBe(true);
    // Winter (2026-12-28): every stage has a checkpoint, twelve in all.
    for (const stage of WINTER_STAGES) expect(CHECKPOINTS.some((entry) => entry.season === "winter" && entry.stage === stage), stage).toBe(true);
    expect(CHECKPOINTS.filter((entry) => entry.season === "winter")).toHaveLength(12);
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

  it.each(summerActivities)("seeds summer-$id with the activity's prerequisites", ({ id, stage, art, placed }) => {
    const checkpoint = target(`summer-${id}`);
    const save = sanitizeSeasonsSave(createCheckpointSave(checkpoint, seasonsDefaults(4)));
    const progress = save.stories.summer;
    expect(progress).toMatchObject({ stage, done: stage === "complete" });
    expect(Object.keys(save.creations).filter((key) => key.startsWith("summer-")).sort()).toEqual([...art].sort());
    expect(progress.data?.debugPlacement).toBe(placed ? checkpoint.id : undefined);
    expect(save.geography.lake).toEqual(art.includes("summer-lake") ? defaultLakeParams() : undefined);
    expect(progress.data?.ringMade).toBe(art.includes("summer-ring") ? true : undefined);
    expect(progress.data?.launchIntro).toBe(id === "launch" ? true : undefined);
    if (id.startsWith("food-")) expect(summerStalls(save)[0]).toMatchObject({ label: "strawberry", art: save.creations["summer-food-0"] });
    if (id === "lake-done") expect(progress.data?.namedLake).toBe(false);
  });

  it("reuses drawn goldfish and lake artwork only after those drawing checkpoints", () => {
    const source = createCheckpointSave(target("summer-free"), seasonsDefaults(4));
    source.creations["summer-goldfish"].lw = 23;
    source.creations["summer-lake"].lw = 16;
    expect(createCheckpointSave(target("summer-lake-draw"), source).geography.lake).toBeUndefined();
    expect(createCheckpointSave(target("summer-lake-done"), source).creations["summer-lake"].lw).toBe(16);
    expect(createCheckpointSave(target("summer-goldfish-draw"), source).creations["summer-goldfish"]).toBeUndefined();
    expect(createCheckpointSave(target("summer-goldfish-play"), source).creations["summer-goldfish"].lw).toBe(23);
  });
});
