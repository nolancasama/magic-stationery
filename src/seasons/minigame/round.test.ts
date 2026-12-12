import { describe, expect, it } from "vitest";
import { FALLBACK_FOOD, FALLBACK_THINGS } from "./pictures.ts";
import {
  ENTRY_X, EXIT_X, flightX, HEAD_SPEED, MAX_Y, MIN_Y, MOUTH_X, planRound, REACH, roundSeconds, STEP, touchesMouth
} from "./round.ts";

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

describe("hanami round", () => {
  it("clamps the round length and uses a circular mouth reach", () => {
    expect([roundSeconds(), roundSeconds(2), roundSeconds(80), roundSeconds(NaN)]).toEqual([50, 45, 60, 50]);
    expect(touchesMouth(MOUTH_X, MIN_Y, MIN_Y + REACH - 1)).toBe(true);
    expect(touchesMouth(MOUTH_X - REACH + 1, MIN_Y, MIN_Y + REACH - 1)).toBe(false);
  });

  it("spaces flights and gives a keyboard player time to reach a safe y before each toy", () => {
    for (const seconds of [45, 50, 60]) {
      for (let seed = 0; seed < 32; seed++) {
        const flights = planRound(FALLBACK_FOOD, FALLBACK_THINGS, seconds, seeded(seed));
        expect(flights.slice(0, 4).every((flight) => flight.item.edible)).toBe(true);
        expect(flights.some((flight) => !flight.item.edible)).toBe(true);
        expect(new Set(flights.map((flight) => flight.y)).size).toBeGreaterThan(3);
        for (let i = 0; i < flights.length; i++) {
          const flight = flights[i];
          const reachStart = flight.arrives - REACH / flight.speed;
          expect(flight.enters).toBeGreaterThan(0);
          expect(reachStart - flight.enters).toBeGreaterThan(2.8);
          expect(flight.y).toBeGreaterThanOrEqual(MIN_Y);
          expect(flight.y).toBeLessThanOrEqual(MAX_Y);
          expect(flightX(flight, flight.enters)).toBeCloseTo(ENTRY_X);
          expect(flightX(flight, flight.leaves)).toBeCloseTo(EXIT_X);
          const prior = flights[i - 1];
          if (!prior) continue;
          const priorReachEnd = prior.arrives + REACH / prior.speed;
          // Entire mouth windows are disjoint, with a full-height traverse and thinking time between them.
          expect(reachStart - priorReachEnd).toBeGreaterThan((MAX_Y - MIN_Y) / HEAD_SPEED + 0.27);
          // Positions are linear between these endpoints, so the gap has its minimum at one of them.
          expect(Math.min(
            flightX(prior, flight.enters) - flightX(flight, flight.enters),
            flightX(prior, prior.leaves) - flightX(flight, prior.leaves)
          )).toBeGreaterThan(230);
          if (flight.item.edible) continue;
          const safeY = flight.y - MIN_Y > MAX_Y - flight.y ? MIN_Y : MAX_Y;
          expect(Math.abs(safeY - flight.y)).toBeGreaterThan(REACH);
          for (const startY of [MIN_Y, flight.y, MAX_Y]) {
            const move = Math.ceil(Math.abs(startY - safeY) / (HEAD_SPEED * STEP)) * STEP;
            expect(priorReachEnd + 0.25 + move).toBeLessThan(reachStart);
            expect(touchesMouth(MOUTH_X, flight.y, safeY)).toBe(false);
          }
        }
      }
    }
  });
});
