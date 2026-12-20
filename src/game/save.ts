/**
 * Progress and settings, saved in localStorage (versioned, validated on load:
 * a damaged or foreign save never crashes the game, it falls back to defaults).
 */

import { sanitizeArt, type Art } from "../draw/art.ts";
import { PHRASES, type PhraseId } from "../speech/phrases.ts";
import type { PhrasePractice } from "../speech/support.ts";
import { postgameDefaults, sanitizePostgame, type FlowerBook, type PostgameSave } from "./postgame.ts";
import { OLD_REWARD_IDS, REWARDS, type RewardId } from "./afterTalk.ts";
import { PET_IDS, petsDrawn } from "./pets.ts";

export type StoreStep = "pen" | "pencils" | "shelf" | "ken" | "crayons" | "books" | "taro";
export const STORE_STEPS: StoreStep[] = ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"];

export type SlotKey = "pencilCup" | "erasers" | "scissors" | "rulers" | "crayons" | "books" | "notebooks" | "schoolbags";
export const SLOT_KEYS: SlotKey[] = ["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"];

/** Level 2, the Classroom (SPEC.md §5). */
export type SchoolStep = "arrive" | "desks" | "clock" | "time" | "letters" | "bell";
export const SCHOOL_STEPS: SchoolStep[] = ["arrive", "desks", "clock", "time", "letters", "bell"];
export type SchoolSlotKey = "desks" | "chairs";
export const SCHOOL_SLOT_KEYS: SchoolSlotKey[] = ["desks", "chairs"];
/** Characters the child writes: the clock's numbers and the alphabet strip's missing letters. */
export type GlyphKey = "n12" | "n3" | "n6" | "n9" | "ld" | "lg" | "lm" | "lt";
export const CLOCK_KEYS: GlyphKey[] = ["n12", "n3", "n6", "n9"];
export const LETTER_KEYS: GlyphKey[] = ["ld", "lg", "lm", "lt"];
export const GLYPH_KEYS: GlyphKey[] = [...CLOCK_KEYS, ...LETTER_KEYS];
/** What the child writes for each key. */
export const GLYPH_CHARS: Record<GlyphKey, string> = { n12: "12", n3: "3", n6: "6", n9: "9", ld: "d", lg: "g", lm: "m", lt: "t" };

/** Level 3, the Zoo. */
export type ZooStep = "welcome" | "elephants" | "monkeys" | "pandas" | "penguins" | "favorite";
export const ZOO_STEPS: ZooStep[] = ["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"];
export type ZooSlotKey = "elephants" | "monkeys" | "bananas" | "pandas" | "bamboo" | "penguins";
export const ZOO_SLOT_KEYS: ZooSlotKey[] = ["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"];

/** Level 4, the Supermarket (step and slot names are unique across levels: lookups search them all). */
export type MarketStep = "greet" | "apples" | "oranges" | "vegetables" | "fridge" | "shopping";
export const MARKET_STEPS: MarketStep[] = ["greet", "apples", "oranges", "vegetables", "fridge", "shopping"];
export type MarketSlotKey = "apples" | "oranges" | "tomatoes" | "carrots" | "milk" | "eggs";
export const MARKET_SLOT_KEYS: MarketSlotKey[] = ["apples", "oranges", "tomatoes", "carrots", "milk", "eggs"];

/** Level 5, the Gym. */
/** "tennis" is the badminton step (renamed in play 2026-11-29; the id stays for old saves). */
export type GymStep = "coach" | "soccer" | "basketball" | "tennis" | "baseball" | "festival";
export const GYM_STEPS: GymStep[] = ["coach", "soccer", "basketball", "tennis", "baseball", "festival"];
export type GymSlotKey = "soccerBalls" | "basketballs" | "hoops" | "rackets" | "bats";
export const GYM_SLOT_KEYS: GymSlotKey[] = ["soccerBalls", "basketballs", "hoops", "rackets", "bats"];

