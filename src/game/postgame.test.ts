import { describe, expect, it } from "vitest";
import type { Art } from "../draw/art.ts";
import { bookstoreStories, bookstoreUnits, FLOWER_BOOK_CAPACITY, postgameDefaults, removeFlowerDesign, sanitizePostgame, spotRestored, SPOT_IDS, STORY_ID, storyProgressDefaults } from "./postgame.ts";
import { ALPHABET_LETTERS } from "./alphabet/letters.ts";
import { defaults, load, sanitize, saveFlowerBook } from "./save.ts";

const art: Art = { w: 100, h: 100, lw: 9, strokes: [{ c: "#222222", p: [10, 10, 90, 90] }] };
const designs = Array.from({ length: FLOWER_BOOK_CAPACITY + 1 }, (_, i) => ({ ...art, w: art.w + i }));

describe("Flower Book", () => {
  it("keeps old four-design saves and their numeric assignments", () => {
    const flowers = { beds: [3, null, 1, 0, 3, 2], designs: designs.slice(0, 4) };
    expect(sanitizePostgame({ flowers }).flowers).toEqual(flowers);
  });

  it("keeps six distinct beds and extra designs, bounded by the book capacity", () => {
    const beds = [0, 1, 2, 3, 4, 5];
    for (const length of [6, 9, designs.length]) {
      const flowers = { beds, designs: designs.slice(0, length) };
      expect(sanitizePostgame({ flowers }).flowers).toEqual({ beds, designs: flowers.designs.slice(0, FLOWER_BOOK_CAPACITY) });
    }
  });

  it("drops invalid references and preserves which designs surviving beds use", () => {
    const flowers = { beds: [3, 2, 1, 24, -1, 1.5], designs: [designs[0], null, designs[1], designs[2]] };
    expect(sanitizePostgame({ flowers }).flowers).toEqual({ beds: [2, 1, null, null, null, null], designs: designs.slice(0, 3) });
  });

  it("protects planted designs and re-indexes all beds after an unused design is removed", () => {
    const flowers = { beds: [3, 1, null, 1, 3, 0], designs: designs.slice(0, 4) };
    expect(removeFlowerDesign(flowers, 1)).toBeNull();
    expect(removeFlowerDesign(flowers, 2)).toEqual({ beds: [2, 1, null, 1, 2, 0], designs: [designs[0], designs[1], designs[3]] });
    expect(flowers.beds).toEqual([3, 1, null, 1, 3, 0]);
  });

  it("keeps the previous in-memory and persisted book when storage refuses a replacement", () => {
    const save = defaults();
    let text = "";
    let refuse = false;
    const storage: Storage = {
      length: 1,
      clear: () => { text = ""; },
      key: () => null,
      removeItem: () => { text = ""; },
      setItem: (_key: string, value: string) => {
        if (refuse) throw new DOMException("Quota exceeded", "QuotaExceededError");
        text = value;
      },
      getItem: () => text
    };
    const first = { beds: [0, null, null, null, null, null], designs: [art] };
    const replacement = { beds: [1, null, null, null, null, null], designs: designs.slice(0, 2) };
    expect(saveFlowerBook(storage, save, first)).toBe(true);
    refuse = true;
    expect(saveFlowerBook(storage, save, replacement)).toBe(false);
    expect(saveFlowerBook(null, save, replacement)).toBe(false);
    expect(save.postgame.flowers).toBe(first);
    expect(load(storage).postgame.flowers).toEqual(first);
  });
});

