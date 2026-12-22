import { describe, expect, it } from "vitest";
import { PHRASE_SUPPORT, showsWholeSentence } from "./support.ts";

describe("delivery speaking support", () => {
  it("makes the requested line clear for each shared delivery prompt", () => {
    expect(PHRASE_SUPPORT.hereYouAre?.goal).toEqual({ en: "Say: Here you are!", ja: "はい、どうぞ！" });
    expect(PHRASE_SUPPORT.thisIsForYou?.goal?.en).toContain("This is for you");
    expect(PHRASE_SUPPORT.yesHereYouAre?.goal?.en).toContain("Yes, I do. Here you are");
  });
});

// 2026-12-22: 🔊 goes beside any text that shows the whole sentence the child should say.
describe("whole target sentence on screen", () => {
  it("matches the model itself and goal lines that quote it, ignoring case and punctuation", () => {
    expect(showsWholeSentence("Do you have a pen?", "Do you have a pen?")).toBe(true);
    expect(showsWholeSentence(PHRASE_SUPPORT.thisIsForYou!.goal!.en, "This is for you.")).toBe(true);
    expect(showsWholeSentence("say: here you are", "Here you are!")).toBe(true);
  });
  it("does not match frames, starters, goals that only describe the sentence, or nothing", () => {
    expect(showsWholeSentence("Do you have a ___?", "Do you have a pen?")).toBe(false);
    expect(showsWholeSentence("Do ___", "Do you have a pen?")).toBe(false);
    expect(showsWholeSentence(PHRASE_SUPPORT.doYouHavePen!.goal!.en, "Do you have a pen?")).toBe(false);
    expect(showsWholeSentence(undefined, "Do you have a pen?")).toBe(false);
    expect(showsWholeSentence("It's eight.", "It's eight thirty.")).toBe(false);
  });
});
