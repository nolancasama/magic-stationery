import { describe, expect, it } from "vitest";
import { matchesPhrase } from "../speech/match.ts";
import { PHRASES } from "../speech/phrases.ts";
import { hostOf, pickTalk, PLACE_REWARD, REWARDS, TOWN_TALK, type Talk } from "./afterTalk.ts";
import type { NpcId, RoomPlace } from "./game.ts";

const PLACES: RoomPlace[] = ["store", "school", "zoo", "market", "gym"];

function bilingual(talk: Talk) {
  for (const line of [...talk.lines, ...(talk.question ? [talk.question.line] : [])]) {
    expect(line.en).toBeTruthy();
    expect(line.ja).toBeTruthy();
  }
  for (const id of [...(talk.question?.options ?? []), ...(talk.question?.distractors ?? [])]) expect(PHRASES[id].en).toBeTruthy();
}

describe("optional conversations", () => {
  it("gives each place's host a challenge with that place's reward, for the player, until it is earned", () => {
    for (const place of PLACES) {
      const host = hostOf(place);
      const first = pickTalk(place, host, 0, [], []);
      expect(first.reward).toBe(PLACE_REWARD[place]);
      expect(first.question).toBeDefined();
      bilingual(first);
      // Not earned yet: the challenge comes back every time (a misheard answer never loses it).
      expect(pickTalk(place, host, 5, [], []).reward).toBe(PLACE_REWARD[place]);
      // Earned: never offered again; the host still talks.
      for (let n = 0; n < 6; n++) {
        const later = pickTalk(place, host, n, [PLACE_REWARD[place]], []);
        expect(later.reward).toBeUndefined();
        bilingual(later);
      }
    }
  });

  it("matches the plan's example questions", () => {
    expect(pickTalk("store", "penny", 0, [], []).question?.line.en).toBe("Do you have a **pencil**?");
    expect(pickTalk("market", "green", 0, [], []).question?.line.en).toBe("Do you like **apples**?");
    expect(pickTalk("school", "mori", 0, [], []).question?.line.en).toBe("What **time** is it?");
    expect(pickTalk("zoo", "oka", 0, [], []).question?.line.en).toBe("What **animal** do you like?");
    expect(pickTalk("gym", "kato", 0, [], []).question?.line.en).toBe("What **sport** do you like?");
    expect(pickTalk("town", "ken", 0, [], []).question?.options).toContain("iLikePE");
    expect(pickTalk("town", "kato", 0, [], []).question?.options).toEqual(["yesICan", "noICant"]);
  });

  it("offers each completed town owner's own challenge until its reward is earned", () => {
    for (const place of PLACES) {
      const host = hostOf(place);
      const indoor = pickTalk(place, host, 0, [], []);
      for (const count of [0, 5]) {
        const outdoor = pickTalk("town", host, count, [], [], [place]);
        expect(outdoor.reward).toBe(PLACE_REWARD[place]);
        expect(outdoor.question).toEqual(indoor.question);
        bilingual(outdoor);
      }
    }
  });

  it("never offers a town owner's reward before their own place is complete", () => {
    for (const place of PLACES) {
      const host = hostOf(place);
      const otherPlaces = PLACES.filter((other) => other !== place);
      for (let count = 0; count < 6; count++) {
        expect(pickTalk("town", host, count, [], []).reward).toBeUndefined();
        expect(pickTalk("town", host, count, [], [], otherPlaces).reward).toBeUndefined();
      }
    }
    expect(pickTalk("town", "ken", 0, [], [], PLACES).reward).toBeUndefined();
    expect(pickTalk("town", "yui", 0, [], [], PLACES).reward).toBeUndefined();
  });

  it("keeps town owner small talk, worn reactions and replayed challenges after earning the reward", () => {
    for (const place of PLACES) {
      const host = hostOf(place);
      const reward = PLACE_REWARD[place];
      const pool = TOWN_TALK[host]!;
      expect(pool.length).toBeGreaterThan(1);
      const first = pickTalk("town", host, 0, [reward], [], [place]);
      expect(first).toBe(pool[0]);
      bilingual(first);
      const replay = pickTalk("town", host, pool.length, [reward], [], [place]);
      expect(replay.question).toEqual(pickTalk(place, host, 0, [], []).question);
      for (let count = 0; count < 8; count++) {
        expect(pickTalk("town", host, count, [reward], [reward], [place]).reward).toBeUndefined();
      }
      const wearing = pickTalk("town", host, 1, [reward], [reward], [place]);
      expect(wearing.lines.length).toBe(pool[1].lines.length + 1);
      bilingual(wearing);
    }
  });

  it("other people never give rewards and do not repeat the same talk twice in a row", () => {
    const who: [RoomPlace | "town", NpcId][] = [["store", "ken"], ["school", "yui"], ["zoo", "taro"], ["market", "penny"], ["gym", "ken"],
      ...(Object.keys(TOWN_TALK) as NpcId[]).map((id) => ["town", id] as [RoomPlace | "town", NpcId])];
    for (const [where, id] of who) {
      let previous: Talk | null = null;
      for (let n = 0; n < 6; n++) {
        const talk = pickTalk(where, id, n, [], []);
        expect(talk.reward).toBeUndefined();
        bilingual(talk);
        expect(talk).not.toBe(previous);
        previous = talk;
      }
    }
  });

  it("comments on what the player wears now and then", () => {
    const talks = [0, 1, 2, 3].map((n) => pickTalk("town", "yui", n, ["animalEars"], ["animalEars"]));
    expect(talks.filter((t) => t.lines[0]?.en === "I like your **ears**!")).toHaveLength(2);
  });

  it("one reward per place, every slot valid", () => {
    expect(new Set(Object.values(PLACE_REWARD))).toEqual(new Set(Object.keys(REWARDS)));
    for (const r of Object.values(REWARDS)) expect(["head", "face", "body", "accessory"]).toContain(r.slot);
  });

  it("hears the new answers", () => {
    for (const t of ["I like P.E.", "I like PE", "i like p e"]) expect(matchesPhrase(t, PHRASES.iLikePE), t).toBe(true);
    expect(matchesPhrase("yes I can", PHRASES.yesICan)).toBe(true);
    expect(matchesPhrase("no I can't", PHRASES.yesICan)).toBe(false);
    expect(matchesPhrase("no I can't", PHRASES.noICant)).toBe(true);
  });
});
