import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseModel } from "../../recognition/model.ts";
import { WORDS } from "../../recognition/vocab.ts";
import { PHRASES, alphabetPhraseId } from "../../speech/phrases.ts";
import { ALPHABET_LETTERS, ALPHABET_VOLUMES, COMPLETE_ALPHABET } from "./letters.ts";
import { alphabetCompleteUnlocked, alphabetDefaults, alphabetVolumeProgress, sanitizeAlphabet } from "./progress.ts";
import { postgameDefaults, sanitizePostgame } from "../postgame.ts";

function labels(file: string): string[] | null {
  const full = path.resolve(__dirname, "../../../public/models", file);
  if (!fs.existsSync(full)) return null;
  const buf = fs.readFileSync(full);
  return parseModel(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)).labels;
}

const art = { w: 100, h: 100, lw: 9, strokes: [{ c: "#222222", p: [10, 10, 90, 90] }] };

describe("alphabet letters", () => {
  it("has 26 letters with exactly three choices each", () => {
    expect(ALPHABET_LETTERS.map((l) => l.id).join("")).toBe("ABCDEFGHIJKLMNOPQRSTUVWXYZ");
    for (const letter of ALPHABET_LETTERS) expect(letter.choices).toHaveLength(3);
  });

  it("highlights the target letter inside every word, with Qu for Q", () => {
    for (const letter of ALPHABET_LETTERS) {
      for (const c of letter.choices) {
        const [a, b] = c.highlight;
        expect(a, `${letter.id} ${c.word}`).toBeGreaterThanOrEqual(0);
        expect(c.word.slice(a, b)).toBe(letter.id === "Q" ? "qu" : letter.lower);
      }
    }
  });

  it("uses 'X is in ...' for X and 'is for' elsewhere", () => {
    for (const letter of ALPHABET_LETTERS) {
      for (const c of letter.choices) {
        expect(c.sentence).toBe(`${letter.upper} is ${letter.id === "X" ? "in" : "for"} ${c.word}.`);
      }
    }
  });

  it("splits the volumes 7/7/6/6 and the complete book covers A-Z", () => {
    expect(ALPHABET_VOLUMES.map((v) => v.pages.length)).toEqual([7, 7, 6, 6]);
    expect(ALPHABET_VOLUMES.flatMap((v) => v.pages.map((p) => p.id))).toEqual(ALPHABET_LETTERS.map((l) => l.id));
    expect(COMPLETE_ALPHABET.pages).toHaveLength(26);
  });

  it("resolves every recognition target to a model class, vocab word or glyph", () => {
    const sketch = labels("sketch-model.bin");
    const glyphs = labels("glyph-model.bin");
    for (const letter of ALPHABET_LETTERS) {
      for (const { word, target } of letter.choices) {
        if (target === "free") continue;
        if (target.kind === "vocab") expect(WORDS, word).toHaveProperty([target.id]);
        else if (target.kind === "glyph") { if (glyphs) expect(glyphs, word).toContain(target.id); }
        else if (sketch) for (const id of [target.id, ...(target.kind === "model" ? target.aliases ?? [] : [])]) expect(sketch, `${word}: ${id}`).toContain(id);
      }
    }
  });

  it("registers one whole-word phrase per choice", () => {
    for (const letter of ALPHABET_LETTERS) {
      for (const c of letter.choices) expect(PHRASES[alphabetPhraseId(c.word)].en).toBe(c.word);
    }
  });
});

describe("alphabet progress", () => {
  it("derives volume progress and the unlock from the pages", () => {
    const save = alphabetDefaults();
    expect(alphabetVolumeProgress(save, ALPHABET_VOLUMES[0])).toEqual({ done: 0, total: 7, finished: false });
    for (const l of ALPHABET_VOLUMES[0].pages) save.pages[l.id] = { word: l.choices[1].word, art };
    expect(alphabetVolumeProgress(save, ALPHABET_VOLUMES[0]).finished).toBe(true);
    expect(alphabetCompleteUnlocked(save)).toBe(false);
    for (const l of ALPHABET_LETTERS) save.pages[l.id] = { word: l.choices[0].word, art };
    expect(alphabetCompleteUnlocked(save)).toBe(true);
  });

  it("sanitizes unknown letters, words and art", () => {
    const clean = sanitizeAlphabet({
      pages: { A: { word: "apple", art }, B: { word: "sock", art }, "?": { word: "x", art }, C: { word: "cat", art: "nope" } },
      completeCelebrated: "yes"
    });
    expect(Object.keys(clean.pages)).toEqual(["A"]);
    expect(clean.completeCelebrated).toBe(false);
  });

  it("loads an old save without alphabet and keeps the stories", () => {
    const old = postgameDefaults() as unknown as { bookstore: Record<string, unknown> };
    delete old.bookstore.alphabet;
    old.bookstore.restored = true;
    const loaded = sanitizePostgame(old);
    expect(loaded.bookstore.alphabet).toEqual(alphabetDefaults());
    expect(loaded.bookstore.restored).toBe(true);
  });
});
