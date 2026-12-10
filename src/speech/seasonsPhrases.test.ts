import { describe, expect, it } from "vitest";
import { matchesPhrase } from "./match.ts";
import { PHRASES, type PhraseId } from "./phrases.ts";

const requests: PhraseId[] = ["iWantASunnyDay", "iWantRain", "iWantAWindyDay", "iWantSnow", "iWantACloudyDay", "iWantARainbow", "iWantAStorm"];

describe("Seasons weather requests", () => {
  it.each(requests)("accepts %s and distinguishes every other weather request", (id) => {
    const phrase = PHRASES[id];
    expect(matchesPhrase(phrase.en, phrase)).toBe(true);
    expect(phrase.ja).toBeTruthy();
    expect(phrase.distractors?.length).toBeGreaterThan(0);
    for (const other of requests) {
      if (other !== id) expect(matchesPhrase(PHRASES[other].en, phrase)).toBe(false);
    }
    expect(matchesPhrase("I want a day.", phrase)).toBe(false);
  });

  it("accepts recogniser variants and still requires the request", () => {
    expect(matchesPhrase("I wan a sonny day", PHRASES.iWantASunnyDay)).toBe(true);
    expect(matchesPhrase("I want rain bow", PHRASES.iWantARainbow)).toBe(true);
    expect(matchesPhrase("I want wind", PHRASES.iWantAWindyDay)).toBe(true);
    expect(matchesPhrase("It's windy.", PHRASES.iWantAWindyDay)).toBe(false);
  });
});
