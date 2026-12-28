import { sanitizeArt, type Art } from "../draw/art.ts";
import type { Storage } from "../game/save.ts";
import { currentMonth, isMonth, MONTHS, monthsInSeasons, SEASONS, seasonOfMonth, yearOneSeasons, type Month, type Season } from "./calendar.ts";
import { HOUSE_STORY_IDS, SEASONS_STORY_IDS as STORY_IDS } from "./stories/ids.ts";
import { springStage } from "./stories/spring/progress.ts";
import { summerStage } from "./stories/summer/progress.ts";
import { autumnStage } from "./stories/autumn/progress.ts";
import { LANTERN_COUNT, litLanterns, prepared, winterStage } from "./stories/winter/progress.ts";
import type { SnowmanDesign } from "./winter/api.ts";
import { sanitizeSnowmen } from "./winter/snowmanSave.ts";
import type { StoryProgress } from "./stories/types.ts";
import type { BridgeParams, RiverParams } from "./spring/api.ts";
import type { LakeParams } from "./summer/api.ts";
import type { WaterfallParams } from "./autumn/waterfall.ts";
import { defaultWeather, weatherAllowed } from "./weather.ts";

// Literal kept here (not imported from layout.ts): the browser spec loads this module in Node without three.js.
const RIVER_OFFSETS = 48;
const RIVER_STATIONS_V2 = 96;

export const SEASONS_SAVE_KEY = "ms.seasons.v1";
export const WEATHER_KINDS = ["sun", "cloud", "rain", "snowflake", "lightning", "rainbow", "wind"] as const;
export type Weather = typeof WEATHER_KINDS[number];

export const FIRST_SEASON_MISSIONS = ["weather", "mountain", "house", "tree"] as const;
export type MissionId = typeof FIRST_SEASON_MISSIONS[number];

const HOUSE_PARTS = ["walls", "roof", "door", "windows"] as const;
const HOUSE_PARAMS = ["width", "height", "depth"] as const;
export interface HouseDesign {
  floors: 1 | 2 | 3;
  parts: Partial<Record<typeof HOUSE_PARTS[number], Art>>;
  params: Partial<Record<typeof HOUSE_PARAMS[number], number>>;
}

export interface CalendarSettings {
  allowedSeasons: Season[];
  startingMonth?: Month;
  /** Distinguishes explicitly allowing all seasons from the original defaults. */
  override?: boolean;
}

type PeriodData = { data?: Record<string, unknown> };
type SeasonalData = PeriodData & { weather?: Weather; visited?: boolean };

export interface SeasonsSave {
  v: 1;
  visited: boolean;
  firstJourneyDone: boolean;
  calendarLessonDone?: boolean;
  month: Month;
  weather: Weather;
  seasonal: Partial<Record<Season, SeasonalData>>;
  monthly: Partial<Record<Month, PeriodData>>;
  teacher: CalendarSettings;
  calendarUnlocked: boolean;
  missions: MissionId[];
  houses: (HouseDesign | null)[];
  /** House designs from before the spring chain, available to reuse when a lot is commissioned. */
  legacyHouses?: (HouseDesign | null)[];
  mountains: (Art | null)[];
  trees: Partial<Record<Season, Art>>[];
  weatherDrawings: Partial<Record<Weather, Art>>;
  stories: Record<string, StoryProgress>;
  /** Permanent drawings made in stories (sakura, picnic food, the mountain...), keyed `story-thing`. */
  creations: Record<string, Art>;
  crops: Art[];
  fireworks: Art[];
  festival: Partial<Record<Season, Art>>;
  /** Permanent landforms the child made (2026-12-12 spring redesign). Art lives in `creations`. */
  geography: { river?: RiverParams; bridge?: BridgeParams; lake?: LakeParams; waterfall?: WaterfallParams };
  /** Snowmen the child built (2026-12-28 winter); shown every winter. */
  snowmen: SnowmanDesign[];
}

