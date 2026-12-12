import { describe, expect, it, vi } from "vitest";
import { AudioReplayGuard, audioKey } from "./audioGuard.ts";

function button() {
  const classes = new Set<string>();
  const attributes = new Map<string, string>();
  return {
    classList: { add: (s: string) => classes.add(s), remove: (s: string) => classes.delete(s), contains: (s: string) => classes.has(s) },
    setAttribute: (name: string, value: string) => attributes.set(name, value),
    removeAttribute: (name: string) => attributes.delete(name),
    getAttribute: (name: string) => attributes.get(name),
    isConnected: false
  } as unknown as HTMLButtonElement;
}

function deferred() {
  let resolve!: () => void;
  let reject!: () => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

describe("audio replay guard", () => {
  it("ignores presses without restarting and allows replay on end", async () => {
    const guard = new AudioReplayGuard();
    const b = button();
    const audio = deferred();
    const start = vi.fn(() => audio.promise);
    const first = guard.play(b, "line", start);
    guard.play(b, "line", start);
    expect(start).toHaveBeenCalledTimes(1);
    expect(b.getAttribute("aria-busy")).toBe("true");
    audio.resolve();
    await first;
    expect(b.getAttribute("aria-busy")).toBeUndefined();
    await guard.play(b, "line", start);
    expect(start).toHaveBeenCalledTimes(2);
  });

  it("clears state on errors, synchronous failure, and cancellation", async () => {
    const guard = new AudioReplayGuard();
    const b = button();
    const audio = deferred();
    const play = guard.play(b, "error", () => audio.promise);
    audio.reject();
    await play;
    expect(b.classList.contains("audio-playing")).toBe(false);
    await guard.play(b, "throw", () => { throw Error("failed"); });
    expect(b.getAttribute("aria-busy")).toBeUndefined();
    const cancelled = deferred();
    const pending = guard.play(b, "cancel", () => cancelled.promise);
    cancelled.resolve(); // playback's cancel callback resolves its promise
    await pending;
    expect(b.getAttribute("aria-busy")).toBeUndefined();
  });

  it("warns after four ignored presses, resets after quiet, and limits warnings", async () => {
    let now = 0;
    const warning = vi.fn();
    const guard = new AudioReplayGuard(() => now, warning);
    const audio = deferred();
    const start = () => audio.promise;
    const pending = guard.play(undefined, "line", start);
    for (let i = 0; i < 3; i++) guard.play(undefined, "line", start);
    now += 3100;
    for (let i = 0; i < 3; i++) guard.play(undefined, "line", start);
    expect(warning).not.toHaveBeenCalled();
    guard.play(undefined, "line", start);
    expect(warning).toHaveBeenCalledTimes(1);
    for (let i = 0; i < 5; i++) guard.play(undefined, "line", start);
    expect(warning).toHaveBeenCalledTimes(1);
    audio.resolve();
    await pending;
    for (let i = 0; i < 6; i++) await guard.play(undefined, "line", () => Promise.resolve());
    expect(warning).toHaveBeenCalledTimes(1);
  });

  it("keys spoken text by voice and keeps a newer button state", async () => {
    expect(audioKey("hello", { pitch: 1, rate: 1 })).not.toBe(audioKey("hello", { pitch: 2, rate: 1 }));
    const guard = new AudioReplayGuard();
    const b = button();
    const a = deferred();
    const c = deferred();
    const first = guard.play(b, "a", () => a.promise);
    const second = guard.play(b, "b", () => c.promise);
    a.resolve();
    await first;
    expect(b.getAttribute("aria-busy")).toBe("true");
    c.resolve();
    await second;
    expect(b.getAttribute("aria-busy")).toBeUndefined();
  });
});