/** The Toy Store (2026-12-02): an introduction, then five toy orders in any order. */
export type ToyKind = "kite" | "car" | "top" | "kendama" | "plush";
export const TOY_KINDS: ToyKind[] = ["kite", "car", "top", "kendama", "plush"];
export type ToyStep = "toyIntro" | ToyKind;
export const TOY_STEPS: ToyStep[] = ["toyIntro", ...TOY_KINDS];

/** The Graphics Shop (2026-12-02): the sign, then five product orders in any order. */
export type ProductKind = "tshirt" | "poster" | "banner" | "balloon" | "tote";
export const PRODUCT_KINDS: ProductKind[] = ["tshirt", "poster", "banner", "balloon", "tote"];
export type GraphicsStep = "gfxIntro" | "sign" | ProductKind;
export const GRAPHICS_STEPS: GraphicsStep[] = ["gfxIntro", "sign", ...PRODUCT_KINDS];

export type Step = StoreStep | SchoolStep | ZooStep | MarketStep | GymStep | ToyStep | GraphicsStep;

/** Saved designs per toy / product kind (bounded: the child picks one to replace when full). */
export const MAX_DESIGNS = 4;

/** A printed product or an earlier toy design. */
interface LegacyDesign {
  creation?: never;
  /** The whole artwork (for a commission: the requested picture and any decorations, one coordinate space). */
  art: Art;
  /** Body colour (#rrggbb) chosen by the child; null = the kind's natural colour. */
  color: string | null;
  /** Made in free mode (no customer). */
  free?: boolean;
  /**
   * The toy the child drew around the picture (2026-12-02 overhaul): kite / car / top, the whole drawing
   * (picture included) whose own shape becomes the toy; kendama, the handle's decoration. Older saves
   * have none and keep the classic toy look.
   */
  body?: Art;
}

/** The child draws the toy itself. The picture, when present, goes on top of that drawing. */
export interface CreatedToyDesign {
  creation: "body";
  art: Art;
  color: string;
  decoration?: Art;
  free?: boolean;
  body?: never;
  /**
   * Plush only (2026-12-06): the animal the child confirmed ("rabbit", "teddy-bear"...).
   * Absent on older designs: never invent one for them.
   */
  species?: string;
}

/** Species ids are short lower-case words with hyphens ("teddy-bear"). */
export const isSpeciesId = (x: unknown): x is string => typeof x === "string" && /^[a-z][a-z-]{0,23}$/.test(x);

export type Design = LegacyDesign | CreatedToyDesign;

export interface ToySave {
  steps: ToyStep[];
  slots: Partial<Record<string, SlotSave>>;
  /** designs[kind][0] is the customer order's toy; later entries are free-mode toys. */
  designs: Partial<Record<ToyKind, Design[]>>;
  /** Which design each display shows (index into designs[kind]; default 0). */
  shown: Partial<Record<ToyKind, number>>;
  /** Kendama challenges cleared: 0 none, 1 big cup, 2 small cup, 3 spike. */
  kendama: number;
  /** Best play records (optional): kite seconds, car race seconds, top seconds, plush commands. */
  records: Partial<Record<ToyKind, number>>;
}

export const SIGN_NAME_MAX = 20;
export const SIGN_TEXT_MIN = 0.2;
export const SIGN_TEXT_DEFAULT = 0.58;
export type SignMethod = "typed" | "letters" | "free";

/** The graphics shop's sign, rebuilt into a texture on load (never saved as an image). */
export interface SignDesign {
  /** The shop's name as typed (letters mode: the target letters). Free mode: an optional label ("" = none). */
  name: string;
  method: SignMethod;
  /** Letters mode: one entry per character of `name`; handwritten art, or null for a magic (font) letter / space. */
  letters: (Art | null)[];
  /** The whole drawing in board coordinates for a composed sign, or the legacy freehand picture. */
  free: Art | null;
  /** Decorations drawn on the sign (any picture; never recognised). */
  deco: Art | null;
  /** Where the decorations' crop sits on the sign (0..1 of its width and height): `Art` is cropped. */
  decoAt: { x: number; y: number; w: number; h: number } | null;
  bg: string;
  fg: string;
  /** Name block centre (0..1 of the sign) and legacy size scale. */
  layout: { x: number; y: number; s: number };
  /** Composed signs size the lettering as a fraction of the largest fit, or Fill Sign. */
  textSize?: number | "fill";
}

