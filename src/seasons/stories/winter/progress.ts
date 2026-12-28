/**
 * Winter story progress (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter"). Kept free of three.js and
 * story code: the save module (loaded by the browser specs in Node) sanitizes stages through it.
 *
 * arrival   Kai: "It's cold!" "I like winter." "I want to go skiing." — but there is no ski mountain
 * mountain  "Let's make a mountain!" — the child draws it (a saved mountain is reused); it rises behind the district
 * snow      "I want snow!" — the child's snowflake: snow covers the mountain
 * resort    "Let's make a ski lift!" — the child draws the lift chair; the resort is built in a cinematic
 * ski       The child draws skis; "Can you ski?" "Yes, I can." "Let's go skiing!" — the lift and the first run
 * sled      Emi and Ren on the sledding hill: the child draws a sled and races them
 * lodge     Warm up in the lodge: "What do you want?" "I want hot chocolate, please." "It's hot!"
 * festival  The snow festival: a snow sculpture, a snowman, the lanterns; then the evening festival
 * finale    The year's memories; spring returns; Cal and everyone say thank you
 * complete  Free play: every season is open, every creation stays
 */
import type { Season } from "../../calendar.ts";
import type { StoryProgress } from "../types.ts";

export const WINTER_STAGES = ["arrival", "mountain", "snow", "resort", "ski", "sled", "lodge", "festival", "finale", "complete"] as const;
export type WinterStage = typeof WINTER_STAGES[number];

/** Winter's own residents. Spring's residents (Emi, Ren, Haru) are borrowed, as in autumn. */
export const KAI = "kai";
export const YUKI = "winter-yuki";
export const EMI = "house-lot-1";
export const REN = "house-lot-2";
export const HARU = "spring-farmer";

/** Saved drawings (`creations`). The mountain key predates this story (Kai's 2026-12-10 winter story). */
export const WINTER_ART = {
  mountain: "winter-mountain",
  liftChair: "winter-lift-chair",
  skis: "winter-skis",
  sled: "winter-sled",
  sculpture: "winter-sculpture"
} as const;

/** Snow lanterns along the path (LANTERN_SPOTS in winter/layout.ts has this many). */
export const LANTERN_COUNT = 8;

/** Festival preparations (story data `prepared`): the sculpture, a snowman, the lanterns. */
export const FESTIVAL_TASKS = ["sculpture", "snowman", "lanterns"] as const;
export type FestivalTask = typeof FESTIVAL_TASKS[number];

export function winterStage(progress?: StoryProgress): WinterStage {
  return WINTER_STAGES.find((stage) => stage === progress?.stage) ?? "arrival";
}

export function atLeastWinter(stage: WinterStage, checkpoint: WinterStage) {
  return WINTER_STAGES.indexOf(stage) >= WINTER_STAGES.indexOf(checkpoint);
}

export function nextWinterStage(stage: WinterStage): WinterStage {
  return WINTER_STAGES[WINTER_STAGES.indexOf(stage) + 1] ?? "complete";
}

/** Winter's story opens once autumn is over (its finale completes autumn). */
export function winterAvailable(season: Season, save: { stories: Record<string, StoryProgress | undefined> }) {
  return season === "winter" && save.stories.autumn?.done === true;
}

/** The resort stands (in every season) once the construction cinematic has played. */
export function resortBuilt(progress?: StoryProgress) {
  return atLeastWinter(winterStage(progress), "ski");
}

/**
 * Where a story starts for a save that played Kai's older winter story (2026-12-10: mountain, then snow): a finished
 * one skips to the resort; a saved mountain skips the drawing (the story still asks for snow).
 */
export function legacyWinterStart(save: { stories: Record<string, StoryProgress | undefined>; creations: Record<string, unknown> }): WinterStage {
  if (save.stories["winter-ski"]?.done) return "resort";
  if (save.creations[WINTER_ART.mountain]) return "snow";
  return "arrival";
}

/** Festival preparations done so far (story data `prepared`). */
export function prepared(progress?: StoryProgress): FestivalTask[] {
  const raw = progress?.data?.prepared;
  return Array.isArray(raw) ? FESTIVAL_TASKS.filter((id) => raw.includes(id)) : [];
}

/** Lanterns lit so far (story data `lanterns`: indices into LANTERN_SPOTS). */
export function litLanterns(progress?: StoryProgress): number[] {
  const raw = progress?.data?.lanterns;
  return Array.isArray(raw) ? [...new Set(raw.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < LANTERN_COUNT))] : [];
}

export function festivalReady(progress: StoryProgress) {
  return prepared(progress).length === FESTIVAL_TASKS.length && litLanterns(progress).length === LANTERN_COUNT;
}

/** A full field reserves the oldest slot until the child accepts a new design. */
export function snowmanSlots<T>(saved: readonly T[], limit: number, replace: boolean) {
  if (saved.length < limit) return [...saved];
  return replace ? saved.slice(1) : null;
}

export function winterMarker(progress: StoryProgress, inside: boolean) {
  const stage = winterStage(progress);
  if (inside) return progress.data?.lodgeVisited || stage !== "lodge" ? null : YUKI;
  if (stage === "complete" || (stage === "festival" && progress.data?.lighting)) return null;
  if (stage === "sled") return EMI;
  if (stage === "lodge") return YUKI;
  return KAI;
}

/** The engine registers a start record even before the first visit to winter. */
export function winterStart(save: { stories: Record<string, StoryProgress | undefined>; creations: Record<string, unknown> }) {
  const stage = winterStage(save.stories.winter);
  if (stage === "mountain" && save.creations[WINTER_ART.mountain]) return "snow";
  return stage === "arrival" ? legacyWinterStart(save) : stage;
}

/** Spring's residents keep their winter routines through this story while it is available (as in autumn). */
export function winterBorrowedResident(season: Season, save: { stories: Record<string, StoryProgress | undefined>; houses: unknown[] }, id: string) {
  return winterAvailable(season, save) && (id === HARU || id === EMI || id === REN
    || (id === "house-lot-3" && !!save.houses[2]) || (id === "house-lot-4" && !!save.houses[3]));
}
