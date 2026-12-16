import { describe, expect, it } from "vitest";
import { GoldfishSim, TANK_HEIGHT, TANK_WIDTH } from "./goldfishSim.ts";

function advance(sim: GoldfishSim, frames: number) {
  for (let frame = 0; frame < frames; frame++) sim.step(1 / 60);
}

describe("goldfish scooping", () => {
  it("tears a still submerged poi in 12–18 seconds", () => {
    const sim = new GoldfishSim(8, 42);
    sim.lower(TANK_WIDTH / 2, TANK_HEIGHT / 2);
    advance(sim, 12 * 60);
    expect(sim.broke).toBe(false);
    advance(sim, 6 * 60);
    expect(sim.ended).toBe(true);
    expect(sim.durability).toBe(0);
    expect(sim.submerged).toBe(false);
    expect(sim.result(false)).toEqual({ caught: 0, broke: true });
  });

  it("catches a fish on lift only after it has spent time above the paper", () => {
    const sim = new GoldfishSim(1, 71);
    const fish = sim.fish[0];
    sim.lower(fish.x, fish.y);
    advance(sim, 7);
    expect(sim.lift()).toBe(0);
    sim.lower(fish.x, fish.y);
    advance(sim, 13);
    expect(sim.lift()).toBe(1);
    expect(fish.caughtIndex).toBe(1);
    expect(fish.caughtAt).toBe(sim.time);
    expect(sim.ended).toBe(true);
    expect(sim.result(false)).toEqual({ caught: 1, broke: false });
  });

  it("charges little for lifting empty paper", () => {
    const sim = new GoldfishSim(0, 12);
    sim.lower(TANK_WIDTH / 2, TANK_HEIGHT / 2);
    advance(sim, 15);
    expect(sim.lift()).toBe(0);
    expect(sim.durability).toBeGreaterThan(0.97);
    expect(sim.durability).toBeLessThan(1);
    expect(sim.result(false)).toBeNull();
  });

  it("charges extra for moving fast under water", () => {
    const still = new GoldfishSim(8, 7);
    const fast = new GoldfishSim(8, 7);
    still.lower(100, 100);
    fast.lower(100, 100);
    fast.aim(TANK_WIDTH - 100, TANK_HEIGHT - 100);
    advance(still, 20);
    advance(fast, 20);
    expect(fast.durability).toBeLessThan(still.durability - 0.15);
  });

  it.each([17, 81, 913])("lets careful short scoops catch 2–8 fish (seed %i)", (seed) => {
    const sim = new GoldfishSim(8, seed);
    for (let attempt = 0; attempt < 8 && !sim.ended; attempt++) {
      const fish = sim.fish.find((candidate) => candidate.caughtIndex === 0);
      if (!fish) break;
      sim.lower(fish.x, fish.y);
      advance(sim, 20);
      expect(sim.lift()).toBeLessThanOrEqual(2);
      advance(sim, 30);
    }
    expect(sim.caught).toBeGreaterThanOrEqual(2);
    expect(sim.caught).toBeLessThanOrEqual(8);
  });

  it("returns the current round even when a previous round ended with a better catch", () => {
    const first = new GoldfishSim(1, 33);
    first.lower(first.fish[0].x, first.fish[0].y);
    advance(first, 13);
    expect(first.lift()).toBe(1);
    const next = new GoldfishSim(1, 34);
    expect(next.result(first.ended)).toEqual({ caught: 0, broke: false });
  });
});