export interface GraphicsSave {
  steps: GraphicsStep[];
  slots: Partial<Record<string, SlotSave>>;
  sign: SignDesign | null;
  /** designs[kind][0] is the customer order's product; later entries are free designs. */
  designs: Partial<Record<ProductKind, Design[]>>;
  shown: Partial<Record<ProductKind, number>>;
  /** The player's own T-shirt (index into designs.tshirt), or null. */
  shirt: number | null;
}

export interface SlotSave {
  /** Crayon colour (hex) of each filled anchor; null = natural colours. */
  tints: (string | null)[];
  /** The child's drawing (0-255 space, integer points), legacy/album fallback. */
  drawing?: number[][][];
  /** The child's own artwork (colours, proportions), shown in the world. */
  arts?: Art[];
  /** For each filled place, which art it shows. */
  src?: number[];
}

/** Fill new anchors on load without changing any of the original saved art or placements. */
export function expandSlotSave(saved: SlotSave, anchorCount: number, copyTints: readonly (string | null)[] = []): SlotSave {
  const count = saved.tints.length;
  if (count >= anchorCount) return saved;
  const tints = saved.tints.slice();
  const src = saved.src?.slice() ?? saved.tints.map(() => 0);
  for (let index = count; index < anchorCount; index++) {
    const copy = index - count;
    tints.push(copyTints[copy % (copyTints.length || 1)] ?? null);
    src[index] = copy % (saved.arts?.length || 1);
  }
  return { ...saved, tints, src };
}

export interface Settings {
  /** Teacher setting: microphone allowed. Off = the whole game by tapping. */
  mic: boolean;
  /** Drawing help: "extra" shows the trace stencil from the first attempt. */
  help: "normal" | "extra";
  japanese: boolean;
  slowVoice: boolean;
  music: boolean;
  sfx: boolean;
  /** Click to put the pen down, click again to lift it (touchpads). */
  touchpadPen: boolean;
}

export interface SaveData {
  v: 1;
  started: boolean;
  store: {
    steps: StoreStep[];
    slots: Partial<Record<SlotKey, SlotSave>>;
  };
  school: {
    steps: SchoolStep[];
    slots: Partial<Record<SchoolSlotKey, SlotSave>>;
    /** The child's own handwriting for each written character. */
    glyphs: Partial<Record<GlyphKey, Art>>;
  };
  zoo: {
    steps: ZooStep[];
    slots: Partial<Record<ZooSlotKey, SlotSave>>;
  };
  market: {
    steps: MarketStep[];
    slots: Partial<Record<MarketSlotKey, SlotSave>>;
  };
  gym: {
    steps: GymStep[];
    slots: Partial<Record<GymSlotKey, SlotSave>>;
  };
  /** Optional in old saves: `sanitize` fills defaults. */
  toys: ToySave;
  graphics: GraphicsSave;
  /** Postgame town restoration (2026-12-04, `postgame.ts`); old saves get the defaults. */
  postgame: PostgameSave;
  english?: { phrases: Partial<Record<PhraseId, PhrasePractice>> };
  settings: Settings;
  rewards?: { earned: RewardId[]; worn: RewardId[] };
}

export const KEY = "ms.save.v1";

