import { describe, expect, it } from "vitest";
import { isSpeechPrefix, judgeSpeech, matchesPhrase } from "./match.ts";
import { PHRASES } from "./phrases.ts";

describe("Graphics Shop speech", () => {
  it("asks for a colour across spellings and common transcription variants", () => {
    const phrase = PHRASES.whatColourDoYouWant;
    for (const text of ["What colour do you want?", "What color do you want?", "What collar do you want?"]) {
      expect(judgeSpeech([text], [phrase]), text).toMatchObject({ kind: "match", id: phrase.id });
    }
    expect(isSpeechPrefix("What colour", [phrase])).toBe(true);
    expect(matchesPhrase("What do you want?", phrase)).toBe(false);
    expect(matchesPhrase("I want blue", phrase)).toBe(false);
  });

  it("answers a thank-you with the handoff reply", () => {
    const phrase = PHRASES.youreWelcome;
    for (const text of ["You're welcome!", "You’re welcome", "You are welcome", "Your well come"]) {
      expect(judgeSpeech([text], [phrase]), text).toMatchObject({ kind: "match", id: phrase.id });
    }
    expect(matchesPhrase("Thank you!", phrase)).toBe(false);
    expect(matchesPhrase("Welcome to the shop!", phrase)).toBe(false);
  });
});
