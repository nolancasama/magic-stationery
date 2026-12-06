import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isSpeciesId } from "../game/save.ts";
import { judge, liveGuess } from "./policy.ts";
import type { Recognition } from "./recognizer.ts";
import { decideSpecies, SPECIES, speciesName, speciesPredictions } from "./species.ts";
import { WORDS } from "./vocab.ts";

const predictions = (values: Record<string, number>) => Object.entries(values).map(([label, p]) => ({ label, p }));
const recognition = (values: Record<string, number>): Recognition => {
  const ranked = predictions(values).sort((a, b) => b.p - a.p);
  return {
    labels: Object.keys(values), probs: new Float32Array(Object.values(values)), ranked,
    ink: 600, size: 300, features: { aspect: 1.5, major: 200, minor: 130 }, simplified: [], ms: 0
  };
};

describe("plush species naming", () => {
  it("names a clear rabbit with substantial probability and a clear margin", () => {
    expect(decideSpecies(predictions({ rabbit: .66, cat: .22, dragon: .025, circle: .015 })))
      .toEqual({ kind: "clear", species: "rabbit", alternatives: ["cat"] });
  });

  it("asks the child about ambiguous species and offers the next guesses", () => {
    expect(decideSpecies(predictions({ rabbit: .34, cat: .31, mouse: .18, dog: .07, bear: .03 })))
      .toEqual({ kind: "confirm", species: "rabbit", alternatives: ["cat", "mouse", "dog"] });
  });

  it("does not claim an animal for a scribble or a dominant non-animal guess", () => {
    expect(decideSpecies(predictions({ squiggle: .92, rabbit: .04, cat: .02 })).kind).toBe("none");
    expect(decideSpecies(predictions({ car: .75, rabbit: .15, cat: .10 })).kind).toBe("none");
  });

  it("combines teddy-bear and bear probability into bear", () => {
    expect(decideSpecies(predictions({ "teddy-bear": .39, bear: .27, cat: .18, circle: .10 })))
      .toEqual({ kind: "clear", species: "bear", alternatives: ["cat"] });
  });

  it("never proposes a species from a very diffuse low-confidence distribution", () => {
    expect(decideSpecies(SPECIES.map((s) => ({ label: s.labels[0], p: 1 / SPECIES.length }))))
      .toEqual({ kind: "none", species: null, alternatives: [] });
    expect(decideSpecies([]).kind).toBe("none");
  });

  it("requires the probability floor and margin independently for a clear name", () => {
    expect(decideSpecies(predictions({ rabbit: .59, cat: .10, pencil: .10 })).kind).toBe("confirm");
    expect(decideSpecies(predictions({ rabbit: .60, cat: .38, pencil: .02 })).kind).toBe("confirm");
    expect(decideSpecies(predictions({ rabbit: .60, cat: .20, pencil: .20 })).kind).toBe("clear");
  });

  it("ignores malformed probabilities instead of inventing a species", () => {
    expect(decideSpecies(predictions({ rabbit: Number.NaN, dog: -1, cat: Number.POSITIVE_INFINITY })).kind).toBe("none");
  });

  it("keeps low-confidence animal acceptance separate from optional naming", () => {
    const rec = recognition({ circle: .94, rabbit: .06 });
    expect(judge(rec, "animal", { misses: 0, strict: true }).kind).toBe("accept");
    expect(decideSpecies(speciesPredictions(rec)).kind).toBe("none");
    const diffuse = recognition(Object.fromEntries(SPECIES.map((s) => [s.labels[0], 1 / SPECIES.length])));
    expect(judge(diffuse, "animal", { misses: 0, strict: true }).kind).toBe("accept");
    expect(decideSpecies(speciesPredictions(diffuse)).kind).toBe("none");
  });

  it("keeps the animal gate's entire original label set at full weight", () => {
    const original = ["lion", "elephant", "giraffe", "zebra", "monkey", "penguin", "panda", "duck", "fish", "tiger",
      "bear", "kangaroo", "camel", "crocodile", "flamingo", "owl", "parrot", "snake", "frog", "rabbit", "swan",
      "rhinoceros", "octopus", "whale", "dolphin", "shark", "sea turtle", "crab", "snail", "butterfly", "bee",
      "spider", "bird", "horse", "cow", "pig", "sheep", "cat", "dog", "mouse", "teddy-bear", "dragon"];
    expect(WORDS.animal.accepts).toEqual(Object.fromEntries(original.map((label) => [label, 1])));
    for (const label of original) {
      expect(judge(recognition({ [label]: .7, circle: .3 }), "animal", { misses: 0, strict: true }).kind).toBe("accept");
    }
  });

  it("uses concrete names only for clear live guesses, without generic Animal", () => {
    expect(liveGuess(recognition({ rabbit: .8, cat: .2 }), "animal")).toEqual({ label: "rabbit", isTarget: false });
    expect(liveGuess(recognition({ rabbit: .4, cat: .4, mouse: .2 }), "animal")).toBeNull();
  });

  it("offers only model-supported, save-compatible bilingual species", () => {
    const labels = new Set(fs.readFileSync(path.resolve(__dirname, "../../tools/sketch-model/classes.txt"), "utf8")
      .split(/\r?\n/).map((line) => line.trim()).filter((line) => line && !line.startsWith("#")));
    for (const species of SPECIES) {
      expect(isSpeciesId(species.id)).toBe(true);
      expect(species.ja.length).toBeGreaterThan(0);
      for (const label of species.labels) expect(labels.has(label)).toBe(true);
    }
    expect(speciesName(undefined)).toBeUndefined();
    expect(speciesName("unknown-animal")).toBeUndefined();
    expect(speciesName("sea-turtle")?.en).toBe("sea turtle");
  });
});
