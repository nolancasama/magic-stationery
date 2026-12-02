import { describe, expect, it } from "vitest";
import { judgeSpeech, matchesPhrase } from "../../speech/match.ts";
import { PHRASES as P, type PhraseId } from "../../speech/phrases.ts";

describe("toy store speech", () => {
  const cases: [PhraseId, string[], string][] = [
    ["whatColourDoYouWant", ["What colour do you want?", "what color do you want", "what collar"], "What do you want?"],
    ["yesItCan", ["Yes, it can!", "yeah"], "yes it can't"],
    ["youreWelcome", ["You're welcome!", "your well come"], "thank you"]
  ];
  it.each(cases)("accepts %s and common variants", (id, variants, wrong) => {
    for (const heard of variants) expect(matchesPhrase(heard, P[id]), heard).toBe(true);
    expect(matchesPhrase(wrong, P[id])).toBe(false);
  });

  it("distinguishes the four plush commands", () => {
    const commands = [P.jump, P.walk, P.turn, P.stop];
    for (const command of commands) {
      expect(judgeSpeech([command.en], commands)).toMatchObject({ kind: "match", id: command.id });
    }
    expect(judgeSpeech(["Please wok"], commands)).toMatchObject({ kind: "match", id: "walk" });
  });
});
