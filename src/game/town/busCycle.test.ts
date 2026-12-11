import { describe, expect, it } from "vitest";
import { BUS_END_X, BUS_START_X, BUS_STOP_X, canPass, newBusCycle, startBus, stepBus } from "./busCycle.ts";

function run(c: ReturnType<typeof newBusCycle>, seconds: number, exchanged = true, dt = 1 / 60) {
  const xs: number[] = [];
  for (let t = 0; t < seconds && c.phase !== "gone"; t += dt) { stepBus(c, dt, exchanged); if ((c.phase as string) !== "gone") xs.push(c.x); }
  return xs;
}

describe("bus cycle", () => {
  it("brings a travel visit through arrival and opening, then holds without an exchange", () => {
    const c = newBusCycle();
    startBus(c, "travel");
    expect(c.x).toBe(BUS_START_X);
    expect(c.phase).toBe("arriving");
    run(c, 2, false, 0.1);
    expect(c.x).toBeGreaterThan(BUS_STOP_X);
    expect(c.speed).toBeLessThan(7);
    run(c, 30, false, 0.1);
    expect(c.purpose).toBe("travel");
    expect(c.phase).toBe("exchange");
    expect(c.x).toBe(BUS_STOP_X);
    expect(canPass(c)).toBe(true);
  });
  it("comes from +x, only moves -x, stops exactly at the stop and leaves out of town", () => {
    const c = newBusCycle();
    expect(startBus(c, "drop")).toBe(true);
    const xs = run(c, 60);
    expect(xs[0]).toBeLessThanOrEqual(BUS_START_X);
    for (let i = 1; i < xs.length; i++) expect(xs[i]).toBeLessThanOrEqual(xs[i - 1] + 1e-9);
    expect(xs).toContain(BUS_STOP_X);
    expect(c.phase).toBe("gone");
    expect(Math.min(...xs)).toBeLessThan(BUS_END_X + 10);
  });

  it("never starts a second bus while one is out", () => {
    const c = newBusCycle();
    startBus(c, "drop");
    run(c, 2);
    expect(startBus(c, "pick")).toBe(false);
    expect(c.purpose).toBe("drop");
  });

  it("decelerates smoothly (no jump in speed) and only lets people pass with the door open and the bus still", () => {
    const c = newBusCycle();
    startBus(c, "pick");
    let last = c.speed, passSeen = false;
    for (let i = 0; i < 60 * 40 && c.phase !== "doorClosing"; i++) {
      stepBus(c, 1 / 60, i > 60 * 12);
      expect(Math.abs(c.speed - last)).toBeLessThan(0.3);
      last = c.speed;
      if (canPass(c)) { passSeen = true; expect(c.door).toBe(1); expect(c.speed).toBe(0); }
      if (c.phase === "arriving" || c.phase === "doorOpening") expect(canPass(c)).toBe(false);
    }
    expect(passSeen).toBe(true);
  });

  it("waits at the stop until the exchange is done", () => {
    const c = newBusCycle();
    startBus(c, "drop");
    run(c, 30, false);
    expect(c.phase).toBe("exchange");
    expect(c.x).toBe(BUS_STOP_X);
  });
});