export function defaults(): SaveData {
  return {
    v: 1,
    started: false,
    store: { steps: [], slots: {} },
    school: { steps: [], slots: {}, glyphs: {} },
    zoo: { steps: [], slots: {} },
    market: { steps: [], slots: {} },
    gym: { steps: [], slots: {} },
    toys: { steps: [], slots: {}, designs: {}, shown: {}, kendama: 0, records: {} },
    graphics: { steps: [], slots: {}, sign: null, designs: {}, shown: {}, shirt: null },
    postgame: postgameDefaults(),
    english: { phrases: {} },
    rewards: { earned: [], worn: [] },
    settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: true, sfx: true, touchpadPen: false }
  };
}

const isBool = (x: unknown): x is boolean => typeof x === "boolean";
const isHex = (x: unknown): x is string => typeof x === "string" && /^#[0-9a-f]{6}$/i.test(x);

export function unlockReward(save: SaveData, id: RewardId): boolean {
  const rewards = save.rewards ??= { earned: [], worn: [] };
  if (rewards.earned.includes(id)) return false;
  rewards.earned.push(id);
  return true;
}

export function toggleReward(save: SaveData, id: RewardId) {
  const rewards = save.rewards;
  if (!rewards?.earned.includes(id)) return;
  const wasWorn = rewards.worn.includes(id);
  // One item per slot: wearing a hat takes off the other head item; a badge goes with anything.
  rewards.worn = rewards.worn.filter((worn) => worn !== id && (wasWorn || REWARDS[worn].slot !== REWARDS[id].slot));
  if (!wasWorn) rewards.worn.push(id);
}

function rewardIds(value: unknown): RewardId[] {
  if (!Array.isArray(value)) return [];
  const ids = value.map((id) => (typeof id === "string" ? OLD_REWARD_IDS[id] ?? id : id));
  return [...new Set(ids.filter((id): id is RewardId => typeof id === "string" && Object.hasOwn(REWARDS, id)))];
}

function sanitizeEnglish(raw: unknown): NonNullable<SaveData["english"]> {
  const phrases: Partial<Record<PhraseId, PhrasePractice>> = {};
  const records = raw && typeof raw === "object" && "phrases" in raw ? raw.phrases : null;
  if (records && typeof records === "object" && !Array.isArray(records)) {
    const count = (value: unknown) => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
    for (const [id, record] of Object.entries(records)) {
      if (!Object.hasOwn(PHRASES, id) || !record || typeof record !== "object" || Array.isArray(record)) continue;
      const { full, partial, none } = record as Record<string, unknown>;
      phrases[id as PhraseId] = { full: count(full), partial: count(partial), none: count(none) };
    }
  }
  return { phrases };
}

