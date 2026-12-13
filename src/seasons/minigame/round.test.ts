import { describe, expect, it } from "vitest";
import { FALLBACK_FOOD, FALLBACK_THINGS } from "./pictures.ts";
import {
  BALANCE, clampPace, EatingRound, ENTRY_X, MIN_Y, MOUTH_X, REACH, roundSeconds, spawnInterval, STEP, touchesMouth
} from "./round.ts";

function seeded(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

function run(round: EatingRound, seconds: number, each?: () => void) {
  for (let t = 0; t < seconds; t += STEP) { round.step(STEP); each?.(); }
}

describe("hanami round", () => {
  it("clamps the round length and uses a circular mouth reach", () => {
    expect([roundSeconds(), roundSeconds(2), roundSeconds(80), roundSeconds(NaN)]).toEqual([50, 45, 60, 50]);
    expect(touchesMouth(MOUTH_X, MIN_Y, MIN_Y + REACH - 1)).toBe(true);
    expect(touchesMouth(MOUTH_X - REACH + 1, MIN_Y, MIN_Y + REACH - 1)).toBe(false);
  });

  it("maps pace to the tuned spawn intervals and keeps pace in bounds", () => {
    expect(spawnInterval(1)).toBeCloseTo(1.2);
    expect(spawnInterval(1.5)).toBeCloseTo(0.8);
    expect(spawnInterval(2)).toBeCloseTo(0.5);
    expect(spawnInterval(3)).toBeCloseTo(0.36);
    expect(spawnInterval(1.25)).toBeCloseTo(1.0);
    expect([clampPace(0.2), clampPace(9)]).toEqual([BALANCE.minPace, BALANCE.maxPace]);
  });

  it("speeds up with every food, slows after a toy, never below the start, and eases without jumps", () => {
    const round = new EatingRound(FALLBACK_FOOD, FALLBACK_THINGS, seeded(3));
    round.ate(true);
    expect(round.target).toBeCloseTo(1 + BALANCE.eatBoost);
    const before = round.pace;
    round.step(STEP);
    expect(round.pace).toBeGreaterThan(before);
    expect(round.pace - before).toBeLessThan(0.01);
    for (let i = 0; i < 60; i++) round.ate(true);
    expect(round.target).toBe(BALANCE.maxPace);
    round.ate(false);
    expect(round.target).toBeCloseTo(BALANCE.maxPace * (1 - BALANCE.mistakeCut));
    for (let i = 0; i < 20; i++) round.ate(false);
    expect(round.target).toBe(BALANCE.minPace);
    run(round, 3);
    expect(round.pace).toBeCloseTo(BALANCE.minPace, 2);
  });

  it("moves things already on screen at the new pace", () => {
    const round = new EatingRound(FALLBACK_FOOD, FALLBACK_THINGS, seeded(1));
    run(round, 1);
    const flier = round.fliers[0];
    let x = flier.x;
    round.step(STEP);
    const slow = flier.x - x;
    for (let i = 0; i < 12; i++) round.ate(true);
    run(round, 2);
    x = flier.x;
    round.step(STEP);
    expect(flier.x - x).toBeGreaterThan(slow * 1.8);
  });

  it("brings more things at a higher pace, many at once, with fair spacing", () => {
    for (let seed = 0; seed < 24; seed++) {
      const calm = new EatingRound(FALLBACK_FOOD, FALLBACK_THINGS, seeded(seed));
      run(calm, 30);
      const fast = new EatingRound(FALLBACK_FOOD, FALLBACK_THINGS, seeded(seed));
      for (let i = 0; i < 40; i++) fast.ate(true);
      let most = 0;
      run(fast, 30, () => {
        most = Math.max(most, fast.fliers.length);
        const live = fast.fliers;
        for (const a of live) {
          for (const b of live) {
            if (a === b) continue;
            // Never two things on top of each other: a lane gap behind, or another lane.
            if (a.lane === b.lane) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(BALANCE.laneGap - 1);
            // Never two toys side by side, so the head always has a free lane.
            if (!a.item.edible && !b.item.edible) expect(Math.abs(a.x - b.x)).toBeGreaterThanOrEqual(BALANCE.toyGap - 1);
          }
        }
      });
      expect(fast.spawned).toBeGreaterThan(calm.spawned * 1.8);
      expect(most).toBeGreaterThanOrEqual(4);
    }
  });

  it("opens with food in the middle lanes, then mixes in toys without long toy runs", () => {
    for (let seed = 0; seed < 24; seed++) {
      const round = new EatingRound(FALLBACK_FOOD, FALLBACK_THINGS, seeded(seed));
      const order: { edible: boolean; lane: number; time: number }[] = [];
      let seen = 0;
      run(round, 50, () => {
        while (seen < round.spawned) {
          const flier = round.fliers[round.fliers.length - (round.spawned - seen)];
          order.push({ edible: flier.item.edible, lane: flier.lane, time: round.time });
          seen++;
        }
      });
      expect(order.slice(0, BALANCE.openingFood).every((entry) => entry.edible)).toBe(true);
      expect(order.slice(0, 2).every((entry) => entry.lane > 0 && entry.lane < BALANCE.lanes - 1)).toBe(true);
      expect(order.some((entry) => !entry.edible)).toBe(true);
      expect(order.filter((entry) => !entry.edible).every((entry) => entry.time >= BALANCE.firstToyAt)).toBe(true);
      let run3 = 0;
      for (const entry of order) {
        run3 = entry.edible ? 0 : run3 + 1;
        expect(run3).toBeLessThanOrEqual(BALANCE.maxToyRun);
      }
      expect(new Set(order.map((entry) => entry.lane)).size).toBe(BALANCE.lanes);
      expect(order.every((entry) => entry.time > 0)).toBe(true);
      expect(round.fliers.every((flier) => flier.x >= ENTRY_X)).toBe(true);
    }
  });
});
