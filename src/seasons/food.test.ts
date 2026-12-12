import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import type { Art } from "../draw/art.ts";
import { KEY, MARKET_SLOT_KEYS, SLOT_KEYS, TOY_KINDS, type Storage } from "../game/save.ts";
import { exampleFor } from "../recognition/examples.ts";
import { parseModel } from "../recognition/model.ts";
import { Recognizer } from "../recognition/recognizer.ts";
import { FOOD_LABELS, foodSources, GUIDED_FOODS, isFoodLabel, SUGGESTED_FOODS } from "./food.ts";
import { seasonsDefaults } from "./save.ts";

const ART: Art = { w: 18, h: 16, lw: 3, strokes: [{ c: "#314159", p: [3, 3, 15, 12] }] };
const OTHER_ART: Art = { ...ART, strokes: [{ c: "#543210", p: [4, 4, 12, 10] }] };
const SLOT = { tints: [null], arts: [ART] };

function storageFor(raw: string | null) {
  return {
    getItem: vi.fn((key: string) => key === KEY ? raw : null),
    setItem: vi.fn<Storage["setItem"]>(),
    removeItem: vi.fn<Storage["removeItem"]>()
  } satisfies Storage;
}

describe("picnic food labels", () => {
  it("uses edible model categories and guides children with recognised built-in examples", () => {
    const file = readFileSync(new URL("../../public/models/sketch-model.bin", import.meta.url));
    const recognizer = new Recognizer(parseModel(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)));
    expect(new Set(FOOD_LABELS).size).toBe(FOOD_LABELS.length);
    for (const label of FOOD_LABELS) expect(recognizer.labels).toContain(label);
    for (const label of ["apple", "strawberry", "sandwich", "cookie", "hot dog"]) expect(isFoodLabel(label)).toBe(true);
    for (const label of ["cup", "mug", "bamboo", "bear", "car", "circle"]) expect(isFoodLabel(label)).toBe(false);
    expect(SUGGESTED_FOODS).toHaveLength(8);
    for (const label of SUGGESTED_FOODS) expect(isFoodLabel(label)).toBe(true);
    for (const label of GUIDED_FOODS) {
      const example = exampleFor(label);
      expect(example, label).toBeTruthy();
      const recognised = recognizer.recognize(example!.strokes.map((stroke) => stroke.points));
      expect(recognised.ranked[0].label, label).toBe(label);
    }
  });

  it("can offer only original-town drawings in the reuse picker", () => {
    const storage = storageFor(JSON.stringify({ v: 1, market: { slots: { apples: SLOT } } }));
    expect(foodSources(null, storage).food).toEqual([{ art: ART, label: "apple", kind: "apple", edible: true }]);
    expect(storage.setItem).not.toHaveBeenCalled();
  });
});

describe("picnic food sources", () => {
  it("imports spring, town, and book drawings with labels and leaves the original save untouched", () => {
    const spring = seasonsDefaults(4);
    spring.creations = { "spring-strawberry": ART, "spring-food": OTHER_ART, "spring-sakura": ART };
    spring.stories.spring = { stage: "picnic", done: false, data: { foodLabel: "pizza" } };
    const raw = JSON.stringify({
      v: 1,
      market: { slots: { apples: SLOT, milk: { tints: [null] } } },
      zoo: { slots: { bananas: SLOT, bamboo: SLOT } },
      store: { slots: { pencilCup: { tints: [null], drawing: [[[12, 10], [15, 100]]] }, scissors: SLOT } },
      toys: { designs: { car: [{ art: ART, color: null }, { art: ART, body: OTHER_ART, color: null }] }, shown: { car: 1 } },
      postgame: { bus: { art: ART }, bookstore: {
        stories: { "hungryPanda.v1": { art: { banana: ART } } },
        alphabet: { pages: { J: { word: "juice", art: ART }, R: { word: "rabbit", art: ART } } }
      } }
    });
    const storage = storageFor(raw);
    const sources = foodSources(spring, storage);
    expect(sources.food.map((item) => item.label)).toEqual(["strawberry", "pizza", "banana", "apple", "juice"]);
    expect(sources.food.every((item) => item.edible && item.art)).toBe(true);
    expect(sources.things.map((item) => item.label)).toEqual(["toy car", "pencil", "scissors", "bus"]);
    expect(sources.things.every((item) => !item.edible && item.art)).toBe(true);
    expect(sources.things[0].art).toEqual(OTHER_ART);
    expect(sources.things[1].art?.strokes[0].p).toHaveLength(4);
    expect(storage.getItem).toHaveBeenCalledExactlyOnceWith(KEY);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.removeItem).not.toHaveBeenCalled();
  });

  it("caps both lists while keeping the spring creations and representing produce and toys", () => {
    const spring = seasonsDefaults(4);
    spring.creations = { "spring-strawberry": ART, "spring-food": OTHER_ART };
    spring.stories.spring = { stage: "picnic", done: false, data: { foodLabel: 17 } };
    const storage = storageFor(JSON.stringify({
      v: 1,
      market: { slots: Object.fromEntries(MARKET_SLOT_KEYS.map((key) => [key, SLOT])) },
      zoo: { slots: { bananas: SLOT } },
      store: { slots: Object.fromEntries(SLOT_KEYS.map((key) => [key, SLOT])) },
      toys: { designs: Object.fromEntries(TOY_KINDS.map((key) => [key, [{ art: ART, color: null }]])) }
    }));
    const sources = foodSources(spring, storage);
    expect(sources.food).toHaveLength(8);
    expect(sources.food.map((item) => item.label).slice(0, 3)).toEqual(["strawberry", "food", "banana"]);
    expect(sources.things).toHaveLength(8);
    expect(sources.things.map((item) => item.kind).slice(0, 5)).toEqual(TOY_KINDS);
  });

  it.each([null, "{broken", '{"v":2}', JSON.stringify({ v: 1, market: { slots: { apples: { tints: [null], arts: [{}] } } } })])(
    "ignores absent or unusable original data (%s)", (raw) => {
      expect(foodSources(seasonsDefaults(4), storageFor(raw))).toEqual({ food: [], things: [] });
    }
  );
});
