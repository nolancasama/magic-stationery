import type { RunEatingGame } from "./api.ts";
export type { EatingGameOptions, EatingGameResult, EatingItem, FoodSources, RunEatingGame } from "./api.ts";

/** INTERFACE STUB (2026-12-12): the minigame slice replaces this with the real overlay. */
export const runEatingGame: RunEatingGame = async (_host, opts) =>
  ({ score: 0, eaten: 0, mistakes: 0, best: opts.best, finished: true });
