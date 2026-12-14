/**
 * Debug mode (`?debug=1`): build saves at any stage of the game. Pure save
 * editing; the panel (ui/debugPanel.ts) applies them and reloads.
 */
import { artFromDrawing, type Art } from "../draw/art.ts";
import { glyphExample } from "../recognition/glyphs.ts";
import { STORY_ID, storyProgressDefaults } from "./postgame.ts";
import {
  defaults,
  GLYPH_CHARS,
  GRAPHICS_STEPS,
  PRODUCT_KINDS,
  TOY_KINDS,
  TOY_STEPS,
  GYM_SLOT_KEYS,
  GYM_STEPS,
  MARKET_SLOT_KEYS,
  MARKET_STEPS,
  SCHOOL_SLOT_KEYS,
  SCHOOL_STEPS,
  SLOT_KEYS,
  STORE_STEPS,
  ZOO_SLOT_KEYS,
  ZOO_STEPS,
  type GlyphKey,
  type SaveData,
  type SlotSave
} from "./save.ts";
import type { PlaceId } from "../world/areas/town.ts";
import { PET_IDS } from "./pets.ts";

export const SEASONS_DEBUG_KEY = "ms.debug.seasons";
export const SEASONS_MONTH_KEY = "ms.debug.seasons.month";

export function seasonsDebugEnabled(params: URLSearchParams, storage: Storage | null): boolean {
  if (params.get("debug") !== "1") return false;
  try { return storage?.getItem(SEASONS_DEBUG_KEY) === "1"; }
  catch { return false; }
}

/** Enough tints for every display place (extra ones are ignored; drawings fall back to the example art). */
const filled = (): SlotSave => ({ tints: Array(8).fill(null) });
const fill = (keys: readonly string[]) => Object.fromEntries(keys.map((k) => [k, filled()]));

export function completePlace(s: SaveData, place: PlaceId) {
  if (place === "store") s.store = { steps: [...STORE_STEPS], slots: fill(SLOT_KEYS) };
  else if (place === "school") {
    const glyphs: Partial<Record<GlyphKey, ReturnType<typeof artFromDrawing>>> = {};
    for (const [key, ch] of Object.entries(GLYPH_CHARS) as [GlyphKey, string][]) {
      const ex = glyphExample(ch);
      glyphs[key] = ex ? artFromDrawing(ex) : { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 10, 10] }] };
    }
    s.school = { steps: [...SCHOOL_STEPS], slots: fill(SCHOOL_SLOT_KEYS), glyphs };
  } else if (place === "zoo") s.zoo = { steps: [...ZOO_STEPS], slots: fill(ZOO_SLOT_KEYS) };
  else if (place === "market") s.market = { steps: [...MARKET_STEPS], slots: fill(MARKET_SLOT_KEYS) };
  else if (place === "toys") completeToys(s);
  else if (place === "graphics") completeGraphics(s);
  else if (place === "books") {
    const book = s.postgame.bookstore;
    const story = book.stories[STORY_ID] ?? storyProgressDefaults();
    for (const page of story.pages) page.done = true;
    story.finished = book.restored = true;
    book.stories[STORY_ID] = story;
  }
  else if (place === "pets") {
    PET_IDS.forEach((id, i) => { s.postgame.pets[id].art = debugArt(i); });
  }
  else s.gym = { steps: [...GYM_STEPS], slots: fill(GYM_SLOT_KEYS) };
}

/** A child-like scribble standing in for real artwork in debug saves. */
function debugArt(seed: number): Art {
  const c = ["#e53935", "#1e88e5", "#43a047", "#fb8c00", "#8e24aa"][seed % 5];
  return { w: 120, h: 120, lw: 9, strokes: [
    { c, p: [60, 10, 100, 40, 95, 90, 60, 110, 25, 90, 20, 40, 60, 10] },
    { c: "#2f3a75", p: [45, 50, 46, 52] }, { c: "#2f3a75", p: [75, 50, 76, 52] }, { c: "#2f3a75", p: [42, 75, 60, 88, 78, 75] }
  ] };
}

function completeToys(s: SaveData) {
  s.toys = { ...defaults().toys, steps: [...TOY_STEPS], kendama: 1 };
  TOY_KINDS.forEach((k, i) => (s.toys.designs[k] = [{ art: debugArt(i), color: null }]));
}

function completeGraphics(s: SaveData) {
  s.graphics = { ...defaults().graphics, steps: [...GRAPHICS_STEPS] };
  s.graphics.sign = { name: "MAGIC PRINTS", method: "typed", letters: Array(12).fill(null), free: null, deco: null, decoAt: null, bg: "#fff59d", fg: "#e91e63", layout: { x: 0.5, y: 0.5, s: 1 } };
  PRODUCT_KINDS.forEach((k, i) => (s.graphics.designs[k] = [{ art: debugArt(i + 2), color: null }]));
}

export function resetPlace(s: SaveData, place: PlaceId) {
  const fresh = defaults();
  if (place === "school") s.school = fresh.school;
  else if (place === "books") s.postgame.bookstore = fresh.postgame.bookstore;
  else if (place === "pets") s.postgame.pets = fresh.postgame.pets;
  else (s as unknown as Record<string, unknown>)[place] = fresh[place];
}

export type PresetId = "new" | "pen" | "shop" | "middle" | "festival" | "done";
export const PRESETS: Record<PresetId, string> = {
  new: "New game",
  pen: "Has the pen (shop mid-way)",
  shop: "Shop done (free middle)",
  middle: "Middle done (gym not started)",
  festival: "Festival ready (gym's last step)",
  done: "Game finished"
};

/** A save at a stage of the game; the settings are kept. */
export function presetSave(id: PresetId, settings: SaveData["settings"]): SaveData {
  const s = defaults();
  s.settings = settings;
  s.started = true;
  if (id === "new") return s;
  if (id === "pen") {
    s.store.steps = ["pen"];
    return s;
  }
  completePlace(s, "store");
  if (id === "shop") return s;
  for (const p of ["school", "zoo", "market"] as const) completePlace(s, p);
  if (id === "middle") return s;
  completePlace(s, "gym");
  if (id === "festival") s.gym.steps = s.gym.steps.filter((x) => x !== "festival");
  return s;
}
