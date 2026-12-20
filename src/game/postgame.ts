/**
 * Postgame town restoration (2026-12-04): the six flowerbeds, the bus stop, the cat
 * owner's house, the bicycle by the Stationery Store and the Bookstore. Each unlocks
 * with the main story (`postGameOpen`) and is restored only by its own activity.
 *
 * Only the child's art and the small numbers needed to rebuild a scene are saved;
 * textures, contours and physics are derived on load.
 */
import { sanitizeArt, type Art } from "../draw/art.ts";
import { alphabetCompleteUnlocked, alphabetDefaults, sanitizeAlphabet, type AlphabetProgress } from "./alphabet/progress.ts";
import { petsDefaults, sanitizePets, type PetsSave } from "./pets.ts";
import { petActivitiesOpen, type SaveData } from "./save.ts";

export const BED_COUNT = 6;
/** Safety ceiling for the Flower Book and for imported saves. */
export const FLOWER_BOOK_CAPACITY = 24;

export interface P { x: number; y: number }

/** One wheel: the child's outline (canvas art units) and the hub they placed (same units). */
export interface WheelDesign { art: Art; hub: P }

/**
 * The child's side-view bicycle. Every part shares one canvas coordinate frame (the
 * designer's canvas; `frame.w` x `frame.h` art units, +x towards the front, +y down).
 */
export interface BikeDesign {
  rear: WheelDesign;
  front: WheelDesign;
  frame: Art;
  seat: P;
  bars: P;
}

export type StoryArtId = "rabbit" | "balloon" | "tree" | "bird" | "panda" | "monkey" | "banana" | "cat";
export const STORY_ART_IDS: StoryArtId[] = ["rabbit", "balloon", "tree", "bird", "panda", "monkey", "banana", "cat"];
export const STORY_ID = "lostBalloon.v1";
export const STORY_IDS = [STORY_ID, "hungryPanda.v1", "catAndBird.v1"] as const;
export type StoryId = typeof STORY_IDS[number];
/** Save validation shares only these identifiers with the story registry, not rendering data. */
export const STORY_ART_IDS_BY_STORY: Record<StoryId, readonly StoryArtId[]> = {
  "lostBalloon.v1": ["rabbit", "balloon", "tree", "bird"],
  "hungryPanda.v1": ["panda", "monkey", "banana"],
  "catAndBird.v1": ["cat", "bird", "tree"]
};
export const STORY_PAGES = 5;

/** A placed illustration on a page: x, y = centre, s = height, all as fractions of the picture area. */
export interface Placement { ref: StoryArtId; x: number; y: number; s: number }

export interface StoryPage {
  done: boolean;
  items: Placement[];
  /** Optional free decorations, drawn over the whole picture area (not recognised). */
  deco: Art | null;
}

export interface StoryProgress {
  art: Partial<Record<StoryArtId, Art>>;
  pages: StoryPage[];
  finished: boolean;
}

export function storyProgressDefaults(): StoryProgress {
  return {
    art: {},
    pages: Array.from({ length: STORY_PAGES }, () => ({ done: false, items: [], deco: null })),
    finished: false
  };
}

export interface PostgameSave {
  flowers: {
    /** Per bed: index into `designs` once the child has made that bed's flowers. */
    beds: (number | null)[];
    designs: Art[];
  };
  /**
   * `chassis` (2026-12-06): the child's chassis drawing, in the same canvas frame as `art`.
   * Absent/null = a legacy bus (or one not redesigned yet): it keeps the old functional fit.
   */
  bus: { art: Art | null; restored: boolean; passenger: "bench" | "away"; chassis?: Art | null };
  cat: { art: Art | null; restored: boolean };
  bike: { design: BikeDesign | null; restored: boolean };
  bookstore: {
    stories: Partial<Record<StoryId, StoryProgress>>;
    restored: boolean;
    alphabet: AlphabetProgress;
  };
  /** Pet Shop drawings and release state. */
  pets: PetsSave;
}

export type FlowerBook = PostgameSave["flowers"];

/** Remove an unused design, retaining the artwork assigned to every bed. */
export function removeFlowerDesign(book: FlowerBook, index: number): FlowerBook | null {
  if (!book.designs[index] || book.beds.includes(index)) return null;
  return {
    designs: book.designs.filter((_, n) => n !== index),
    beds: book.beds.map((bed) => bed !== null && bed > index ? bed - 1 : bed)
  };
}

export function postgameDefaults(): PostgameSave {
  return {
    flowers: { beds: Array(BED_COUNT).fill(null), designs: [] },
    bus: { art: null, restored: false, passenger: "bench" },
    cat: { art: null, restored: false },
    bike: { design: null, restored: false },
    bookstore: {
      stories: {},
      restored: false,
      alphabet: alphabetDefaults()
    },
    pets: petsDefaults()
  };
}

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const obj = (x: unknown): Record<string, unknown> | null => (x && typeof x === "object" ? (x as Record<string, unknown>) : null);
const point = (x: unknown): P | null => {
  const o = obj(x);
  return o && num(o.x) && num(o.y) ? { x: o.x, y: o.y } : null;
};

function sanitizeWheel(raw: unknown): WheelDesign | null {
  const o = obj(raw);
  const art = o && sanitizeArt(o.art);
  const hub = o && point(o.hub);
  return art && hub ? { art, hub } : null;
}

function sanitizeBike(raw: unknown): BikeDesign | null {
  const o = obj(raw);
  if (!o) return null;
  const rear = sanitizeWheel(o.rear), front = sanitizeWheel(o.front), frame = sanitizeArt(o.frame);
  const seat = point(o.seat), bars = point(o.bars);
  return rear && front && frame && seat && bars ? { rear, front, frame, seat, bars } : null;
}

