import { describe, expect, it } from "vitest";
import { CAST, NARRATOR_VOICE } from "../game/cast.ts";
import { portraitSvg } from "../world/characters.ts";
import { nameOf, portraitOf, registerGuestSpeaker, voiceOf } from "./dialogue.ts";
import type { AskSpec } from "./ask.ts";

describe("guest speakers", () => {
  it("uses the registered name, look and voice in dialogue and questions", () => {
    const guest = { name: "Visitor", look: CAST.taro.look, voice: { pitch: 0.95, rate: 0.85 } };
    const release = registerGuestSpeaker("visitor", guest);
    const question: AskSpec["question"] = { who: "guest:visitor", en: "Hello?" };
    try {
      expect(nameOf(question.who)).toBe("Visitor");
      expect(voiceOf(question.who)).toBe(guest.voice);
      expect(portraitOf(question.who)).toBe(portraitSvg(guest.look));
      expect(nameOf("taro")).toBe(CAST.taro.name);
      expect("guest:visitor" in CAST).toBe(false);
    } finally {
      release();
    }
    expect(nameOf("guest:visitor")).toBe("");
    expect(voiceOf("guest:visitor")).toBe(NARRATOR_VOICE);
    expect(portraitOf("guest:visitor")).toBe(portraitOf("narrator"));
  });

  it("allows a portrait override and protects a newer registration from old cleanup", () => {
    const guest = { name: "Cal", look: CAST.taro.look, voice: NARRATOR_VOICE, portrait: "🤖" };
    const releaseOld = registerGuestSpeaker("cal", { ...guest, name: "Old Cal" });
    const release = registerGuestSpeaker("cal", guest);
    try {
      releaseOld();
      expect(nameOf("guest:cal")).toBe("Cal");
      expect(portraitOf("guest:cal")).toBe("🤖");
    } finally {
      release();
    }
  });
});
