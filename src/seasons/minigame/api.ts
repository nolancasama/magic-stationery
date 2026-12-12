/**
 * Frozen interface for the hanami eating minigame and the picnic food sources (2026-12-12).
 * Implemented by the minigame slice; called by the spring story chain.
 */
import type { Art } from "../../draw/art.ts";
import type { Look } from "../../world/characters.ts";

/** One thing that flies at the player's head. `art` null uses a simple generated picture of `kind`. */
export interface EatingItem { art: Art | null; label: string; edible: boolean; kind: string }

export interface EatingGameOptions {
  /** At least one edible item; non-food items are optional (fallbacks are added if missing). */
  items: EatingItem[];
  /** The player's look, for the big head on the right. */
  player: Look;
  /** Previous best score (shown, and beaten for a "New best!"). */
  best: number;
  /** Round length in seconds (45–60). */
  seconds?: number;
  /** Speech: the minigame never overlaps two lines; it calls this and waits for it to resolve. */
  speak?(en: string): Promise<void> | void;
}

export interface EatingGameResult {
  score: number;
  eaten: number;
  mistakes: number;
  best: number;
  /** False when the child chose "Stop" before the round ended (the story still continues). */
  finished: boolean;
}

/** Mounts a full-screen overlay into `host`, plays rounds until the child continues, and removes it. */
export type RunEatingGame = (host: HTMLElement, opts: EatingGameOptions) => Promise<EatingGameResult>;

/** Picnic/minigame sources: spring creations plus read-only imports from the original town save. */
export interface FoodSources {
  /** Edible drawings (spring strawberry, the hungry resident's food, original-town food). */
  food: EatingItem[];
  /** Non-food drawings from the original town (toys, stationery, ...). */
  things: EatingItem[];
}