describe("postgame save", () => {
  it("an old save without the section gets every spot unrestored, other progress kept", () => {
    const old = { ...defaults(), gym: { steps: ["festival"], slots: {} } } as Record<string, unknown>;
    delete old.postgame;
    const s = sanitize(JSON.parse(JSON.stringify(old)));
    expect(s.gym.steps).toContain("festival");
    expect(s.postgame).toEqual(postgameDefaults());
    for (const id of SPOT_IDS) expect(spotRestored(s, id)).toBe(id === "catHouse");
  });

  it("round-trips every activity and keeps them independent", () => {
    const pg = postgameDefaults();
    pg.flowers.designs = [art];
    pg.flowers.beds[2] = 0;
    const back = sanitizePostgame(JSON.parse(JSON.stringify(pg)));
    expect(back).toEqual(pg);
    expect(SPOT_IDS.filter((id) => spotRestored({ ...defaults(), postgame: back }, id))).toEqual(["bed2"]);
  });

  it("drops bed references to missing designs and restored flags without art", () => {
    const back = sanitizePostgame({ flowers: { beds: [5, 0, null], designs: [] }, bus: { restored: true }, cat: { restored: true, art: null } });
    expect(back.flowers.beds.every((b) => b === null)).toBe(true);
    expect(back.bus.restored).toBe(false);
    expect(back.cat.restored).toBe(false);
  });

  it("keeps a redesigned bike restored and book pages by reference, not copies", () => {
    const pg = postgameDefaults();
    const wheel = { art, hub: { x: 50, y: 50 } };
    pg.bike = { design: { rear: wheel, front: wheel, frame: art, seat: { x: 40, y: 20 }, bars: { x: 80, y: 20 } }, restored: true };
    const book = storyProgressDefaults();
    pg.bookstore.stories[STORY_ID] = book;
    book.art.rabbit = art;
    book.pages[0] = { done: true, items: [{ ref: "rabbit", x: 0.5, y: 0.5, s: 0.6 }], deco: null };
    book.pages[1] = { done: true, items: [{ ref: "rabbit", x: 0.3, y: 0.6, s: 0.5 }, { ref: "nope" as never, x: 0, y: 0, s: 1 }], deco: art };
    const back = sanitizePostgame(JSON.parse(JSON.stringify(pg)));
    expect(back.bike.restored).toBe(true);
    expect(back.bookstore.stories[STORY_ID]!.pages[1].items.map((i) => i.ref)).toEqual(["rabbit"]);
    expect(back.bookstore.stories[STORY_ID]!.finished).toBe(false);
    expect(sanitizePostgame({ bookstore: { story: "other", art } }).bookstore.stories).toEqual({});
  });
});

describe("Bookstore story saves", () => {
  const finishedBook = () => {
    const book = storyProgressDefaults();
    book.art = { rabbit: art, bird: { ...art, w: 120 }, tree: { ...art, h: 140 } };
    book.pages.forEach((page, i) => {
      page.done = true;
      page.items = [{ ref: "rabbit", x: 0.3 + i / 10, y: 0.6, s: 0.5 }];
      page.deco = art;
    });
    book.finished = true;
    return book;
  };

  it("migrates a legacy book without changing art, pages, completion or restoration", () => {
    const oldBook = finishedBook();
    const legacy = { story: STORY_ID, ...oldBook, restored: true };
    const bookstore = sanitizePostgame({ bookstore: legacy }).bookstore;
    expect(bookstore).toEqual({ stories: { [STORY_ID]: oldBook }, restored: true, alphabet: { pages: {}, completeCelebrated: false } });
    expect(Object.keys(bookstore.stories)).toEqual([STORY_ID]);
    expect(sanitizePostgame({ bookstore }).bookstore).toEqual(bookstore);
    expect(legacy.art).toEqual(oldBook.art);
  });

  it("keeps restoration independently of unfinished books and prefers an already migrated book", () => {
    const book = storyProgressDefaults();
    book.art.rabbit = art;
    const bookstore = sanitizePostgame({ bookstore: {
      story: STORY_ID, ...finishedBook(), stories: { [STORY_ID]: book }, restored: true
    } }).bookstore;
    expect(bookstore).toEqual({ stories: { [STORY_ID]: book }, restored: true, alphabet: { pages: {}, completeCelebrated: false } });
    expect(sanitizePostgame({ bookstore }).bookstore).toEqual(bookstore);
  });

  it("keeps each story's shared-name art isolated and validates placements against that story", () => {
    const balloon = finishedBook();
    const cat = storyProgressDefaults();
    cat.art = { cat: art, bird: { ...art, w: 70 }, tree: { ...art, h: 80 }, rabbit: art };
    cat.pages[0].items = [
      { ref: "cat", x: 0.4, y: 0.5, s: 0.6 },
      { ref: "rabbit", x: 0.5, y: 0.5, s: 0.6 }
    ];
    const bookstore = sanitizePostgame({ bookstore: {
      stories: { [STORY_ID]: balloon, "catAndBird.v1": cat, unknown: finishedBook() }, restored: false
    } }).bookstore;
    expect(Object.keys(bookstore.stories)).toEqual([STORY_ID, "catAndBird.v1"]);
    expect(bookstore.stories[STORY_ID]).toEqual(balloon);
    const savedCat = bookstore.stories["catAndBird.v1"]!;
    expect(savedCat.art).toEqual({ cat: art, bird: cat.art.bird, tree: cat.art.tree });
    expect(savedCat.pages[0].items.map(({ ref }) => ref)).toEqual(["cat"]);
    expect(savedCat.art.bird).not.toEqual(bookstore.stories[STORY_ID]!.art.bird);
    savedCat.art.tree!.h = 123;
    expect(bookstore.stories[STORY_ID]!.art.tree!.h).toBe(140);
    expect(bookstore.stories[STORY_ID]!.finished).toBe(true);
    expect(savedCat.finished).toBe(false);
  });
});

