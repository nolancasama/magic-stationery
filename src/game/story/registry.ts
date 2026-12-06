import type { StoryId } from "../postgame.ts";
import { catAndBird } from "./catAndBird.ts";
import { hungryPanda } from "./hungryPanda.ts";
import { lostBalloon, type Story } from "./lostBalloon.ts";

export const STORIES: readonly Story[] = [lostBalloon, hungryPanda, catAndBird];

export function storyById(id: StoryId): Story {
  return STORIES.find((story) => story.id === id)!;
}

export function storyCoverColor(id: StoryId): string {
  return storyById(id).coverColor ?? "#36766a";
}
