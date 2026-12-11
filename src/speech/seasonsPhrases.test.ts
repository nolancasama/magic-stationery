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

  it("requires the skiing action and winter for Kai's reply", () => {
    const phrase = PHRASES.youCanSkiInWinter;
    expect(matchesPhrase("You can ski in winter.", phrase)).toBe(true);
    expect(matchesPhrase("You can skee in wintertime", phrase)).toBe(true);
    for (const text of ["It's winter.", "You can ski.", "You can swim in winter.", "You can ski in summer.", "You can't ski in winter.", "You can not ski in winter."]) {
      expect(matchesPhrase(text, phrase), text).toBe(false);
    }
    expect(phrase.distractors).toEqual(["itsWinter", "iWantSnow"]);
  });
});
