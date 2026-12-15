/** Debug save recipes. These never write storage or mutate the real save. */
import { artFromDrawing } from "../draw/art.ts";
import type { Month, Season } from "./calendar.ts";
import { seasonsDefaults, type SeasonsSave, type Weather } from "./save.ts";
import { RiverShape } from "./spring/river.ts";
import { HOUSE_STORY_IDS } from "./stories/ids.ts";
import { atLeastSummer, SUMMER_STAGES, type SummerStage } from "./stories/summer/progress.ts";
import {
  houseFixture, rainDrawing, sakuraDrawing, seedSummerStage, springBridgeArt,
  springFoodDrawing, springRiverFixture, springStrawberryDrawing, sunDrawing, swimmingRingDrawing
} from "./testArt.ts";

export interface DebugCheckpoint {
  id: string;
  season: Season;
  label: string;
  stage: string;
  data: Record<string, unknown>;
  month: Month;
  weather: Weather;
  seed(save: SeasonsSave): void;
}

interface Prerequisites {
  river?: boolean;
  bridge?: boolean;
  verified?: boolean;
  houses?: number;
  sakura?: boolean;
  strawberries?: boolean;
  food?: boolean;
  weather?: boolean;
}

const recipes = new Map<string, Prerequisites>();
const residents = { arrivalBus: true, arrivalAdmired: true, residentsArrived: true };
const grown = { ...residents, seasonQuiz: true, growth: 1, irrigated: true, harvestCount: 3,
  picked: 1, handedOver: true, handoverThanks: true };
const fed = { ...grown, foodRequestStarted: true, foodLabel: "apple", foodServed: true };
const laid = { ...fed, picnicLaid: true };
const played = { ...laid, minigameCompleted: true, best: 0, lastScore: 0 };

function springPrerequisites(save: SeasonsSave, needs: Prerequisites) {
  if (needs.river) {
    const fixture = springRiverFixture();
    save.creations["spring-river"] ??= fixture.art;
    save.geography.river ??= fixture.params;
  }
  if (needs.bridge && save.geography.river) {
    save.creations["spring-bridge"] ??= springBridgeArt(save.geography.river);
    save.geography.bridge ??= { v: 3, s: new RiverShape(save.geography.river).bridgeSite().s,
      verified: needs.verified === true };
    if (save.geography.bridge.v === 3) save.geography.bridge.verified = needs.verified === true;
  }
  for (let index = 0; index < (needs.houses ?? 0); index++) {
    save.houses[index] ??= houseFixture(index === 1 ? 2 : 1);
    save.stories[HOUSE_STORY_IDS[index]] = { stage: "complete", done: true };
  }
  if (needs.sakura) save.creations["spring-sakura"] ??= artFromDrawing(sakuraDrawing());
  if (needs.strawberries) save.creations["spring-strawberry"] ??= artFromDrawing(springStrawberryDrawing());
  if (needs.food) save.creations["spring-food"] ??= artFromDrawing(springFoodDrawing());
  if (needs.weather) {
    save.weatherDrawings.sun ??= artFromDrawing(sunDrawing());
    save.weatherDrawings.rain ??= artFromDrawing(rainDrawing());
  }
}

function checkpoint(id: string, season: Season, label: string, stage: string,
  data: Record<string, unknown>, needs: Prerequisites, extra?: (save: SeasonsSave) => Record<string, unknown>): DebugCheckpoint {
  const month = season === "spring" ? 4 : 8;
  recipes.set(id, needs);
  return { id, season, label, stage, data, month, weather: "sun", seed(save) {
    const foodLabel = save.stories.spring?.data?.foodLabel;
    springPrerequisites(save, needs);
    const generated = extra?.(save);
    save.visited = save.firstJourneyDone = save.calendarLessonDone = true;
    save.month = month;
    save.weather = "sun";
    save.seasonal[season] = { ...save.seasonal[season], visited: true, weather: "sun" };
    save.stories[season] = { stage, done: stage === "complete", data: { ...generated, ...data } };
    if (season === "spring" && needs.food && typeof foodLabel === "string") save.stories.spring.data!.foodLabel = foodLabel;
    save.calendarUnlocked = season === "summer" || stage === "complete";
  } };
}

const river = { river: true };
const bridge = { ...river, bridge: true, verified: true };
const houses = { ...bridge, houses: 2 };
const grove = { ...houses, sakura: true };
const berries = { ...grove, strawberries: true };
const picnic = { ...berries, food: true, weather: true };

