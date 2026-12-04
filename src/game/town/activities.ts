import type { Game } from "../game.ts";
import * as flowers from "./flowers.ts";
import * as bus from "./bus.ts";
import * as cat from "./cat.ts";
import * as bike from "./bike.ts";

export type TownActivity = "flowers" | "bus" | "cat" | "bike";

export const TOWN_ACTIVITIES: Record<TownActivity, (g: Game, spotIndex: number) => Promise<void>> = {
  flowers: flowers.run, bus: bus.run, cat: cat.run, bike: bike.run
};

export const TOWN_ACTIVITY_MODULES = [flowers, bus, cat, bike] as const;
/** Same order as TOWN_ACTIVITY_MODULES. */
export const TOWN_ACTIVITY_NAMES: readonly TownActivity[] = ["flowers", "bus", "cat", "bike"];
