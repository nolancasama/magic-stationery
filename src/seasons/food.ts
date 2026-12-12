import type { Storage } from "../game/save.ts";
import type { FoodSources } from "./minigame/api.ts";
import type { SeasonsSave } from "./save.ts";

/**
 * INTERFACE STUB (2026-12-12): the minigame slice fills in the edible label map and the read-only imports.
 * Recognition labels that count as food for the hungry resident and the minigame.
 */
export const FOOD_LABELS: readonly string[] = ["strawberry", "apple", "banana", "sandwich", "pizza", "hamburger", "cake", "bread", "ice cream"];
export function isFoodLabel(label: string): boolean { return FOOD_LABELS.includes(label); }
/** Guided alternatives offered when a drawing is not a supported food (spoken + shown). */
export const SUGGESTED_FOODS: readonly string[] = ["apple", "banana", "sandwich", "pizza", "cake"];
/** Spring food art from `save.creations` plus read-only original-town food and things from `storage`. */
export function foodSources(_save: SeasonsSave, _storage?: Storage): FoodSources { return { food: [], things: [] }; }
