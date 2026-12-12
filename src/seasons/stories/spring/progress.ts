import type { StoryProgress } from "../types.ts";

export const SPRING_STAGES = [
  "arrival", "river", "bridge", "arrivals", "houses", "sakura", "strawberries",
  "hungry", "hanami-rain", "picnic", "minigame", "closing", "complete"
] as const;

export type SpringStage = typeof SPRING_STAGES[number];

export function springStage(progress?: StoryProgress): SpringStage {
  const stage = SPRING_STAGES.find((stage) => stage === progress?.stage) ?? "arrival";
  return stage === "complete" && !progress?.done ? "closing" : stage;
}

export function nextSpringStage(stage: SpringStage): SpringStage {
  return SPRING_STAGES[SPRING_STAGES.indexOf(stage) + 1] ?? "complete";
}
