import { describe, expect, it, vi } from "vitest";
import { DrawPanel } from "./drawPanel.ts";

describe("free drawing guesses", () => {
  it.each([true, false])("uses the optional guesser when present: %s", (enabled) => {
    const guess = vi.fn(() => ({ text: "pizza", isTarget: true }));
    const setBubble = vi.fn();
    const toggle = vi.fn();
    const panel = Object.assign(Object.create(DrawPanel.prototype), {
      spec: { free: enabled ? { guess } : {} },
      strokes: [{ color: "black", points: [[0, 0], [10, 10]] }], fills: [],
      deps: { guess: vi.fn() }, finishBtn: { classList: { toggle } }, setBubble,
      lastGuessText: "", lastSpoken: 0
    });
    panel.runGuess(false);
    expect(guess).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(setBubble).toHaveBeenCalledTimes(enabled ? 1 : 0);
    if (enabled) expect(setBubble).toHaveBeenCalledWith("I know! It's pizza!", expect.any(String), "yes");
    expect(toggle).not.toHaveBeenCalled();
    expect(panel.deps.guess).not.toHaveBeenCalled();
  });
});
