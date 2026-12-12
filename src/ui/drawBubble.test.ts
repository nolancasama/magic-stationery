import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DrawBubbleVisibility } from "./drawBubble.ts";

describe("drawing guidance visibility", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("fades after four seconds and returns after idle only on clear paper", () => {
    const render = vi.fn();
    let ink = false;
    const bubble = new DrawBubbleVisibility(render, () => ink);
    bubble.start();
    expect(render).toHaveBeenLastCalledWith(true, false);
    vi.advanceTimersByTime(4000);
    expect(render).toHaveBeenLastCalledWith(false, false);
    vi.advanceTimersByTime(6000);
    expect(render).toHaveBeenLastCalledWith(true, false);
    bubble.input(true);
    ink = true;
    vi.advanceTimersByTime(10000);
    expect(render).toHaveBeenLastCalledWith(false, true);
    bubble.stop();
  });

  it("hides immediately on proximity or stroke and never returns during a stroke", () => {
    const render = vi.fn();
    const bubble = new DrawBubbleVisibility(render, () => false);
    bubble.start();
    bubble.input(true);
    expect(render).toHaveBeenLastCalledWith(false, true);
    bubble.strokeStart();
    bubble.show();
    vi.advanceTimersByTime(20000);
    expect(render).toHaveBeenLastCalledWith(false, true);
    bubble.strokeEnd();
    bubble.show(); // A delayed recognition result must not cover the new stroke.
    expect(render).toHaveBeenLastCalledWith(false, true);
    vi.advanceTimersByTime(10000);
    expect(render).toHaveBeenLastCalledWith(true, false);
    bubble.stop();
  });

  it("keeps rejection feedback until proximity or the next stroke", () => {
    const render = vi.fn();
    const bubble = new DrawBubbleVisibility(render, () => false);
    bubble.start();
    bubble.show(true);
    vi.advanceTimersByTime(20000);
    expect(render).toHaveBeenLastCalledWith(true, false);
    bubble.strokeStart();
    expect(render).toHaveBeenLastCalledWith(false, true);
    bubble.stop();
    vi.advanceTimersByTime(20000);
    expect(render).toHaveBeenLastCalledWith(false, true);
  });
});
