import type { Season } from "../../calendar.ts";
import type { SeasonsSave } from "../../save.ts";
import { HOUSE_STORY_IDS } from "../ids.ts";
import { springStage } from "../spring/progress.ts";
import type { StoryProgress } from "../types.ts";

export const SUMMER_STAGES = [
  "arrival", "lake", "swim", "festival", "yukata", "food", "stalls", "fireworks", "evening", "matsuri", "finale", "complete"
] as const;
export type SummerStage = typeof SUMMER_STAGES[number];
export const [EMI, REN] = HOUSE_STORY_IDS;
export const HARU = "spring-farmer";
export const KEEPERS = ["summer-aki", "summer-mio", "summer-kai"] as const;
export const SORA = "summer-sora";
export const TAKA = "summer-taka";
export const FESTIVAL_KEEPERS = [...KEEPERS, SORA, TAKA] as const;
export const MAX_FIREWORKS = 3;
export const fireworkKey = (index: number) => `summer-firework-${index}`;

export function summerStage(progress?: StoryProgress): SummerStage {
  return SUMMER_STAGES.find((stage) => stage === progress?.stage) ?? "arrival";
}

export function atLeastSummer(stage: SummerStage, checkpoint: SummerStage) {
  return SUMMER_STAGES.indexOf(stage) >= SUMMER_STAGES.indexOf(checkpoint);
}

export function nextSummerStage(stage: SummerStage): SummerStage {
  return SUMMER_STAGES[SUMMER_STAGES.indexOf(stage) + 1] ?? "complete";
}

export function summerAvailable(season: Season, save: SeasonsSave) {
  return season === "summer" && springStage(save.stories.spring) === "complete";
}

export function summerBorrowedResident(season: Season, save: SeasonsSave, id: string) {
  return summerAvailable(season, save) && (id === HARU || HOUSE_STORY_IDS.some((house, index) =>
    house === id && (index < 2 || !!save.houses[index])));
}

export function summerPresentation(stage: SummerStage, freePlayNight = false) {
  const evening = stage === "complete" ? freePlayNight : atLeastSummer(stage, "evening");
  return {
    lakeside: atLeastSummer(stage, "swim") && !evening,
    stalls: atLeastSummer(stage, "festival"),
    open: atLeastSummer(stage, "evening"),
    evening
  };
}

export function fireworkArt(save: SeasonsSave) {
  return Array.from({ length: MAX_FIREWORKS }, (_, i) => save.creations[fireworkKey(i)]).filter(Boolean);
}
