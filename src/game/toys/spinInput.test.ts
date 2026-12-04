import { describe, expect, it } from "vitest";
import { CircularInput, newTop, stepTop } from "./spinInput.ts";

const point = (input: CircularInput, angle: number, time: number, radius = 0.8) => {
  input.sample(radius * Math.cos(angle), radius * Math.sin(angle), time);
};

function circle(hz: number, direction: number, seconds: number) {
  const input = new CircularInput();
  const top = newTop();
  point(input, 0, 0);
  for (let n = 1; n <= seconds * hz; n++) {
    const time = n / hz;
    point(input, time * 2 * Math.PI * direction, time, 0.7 + 0.15 * Math.sin(time * 13));
    stepTop(top, 1 / hz, input.turnsPerSecond(time), false);
  }
  return { input, top };
}

describe("circular spin input", () => {
  it.each([1, -1])("sustains an imperfect circle in direction %i for the full goal", (direction) => {
    const { top } = circle(60, direction, 11);
    expect(top).toMatchObject({ phase: "finished", seconds: 10, momentum: 1 });
  });

  it("tolerates a brief lift, then falls after a few seconds without input", () => {
    const { input, top } = circle(60, 1, 2);
    input.reset();
    stepTop(top, 0.4, input.turnsPerSecond(2.4), false);
    expect(top.phase).toBe("spinning");
    expect(top.momentum).toBeGreaterThan(0.7);
    stepTop(top, 2.1, input.turnsPerSecond(4.5), false);
    expect(top).toMatchObject({ phase: "fallen", momentum: 0 });
  });

  it("rejects zigzags even when their total angular travel is high", () => {
    const input = new CircularInput();
    const top = newTop();
    for (let n = 0; n < 180; n++) {
      point(input, n % 2 ? 0.35 : 0, n / 60);
      stepTop(top, 1 / 60, input.turnsPerSecond(n / 60), false);
    }
    expect(top).toMatchObject({ phase: "ready", momentum: 0 });
  });

  it("ignores the centre and large discontinuities, and accepts reversed rotation", () => {
    const input = new CircularInput();
    point(input, 0, 0);
    point(input, 1, 0.02, 0.1);
    point(input, -2, 0.04);
    point(input, 1, 0.06);
    expect(input.turnsPerSecond(0.06)).toBe(0);
    for (let n = 1; n <= 10; n++) point(input, 1 - n * 0.16, 0.06 + n / 60);
    expect(input.turnsPerSecond(0.23)).toBeGreaterThan(0.8);
    for (let n = 1; n <= 30; n++) point(input, -0.6 + n * 0.16, 0.23 + n / 60);
    expect(input.turnsPerSecond(0.73)).toBeGreaterThan(1);
  });

  it("builds similar momentum at 30 Hz and 60 Hz before saturation", () => {
    const slow = circle(30, 1, 0.5).top;
    const fast = circle(60, 1, 0.5).top;
    expect(fast.momentum).toBeGreaterThan(0.65);
    expect(fast.momentum).toBeLessThan(1);
    expect(Math.abs(slow.momentum - fast.momentum)).toBeLessThan(0.03);
  });
});