function sanitizePage(raw: unknown, artIds: readonly StoryArtId[]): StoryPage {
  const o = obj(raw);
  const page: StoryPage = { done: false, items: [], deco: null };
  if (!o) return page;
  page.done = o.done === true;
  if (Array.isArray(o.items)) {
    for (const it of o.items) {
      const p = obj(it);
      if (p && artIds.includes(p.ref as StoryArtId) && num(p.x) && num(p.y) && num(p.s) && p.s > 0) {
        page.items.push({ ref: p.ref as StoryArtId, x: p.x, y: p.y, s: p.s });
      }
    }
  }
  page.deco = o.deco ? sanitizeArt(o.deco) : null;
  return page;
}

function sanitizeStory(raw: unknown, storyId: StoryId): StoryProgress | null {
  const source = obj(raw);
  if (!source) return null;
  const progress = storyProgressDefaults();
  const artIds = STORY_ART_IDS_BY_STORY[storyId];
  const art = obj(source.art);
  if (art) for (const id of artIds) {
    const a = sanitizeArt(art[id]);
    if (a) progress.art[id] = a;
  }
  if (Array.isArray(source.pages)) {
    const pages = source.pages;
    progress.pages = Array.from({ length: STORY_PAGES }, (_, i) => sanitizePage(pages[i], artIds));
  }
  progress.finished = source.finished === true && progress.pages.every((p) => p.done);
  return progress;
}

/** Missing or broken sections fall back to "not done yet"; nothing else in the save is touched. */
export function sanitizePostgame(raw: unknown): PostgameSave {
  const out = postgameDefaults();
  const r = obj(raw);
  if (!r) return out;
  const fl = obj(r.flowers);
  if (fl) {
    const kept = new Map<number, number>();
    if (Array.isArray(fl.designs)) {
      for (let i = 0; i < fl.designs.length && out.flowers.designs.length < FLOWER_BOOK_CAPACITY; i++) {
        const art = sanitizeArt(fl.designs[i]);
        if (!art) continue;
        kept.set(i, out.flowers.designs.length);
        out.flowers.designs.push(art);
      }
    }
    if (Array.isArray(fl.beds)) {
      for (let i = 0; i < BED_COUNT; i++) {
        const v = fl.beds[i];
        out.flowers.beds[i] = kept.get(v) ?? null;
      }
    }
  }
  const bus = obj(r.bus);
  if (bus) {
    out.bus.art = bus.art ? sanitizeArt(bus.art) : null;
    out.bus.restored = bus.restored === true && !!out.bus.art;
    out.bus.passenger = bus.passenger === "away" ? "away" : "bench";
    const chassis = out.bus.art && bus.chassis ? sanitizeArt(bus.chassis) : null;
    if (chassis) out.bus.chassis = chassis;
  }
  const cat = obj(r.cat);
  if (cat) {
    out.cat.art = cat.art ? sanitizeArt(cat.art) : null;
    out.cat.restored = cat.restored === true && !!out.cat.art;
  }
  const bike = obj(r.bike);
  if (bike) {
    out.bike.design = sanitizeBike(bike.design);
    out.bike.restored = bike.restored === true && !!out.bike.design;
  }
  const bs = obj(r.bookstore);
  if (bs) {
    const stories = obj(bs.stories);
    if (stories) for (const id of STORY_IDS) {
      const progress = sanitizeStory(stories[id], id);
      if (progress) out.bookstore.stories[id] = progress;
    }
    // Prefer an already migrated story if both shapes occur in an imported save.
    if (bs.story === STORY_ID && !out.bookstore.stories[STORY_ID]) {
      const progress = sanitizeStory(bs, STORY_ID);
      if (progress) out.bookstore.stories[STORY_ID] = progress;
    }
    // Restoration is historical: redesigning or starting another book never undoes it.
    out.bookstore.restored = bs.restored === true;
    out.bookstore.alphabet = sanitizeAlphabet(bs.alphabet);
  }
  out.pets = sanitizePets(r.pets);
  if (!out.pets.cat.art && out.cat.art) out.pets.cat = { art: out.cat.art, released: out.cat.restored };
  return out;
}

/** Restoration targets in town, each with its own colour level. */
export type SpotId = `bed${0 | 1 | 2 | 3 | 4 | 5}` | "busStop" | "catHouse" | "bike" | "bookstore";
export const SPOT_IDS: SpotId[] = ["bed0", "bed1", "bed2", "bed3", "bed4", "bed5", "busStop", "catHouse", "bike", "bookstore"];

/** The Bookstore counter (2026-12-07): finished stories out of all of them. Restoration is separate
 * (`bookstore.restored`, set by the first Reading Time). Each story counts once, whatever is re-read or redrawn. */
export function bookstoreStories(pg: PostgameSave): { done: number; total: number } {
  return { done: STORY_IDS.filter((id) => pg.bookstore.stories[id]?.finished).length, total: STORY_IDS.length };
}

/** Each finished story and the completed alphabet book count once. */
export function bookstoreUnits(save: SaveData): { done: number; total: number } {
  const stories = bookstoreStories(save.postgame);
  return { done: stories.done + Number(alphabetCompleteUnlocked(save.postgame.bookstore.alphabet)), total: stories.total + 1 };
}

export function spotRestored(save: SaveData, id: SpotId): boolean {
  const pg = save.postgame;
  if (id === "busStop") return pg.bus.restored;
  if (id === "catHouse") return petActivitiesOpen(save);
  if (id === "bike") return pg.bike.restored;
  if (id === "bookstore") return pg.bookstore.restored;
  return pg.flowers.beds[Number(id.slice(3))] !== null;
}
