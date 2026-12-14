import { describe, expect, it } from "vitest";
import { PET_IDS, PETS, petsDefaults, petsDrawn, petsInTown, sanitizePets } from "./pets.ts";
import { postgameDefaults, sanitizePostgame } from "./postgame.ts";
import { PHRASES } from "../speech/phrases.ts";
import { WORDS } from "../recognition/vocab.ts";

const art = { w: 100, h: 80, lw: 6, strokes: [{ c: "#333333", w: 6, p: [10, 10, 50, 40, 90, 20] }] };

describe("pet shop save", () => {
  it("starts with four empty enclosures", () => {
    expect(petsDefaults()).toEqual({
      dog: { art: null, released: false }, cat: { art: null, released: false },
      bird: { art: null, released: false }, snake: { art: null, released: false }
    });
    expect(postgameDefaults().pets).toEqual(petsDefaults());
  });

  it("keeps drawn and released pets, and never releases a pet without art", () => {
    const pets = sanitizePets({ dog: { art, released: true }, cat: { art: null, released: true }, bird: { art }, snake: "broken" });
    expect(pets.dog.released).toBe(true);
    expect(pets.dog.art).not.toBeNull();
    expect(pets.cat).toEqual({ art: null, released: false });
    expect(pets.bird.released).toBe(false);
    expect(pets.snake).toEqual({ art: null, released: false });
    expect(petsDrawn(pets)).toEqual(["dog", "bird"]);
    expect(petsInTown(pets)).toEqual(["dog"]);
  });

  it("old saves without pets load with empty enclosures; pets survive a save round trip", () => {
    expect(sanitizePostgame({ cat: { art, restored: true } }).pets).toEqual(petsDefaults());
    const pg = postgameDefaults();
    pg.pets.snake = { art, released: true };
    const back = sanitizePostgame(JSON.parse(JSON.stringify(pg)));
    expect(back.pets.snake.released).toBe(true);
    expect(back.pets.snake.art?.strokes.length).toBe(1);
  });

  it("every pet has a recognition word and an 'I like ...' phrase", () => {
    for (const id of PET_IDS) {
      expect(WORDS[PETS[id].word as keyof typeof WORDS]).toBeTruthy();
      expect(PHRASES[PETS[id].phrase].en).toBe(`I like ${PETS[id].plural}.`);
    }
  });
});
