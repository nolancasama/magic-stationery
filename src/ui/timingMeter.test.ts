import { describe, expect, it } from "vitest";
import { acceptSwing, ballFlightProgress, cursorPosition, outcomeAtTime, TIMING_CONFIG, timingLayout, timingOutcome } from "./timingMeter";

describe("gym timing", () => {
  it("assigns exact zone boundaries to the kinder zone", () => {
    const l = timingLayout(0, "baseball", 1);
    expect(l.perfectEnd - l.perfectStart).toBeCloseTo(.30);
    expect(l.missEnd).toBeCloseTo(.15);
    expect(timingOutcome(l.missEnd - .001, l, "baseball", 1, 0)).toBe("miss");
    expect(timingOutcome(l.missEnd, l, "baseball", 1, 0)).toBe("weak");
    expect(timingOutcome(l.perfectStart, l, "baseball", 1, 0)).toBe("perfect");
    expect(timingOutcome(l.perfectEnd, l, "baseball", 1, 0)).toBe("perfect");
    expect(timingOutcome(l.missStart, l, "baseball", 1, 0)).toBe("weak");
    expect(timingOutcome(l.missStart + .001, l, "baseball", 1, 0)).toBe("miss");
  });
  it("alternates one sweep per ball and classifies the event timestamp", () => {
    for (const sport of ["baseball", "badminton"] as const) {
      const l = timingLayout(0, sport, 1);
      for (const attempt of [1, 2]) {
        expect(cursorPosition(0, l.sweepMs, attempt)).toBe(attempt === 1 ? 0 : 1);
        expect(cursorPosition(l.sweepMs / 2, l.sweepMs, attempt)).toBe(.5);
        expect(cursorPosition(l.sweepMs, l.sweepMs, attempt)).toBe(attempt === 1 ? 1 : 0);
        expect(ballFlightProgress(l.sweepMs / 2, l.sweepMs)).toBe(1);
        expect(outcomeAtTime(1000 + l.sweepMs / 2, 1000, l, sport, attempt, 0)).toBe("perfect");
      }
      expect(ballFlightProgress(0, l.sweepMs)).toBe(0);
      expect(ballFlightProgress(l.sweepMs, l.sweepMs)).toBe(2);
      expect(ballFlightProgress(l.sweepMs * 2, l.sweepMs)).toBe(2);
      expect(outcomeAtTime(1000, 1000, l, sport, 1, 0)).toBe("miss");
    }
  });
  it("widens and slows the meter with bounded assistance", () => {
    const base = timingLayout(0, "badminton", 1);
    const assisted = timingLayout(2, "badminton", 3);
    const max = timingLayout(100, "badminton", 101);
    expect(assisted.perfectStart).toBeLessThan(base.perfectStart);
    expect(assisted.sweepMs).toBeGreaterThan(base.sweepMs);
    expect(max.perfectEnd - max.perfectStart).toBeCloseTo(TIMING_CONFIG.maxPerfectWidth);
    expect(base.sweepMs).toBe(TIMING_CONFIG.badmintonSweepMs);
    expect(max.sweepMs).toBe(TIMING_CONFIG.badmintonMaxSweepMs);
    expect(timingLayout(0, "baseball", 1).sweepMs).toBe(TIMING_CONFIG.baseballSweepMs);
    expect(timingLayout(100, "baseball", 1).sweepMs).toBe(TIMING_CONFIG.baseballMaxSweepMs);
  });
  it("guarantees baseball progress and rescues repeated badminton misses", () => {
    const fourth = timingLayout(0, "baseball", 4);
    expect(timingOutcome(.2, fourth, "baseball", 4, 0)).toBe("perfect");
    expect(timingOutcome(0, fourth, "baseball", 4, 0)).toBe("miss");
    const sixth = timingLayout(0, "baseball", 6);
    expect(timingOutcome(0, sixth, "baseball", 6, 0)).toBe("perfect");
    expect(timingOutcome(1, sixth, "baseball", 6, 0)).toBe("perfect");
    const badminton = timingLayout(0, "badminton", 5);
    expect(timingOutcome(0, badminton, "badminton", 4, 2)).toBe("miss");
    expect(timingOutcome(0, badminton, "badminton", 4, 3)).toBe("weak");
  });
  it("rejects repeats, extra swings and input between balls", () => {
    expect(acceptSwing(true, false, false)).toBe(true);
    expect(acceptSwing(true, false, true)).toBe(false);
    expect(acceptSwing(true, true, false)).toBe(false);
    expect(acceptSwing(false, false, false)).toBe(false);
  });
  // 2026-12-22: a little faster to start (was 1400 / 2000 ms); misses still slow it to the same ceilings.
  it("starts brisker and still slows down after misses, up to the same easier ceiling", () => {
    expect(TIMING_CONFIG.baseballSweepMs).toBe(1200);
    expect(TIMING_CONFIG.badmintonSweepMs).toBe(1700);
    for (const sport of ["baseball", "badminton"] as const) {
      const sweeps = [0, 1, 2, 3, 5, 8, 20].map((n) => timingLayout(n, sport, n + 1).sweepMs);
      for (let i = 1; i < sweeps.length; i++) expect(sweeps[i]).toBeGreaterThanOrEqual(sweeps[i - 1]);
      expect(sweeps[1]).toBeGreaterThan(sweeps[0]);
      expect(sweeps.at(-1)).toBe(sport === "baseball" ? TIMING_CONFIG.baseballMaxSweepMs : TIMING_CONFIG.badmintonMaxSweepMs);
      // The ball meets the bat/racket exactly when the cursor crosses the middle, at every tempo.
      for (const l of sweeps) expect(ballFlightProgress(l / 2, l)).toBe(1);
    }
  });
});