/** Rebuild a save from untrusted JSON, keeping only valid fields. */
export function sanitize(raw: unknown): SaveData {
  const out = defaults();
  if (!raw || typeof raw !== "object") return out;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1) return out;
  if (isBool(r.started)) out.started = r.started;
  if (r.rewards && typeof r.rewards === "object") {
    const { earned, worn } = r.rewards as Record<string, unknown>;
    out.rewards = { earned: rewardIds(earned), worn: [] };
    for (const id of rewardIds(worn)) toggleReward(out, id);
  }
  const store = r.store as Record<string, unknown> | undefined;
  if (store && typeof store === "object") {
    if (Array.isArray(store.steps)) out.store.steps = STORE_STEPS.filter((s) => (store.steps as unknown[]).includes(s));
    sanitizeSlots(store.slots, SLOT_KEYS, out.store.slots);
  }
  const school = r.school as Record<string, unknown> | undefined;
  if (school && typeof school === "object") {
    if (Array.isArray(school.steps)) out.school.steps = SCHOOL_STEPS.filter((s) => (school.steps as unknown[]).includes(s));
    sanitizeSlots(school.slots, SCHOOL_SLOT_KEYS, out.school.slots);
    const glyphs = school.glyphs as Record<string, unknown> | undefined;
    if (glyphs && typeof glyphs === "object") {
      for (const key of GLYPH_KEYS) {
        const a = sanitizeArt(glyphs[key]);
        if (a) out.school.glyphs[key] = a;
      }
    }
  }
  const zoo = r.zoo as Record<string, unknown> | undefined;
  if (zoo && typeof zoo === "object") {
    if (Array.isArray(zoo.steps)) out.zoo.steps = ZOO_STEPS.filter((s) => (zoo.steps as unknown[]).includes(s));
    sanitizeSlots(zoo.slots, ZOO_SLOT_KEYS, out.zoo.slots);
  }
  const market = r.market as Record<string, unknown> | undefined;
  if (market && typeof market === "object") {
    if (Array.isArray(market.steps)) out.market.steps = MARKET_STEPS.filter((s) => (market.steps as unknown[]).includes(s));
    sanitizeSlots(market.slots, MARKET_SLOT_KEYS, out.market.slots);
  }
  const gym = r.gym as Record<string, unknown> | undefined;
  if (gym && typeof gym === "object") {
    if (Array.isArray(gym.steps)) out.gym.steps = GYM_STEPS.filter((s) => (gym.steps as unknown[]).includes(s));
    sanitizeSlots(gym.slots, GYM_SLOT_KEYS, out.gym.slots);
  }
  const toys = r.toys as Record<string, unknown> | undefined;
  if (toys && typeof toys === "object") {
    const t = out.toys;
    if (Array.isArray(toys.steps)) t.steps = TOY_STEPS.filter((s) => (toys.steps as unknown[]).includes(s));
    t.designs = sanitizeDesigns(toys.designs, TOY_KINDS, sanitizeToyDesign);
    t.shown = sanitizeShown(toys.shown, TOY_KINDS, t.designs);
    if (typeof toys.kendama === "number" && Number.isInteger(toys.kendama)) t.kendama = Math.max(0, Math.min(3, toys.kendama));
    const rec = toys.records as Record<string, unknown> | undefined;
    if (rec && typeof rec === "object") for (const k of TOY_KINDS) if (typeof rec[k] === "number" && Number.isFinite(rec[k]) && (rec[k] as number) >= 0) t.records[k] = rec[k] as number;
  }
  out.postgame = sanitizePostgame(r.postgame);
  out.english = sanitizeEnglish(r.english);
  const gfx = r.graphics as Record<string, unknown> | undefined;
  if (gfx && typeof gfx === "object") {
    const g = out.graphics;
    if (Array.isArray(gfx.steps)) g.steps = GRAPHICS_STEPS.filter((s) => (gfx.steps as unknown[]).includes(s));
    g.sign = sanitizeSign(gfx.sign);
    g.designs = sanitizeDesigns(gfx.designs, PRODUCT_KINDS);
    g.shown = sanitizeShown(gfx.shown, PRODUCT_KINDS, g.designs);
    const shirts = g.designs.tshirt?.length ?? 0;
    if (typeof gfx.shirt === "number" && Number.isInteger(gfx.shirt) && gfx.shirt >= 0 && gfx.shirt < shirts) g.shirt = gfx.shirt;
  }
  const st = r.settings as Record<string, unknown> | undefined;
  if (st && typeof st === "object") {
    const s = out.settings;
    if (isBool(st.mic)) s.mic = st.mic;
    if (st.help === "normal" || st.help === "extra") s.help = st.help;
    if (isBool(st.japanese)) s.japanese = st.japanese;
    if (isBool(st.slowVoice)) s.slowVoice = st.slowVoice;
    if (isBool(st.music)) s.music = st.music;
    if (isBool(st.sfx)) s.sfx = st.sfx;
    if (isBool(st.touchpadPen)) s.touchpadPen = st.touchpadPen;
  }
  return out;
}

