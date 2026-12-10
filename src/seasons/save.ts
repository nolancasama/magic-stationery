import { sanitizeArt, type Art } from "../draw/art.ts";
import type { Storage } from "../game/save.ts";
import { currentMonth, isMonth, SEASONS, type Month, type Season } from "./calendar.ts";
import { SEASONS_STORY_IDS as STORY_IDS } from "./stories/ids.ts";
import type { StoryProgress } from "./stories/types.ts";

export const SEASONS_SAVE_KEY = "ms.seasons.v1";
export const WEATHER_KINDS = ["sun", "cloud", "rain", "snowflake", "lightning", "rainbow", "wind"] as const;
export type Weather = typeof WEATHER_KINDS[number];

export const FIRST_SEASON_MISSIONS = ["cal", "weather", "mountain", "house", "tree"] as const;
export type MissionId = typeof FIRST_SEASON_MISSIONS[number];

const HOUSE_PARTS = ["walls", "roof", "door", "windows"] as const;
const HOUSE_PARAMS = ["width", "height", "depth"] as const;
export interface HouseDesign {
  parts: Partial<Record<typeof HOUSE_PARTS[number], Art>>;
  params: Partial<Record<typeof HOUSE_PARAMS[number], number>>;
}

export interface SeasonsSave {
  v: 1;
  visited: boolean;
  firstJourneyDone: boolean;
  month: Month;
  weather: Weather;
  calendarUnlocked: boolean;
  missions: MissionId[];
  houses: (HouseDesign | null)[];
  mountains: (Art | null)[];
  trees: Partial<Record<Season, Art>>[];
  weatherDrawings: Partial<Record<Weather, Art>>;
  stories: Record<string, StoryProgress>;
  /** Permanent drawings made in stories (sakura, picnic food, the mountain...), keyed `story-thing`. */
  creations: Record<string, Art>;
  crops: Art[];
  fireworks: Art[];
  festival: Partial<Record<Season, Art>>;
}

export function seasonsDefaults(month = currentMonth()): SeasonsSave {
  return {
    v: 1,
    visited: false,
    firstJourneyDone: false,
    month,
    weather: "sun",
    calendarUnlocked: false,
    missions: [],
    houses: [null, null, null, null],
    mountains: [null, null, null],
    trees: [{}, {}, {}, {}],
    weatherDrawings: {},
    stories: {},
    creations: {},
    crops: [],
    fireworks: [],
    festival: {}
  };
}

function object(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
}

function drawingsById<K extends string>(raw: unknown, ids: readonly K[]): Partial<Record<K, Art>> {
  const saved = object(raw);
  const drawings: Partial<Record<K, Art>> = {};
  for (const id of ids) {
    const art = sanitizeArt(saved[id]);
    if (art) drawings[id] = art;
  }
  return drawings;
}

function sanitizeHouse(raw: unknown): HouseDesign | null {
  const house = object(raw);
  const parts = drawingsById(house.parts, HOUSE_PARTS);
  if (!Object.keys(parts).length) return null;
  const savedParams = object(house.params);
  const params: HouseDesign["params"] = {};
  for (const id of HOUSE_PARAMS) {
    const value = savedParams[id];
    if (typeof value === "number" && Number.isFinite(value) && value > 0) params[id] = value;
  }
  return { parts, params };
}

function drawingList(raw: unknown): Art[] {
  return Array.isArray(raw) ? raw.slice(0, 50).map(sanitizeArt).filter((art) => art !== null) : [];
}

function artSlots<T>(raw: unknown, defaults: readonly T[], sanitize: (slot: unknown) => T): T[] {
  return Array.isArray(raw) ? defaults.map((_, index) => sanitize(raw[index])) : [...defaults];
}

/** Story data is small JSON only; reject a malformed payload rather than retaining live objects. */
function jsonData(raw: unknown, depth = 0): boolean {
  if (depth > 6) return false;
  if (raw === null || typeof raw === "string" || typeof raw === "boolean") return true;
  if (typeof raw === "number") return Number.isFinite(raw);
  if (Array.isArray(raw)) return raw.length <= 100 && raw.every((value) => jsonData(value, depth + 1));
  if (!raw || typeof raw !== "object" || Object.getPrototypeOf(raw) !== Object.prototype) return false;
  const entries = Object.entries(raw);
  return entries.length <= 100 && entries.every(([key, value]) => key !== "__proto__" && key !== "constructor" && key !== "prototype" && jsonData(value, depth + 1));
}

