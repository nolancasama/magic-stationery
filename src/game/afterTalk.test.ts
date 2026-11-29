import { describe, expect, it } from "vitest";
import { PHRASES } from "../speech/phrases.ts";
import { AFTER_TALK, nextExchange, PLACE_REWARD, REWARDS } from "./afterTalk.ts";
import type { RoomPlace } from "./game.ts";

describe("restored-room exchanges", () => {
  for (const place of Object.keys(AFTER_TALK) as RoomPlace[]) {
    it(`${place} cycles through bilingual questions and a thank-you`, () => {
      const exchanges = AFTER_TALK[place];
      expect(exchanges.length).toBeGreaterThanOrEqual(3);
      expect(exchanges.length).toBeLessThanOrEqual(4);
      expect(exchanges[0].answer).toBeDefined();
      expect(exchanges.some((exchange) => !exchange.answer)).toBe(true);
      let previous: number | undefined;
      for (const exchange of [...exchanges, exchanges[0]]) {
        const next = nextExchange(place, previous);
        expect(next.index).not.toBe(previous);
        expect(next.exchange).toBe(exchange);
        expect(exchange.line.ja).toBeTruthy();
        for (const id of exchange.answer?.options ?? []) expect(PHRASES[id].ja).toBeTruthy();
        previous = next.index;
      }
    });
  }

  it("assigns a different wardrobe item to each place", () => {
    expect(new Set(Object.values(PLACE_REWARD))).toEqual(new Set(Object.keys(REWARDS)));
  });
});
