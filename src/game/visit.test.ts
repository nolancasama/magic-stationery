import { describe, expect, it } from "vitest";
import { followSignals, LeftRoom, Visit } from "./visit.ts";

describe("leaving a room", () => {
  it("leaves at once between scenes and unwinds later waits", async () => {
    const visit = new Visit();
    visit.check();
    expect(visit.leave()).toBe(true);
    await visit.left;
    expect(() => visit.check()).toThrow(LeftRoom);
    await expect(visit.hold(async () => 1)).rejects.toBeInstanceOf(LeftRoom);
  });

  it("waits for the end of a held scene, nested ones included, then leaves by itself", async () => {
    const visit = new Visit();
    let finish!: () => void;
    const scene = visit.hold(() => visit.hold(() => new Promise<void>((resolve) => (finish = resolve))));
    expect(visit.leave()).toBe(false);
    expect(visit.leaving).toBe(false);
    visit.check();
    finish();
    await scene;
    expect(visit.leaving).toBe(true);
  });

  it("a held scene nobody wants to leave changes nothing, and a failing one still lets go", async () => {
    const visit = new Visit();
    expect(await visit.hold(async () => 3)).toBe(3);
    await expect(visit.hold(async () => { throw new Error("scene"); })).rejects.toThrow("scene");
    expect(visit.leaving).toBe(false);
    expect(visit.leave()).toBe(true);
  });

  it("follows whichever signal ends first, with its reason", () => {
    const visit = new Visit();
    const order = new AbortController();
    const both = followSignals(order.signal, visit.signal);
    visit.leave();
    expect(both.signal.reason).toBe(visit.signal.reason);
    const released = followSignals(order.signal, new Visit().signal);
    released.release();
    order.abort();
    expect(released.signal.aborted).toBe(false);
    expect(followSignals(order.signal, new Visit().signal).signal.aborted).toBe(true);
  });
});
