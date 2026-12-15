import type { StoryProgress } from "../types.ts";

export const SPRING_STAGES = [
  "arrival", "river", "bridge", "arrivals", "houses", "gather", "sakura", "strawberries",
  "hungry", "picnic", "minigame", "finale", "complete"
] as const;

export type SpringStage = typeof SPRING_STAGES[number];

export function springStage(progress?: StoryProgress): SpringStage {
  if (progress?.stage === "hanami-rain") return "picnic";
  if (progress?.stage === "closing") return "finale";
  return SPRING_STAGES.find((stage) => stage === progress?.stage) ?? "arrival";
}

export function automaticSpringStage(stage: SpringStage) {
  return stage === "gather" || stage === "finale";
}

/** Once the cherry blossoms are planted, Emi and Ren chat when tapped away from home (2026-12-15 §9). */
export function springChatStage(progress?: StoryProgress) {
  const stage = springStage(progress);
  return atLeast(stage, "strawberries") && stage !== "finale";
}

export function atLeast(stage: SpringStage, checkpoint: SpringStage) {
  return SPRING_STAGES.indexOf(stage) >= SPRING_STAGES.indexOf(checkpoint);
}

export const strawberryAnswers = ["onePlease", "twoPlease", "threePlease", "fourPlease", "fivePlease"] as const;

export function strawberryCount(answer: string) {
  return strawberryAnswers.findIndex((option) => option === answer) + 1;
}

export function savedStrawberryCount(value: unknown) {
  return typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= strawberryAnswers.length ? value : 0;
}

export function checkpoint(ctx: { progress: StoryProgress; setStage(stage: string, data: Record<string, unknown>): void },
  data: Record<string, unknown>) {
  ctx.setStage(ctx.progress.stage, { ...ctx.progress.data, ...data });
}

export function nextSpringStage(stage: SpringStage): SpringStage {
  return SPRING_STAGES[SPRING_STAGES.indexOf(stage) + 1] ?? "complete";
}