export const SPRING_CHECKPOINTS: readonly DebugCheckpoint[] = [
  checkpoint("spring-arrival", "spring", "Initial arrival", "arrival", {}, {}),
  checkpoint("spring-river-drawing", "spring", "River drawing", "river", {}, {}),
  // Normal loading restores saved river art before the story starts, so replay must begin at drawing.
  checkpoint("spring-river-cinematic", "spring", "River creation cinematic (from river drawing)", "river", {}, {}),
  checkpoint("spring-bridge-drawing", "spring", "Bridge construction (bridge drawing)", "bridge", { bridgeAsked: true }, river),
  checkpoint("spring-bridge-test", "spring", "Bridge crossing test", "bridge", { bridgeAsked: true }, { ...bridge, verified: false }),
  checkpoint("spring-haru-crossing", "spring", "Haru's crossing and reaction", "bridge", { bridgeAsked: true }, bridge),
  checkpoint("spring-resident-arrival", "spring", "Emi and Ren's arrival", "arrivals", {}, bridge),
  // House move-in has no saved boundary: drawing/building the requested house precedes its move-in.
  checkpoint("spring-first-house", "spring", "First house construction / move-in", "houses", residents, bridge),
  checkpoint("spring-second-house", "spring", "Second house construction / move-in", "houses", residents, { ...bridge, houses: 1 }),
  checkpoint("spring-gathering", "spring", "Riverside gathering", "gather", residents, houses),
  checkpoint("spring-sakura", "spring", "Cherry blossom creation", "sakura", residents, houses),
  checkpoint("spring-strawberries", "spring", "Strawberry creation and harvesting", "strawberries", { ...residents, seasonQuiz: true }, grove),
  checkpoint("spring-strawberry-handover", "spring", "Strawberry handover", "strawberries",
    { ...grown, handedOver: false, handoverThanks: false }, berries),
  checkpoint("spring-food", "spring", "Picnic food creation", "hungry", grown, berries),
  checkpoint("spring-picnic-arrival", "spring", "Picnic arrival cinematic", "picnic", { ...fed, picnicLaid: false }, picnic),
  checkpoint("spring-minigame", "spring", "Let's Eat minigame", "minigame", laid, picnic),
  // Celebration runs only immediately after the eating game; no separate resumable flag exists.
  checkpoint("spring-picnic-celebration", "spring", "Picnic completion celebration (from Let's Eat game)", "minigame", laid, picnic),
  // The shower and sunshine request share one resumable block, before the orbit and rain begins.
  checkpoint("spring-rain", "spring", "Rain sequence (from finale start)", "finale", { ...played, sunshine: false }, picnic),
  checkpoint("spring-sunshine", "spring", "Sunshine sequence (from finale start)", "finale", { ...played, sunshine: false }, picnic),
  // sunshine is saved after the weather request; this resumes before the pullback and summer offer.
  checkpoint("spring-finale", "spring", "Spring finale", "finale", { ...played, sunshine: true }, picnic),
  checkpoint("spring-transition", "spring", "Spring-to-summer transition", "finale",
    { ...played, sunshine: true, summerAccepted: true, springCompleted: true }, picnic),
  checkpoint("spring-complete", "spring", "Completed spring", "complete",
    { ...played, sunshine: true, springCompleted: true, finaleBeat: "complete" }, picnic)
];

const summerLabels: Record<SummerStage, string> = {
  arrival: "Initial arrival", lake: "Lake creation", swim: "Swimming ring creation",
  festival: "Festival preparation", yukata: "Yukata creation", food: "Food creation", stalls: "Food stalls",
  fireworks: "Firework creation", evening: "Evening transition", matsuri: "Matsuri",
  finale: "Fireworks finale", complete: "Completed summer"
};

function summerCheckpoint(stage: SummerStage, swimming = false) {
  const id = swimming ? "summer-swimming" : `summer-${stage}`;
  const data: Record<string, unknown> = swimming ? { ringMade: true } : {};
  if (atLeastSummer(stage, "swim")) data.namedLake = true;
  if (atLeastSummer(stage, "festival")) data.ringMade = true;
  if (atLeastSummer(stage, "yukata")) data.festivalSetUp = true;
  if (atLeastSummer(stage, "evening")) data.fireworksDone = true;
  return checkpoint(id, "summer", swimming ? "Swimming (before Emi joins the lake)" : summerLabels[stage], stage, data, picnic,
    (save) => {
      const previous = save.stories.summer?.data;
      const retained: Record<string, unknown> = {};
      for (const key of ["food0", "food1", "yukataBase", "yukataObi"]) if (previous?.[key] !== undefined) retained[key] = previous[key];
      save.stories.summer = { stage, done: false, data: retained };
      const generated = seedSummerStage(save, stage);
      if (swimming) {
        save.creations["summer-ring"] ??= artFromDrawing(swimmingRingDrawing());
      }
      return generated;
    });
}