const CREATION_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function sanitizeCreations(raw: unknown): Record<string, Art> {
  const creations: Record<string, Art> = {};
  for (const [key, value] of Object.entries(object(raw)).slice(0, 60)) {
    if (!CREATION_KEY.test(key)) continue;
    const art = sanitizeArt(value);
    if (art) creations[key] = art;
  }
  return creations;
}

export function sanitizeStories(raw: unknown): Record<string, StoryProgress> {
  const records = object(raw);
  const stories: Record<string, StoryProgress> = {};
  for (const id of STORY_IDS) {
    const saved = object(records[id]);
    if (typeof saved.stage !== "string" || !saved.stage.trim() || saved.stage.length > 80 || typeof saved.done !== "boolean") continue;
    const progress: StoryProgress = { stage: saved.stage, done: saved.done };
    if (saved.data !== undefined && !Array.isArray(saved.data) && saved.data !== null && typeof saved.data === "object" && jsonData(saved.data)) {
      progress.data = JSON.parse(JSON.stringify(saved.data)) as Record<string, unknown>;
    }
    stories[id] = progress;
  }
  return stories;
}

export function sanitizeSeasonsSave(raw: unknown, month = currentMonth()): SeasonsSave {
  const saved = object(raw);
  const state = seasonsDefaults(month);
  if (saved.v !== state.v) return state;

  state.firstJourneyDone = saved.firstJourneyDone === true;
  state.visited = saved.visited === true || state.firstJourneyDone;
  if (isMonth(saved.month)) state.month = saved.month;
  const weather = WEATHER_KINDS.find((kind) => kind === saved.weather);
  if (weather) state.weather = weather;
  const missions = Array.isArray(saved.missions) ? saved.missions : [];
  state.missions = FIRST_SEASON_MISSIONS.filter((id) => missions.includes(id));
  state.calendarUnlocked = saved.calendarUnlocked === true || FIRST_SEASON_MISSIONS.every((id) => state.missions.includes(id));
  state.houses = artSlots(saved.houses, state.houses, sanitizeHouse);
  state.mountains = artSlots(saved.mountains, state.mountains, sanitizeArt);
  state.trees = artSlots(saved.trees, state.trees, (spot) => drawingsById(spot, SEASONS));
  state.weatherDrawings = drawingsById(saved.weatherDrawings, WEATHER_KINDS);
  state.stories = sanitizeStories(saved.stories);
  state.creations = sanitizeCreations(saved.creations);
  state.crops = drawingList(saved.crops);
  state.fireworks = drawingList(saved.fireworks);
  state.festival = drawingsById(saved.festival, SEASONS);
  return state;
}

/** Records a mission once. The caller writes the save alongside the changes from that activity. */
export function completeMission(state: SeasonsSave, id: MissionId): boolean {
  if (state.missions.includes(id)) return false;
  state.missions.push(id);
  if (FIRST_SEASON_MISSIONS.every((mission) => state.missions.includes(mission))) state.calendarUnlocked = true;
  return true;
}

export function loadSeasonsSave(storage?: Storage, month = currentMonth()): SeasonsSave {
  try {
    const value = (storage ?? localStorage).getItem(SEASONS_SAVE_KEY);
    return value ? sanitizeSeasonsSave(JSON.parse(value), month) : seasonsDefaults(month);
  } catch {
    return seasonsDefaults(month);
  }
}

export function writeSeasonsSave(state: SeasonsSave, storage?: Storage): boolean {
  try {
    (storage ?? localStorage).setItem(SEASONS_SAVE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function resetSeasonsSave(storage?: Storage): boolean {
  try {
    (storage ?? localStorage).removeItem(SEASONS_SAVE_KEY);
    return true;
  } catch {
    return false;
  }
}
