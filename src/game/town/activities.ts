import type { Game } from "../game.ts";
import * as flowers from "./flowers.ts";
import * as bus from "./bus.ts";
import * as bike from "./bike.ts";
import * as pets from "./pets.ts";

export type TownActivity = "flowers" | "bus" | "bike";

export const TOWN_ACTIVITIES: Record<TownActivity, (g: Game, spotIndex: number) => Promise<void>> = {
  flowers: flowers.run, bus: bus.run, bike: bike.run
};

export const TOWN_ACTIVITY_MODULES = [flowers, bus, bike, pets] as const;
/** Same order as the spot-backed modules; pets have no activity spot or star. */
export const TOWN_ACTIVITY_NAMES: readonly TownActivity[] = ["flowers", "bus", "bike"];
