import { describe, expect, it } from "vitest";
import { PHRASE_SUPPORT } from "./support.ts";

describe("delivery speaking support", () => {
  it("makes the requested line clear for each shared delivery prompt", () => {
    expect(PHRASE_SUPPORT.hereYouAre?.goal).toEqual({ en: "Say: Here you are!", ja: "はい、どうぞ！" });
    expect(PHRASE_SUPPORT.thisIsForYou?.goal?.en).toContain("This is for you");
    expect(PHRASE_SUPPORT.yesHereYouAre?.goal?.en).toContain("Yes, I do. Here you are");
  });
});
