import { describe, expect, it } from "vitest";
import { NEKO_ESCAPE_LINES, NekoPanic, nekoPanicLevel, nekoRng } from "./nekoPanic.ts";

describe("Mrs. Neko's pure panic controller", () => {
  it("derives level only from saved release flags", () => {
    expect(nekoPanicLevel({})).toBe(0);
    expect(nekoPanicLevel({ cat: { released: true }, dog: { released: false } })).toBe(1);
    expect(nekoPanicLevel({ cat: { released: true }, dog: { released: true }, bird: { released: true }, snake: { released: true } })).toBe(4);
  });

  it.each([0, 1, 2, 3, 4])("level %i repeatedly rests within a bounded time", (level) => {
    const panic = new NekoPanic(), rng = nekoRng(91 + level);
    let sinceQuiet = 0, quietSeconds = 0, activeSeconds = 0;
    for (let i = 0; i < 1200; i++) {
      const s = panic.update(level, 0.1, rng);
      if (s.action === "quiet" || s.action === "sigh" || s.action === "slump") {
        quietSeconds += 0.1;
        sinceQuiet = 0;
        expect(s.target).toBeUndefined();
      } else { sinceQuiet += 0.1; activeSeconds += 0.1; }
      expect(sinceQuiet).toBeLessThan(5.2);
    }
    expect(quietSeconds).toBeGreaterThan(30);
    expect(activeSeconds).toBeGreaterThan(10);
  });

  it("spaces all escape lines and panic barks by at least 2.5 seconds", () => {
    const panic = new NekoPanic(), rng = nekoRng(72);
    let last = -100, lines = 0;
    for (let i = 0; i < 600; i++) {
      if (i < 4) panic.release((["cat", "dog", "bird", "snake"] as const)[i]);
      if (panic.update(4, 0.1, rng).line) {
        expect(i * 0.1 - last).toBeGreaterThanOrEqual(2.5 - 1e-8);
        last = i * 0.1;
        lines++;
      }
    }
    expect(lines).toBeGreaterThan(4);
  });

  it.each(["cat", "dog", "bird", "snake"] as const)("reacts immediately to %s, deferring its exact line during modal speech", (id) => {
    const panic = new NekoPanic(), rng = nekoRng();
    panic.release(id);
    expect(panic.update(1, 0, rng, false, false).action).toBe("surprise");
    expect(panic.state.line).toBeUndefined();
    expect(panic.update(1, 0, rng).line).toBe(NEKO_ESCAPE_LINES[id]);
  });

  it("gives the snake a longer surprise", () => {
    const cat = new NekoPanic(), snake = new NekoPanic(), rng = nekoRng();
    cat.release("cat"); snake.release("snake");
    cat.update(1, 1.5, rng); snake.update(1, 1.5, rng);
    expect(cat.update(1, 0, rng).action).not.toBe("surprise");
    expect(snake.update(1, 0, rng).action).toBe("surprise");
  });

  it("pauses motion and timers, then resumes the same phase", () => {
    const panic = new NekoPanic(), rng = nekoRng();
    const before = panic.update(3, 0, rng, false, false).action;
    expect(panic.update(3, 30, rng, true).action).toBe("quiet");
    expect(panic.state.line).toBeUndefined();
    expect(panic.update(3, 0, rng).action).toBe(before);
    panic.release("cat");
    expect(panic.update(3, 30, rng, true).line).toBeUndefined();
    expect(panic.update(3, 0, rng).line).toBe(NEKO_ESCAPE_LINES.cat);
  });

  it("reuses the output and gives a repeatable seeded sequence", () => {
    const a = new NekoPanic(), b = new NekoPanic(), ar = nekoRng(5), br = nekoRng(5);
    const output = a.state;
    for (let i = 0; i < 100; i++) {
      expect(a.update(4, 0.2, ar)).toBe(output);
      expect(a.state).toEqual(b.update(4, 0.2, br));
    }
  });
});
