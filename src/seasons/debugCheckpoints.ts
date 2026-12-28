/** Debug save recipes. These never write storage or mutate the real save. */
import { artFromDrawing } from "../draw/art.ts";
import type { Month, Season } from "./calendar.ts";
import { isFoodLabel } from "./food.ts";
import { seasonsDefaults, type SeasonsSave, type Weather } from "./save.ts";
import { RiverShape } from "./spring/river.ts";
import { HOUSE_STORY_IDS } from "./stories/ids.ts";
import { atLeastSummer, type SummerStage } from "./stories/summer/progress.ts";
import { atLeastAutumn, HARVEST_ORDERS, PRODUCE, produceKey, type AutumnStage } from "./stories/autumn/progress.ts";
import { defaultWaterfallParams } from "./autumn/waterfall.ts";
import { atLeastWinter, FESTIVAL_TASKS, LANTERN_COUNT, WINTER_ART, type WinterStage } from "./stories/winter/progress.ts";
import {
  appleDrawing, goldfishDrawing, liftChairDrawing, mountainDrawing, skisDrawing, sledDrawing, snowflakeDrawing, snowRabbitDrawing, houseFixture, pumpkinDrawing, scarfPatternDrawing, sweetPotatoDrawing, rainDrawing, sakuraDrawing, seedSummerStage, springBridgeArt,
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
  const month = season === "spring" ? 4 : season === "autumn" ? 10 : season === "winter" ? 12 : 8;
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
    save.calendarUnlocked = season !== "spring" || stage === "complete";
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

function summerCheckpoint(stage: SummerStage, id = `summer-${stage}`, label = summerLabels[stage],
  data: Record<string, unknown> = {}) {
  const stageData = {
    ...(atLeastSummer(stage, "swim") && { namedLake: true }),
    ...(atLeastSummer(stage, "festival") && { ringMade: true }),
    ...(atLeastSummer(stage, "yukata") && { festivalSetUp: true }),
    ...(atLeastSummer(stage, "evening") && { fireworksDone: true }),
    ...data
  };
  return checkpoint(id, "summer", label, stage, stageData, picnic, (save) => {
    if (id.startsWith("summer-food-") && save.creations["summer-food-0"]) {
      const label = save.stories.summer?.data?.food0;
      // A legacy unlabelled drawing cannot be ordered. Seed the sandbox stall with a known food.
      if (typeof label !== "string" || !isFoodLabel(label)) delete save.creations["summer-food-0"];
    }
    // Only the naming conversation remains at the lake-built checkpoint.
    const generated = seedSummerStage(save, id === "summer-lake-done" ? "swim" : stage);
    if (id === "summer-swimming") save.creations["summer-ring"] ??= artFromDrawing(swimmingRingDrawing());
    if (id === "summer-goldfish-play" || id === "summer-free") {
      save.creations["summer-goldfish"] ??= artFromDrawing(goldfishDrawing());
    }
    return generated;
  });
}

const placedSummerCheckpoint = (stage: SummerStage, id: string, label: string, data?: Record<string, unknown>) =>
  summerCheckpoint(stage, id, label, { ...data, debugPlacement: id });

export const SUMMER_CHECKPOINTS: readonly DebugCheckpoint[] = [
  summerCheckpoint("arrival"),
  summerCheckpoint("lake"),
  summerCheckpoint("lake", "summer-lake-draw", "Draw the lake"),
  summerCheckpoint("lake", "summer-lake-done", "Name the lake", { namedLake: false }),
  summerCheckpoint("swim"),
  summerCheckpoint("swim", "summer-ring", "Draw a swimming ring"),
  summerCheckpoint("swim", "summer-swimming", "Swimming (before Emi joins the lake)", { ringMade: true }),
  placedSummerCheckpoint("festival", "summer-player-swim", "Swim in the lake"),
  summerCheckpoint("festival"),
  summerCheckpoint("festival", "summer-prep", "Plan the festival"),
  summerCheckpoint("yukata"),
  summerCheckpoint("food"),
  summerCheckpoint("stalls"),
  placedSummerCheckpoint("stalls", "summer-grounds", "East festival grounds in daylight"),
  summerCheckpoint("fireworks"),
  summerCheckpoint("evening"),
  placedSummerCheckpoint("matsuri", "summer-matsuri", summerLabels.matsuri),
  placedSummerCheckpoint("matsuri", "summer-goldfish-draw", "Draw a goldfish with Sora"),
  placedSummerCheckpoint("matsuri", "summer-goldfish-play", "Scoop goldfish with Sora"),
  placedSummerCheckpoint("matsuri", "summer-food-order", "Order festival food"),
  placedSummerCheckpoint("matsuri", "summer-food-carry", "Carry festival food"),
  placedSummerCheckpoint("matsuri", "summer-food-eat", "Eat on a festival bench"),
  placedSummerCheckpoint("matsuri", "summer-launch", "Launch fireworks with Taka", { launchIntro: true }),
  placedSummerCheckpoint("finale", "summer-finale", summerLabels.finale),
  summerCheckpoint("complete"),
  summerCheckpoint("complete", "summer-free", "Summer free play")
];

const autumnLabels: Record<AutumnStage, string> = {
  arrival: "Autumn arrival", trail: "Mountain trail", waterfall: "Waterfall request", harvest: "Harvest",
  clothes: "Scarf for Emi", finale: "Autumn finale", complete: "Completed autumn"
};

/** A summer-complete October town plus the autumn work done before `stage` (waterfall, produce, scarf). */
function autumnCheckpoint(stage: AutumnStage, id = `autumn-${stage}`, label = autumnLabels[stage], data: Record<string, unknown> = {},
  options: { waterfall?: boolean } = {}) {
  const stageData: Record<string, unknown> = {
    ...(atLeastAutumn(stage, "harvest") && { missingAsked: true, waterfallMade: true }),
    ...(atLeastAutumn(stage, "clothes") && { delivered: HARVEST_ORDERS.map((order) => order.produce) }),
    ...data
  };
  return checkpoint(id, "autumn", label, stage, stageData, picnic, (save) => {
    const summer = seedSummerStage(save, "complete");
    save.stories.summer = { stage: "complete", done: true, data: { ...summer, fireworksDone: true, finaleSeen: true } };
    if (atLeastAutumn(stage, "harvest") || options.waterfall) {
      save.geography.waterfall ??= defaultWaterfallParams();
      save.creations["autumn-waterfall"] ??= artFromDrawing(sunDrawing("#2f78b7"));
    }
    if (atLeastAutumn(stage, "clothes")) {
      const art = { apple: appleDrawing, sweetPotato: sweetPotatoDrawing, pumpkin: pumpkinDrawing };
      for (const produce of PRODUCE) save.creations[produceKey(produce)] ??= artFromDrawing(art[produce]());
    }
    if (atLeastAutumn(stage, "finale")) save.creations["autumn-scarf"] ??= artFromDrawing(scarfPatternDrawing());
    // Found leaves and a kept scarf's colour come from the projected save (createCheckpointSave).
    const kept = save.stories.autumn?.data ?? {};
    return { ...(Array.isArray(kept.leaves) && { leaves: kept.leaves }),
      ...(atLeastAutumn(stage, "finale") && { scarfColour: typeof kept.scarfColour === "string" ? kept.scarfColour : "#c0392b" }) };
  });
}

const placedAutumnCheckpoint = (stage: AutumnStage, id: string, label: string, data?: Record<string, unknown>, options?: { waterfall?: boolean }) =>
  autumnCheckpoint(stage, id, label, { ...data, debugPlacement: id }, options);

/** The eight beats the autumn plan asks for, plus the scarf and free play. Valley ones walk the child up the trail. */
export const AUTUMN_CHECKPOINTS: readonly DebugCheckpoint[] = [
  placedAutumnCheckpoint("arrival", "autumn-arrival", "Autumn arrival (Ren by the trail)"),
  placedAutumnCheckpoint("trail", "autumn-valley-entrance", "Valley entrance (Ren's welcome)"),
  placedAutumnCheckpoint("waterfall", "autumn-valley-dry", "Valley before restoration"),
  placedAutumnCheckpoint("waterfall", "autumn-waterfall-drawing", "Waterfall drawing", { missingAsked: true }),
  placedAutumnCheckpoint("waterfall", "autumn-waterfall-cinematic", "Waterfall restoration cinematic", { missingAsked: true }, { waterfall: true }),
  placedAutumnCheckpoint("harvest", "autumn-valley-restored", "Completed valley"),
  placedAutumnCheckpoint("harvest", "autumn-harvest", "Harvest at the farm"),
  autumnCheckpoint("clothes"),
  placedAutumnCheckpoint("finale", "autumn-finale", "Autumn finale (valley gathering)"),
  placedAutumnCheckpoint("complete", "autumn-free", "Autumn free play (valley)")
];

const winterLabels: Record<WinterStage, string> = {
  arrival: "Winter arrival (Kai)", mountain: "Mountain creation", snow: "Snowfall on the mountain", resort: "Resort opening (lift chair)",
  ski: "Ski lift and skis", sled: "Sledding with Emi and Ren", lodge: "Mountain lodge", festival: "Snow festival preparations",
  finale: "Year finale", complete: "Completed winter"
};

/** An autumn-complete December town plus the winter work done before `stage` (2026-12-28). */
function winterCheckpoint(stage: WinterStage, id = `winter-${stage}`, label = winterLabels[stage], data: Record<string, unknown> = {},
  month: Month = 12) {
  const stageData: Record<string, unknown> = {
    ...(atLeastWinter(stage, "mountain") && { kaiAsked: true }),
    ...(atLeastWinter(stage, "sled") && { skied: true, runs: 1 }),
    ...(atLeastWinter(stage, "lodge") && { sledRaces: 1 }),
    ...(atLeastWinter(stage, "festival") && { lodgeVisited: true }),
    ...(atLeastWinter(stage, "finale") && { prepared: [...FESTIVAL_TASKS], lanterns: Array.from({ length: LANTERN_COUNT }, (_, i) => i), evening: true }),
    ...data
  };
  const base = checkpoint(id, "winter", label, stage, stageData, picnic, (save) => {
    const summer = seedSummerStage(save, "complete");
    save.stories.summer = { stage: "complete", done: true, data: { ...summer, fireworksDone: true, finaleSeen: true } };
    save.geography.waterfall ??= defaultWaterfallParams();
    save.creations["autumn-waterfall"] ??= artFromDrawing(sunDrawing("#2f78b7"));
    const produce = { apple: appleDrawing, sweetPotato: sweetPotatoDrawing, pumpkin: pumpkinDrawing };
    for (const id of PRODUCE) save.creations[produceKey(id)] ??= artFromDrawing(produce[id]());
    save.creations["autumn-scarf"] ??= artFromDrawing(scarfPatternDrawing());
    save.stories.autumn = { stage: "complete", done: true, data: { scarfColour: "#c0392b", delivered: [...PRODUCE] } };
    if (atLeastWinter(stage, "snow")) save.creations[WINTER_ART.mountain] ??= artFromDrawing(mountainDrawing());
    if (atLeastWinter(stage, "resort")) save.weatherDrawings.snowflake ??= artFromDrawing(snowflakeDrawing());
    if (atLeastWinter(stage, "ski")) save.creations[WINTER_ART.liftChair] ??= artFromDrawing(liftChairDrawing());
    if (atLeastWinter(stage, "sled") || id === "winter-skiing") save.creations[WINTER_ART.skis] ??= artFromDrawing(skisDrawing());
    if (atLeastWinter(stage, "lodge")) save.creations[WINTER_ART.sled] ??= artFromDrawing(sledDrawing());
    if (atLeastWinter(stage, "finale") || id === "winter-snowman") save.creations[WINTER_ART.sculpture] ??= artFromDrawing(snowRabbitDrawing());
    return {};
  });
  const weather: Weather = atLeastWinter(stage, "resort") ? "snowflake" : "cloud";
  return { ...base, month, weather, seed(save: SeasonsSave) {
    base.seed(save);
    save.month = month;
    save.weather = weather;
    save.seasonal.winter = { ...save.seasonal.winter, visited: true, weather };
    // Snow lies on the ground once winter has begun (the lapse); the mountain's own snow comes with the story.
    save.seasonal.winter.data = { ...save.seasonal.winter.data, snow: atLeastWinter(stage, "resort") ? 1 : 0.6 };
  } } satisfies DebugCheckpoint;
}

const placedWinterCheckpoint = (stage: WinterStage, id: string, label: string, data?: Record<string, unknown>, month?: Month) =>
  winterCheckpoint(stage, id, label, { ...data, debugPlacement: id }, month);

/** The twelve winter beats the plan asks for (2026-12-28). */
export const WINTER_CHECKPOINTS: readonly DebugCheckpoint[] = [
  placedWinterCheckpoint("arrival", "winter-arrival", winterLabels.arrival),
  placedWinterCheckpoint("mountain", "winter-mountain", winterLabels.mountain),
  placedWinterCheckpoint("snow", "winter-snowfall", winterLabels.snow),
  placedWinterCheckpoint("resort", "winter-resort", winterLabels.resort),
  placedWinterCheckpoint("ski", "winter-lift", "Ski lift (skis drawn)", { skisAsked: true }),
  placedWinterCheckpoint("ski", "winter-skiing", "Skiing (first run)", { skisAsked: true, canSki: true }),
  placedWinterCheckpoint("sled", "winter-sledding", winterLabels.sled),
  placedWinterCheckpoint("lodge", "winter-lodge", winterLabels.lodge),
  placedWinterCheckpoint("festival", "winter-snowman", "Snowman construction (festival)", { prepared: ["sculpture"] }),
  placedWinterCheckpoint("festival", "winter-festival", "Snow festival evening", { prepared: [...FESTIVAL_TASKS],
    lanterns: Array.from({ length: LANTERN_COUNT }, (_, i) => i) }),
  placedWinterCheckpoint("finale", "winter-finale", winterLabels.finale),
  placedWinterCheckpoint("complete", "winter-free", "Four seasons free play", {}, 1)
];

/** Additional seasons can supply ordered groups without changing the selector or storage workflow. */
export const CHECKPOINTS_BY_SEASON: Partial<Record<Season, readonly DebugCheckpoint[]>> = {
  spring: SPRING_CHECKPOINTS, summer: SUMMER_CHECKPOINTS, autumn: AUTUMN_CHECKPOINTS, winter: WINTER_CHECKPOINTS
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
    const stage = target.stage as SummerStage;
    const keys: [SummerStage, string[]][] = [
      ["festival", ["summer-ring"]], ["food", ["summer-yukata"]],
      ["stalls", ["summer-food-0"]], ["fireworks", ["summer-food-1"]],
      ["evening", ["summer-firework-0", "summer-firework-1", "summer-firework-2"]]
    ];
    for (const [from, artKeys] of keys) for (const key of artKeys) copy(key, atLeastSummer(stage, from));
    copy("summer-ring", target.id === "summer-swimming");
    copy("summer-goldfish", target.id === "summer-goldfish-play" || target.id === "summer-free");
    if (atLeastSummer(stage, "swim") || target.id === "summer-lake-done") {
      if (source.geography.lake) save.geography.lake = structuredClone(source.geography.lake);
      copy("summer-lake", true);
    }
    // Art labels and cloth colours belong to retained art; do not carry future completion flags forward.
    const old = source.stories.summer?.data;
    const data: Record<string, unknown> = {};
    for (const key of ["food0", "food1", "yukataBase", "yukataObi"]) if (old?.[key] !== undefined) data[key] = old[key];
    save.stories.summer = { stage: target.stage, done: false, data };
  }
  if (target.season === "autumn") {
    const stage = target.stage as AutumnStage;
    if (atLeastAutumn(stage, "harvest")) {
      if (source.geography.waterfall) save.geography.waterfall = structuredClone(source.geography.waterfall);
      copy("autumn-waterfall", true);
    }
    if (atLeastAutumn(stage, "clothes")) for (const produce of PRODUCE) copy(produceKey(produce), true);
    if (atLeastAutumn(stage, "finale")) copy("autumn-scarf", true);
    const old = source.stories.autumn?.data;
    const data: Record<string, unknown> = {};
    for (const key of ["leaves", ...(atLeastAutumn(stage, "finale") ? ["scarfColour"] : [])]) if (old?.[key] !== undefined) data[key] = old[key];
    save.stories.autumn = { stage, done: false, data };
  }
  if (target.season === "winter") {
    // Earlier seasons' drawings and the winter work before this beat come from the backed-up save when present.
    const stage = target.stage as WinterStage;
    for (const key of ["autumn-waterfall", "autumn-scarf", ...PRODUCE.map(produceKey)]) copy(key, true);
    if (source.geography.waterfall) save.geography.waterfall = structuredClone(source.geography.waterfall);
    copy(WINTER_ART.mountain, atLeastWinter(stage, "snow"));
    copy(WINTER_ART.liftChair, atLeastWinter(stage, "ski"));
    copy(WINTER_ART.skis, atLeastWinter(stage, "sled") || target.id === "winter-skiing");
    copy(WINTER_ART.sled, atLeastWinter(stage, "lodge"));
    copy(WINTER_ART.sculpture, atLeastWinter(stage, "finale") || target.id === "winter-snowman");
    if (atLeastWinter(stage, "festival")) save.snowmen = structuredClone(source.snowmen);
  }
  target.seed(save);
  return save;
}