function sanitizeSlots<K extends string>(raw: unknown, keys: readonly K[], out: Partial<Record<K, SlotSave>>): void {
  const slots = raw as Record<string, unknown> | undefined;
  if (!slots || typeof slots !== "object") return;
  for (const key of keys) {
    const s = slots[key] as Record<string, unknown> | undefined;
    if (!s || !Array.isArray(s.tints)) continue;
    const tints = (s.tints as unknown[]).slice(0, 8).map((t) => (isHex(t) ? t : null));
    if (!tints.length) continue;
    const entry: SlotSave = { tints };
    if (Array.isArray(s.drawing)) {
      const d = (s.drawing as unknown[])
        .slice(0, 60)
        .filter(Array.isArray)
        .map((st) => (st as unknown[]).slice(0, 400).filter((pt): pt is number[] => Array.isArray(pt) && pt.length === 2 && pt.every((n) => Number.isFinite(n))));
      if (d.length) entry.drawing = d;
    }
    if (Array.isArray(s.arts)) {
      const arts = (s.arts as unknown[]).slice(0, 8).map(sanitizeArt).filter((a): a is Art => a !== null);
      if (arts.length) {
        entry.arts = arts;
        const src = Array.isArray(s.src) ? (s.src as unknown[]) : [];
        entry.src = tints.map((_, i) => {
          const v = src[i];
          return typeof v === "number" && Number.isInteger(v) && v >= 0 && v < arts.length ? v : 0;
        });
      }
    }
    out[key] = entry;
  }
}

function sanitizeDesign(raw: unknown): Design | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  const art = sanitizeArt(d.art);
  if (!art) return null;
  const out: Design = { art, color: isHex(d.color) ? d.color : null };
  if (d.free === true) out.free = true;
  const body = d.body === undefined ? null : sanitizeArt(d.body);
  if (body) out.body = body;
  return out;
}

function sanitizeToyDesign(raw: unknown, kind: ToyKind): Design | null {
  if (!raw || typeof raw !== "object") return null;
  const d = raw as Record<string, unknown>;
  if (d.creation !== "body") return sanitizeDesign(d);
  const art = sanitizeArt(d.art);
  if (!art || !isHex(d.color)) return null;
  const out: CreatedToyDesign = { creation: "body", art, color: d.color };
  if (d.free === true) out.free = true;
  if (kind !== "kendama" && kind !== "plush") {
    const decoration = sanitizeArt(d.decoration);
    if (decoration) out.decoration = decoration;
  }
  if (kind === "plush" && isSpeciesId(d.species)) out.species = d.species;
  return out;
}

function sanitizeDesigns<K extends string>(
  raw: unknown, kinds: readonly K[], sanitizeOne: (design: unknown, kind: K) => Design | null = sanitizeDesign
): Partial<Record<K, Design[]>> {
  const out: Partial<Record<K, Design[]>> = {};
  const r = raw as Record<string, unknown> | undefined;
  if (!r || typeof r !== "object") return out;
  for (const k of kinds) {
    if (!Array.isArray(r[k])) continue;
    const list = (r[k] as unknown[]).slice(0, MAX_DESIGNS).map((d) => sanitizeOne(d, k)).filter((d): d is Design => d !== null);
    if (list.length) out[k] = list;
  }
  return out;
}

function sanitizeShown<K extends string>(raw: unknown, kinds: readonly K[], designs: Partial<Record<K, Design[]>>): Partial<Record<K, number>> {
  const out: Partial<Record<K, number>> = {};
  const r = raw as Record<string, unknown> | undefined;
  if (!r || typeof r !== "object") return out;
  for (const k of kinds) {
    const v = r[k];
    if (typeof v === "number" && Number.isInteger(v) && v >= 0 && v < (designs[k]?.length ?? 0)) out[k] = v;
  }
  return out;
}

function sanitizeBox(raw: unknown): SignDesign["decoAt"] {
  const b = raw as Record<string, unknown> | undefined;
  if (!b || typeof b !== "object") return null;
  const ok = (v: unknown) => typeof v === "number" && Number.isFinite(v) && v >= -0.5 && v <= 1.5;
  if (![b.x, b.y, b.w, b.h].every(ok) || (b.w as number) <= 0 || (b.h as number) <= 0) return null;
  return { x: b.x as number, y: b.y as number, w: b.w as number, h: b.h as number };
}

