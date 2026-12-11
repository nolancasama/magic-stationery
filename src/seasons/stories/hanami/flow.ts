import type { StoryProgress } from "../types.ts";

export const FAMILY_IDS = ["hanami-parent", "hanami-child-a", "hanami-child-b"] as const;
export const FOOD = [
  { id: "sandwich", resident: FAMILY_IDS[1], line: "I'm hungry. I want a sandwich.", ja: "おなかがすいた。サンドイッチがほしいな。" },
  { id: "strawberry", resident: FAMILY_IDS[2], line: "I want strawberries.", ja: "いちごがほしいな。" },
  { id: "juice", resident: FAMILY_IDS[0], line: "I'm thirsty. I want juice.", ja: "のどがかわいた。ジュースがほしいな。" },
  { id: "rice-ball", resident: FAMILY_IDS[2], line: "I want a rice ball.", ja: "おにぎりがほしいな。" }
] as const;

export function foodTurn(progress: StoryProgress): number {
  const n = progress.data?.food;
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < FOOD.length ? n : 0;
}

export function waitingFamily(progress: StoryProgress): string | null {
  if (progress.done) return null;
  if (progress.stage === "food") return FOOD[foodTurn(progress)].resident;
  return progress.stage === "rain" || progress.stage === "picnic" ? FAMILY_IDS[0] : FAMILY_IDS[1];
}

export function picnicWeather(weather: string): boolean {
  return weather !== "rain" && weather !== "snowflake" && weather !== "lightning";
}
