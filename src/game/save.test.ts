import { describe, expect, it } from "vitest";
import { defaults, KEY, load, sanitize, sanitizeSign, store, storeProgress, toggleReward, unlockReward, type SignDesign } from "./save.ts";
import { NavMap } from "../world/nav.ts";

class Mem {
  data = new Map<string, string>();
  getItem(k: string) {
    return this.data.get(k) ?? null;
  }
  setItem(k: string, v: string) {
    this.data.set(k, v);
  }
  removeItem(k: string) {
    this.data.delete(k);
  }
}

describe("save", () => {
  it("round-trips", () => {
    const m = new Mem();
    const d = defaults();
    d.started = true;
    d.store.steps = ["pen", "pencils"];
    d.store.slots.pencilCup = { tints: ["#ff0000", null, null], drawing: [[[0, 0], [10, 10]]] };
    d.settings.mic = false;
    store(m, d);
    expect(load(m)).toEqual(d);
  });

  it("survives garbage and foreign data", () => {
    const m = new Mem();
    m.setItem(KEY, "{not json");
    expect(load(m)).toEqual(defaults());
    expect(sanitize({ v: 2 })).toEqual(defaults());
    expect(sanitize(null)).toEqual(defaults());
  });

  it("defaults the English practice section in an old save", () => {
    const m = new Mem();
    m.setItem(KEY, JSON.stringify({ v: 1, started: true, store: { steps: ["pen"] }, settings: { mic: false } }));
    const save = load(m);
    expect(save.english).toEqual({ phrases: {} });
    expect(save.started).toBe(true);
    expect(save.store.steps).toEqual(["pen"]);
    expect(save.settings.mic).toBe(false);
  });

  it("keeps only known English phrases and valid completion counts", () => {
    const m = new Mem();
    const save = sanitize({
      v: 1,
      english: { phrases: {
        doYouHavePen: { full: 2, partial: 1, none: 4 },
        doYouHavePencil: { full: "2", partial: -1, none: 1.5 },
        hereYouAre: { full: Infinity, partial: 3 },
        iLikeSoccer: [],
        goodMorning: null,
        unknownPhrase: { full: 5 },
        constructor: { full: 42 }
      } }
    });
    expect(save.english).toEqual({ phrases: {
      doYouHavePen: { full: 2, partial: 1, none: 4 },
      doYouHavePencil: { full: 0, partial: 0, none: 0 },
      hereYouAre: { full: 0, partial: 3, none: 0 }
    } });
    expect(store(m, save)).toBe(true);
    expect(load(m)).toEqual(save);
    expect(sanitize({ v: 1, english: { phrases: [] } }).english).toEqual({ phrases: {} });
  });

  it("drops invalid fields but keeps valid ones", () => {
    const s = sanitize({
      v: 1,
      started: "yes",
      store: { steps: ["pen", "hack", "ken"], slots: { erasers: { tints: ["#00ff00", "red", 5] }, bogus: { tints: [] }, books: { tints: "x" } } },
      settings: { mic: false, help: "max", japanese: 0 }
    });
    expect(s.started).toBe(false);
    expect(s.store.steps).toEqual(["pen", "ken"]);
    expect(s.store.slots).toEqual({ erasers: { tints: ["#00ff00", null, null] } });
    expect(s.settings.mic).toBe(false);
    expect(s.settings.help).toBe("normal");
    expect(s.settings.japanese).toBe(true);
  });

  it("progress counts restored displays", () => {
    const d = defaults();
    expect(storeProgress(d)).toBe(0);
    d.store.slots.books = { tints: [null] };
    d.store.slots.rulers = { tints: [null] };
    expect(storeProgress(d)).toBe(0.25);
  });

  const toyArt = { w: 40, h: 30, lw: 4, strokes: [{ c: "#2468ac", p: [5, 10, 25, 20] }] };
  const handleArt = { w: 20, h: 40, lw: 5, strokes: [{ c: "#deac40", p: [5, 5, 10, 35] }] };

  it("keeps legacy toys, including the kendama handle and the shop's progress", () => {
    const kite = { art: toyArt, color: null };
    const kendama = { art: toyArt, color: "#aa3377", body: handleArt };
    const toys = {
      ...defaults().toys,
      steps: ["toyIntro", "kite", "kendama"],
      designs: { kite: [kite, { ...kite, body: handleArt, free: true }], kendama: [kendama] },
      shown: { kite: 1 }, kendama: 3, records: { kite: 22 }
    };
    expect(sanitize({ v: 1, toys }).toys).toEqual(toys);
  });

  it("keeps a creation-first toy without a picture and requires its drawn body", () => {
    const toy = { creation: "body", art: toyArt, color: "#ffd500" };
    const picture = { ...toy, decoration: handleArt, free: true };
    const empty = { ...toy, art: { ...toyArt, strokes: [] } };
    const toys = { designs: { top: [toy, picture, empty], kendama: [picture] } };
    expect(sanitize({ v: 1, toys }).toys.designs).toEqual({ top: [toy, picture], kendama: [{ ...toy, free: true }] });
  });

  it("merges rewards into a v1 save without changing its progress, drawing or settings", () => {
    const m = new Mem();
    const { rewards: _, ...legacy } = defaults();
    legacy.started = true;
    legacy.store.steps = ["pen", "pencils"];
    legacy.store.slots.pencilCup = { tints: ["#ff0000"], drawing: [[[0, 0], [10, 10]]] };
    legacy.settings.mic = false;
    m.setItem(KEY, JSON.stringify(legacy));
    const save = load(m);
    expect(save).toEqual({ ...legacy, rewards: { earned: [], worn: [] } });
    expect(unlockReward(save, "pencilHat")).toBe(true);
    expect(unlockReward(save, "pencilHat")).toBe(false);
    toggleReward(save, "pencilHat");
    store(m, save);
    const reloaded = load(m);
    expect(unlockReward(reloaded, "pencilHat")).toBe(false);
    expect(reloaded).toEqual({ ...legacy, rewards: { earned: ["pencilHat"], worn: ["pencilHat"] } });
  });

  it("wears one item per slot: one head item with the badge and the apron", () => {
    const save = sanitize({ v: 1, rewards: {
      earned: ["pencilHat", "starBadge", "animalEars", "shopApron", "shopApron", "sportsHeadband", "unknown"],
      worn: ["starBadge", "shopApron", "pencilHat", "animalEars", "animalEars"]
    } });
    expect(save.rewards).toEqual({
      earned: ["pencilHat", "starBadge", "animalEars", "shopApron", "sportsHeadband"], worn: ["starBadge", "shopApron", "animalEars"]
    });
    toggleReward(save, "sportsHeadband");
    expect(save.rewards?.worn).toEqual(["starBadge", "shopApron", "sportsHeadband"]);
    toggleReward(save, "sportsHeadband");
    expect(save.rewards?.worn).toEqual(["starBadge", "shopApron"]);
    toggleReward(save, "starBadge");
    expect(save.rewards?.worn).toEqual(["shopApron"]);
  });

  it("maps reward ids saved by the first version to today's rewards", () => {
    const save = sanitize({ v: 1, rewards: { earned: ["pencilBadge", "yellowHat", "pandaEars", "apron"], worn: ["pandaEars", "apron"] } });
    expect(save.rewards).toEqual({ earned: ["pencilHat", "starBadge", "animalEars", "shopApron"], worn: ["animalEars", "shopApron"] });
  });
});