export function sanitizeSign(raw: unknown): SignDesign | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (r.method !== "typed" && r.method !== "letters" && r.method !== "free") return null;
  const name = typeof r.name === "string" ? r.name.replace(/[^A-Za-z0-9 .,!?&'-]/g, "").slice(0, SIGN_NAME_MAX) : "";
  const letters = Array.isArray(r.letters) ? (r.letters as unknown[]).slice(0, SIGN_NAME_MAX).map(sanitizeArt) : [];
  while (letters.length < name.length) letters.push(null);
  const free = sanitizeArt(r.free);
  const l = r.layout as Record<string, unknown> | undefined;
  const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d);
  let textSize: SignDesign["textSize"];
  if (r.method !== "free") {
    if (r.textSize === "fill") textSize = r.textSize;
    else if (typeof r.textSize === "number") textSize = clamp(r.textSize, SIGN_TEXT_MIN, 1, SIGN_TEXT_DEFAULT);
  }
  const hasDrawing = free && (r.method === "free" || textSize !== undefined);
  const hasName = r.method !== "free" && name.trim();
  if (!hasDrawing && !hasName) return null;
  return {
    name,
    method: r.method,
    letters: letters.slice(0, name.length),
    free,
    deco: sanitizeArt(r.deco),
    decoAt: sanitizeBox(r.decoAt),
    bg: isHex(r.bg) ? r.bg : "#ffffff",
    fg: isHex(r.fg) ? r.fg : "#2f3a75",
    layout: { x: clamp(l?.x, 0, 1, 0.5), y: clamp(l?.y, 0, 1, 0.5), s: clamp(l?.s, 0.4, 1.6, 1) },
    ...(textSize === undefined ? {} : { textSize })
  };
}

