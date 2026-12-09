import { describe, expect, it } from "vitest";
import { choiceLabels, diagnose, judgeBuild, sentenceTiles, sentenceWords } from "./build.ts";
import { PHRASES, type Phrase, type PhraseId } from "./phrases.ts";
import { PHRASE_SUPPORT, speakingLevel, starter } from "./support.ts";

describe("sentence building", () => {
  it("keeps contractions and strips final punctuation", () => {
    expect(sentenceWords("I'm here. No, I don’t. It’s P.E.!")).toEqual(["I'm", "here", "No", "I", "don't", "It's", "P.E"]);
    expect(sentenceWords("It's 8:30.")).toEqual(["It's", "8:30"]);
  });

  it("takes all model words and up to two words from the phrase's distractors", () => {
    const phrase = PHRASES.doYouHavePen;
    const model = sentenceWords(phrase.en);
    const tiles = sentenceTiles(phrase);
    const extras = tiles.filter((word) => !model.includes(word));
    expect(tiles).toEqual(expect.arrayContaining(model));
    expect(extras).toHaveLength(2);
    const source = phrase.distractors!.flatMap((id) => sentenceWords(PHRASES[id].en));
    expect(source).toEqual(expect.arrayContaining(extras));
  });

  it("derives meaning chips from their distinguishing words", () => {
    expect(choiceLabels([PHRASES.likeYes, PHRASES.likeNo])).toEqual(["Yes", "No"]);
    expect(choiceLabels([PHRASES.iLikeSoccer, PHRASES.iLikeBaseball])).toEqual(["soccer", "baseball"]);
    expect(choiceLabels([PHRASES.itsEight, PHRASES.itsEightThirty])).toEqual(["eight o'clock", "eight thirty"]);
  });

  it.each<[PhraseId, string]>([
    ["doYouHavePen", "  DO   you have a pen?!  "],
    ["likeNo", "No, I DON’T"],
    ["likeNo", "No I do not"],
    ["hereYouAre", "Here you go"],
    ["wantApples", "I want apples"],
    ["wantApples", "I’d like apples, please"],
    ["wantApples", "Apples"],
    ["threePlease", "3"],
    ["itsEightThirty", "It is 8:30"],
    ["itsEight", "It's 8 o’clock."],
    ["iLikePE", "i like pe"]
  ])("accepts %s as %j", (id, answer) => {
    expect(judgeBuild(PHRASES[id], answer)).toBe(true);
  });

  it.each<[PhraseId, string]>([
    ["doYouHavePen", "Do you have pen a"],
    ["doYouHavePen", "Do you have a pan?"],
    ["doYouHavePen", "Pen"],
    ["wantApples", "I want apples and pears"],
    ["wantApples", "I want app"],
    ["likeYes", "Yes, I can."],
    ["itsEightThirty", "It's ate dirty."],
    ["itsEightThirty", "It's eight o'clock."]
  ])("rejects %s as %j", (id, answer) => {
    expect(judgeBuild(PHRASES[id], answer)).toBe(false);
  });
});

describe("corrective feedback", () => {
  it("shows the correct word order for the same words, including answers without please", () => {
    const result = diagnose(PHRASES.wantApples, "I apples want");
    expect(result).toMatchObject({ category: "word-order", example: "I want apples", highlight: 0 });
    expect(result.en).toContain("I want apples");
    expect(result.ja).toContain("じゅんばん");
  });

  it("highlights the expected word", () => {
    const result = diagnose(PHRASES.doYouHavePen, "Do you have a pencil?");
    expect(result).toMatchObject({ category: "wrong-word", highlight: 4 });
    expect(sentenceWords(result.example)[result.highlight]).toBe("pen");
    expect(result.ja).toContain("pen");
  });

  it("explains the plural and accepts the repair in a counting prompt", () => {
    const context = { countNoun: { singular: "apple", plural: "apples" } };
    const target = PHRASES.threePlease;
    expect(judgeBuild(target, "Three apple", context)).toBe(false);
    const result = diagnose(target, "Three apple", context);
    expect(result).toMatchObject({ category: "plural", example: "three apples", highlight: 1 });
    expect(result.en).toContain("After three");
    expect(judgeBuild(target, "Three apples", context)).toBe(true);
    const sentence: Phrase = { ...target, en: "Three apples, please." };
    expect(diagnose(sentence, "three apple please").category).toBe("plural");
  });

  it("explains a possession question when the answer uses can", () => {
    const result = diagnose(PHRASES.yesIDo, "Yes, I can.", { question: "Do you have a pen?" });
    expect(result).toMatchObject({ category: "answer-pattern", highlight: 2 });
    expect(result.en).toContain("No, I don't");
    expect(result.ja).toContain("もっている");
  });

  it("explains both clock hands for the target time", () => {
    const result = diagnose(PHRASES.itsEightThirty, "It's eight o'clock.");
    expect(result).toMatchObject({ category: "wrong-time", highlight: 2 });
    expect(result.en).toContain("short hand points between 8 and 9");
    expect(result.en).toContain("long hand points to 6. That means thirty minutes");
    expect(result.ja).toContain("ながい はりは 6");
    expect(diagnose(PHRASES.itsEight, "seven").en).toContain("long hand points to 12");
  });

  it("explains an alternate scene fact and shows a model for other attempts", () => {
    const facts = { sceneAlternatives: [PHRASES.noIDont] };
    expect(diagnose(PHRASES.yesIDo, "No, I don't.", facts).category).toBe("scene-fact");
    expect(diagnose(PHRASES.yesIDo, "No, I don't.", { question: "Do you have a pen?" }).category).toBe("scene-fact");
    expect(diagnose(PHRASES.doYouHavePen, "Hello")).toMatchObject({
      category: "fallback", en: "Look again!", example: "Do you have a pen?"
    });
  });
});

describe("progressive speaking support", () => {
  const authored = PHRASE_SUPPORT.doYouHavePen!;
  const once = { full: 1, partial: 0, none: 0 };
  const twice = { full: 0, partial: 1, none: 1 };

  it("moves from Learn to Practice to Remember across all support counts", () => {
    expect(speakingLevel(undefined, authored)).toBe("learn");
    expect(speakingLevel({ full: 0, partial: 0, none: 0 }, authored)).toBe("learn");
    expect(speakingLevel(once, authored)).toBe("practice");
    expect(speakingLevel(twice, authored)).toBe("remember");
    expect(speakingLevel(twice, authored, true)).toBe("learn");
  });

  it("requires an authored goal and frame to reach Remember", () => {
    expect(speakingLevel(twice, { goal: authored.goal })).toBe("practice");
    expect(speakingLevel(twice, { frame: authored.frame })).toBe("practice");
    expect(starter(PHRASES.doYouHavePen.en, authored)).toBe("Do you have a ___?");
    expect(starter(PHRASES.hello.en, {})).toBe("H___");
  });
});