export const SUMMER_CHECKPOINTS: readonly DebugCheckpoint[] = SUMMER_STAGES.flatMap((stage) =>
  stage === "swim" ? [summerCheckpoint(stage), summerCheckpoint(stage, true)] : [summerCheckpoint(stage)]);

/** Additional seasons can supply ordered groups without changing the selector or storage workflow. */
export const CHECKPOINTS_BY_SEASON: Partial<Record<Season, readonly DebugCheckpoint[]>> = {
  spring: SPRING_CHECKPOINTS, summer: SUMMER_CHECKPOINTS
};
export const DEBUG_CHECKPOINTS: readonly DebugCheckpoint[] = Object.values(CHECKPOINTS_BY_SEASON).flat();
export const CHECKPOINTS = DEBUG_CHECKPOINTS;

/**
 * Project only prerequisites from the original save into a fresh sandbox. Future art stays in the backup,
 * so going back to a drawing beat does not skip it. Existing prerequisite art is reused without alteration.
 * Callers pass the backed-up art plus any newer sandbox drawings; projection removes future prerequisites.
 */
export function createCheckpointSave(target: DebugCheckpoint, source: SeasonsSave): SeasonsSave {
  const save = seasonsDefaults(target.month);
  const needs = recipes.get(target.id) ?? {};
  const copy = (key: string, wanted: boolean | undefined) => {
    if (wanted && source.creations[key]) save.creations[key] = structuredClone(source.creations[key]);
  };
  copy("spring-river", needs.river);
  // A legacy side-view bridge is not v3 crossing-test ink; leave it in the backup for that test only.
  const compatibleBridge = target.id !== "spring-bridge-test" || source.geography.bridge?.v === 3;
  copy("spring-bridge", needs.bridge && compatibleBridge);
  copy("spring-sakura", needs.sakura);
  copy("spring-strawberry", needs.strawberries);
  copy("spring-food", needs.food);
  if (needs.river && source.geography.river) save.geography.river = structuredClone(source.geography.river);
  if (needs.bridge && compatibleBridge && source.geography.bridge) {
    save.geography.bridge = structuredClone(source.geography.bridge);
    // Structural verification is story progress, not artwork; replay the chosen verification boundary.
    if (save.geography.bridge.v === 3) save.geography.bridge.verified = needs.verified === true;
  }
  for (let i = 0; i < (needs.houses ?? 0); i++) save.houses[i] = structuredClone(source.houses[i] ?? null);
  if (needs.weather) save.weatherDrawings = structuredClone(source.weatherDrawings);
  if (needs.food && typeof source.stories.spring?.data?.foodLabel === "string") {
    save.stories.spring = { stage: "complete", done: true, data: { foodLabel: source.stories.spring.data.foodLabel } };
  }
  if (target.season === "summer") {
    const before = SUMMER_STAGES.indexOf(target.stage as SummerStage);
    const keys: [SummerStage, string[]][] = [
      ["swim", ["summer-lake"]], ["festival", ["summer-ring"]], ["food", ["summer-yukata"]],
      ["stalls", ["summer-food-0"]], ["fireworks", ["summer-food-1"]],
      ["evening", ["summer-firework-0", "summer-firework-1", "summer-firework-2"]]
    ];
    for (const [stage, artKeys] of keys) for (const key of artKeys) copy(key, before >= SUMMER_STAGES.indexOf(stage));
    copy("summer-ring", target.id === "summer-swimming");
    if (before >= SUMMER_STAGES.indexOf("swim") && source.geography.lake) save.geography.lake = structuredClone(source.geography.lake);
    // Art labels and cloth colours belong to retained art; do not carry future completion flags forward.
    const old = source.stories.summer?.data;
    const data: Record<string, unknown> = {};
    for (const key of ["food0", "food1", "yukataBase", "yukataObi"]) if (old?.[key] !== undefined) data[key] = old[key];
    save.stories.summer = { stage: target.stage, done: false, data };
  }
  target.seed(save);
  return save;
}