describe("graphics shop sign saves", () => {
  const ink = { w: 800, h: 226, lw: 9, strokes: [{ c: "#43a047", p: [10, 20, 90, 50], w: 5 }] };
  const legacy: SignDesign = {
    name: "A!", method: "typed", letters: [null, null], free: null, deco: ink,
    decoAt: { x: 0.2, y: 0.3, w: 0.41, h: 0.5 }, bg: "#fff3d6", fg: "#2f3a75", layout: { x: 0.42, y: 0.65, s: 1.1 }
  };

  it.each(["typed", "letters", "free"] as const)("preserves a legacy %s sign without a composition marker", (method) => {
    const sign: SignDesign = {
      ...legacy, method,
      letters: method === "letters" ? [ink, null] : legacy.letters,
      free: method === "free" ? ink : null
    };
    expect(sanitizeSign(sign)).toEqual(sign);
  });

  it.each([0.8, "fill"] as const)("round-trips layers, handwriting and size %s in a composed sign", (textSize) => {
    const m = new Mem();
    const save = defaults();
    const sign: SignDesign = {
      ...legacy, method: "letters", free: ink, letters: [ink, null], textSize,
      deco: null, decoAt: null, bg: "#ffd9e7", fg: "#43a047", layout: { x: 0.46, y: 0.36, s: 1 }
    };
    save.graphics.sign = sign;
    store(m, save);
    expect(load(m).graphics.sign).toEqual(sign);
  });

  it("accepts a composed sign with either ink or a name and drops an empty sign", () => {
    const sign = { ...legacy, deco: null, decoAt: null, textSize: 0.6 };
    expect(sanitizeSign(sign)?.name).toBe("A!");
    expect(sanitizeSign({ ...sign, name: "", letters: [], free: ink })?.free).toEqual(ink);
    expect(sanitizeSign({ ...sign, name: "" })).toBeNull();
  });
});

describe("nav", () => {
  const nav = new NavMap({ minX: -5, maxX: 5, minZ: -3, maxZ: 3 }, [{ minX: -1, maxX: 1, minZ: -3, maxZ: 1.5 }], 0.3);
  it("goes straight when the line is clear", () => {
    expect(nav.route(-4, 2.5, 4, 2.5)).toEqual([[4, 2.5]]);
  });
  it("routes around furniture", () => {
    const path = nav.route(-3, -2, 3, -2);
    expect(path.length).toBeGreaterThan(1);
    let [x, z] = [-3, -2];
    for (const [px, pz] of path) {
      expect(nav.clearLine(x, z, px, pz, 0.25)).toBe(true);
      [x, z] = [px, pz];
    }
    expect(path[path.length - 1]).toEqual([3, -2]);
  });
  it("moves a target inside furniture to the nearest free spot", () => {
    const [x, z] = nav.nearestFree(0, 0);
    expect(nav.collides(x, z, 0.3)).toBe(false);
  });
});