export interface Storage {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export function load(storage: Storage | null): SaveData {
  if (!storage) return defaults();
  try {
    const text = storage.getItem(KEY);
    return text ? sanitize(JSON.parse(text)) : defaults();
  } catch {
    return defaults();
  }
}

/** False when the browser refused the save (private mode / quota): callers that add artwork tell the child. */
export function store(storage: Storage | null, data: SaveData): boolean {
  try {
    storage?.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    /* private mode / quota: play on without saving */
    return false;
  }
}

/** Publish a Flower Book edit only after the complete save reached storage. */
export function saveFlowerBook(storage: Storage | null, data: SaveData, flowers: FlowerBook): boolean {
  if (!storage || !store(storage, { ...data, postgame: { ...data.postgame, flowers } })) return false;
  data.postgame.flowers = flowers;
  return true;
}

export function storeProgress(data: SaveData): number {
  return SLOT_KEYS.filter((k) => data.store.slots[k]).length / SLOT_KEYS.length;
}

/** Classroom restoration units: desks, chairs, the clock, the alphabet strip, the bell. */
export function schoolUnits(data: SaveData): { done: number; total: number } {
  const s = data.school;
  const units = [
    !!s.slots.desks,
    !!s.slots.chairs,
    CLOCK_KEYS.every((k) => s.glyphs[k]),
    LETTER_KEYS.every((k) => s.glyphs[k]),
    s.steps.includes("bell")
  ];
  return { done: units.filter(Boolean).length, total: units.length };
}

export function schoolProgress(data: SaveData): number {
  const u = schoolUnits(data);
  return u.done / u.total;
}

/** Zoo restoration units: the six displays and the favourite-animal talk. */
export function zooUnits(data: SaveData): { done: number; total: number } {
  const done = ZOO_SLOT_KEYS.filter((k) => data.zoo.slots[k]).length + (data.zoo.steps.includes("favorite") ? 1 : 0);
  return { done, total: ZOO_SLOT_KEYS.length + 1 };
}

/** Supermarket restoration units: the six displays and the child's own shopping. */
export function marketUnits(data: SaveData): { done: number; total: number } {
  const done = MARKET_SLOT_KEYS.filter((k) => data.market.slots[k]).length + (data.market.steps.includes("shopping") ? 1 : 0);
  return { done, total: MARKET_SLOT_KEYS.length + 1 };
}

/** Gym restoration units: the five displays and the sports festival. */
export function gymUnits(data: SaveData): { done: number; total: number } {
  const done = GYM_SLOT_KEYS.filter((k) => data.gym.slots[k]).length + (data.gym.steps.includes("festival") ? 1 : 0);
  return { done, total: GYM_SLOT_KEYS.length + 1 };
}

/** Debug mode only (`?debug=1`): every place and the sports festival open whatever the progress. */
export const debugUnlock = { all: false };

/** The shop's tutorial is over (the magic pen, and Taro has his schoolbag): every other place opens. */
export function middleOpen(data: SaveData): boolean {
  return debugUnlock.all || storeProgress(data) >= 1 && data.store.steps.includes("taro");
}

/** The classroom, the zoo and the supermarket are restored too: the sports festival can start at the gym. */
export function festivalOpen(data: SaveData): boolean {
  return debugUnlock.all || (["store", "school", "zoo", "market"] as const).every((p) => placeProgress(data, p) >= 1);
}

/** The sports festival has been held and saved: the main story is over. */
export function mainStoryDone(data: SaveData): boolean {
  return data.gym.steps.includes("festival");
}

/** The optional shops open after the main story. */
export function postGameOpen(data: SaveData): boolean {
  return debugUnlock.all || mainStoryDone(data);
}

/** Pet Shop access follows the shared bonus-shop unlock. */
export function petShopOpen(data: SaveData): boolean { return postGameOpen(data); }

/** Animal activities open after the main story and sports festival. */
export function petActivitiesOpen(data: SaveData): boolean { return postGameOpen(data); }

export const POSTGAME_SHOPS = [
  { id: "toys", en: "Toy Store", ja: "おもちゃや" },
  { id: "graphics", en: "Graphics Shop", ja: "グラフィックショップ" },
  { id: "pets", en: "Pet Shop", ja: "ペットショップ" }
] as const;

/** The optional shops that still need help (an older save may have finished one before they moved here). */
export function newShops(data: SaveData) {
  return POSTGAME_SHOPS.filter(({ id }) => placeProgress(data, id) < 1);
}

/** An English list: "A", "A and B", "A, B and C". */
export function listEn(items: readonly string[]): string {
  return items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}` : items[0] ?? "";
}

/** Toy Store restoration units: one per toy order (the first successful play completes it). */
export function toyUnits(data: SaveData): { done: number; total: number } {
  return { done: TOY_KINDS.filter((k) => data.toys.steps.includes(k)).length, total: TOY_KINDS.length };
}

/** Graphics Shop restoration units: the sign and one per product order. */
export function graphicsUnits(data: SaveData): { done: number; total: number } {
  const steps = data.graphics.steps;
  return { done: (steps.includes("sign") ? 1 : 0) + PRODUCT_KINDS.filter((k) => steps.includes(k)).length, total: PRODUCT_KINDS.length + 1 };
}

export function placeProgress(data: SaveData, place: "store" | "school" | "zoo" | "market" | "gym" | "toys" | "graphics" | "books" | "pets"): number {
  if (place === "books") return data.postgame.bookstore.restored ? 1 : 0;
  if (place === "pets") return petsDrawn(data.postgame.pets).length / PET_IDS.length;
  if (place === "toys") { const u = toyUnits(data); return u.done / u.total; }
  if (place === "graphics") { const u = graphicsUnits(data); return u.done / u.total; }
  if (place === "store") return storeProgress(data);
  if (place === "school") return schoolProgress(data);
  const u = place === "zoo" ? zooUnits(data) : place === "market" ? marketUnits(data) : gymUnits(data);
  return u.done / u.total;
}
