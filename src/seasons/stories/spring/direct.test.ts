import { describe, expect, it, vi } from "vitest";
import type { Character } from "../../../world/characters.ts";
import type { NavMap } from "../../../world/nav.ts";
import { stepTweens } from "../../../world/tween.ts";
import { goWithin, leadIn, riversideView, walkWithin } from "./direct.ts";

function walker() {
  let resolve!: (arrived: boolean) => void;
  const person = {
    position: { x: 0, z: 0 }, speed: 3, holdPosition: false,
    standUp: vi.fn(), place: vi.fn(), faceTo: vi.fn(),
    go: vi.fn(() => new Promise<boolean>((done) => { resolve = done; })),
    stop: vi.fn(() => resolve(false))
  };
  return { person, finish: (arrived: boolean) => resolve(arrived) };
}

describe("bounded directed movement", () => {
  it("stops a late walk without placing the walker", async () => {
    const { person } = walker();
    const result = walkWithin(person as unknown as Character, { x: 3, z: 0 }, 2);
    stepTweens(2);
    expect(await result).toBe(false);
    expect(person.stop).toHaveBeenCalledOnce();
    expect(person.place).not.toHaveBeenCalled();
    expect(person.position).toEqual({ x: 0, z: 0 });
  });

  it("cancels the timer when a walk finishes early", async () => {
    const { person, finish } = walker();
    const result = walkWithin(person as unknown as Character, { x: 0, z: 0 }, 2);
    finish(true);
    expect(await result).toBe(true);
    stepTweens(3);
    expect(person.stop).not.toHaveBeenCalled();
  });

  it("leaves the player's speed and hold state untouched", async () => {
    const { person } = walker();
    person.holdPosition = true;
    const result = goWithin(person as unknown as Character, { x: 2, z: 0 }, 1);
    expect(person.speed).toBe(3);
    expect(person.holdPosition).toBe(true);
    stepTweens(1);
    expect(await result).toBe(false);
    expect(person.speed).toBe(3);
    expect(person.holdPosition).toBe(true);
  });
});

describe("riverbank staging", () => {
  it("finds connected clear ground away from occupied spots, or falls back to the seat", () => {
    const seat = { x: 0, z: 0 }, taken = [{ x: 0, z: 2.6 }];
    const nav = { collides: vi.fn((_x: number, _z: number, _radius: number) => false), route: vi.fn((_x, _z, x, z) => [[x, z]]), clearLine: vi.fn(() => true) };
    const spot = leadIn(nav as unknown as NavMap, seat, { x: 0, z: 1 }, 0.3, taken);
    expect(Math.hypot(spot.x - taken[0].x, spot.z - taken[0].z)).toBeGreaterThanOrEqual(0.95);
    expect(nav.collides(spot.x, spot.z, 0.3)).toBe(false);
    expect(nav.clearLine).toHaveBeenCalled();
    nav.clearLine.mockReturnValue(false);
    expect(leadIn(nav as unknown as NavMap, seat, { x: 0, z: 1 }, 0.3)).toEqual(seat);
  });

  it("looks south from north of the seats", () => {
    const seats = [{ x: 1, z: 4 }, { x: 3, z: 6 }];
    const view = riversideView(seats);
    expect(view.pos.z).toBeLessThan(4);
    expect(view.look.z).toBeGreaterThan(view.pos.z);
  });
});
