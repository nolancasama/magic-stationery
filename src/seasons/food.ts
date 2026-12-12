import { artFromDrawing, type Art } from "../draw/art.ts";
import { INK } from "../draw/drawing.ts";
import { load, MARKET_SLOT_KEYS, SLOT_KEYS, TOY_KINDS, type MarketSlotKey, type SlotKey, type SlotSave, type Storage, type ToyKind } from "../game/save.ts";
import type { FoodSources } from "./minigame/api.ts";
import type { SeasonsSave } from "./save.ts";

/** Edible categories in the sketch model. Cup and mug only stand for drinks in a drink-specific prompt. */
export const FOOD_LABELS = [
  "apple", "banana", "grapes", "strawberry", "carrot", "broccoli", "potato", "bread", "pear",
  "pineapple", "watermelon", "onion", "mushroom", "peas", "blueberry", "cookie", "cake", "donut",
  "ice cream", "pizza", "hamburger", "hot dog", "sandwich", "lollipop"
] as const;
type FoodLabel = typeof FOOD_LABELS[number];
export function isFoodLabel(label: string): label is FoodLabel { return FOOD_LABELS.some((food) => food === label); }

/** Both have trace examples and are direct sketch-model categories. */
export const GUIDED_FOODS = ["apple", "banana"] as const satisfies readonly FoodLabel[];
export const SUGGESTED_FOODS = [
  ...GUIDED_FOODS, "carrot", "strawberry", "donut", "sandwich", "pizza", "ice cream"
] as const satisfies readonly FoodLabel[];

const MARKET_LABELS: Record<MarketSlotKey, string> = {
  apples: "apple", oranges: "orange", tomatoes: "tomato", carrots: "carrot", milk: "milk", eggs: "egg"
};
const STATIONERY_LABELS: Record<SlotKey, string> = {
  pencilCup: "pencil", erasers: "eraser", scissors: "scissors", rulers: "ruler", crayons: "crayon",
  books: "book", notebooks: "notebook", schoolbags: "schoolbag"
};
const TOY_LABELS: Record<ToyKind, string> = {
  kite: "kite", car: "toy car", top: "spinning top", kendama: "kendama", plush: "plush toy"
};
const MAX_ITEMS = 8;

function slotArt(slot: SlotSave | undefined): Art | undefined {
  const art = slot?.arts?.[0];
  if (art) return art;
  const strokes = slot?.drawing?.filter((stroke) => stroke.length > 0).map((stroke) => ({
    color: INK.hex,
    points: stroke.map(([x, y]): [number, number] => [x, y])
  }));
  if (strokes?.length) return artFromDrawing({ strokes });
}

function browserStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Spring creations first when supplied, followed by food and things from the read-only original save. */
export function foodSources(save: SeasonsSave | null, storage?: Storage): FoodSources {
  const result: FoodSources = { food: [], things: [] };
  const seen = new Set<string>();
  function add(edible: boolean, label: string, art: Art | null | undefined, kind = label) {
    const items = edible ? result.food : result.things;
    if (!art || items.length >= MAX_ITEMS) return;
    const key = JSON.stringify([edible, label, art]);
    if (seen.has(key)) return;
    seen.add(key);
    items.push({ art, label, edible, kind });
  }

  if (save) {
    add(true, "strawberry", save.creations["spring-strawberry"]);
    const foodLabel = save.stories.spring?.data?.foodLabel;
    add(true, typeof foodLabel === "string" ? foodLabel : "food", save.creations["spring-food"]);
  }

  const original = load(storage ?? browserStorage());
  // Put the Zoo's fruit ahead of the larger Market group so both places can be represented at the cap.
  add(true, "banana", slotArt(original.zoo.slots.bananas));
  for (const key of MARKET_SLOT_KEYS) add(true, MARKET_LABELS[key], slotArt(original.market.slots[key]));
  const bookstore = original.postgame.bookstore;
  add(true, "banana", bookstore.stories["hungryPanda.v1"]?.art.banana);
  for (const page of Object.values(bookstore.alphabet.pages)) {
    if (page && (isFoodLabel(page.word) || page.word === "egg" || page.word === "juice")) add(true, page.word, page.art);
  }

  for (const kind of TOY_KINDS) {
    const design = original.toys.designs[kind]?.[original.toys.shown[kind] ?? 0];
    add(false, TOY_LABELS[kind], design?.body ?? design?.art, kind);
  }
  for (const key of SLOT_KEYS) add(false, STATIONERY_LABELS[key], slotArt(original.store.slots[key]));
  add(false, "bus", original.postgame.bus.art);
  return result;
}