describe("schema freeze 2026-12-06", () => {
  it("keeps a bus chassis with its body and drops it without one; legacy buses have none", () => {
    const withChassis = sanitizePostgame({ bus: { art, restored: true, passenger: "bench", chassis: art } }).bus;
    expect(withChassis.chassis).toEqual(art);
    expect(sanitizePostgame({ bus: { art: null, chassis: art } }).bus.chassis).toBeUndefined();
    const legacy = sanitizePostgame({ bus: { art, restored: true, passenger: "away" } }).bus;
    expect(legacy).toEqual({ art, restored: true, passenger: "away" });
  });

  it("keeps a confirmed plush species and never invents one", () => {
    const plush = (extra: object) => sanitize({ ...defaults(), toys: { ...defaults().toys, designs: { plush: [{ creation: "body", art, color: "#ff8800", ...extra }] } } }).toys.designs.plush?.[0];
    expect(plush({ species: "rabbit" })).toMatchObject({ species: "rabbit" });
    expect(plush({})).not.toHaveProperty("species");
    expect(plush({ species: "<b>" })).not.toHaveProperty("species");
  });
});

describe("Bookstore story counter (2026-12-07)", () => {
  const finish = (pg: ReturnType<typeof postgameDefaults>, id: keyof typeof pg.bookstore.stories) => {
    pg.bookstore.stories[id] = { ...storyProgressDefaults(), finished: true };
  };
  it("counts finished stories out of three, in any order, each once", () => {
    const pg = postgameDefaults();
    expect(bookstoreStories(pg)).toEqual({ done: 0, total: 3 });
    finish(pg, "catAndBird.v1");
    expect(bookstoreStories(pg).done).toBe(1);
    pg.bookstore.stories["hungryPanda.v1"] = storyProgressDefaults(); // started, not finished
    expect(bookstoreStories(pg).done).toBe(1);
    finish(pg, "hungryPanda.v1");
    finish(pg, "hungryPanda.v1"); // re-reading / redrawing never counts twice
    expect(bookstoreStories(pg).done).toBe(2);
    finish(pg, STORY_ID);
    expect(bookstoreStories(pg)).toEqual({ done: 3, total: 3 });
  });
  it("is separate from restoration, which one finished story is enough for", () => {
    const pg = postgameDefaults();
    finish(pg, STORY_ID);
    pg.bookstore.restored = true;
    expect(spotRestored({ ...defaults(), postgame: pg }, "bookstore")).toBe(true);
    expect(bookstoreStories(pg)).toEqual({ done: 1, total: 3 });
  });
  it("a legacy single-book save shows 1 / 3 after loading", () => {
    const book = storyProgressDefaults();
    book.pages.forEach((page) => { page.done = true; });
    const legacy = { story: STORY_ID, ...book, finished: true, restored: true };
    const pg = sanitizePostgame({ bookstore: legacy });
    expect(bookstoreStories(pg)).toEqual({ done: 1, total: 3 });
  });
});

describe("Bookstore units", () => {
  it("counts the complete alphabet once alongside finished stories", () => {
    const save = defaults();
    expect(bookstoreUnits(save)).toEqual({ done: 0, total: 4 });
    save.postgame.bookstore.stories[STORY_ID] = { ...storyProgressDefaults(), finished: true };
    for (const letter of ALPHABET_LETTERS) {
      save.postgame.bookstore.alphabet.pages[letter.id] = { word: letter.choices[0].word, art };
    }
    expect(bookstoreUnits(save)).toEqual({ done: 2, total: 4 });
    save.postgame.bookstore.alphabet.completeCelebrated = true;
    save.postgame.bookstore.alphabet.pages.A = { word: ALPHABET_LETTERS[0].choices[0].word, art };
    expect(bookstoreUnits(save)).toEqual({ done: 2, total: 4 });
  });
});

describe("legacy cat migration", () => {
  it.each([false, true])("migrates legacy art with restored=%s", (restored) => {
    const result = sanitize({ v: 1, postgame: { cat: { art, restored } } });
    expect(result.postgame.pets.cat).toEqual({ art: result.postgame.cat.art, released: restored });
    expect(result.postgame.cat.art).not.toBeNull();
    expect(sanitize(result).postgame).toEqual(result.postgame);
  });
  it("prefers existing Pet Shop art", () => {
    const other = { ...art, w: 80 };
    const result = sanitize({ v: 1, postgame: { cat: { art, restored: true }, pets: { cat: { art: other, released: false } } } });
    expect(result.postgame.pets.cat.art?.w).toBe(other.w);
    expect(result.postgame.pets.cat.released).toBe(false);
    expect(sanitize(result).postgame).toEqual(result.postgame);
  });
  it("leaves an absent cat empty", () => {
    const result = sanitize({});
    expect(result.postgame.pets.cat).toEqual({ art: null, released: false });
    expect(sanitize(result).postgame).toEqual(result.postgame);
  });
});