export function seasonsDefaults(month = currentMonth()): SeasonsSave {
  return {
    v: 1,
    visited: false,
    firstJourneyDone: false,
    month,
    weather: "sun",
    seasonal: {},
    monthly: {},
    teacher: { allowedSeasons: [...SEASONS] },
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
    festival: {},
    geography: {},
    snowmen: []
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
  const floors = house.floors === 2 || house.floors === 3 ? house.floors : 1;
  return { parts, params, floors };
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

function sanitizeData(raw: unknown): PeriodData {
  if (raw && typeof raw === "object" && !Array.isArray(raw) && jsonData(raw)) {
    return { data: JSON.parse(JSON.stringify(raw)) as Record<string, unknown> };
  }
  return {};
}

export function sanitizeCalendarSettings(raw: unknown): CalendarSettings {
  const saved = object(raw);
  const selected = Array.isArray(saved.allowedSeasons) ? saved.allowedSeasons : [];
  const seasons = SEASONS.filter((season) => selected.includes(season));
  const allowedSeasons = seasons.length ? seasons : [...SEASONS];
  const startingMonth = saved.startingMonth;
  return {
    allowedSeasons,
    ...(isMonth(startingMonth) && allowedSeasons.includes(seasonOfMonth(startingMonth)) ? { startingMonth } : {}),
    ...(saved.override === true && seasons.length ? { override: true } : {})
  };
}

export function isTeacherOverride(teacher: CalendarSettings): boolean {
  return teacher.override === true || teacher.startingMonth !== undefined || teacher.allowedSeasons.length !== SEASONS.length;
}

export function allowedTravelSeasons(state: SeasonsSave): Season[] {
  if (isTeacherOverride(state.teacher)) return [...state.teacher.allowedSeasons];
  return yearOneSeasons((season) => season === "spring" ? springStage(state.stories.spring) === "complete" : state.stories[season]?.done === true);
}

export function firstVisitMonth(month: Month, teacher: CalendarSettings): Month {
  const allowed = monthsInSeasons(isTeacherOverride(teacher) ? teacher.allowedSeasons : ["spring"]);
  return teacher.startingMonth ?? (allowed.includes(month) ? month : allowed[0]);
}

export function rememberSeasonWeather(state: SeasonsSave) {
  const season = seasonOfMonth(state.month);
  state.seasonal[season] = { ...state.seasonal[season], weather: state.weather, visited: true };
}

export function weatherForMonth(state: SeasonsSave, month: Month, freeWeather = false): Weather {
  const season = seasonOfMonth(month);
  const remembered = state.seasonal[season]?.weather;
  if (remembered && weatherAllowed(remembered, season, freeWeather)) return remembered;
  // Keep the winter story's first snowfall available until the child has made snow art.
  if (season === "winter" && state.weatherDrawings.snowflake && weatherAllowed("snowflake", season, freeWeather)) return "snowflake";
  return season === "winter" ? defaultWeather(season) : "sun";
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
  for (const id of [...STORY_IDS, "hanami"]) {
    const saved = object(records[id]);
    if (typeof saved.stage !== "string" || !saved.stage.trim() || saved.stage.length > 80 || typeof saved.done !== "boolean") continue;
    stories[id] = { stage: saved.stage, done: saved.done, ...sanitizeData(saved.data) };
    if (id === "spring") {
      const stage = springStage(stories[id]);
      stories[id].stage = stage;
      stories[id].done = stage === "complete";
    }
    if (id === "summer") {
      const stage = summerStage(stories[id]);
      stories[id].stage = stage;
      stories[id].done = stage === "complete";
    }
    if (id === "autumn") {
      const stage = autumnStage(stories[id]);
      stories[id].stage = stage;
      stories[id].done = stage === "complete";
    }
    if (id === "winter") {
      const progress = stories[id];
      // The engine creates progress lazily as "start" (read before winter is reachable): keep it, so a reload
      // returns the same save; the story reads "start" as "arrival" through winterStage.
      if (progress.stage !== "start") progress.stage = winterStage(progress);
      progress.done = progress.stage === "complete";
      const data = progress.data;
      if (data) {
        const lanterns = litLanterns(progress);
        if ("lanterns" in data) data.lanterns = lanterns;
        if ("prepared" in data) data.prepared = prepared(progress).filter(task => task !== "lanterns" || lanterns.length === LANTERN_COUNT);
        for (const key of ["kaiAsked", "skisAsked", "canSki", "skied", "lodgeVisited", "lighting", "evening"]) {
          if (data[key] !== true) delete data[key];
        }
        if (progress.stage !== "festival" || lanterns.length === LANTERN_COUNT) delete data.lighting;
        for (const key of ["runs", "sledRaces"]) {
          if (!Number.isSafeInteger(data[key]) || Number(data[key]) < 0) delete data[key];
        }
        if (typeof data.debugPlacement !== "string" || !data.debugPlacement.startsWith("winter-")) delete data.debugPlacement;
      }
    }
  }
  return stories;
}

export function sanitizeSeasonsSave(raw: unknown, month = currentMonth()): SeasonsSave {
  const saved = object(raw);
  const state = seasonsDefaults(month);
  if (saved.v !== state.v) return state;

  state.firstJourneyDone = saved.firstJourneyDone === true;
  state.visited = saved.visited === true || state.firstJourneyDone;
  if (typeof saved.calendarLessonDone === "boolean") state.calendarLessonDone = saved.calendarLessonDone;
  if (isMonth(saved.month)) state.month = saved.month;
  const weather = WEATHER_KINDS.find((kind) => kind === saved.weather);
  if (weather) state.weather = weather;
  const seasonal = object(saved.seasonal);
  for (const season of SEASONS) {
    const slot = object(seasonal[season]);
    const entry: SeasonalData = sanitizeData(slot.data);
    const kind = WEATHER_KINDS.find((value) => value === slot.weather);
    if (kind) entry.weather = kind;
    if (typeof slot.visited === "boolean") entry.visited = slot.visited;
    if (Object.keys(entry).length) state.seasonal[season] = entry;
  }
  const currentSeason = seasonOfMonth(state.month);
  const currentSlot = state.seasonal[currentSeason];
  if (!currentSlot?.weather && weather && (state.visited || !Object.hasOwn(saved, "seasonal"))) {
    state.seasonal[currentSeason] = { ...currentSlot, weather, visited: currentSlot?.visited ?? state.visited };
  }
  state.weather = state.seasonal[currentSeason]?.weather ?? state.weather;
  const monthly = object(saved.monthly);
  for (const month of MONTHS) {
    const entry = sanitizeData(object(monthly[month]).data);
    if (entry.data) state.monthly[month] = entry;
  }
  state.teacher = sanitizeCalendarSettings(saved.teacher);
  const missions = Array.isArray(saved.missions) ? saved.missions : [];
  state.missions = FIRST_SEASON_MISSIONS.filter((id) => missions.includes(id));
  state.calendarUnlocked = saved.calendarUnlocked === true || FIRST_SEASON_MISSIONS.every((id) => state.missions.includes(id));
  state.houses = artSlots(saved.houses, state.houses, sanitizeHouse);
  if (Array.isArray(saved.legacyHouses)) state.legacyHouses = artSlots(saved.legacyHouses, state.houses, sanitizeHouse);
  state.mountains = artSlots(saved.mountains, state.mountains, sanitizeArt);
  state.trees = artSlots(saved.trees, state.trees, (spot) => drawingsById(spot, SEASONS));
  state.weatherDrawings = drawingsById(saved.weatherDrawings, WEATHER_KINDS);
  state.stories = sanitizeStories(saved.stories);
  state.creations = sanitizeCreations(saved.creations);
  state.crops = drawingList(saved.crops);
  state.fireworks = drawingList(saved.fireworks);
  state.festival = drawingsById(saved.festival, SEASONS);
  state.geography = sanitizeGeography(saved.geography);
  state.snowmen = sanitizeSnowmen(saved.snowmen);
  migrateSpringStory(state);
  return state;
}

function migrateSpringStory(state: SeasonsSave) {
  const spring = state.stories.spring;
  if (spring) {
    if (spring.stage === "houses" && state.houses[0] && state.houses[1]) spring.stage = "gather";
    if (spring.stage === "complete") state.calendarUnlocked = true;
    return;
  }
  const oldHouseProgress = state.houses.some(Boolean) || HOUSE_STORY_IDS.some((id) => !!state.stories[id]);
  const oldHanamiProgress = !!state.stories.hanami || Object.keys(state.creations).some((key) => key.startsWith("hanami-"));
  if (!oldHouseProgress && !oldHanamiProgress) return;
  if (!state.legacyHouses && oldHouseProgress) {
    state.legacyHouses = state.houses;
    state.houses = [null, null, null, null];
    for (const id of HOUSE_STORY_IDS) delete state.stories[id];
  }
  state.stories.spring = { stage: "arrival", done: false };
  if (!isTeacherOverride(state.teacher) && seasonOfMonth(state.month) !== "spring") {
    state.month = firstVisitMonth(state.month, state.teacher);
    state.weather = weatherForMonth(state, state.month);
    if (state.visited) rememberSeasonWeather(state);
  }
}

/** Saved landform parameters only; malformed geometry is dropped while art in `creations` is kept. */
export function sanitizeGeography(raw: unknown): SeasonsSave["geography"] {
  const geo = object(raw), out: SeasonsSave["geography"] = {};
  const river = object(geo.river);
  const numbers = (list: unknown, length: number, limit: number): list is number[] => Array.isArray(list) && list.length === length
    && list.every((n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= limit);
  if (river.v === 2 && numbers(river.offsets, RIVER_STATIONS_V2, 8) && numbers(river.widths, RIVER_STATIONS_V2, 6)) {
    out.river = { v: 2, offsets: [...river.offsets], widths: [...river.widths] };
  } else if (river.v !== 2 && numbers(river.offsets, RIVER_OFFSETS, 5)) {
    out.river = { v: 1, offsets: [...river.offsets] };
  }
  const bridge = object(geo.bridge);
  if ((bridge.v === 2 || bridge.v === 3) && typeof bridge.s === "number" && Number.isFinite(bridge.s) && bridge.s >= 0) {
    out.bridge = bridge.v === 3 ? { v: 3, s: bridge.s, verified: bridge.verified === true,
      ...(bridge.arc === true ? { arc: true as const,
        ...(typeof bridge.angle === "number" && Number.isFinite(bridge.angle) ? { angle: Math.max(-Math.PI / 12, Math.min(Math.PI / 12, bridge.angle)) } : {}) } : {})
    } : { v: 2, s: bridge.s };
  } else if (bridge.v !== 2 && bridge.v !== 3 && typeof bridge.rise === "number" && Number.isFinite(bridge.rise)) {
    out.bridge = { v: 1, rise: Math.max(0, Math.min(0.45, bridge.rise)) };
  }
  const lake = object(geo.lake);
  const int = (n: unknown, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n > 0 && n <= max;
  if (lake.v === 1 && typeof lake.cell === "number" && lake.cell > 0.1 && lake.cell <= 2 && int(lake.cols, 400) && int(lake.rows, 400)
    && Array.isArray(lake.origin) && lake.origin.length === 2 && lake.origin.every((n) => typeof n === "number" && Number.isFinite(n))
    && typeof lake.mask === "string" && /^[0-9a-z.]*$/.test(lake.mask) && lake.mask.length < 20000) {
    out.lake = { v: 1, cell: lake.cell, origin: [lake.origin[0], lake.origin[1]], cols: lake.cols, rows: lake.rows, mask: lake.mask };
  }
  // 2026-12-28 autumn: the child's waterfall on the valley cliff (same self-describing RLE mask as the lake).
  const fall = object(geo.waterfall);
  if (fall.v === 1 && typeof fall.cell === "number" && fall.cell > 0.05 && fall.cell <= 1 && int(fall.cols, 200) && int(fall.rows, 200)
    && Array.isArray(fall.origin) && fall.origin.length === 2 && fall.origin.every((n) => typeof n === "number" && Number.isFinite(n))
    && typeof fall.mask === "string" && /^[0-9a-z.]*$/.test(fall.mask) && fall.mask.length < 20000) {
    out.waterfall = { v: 1, cell: fall.cell, origin: [fall.origin[0], fall.origin[1]], cols: fall.cols, rows: fall.rows, mask: fall.mask };
  }
  return out;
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
