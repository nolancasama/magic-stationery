import { describe, expect, it } from "vitest";
import { arcProgress, BlendedTimeOfDay, DAY_CLOCK, TIME_OF_DAY_PRESETS } from "../../gen/timeOfDay.ts";
import { skyArc } from "../../weather.ts";
import { lapseClock, lapseProgress, LAPSE_CLOCK, LAPSE_SECONDS } from "./finale.ts";

const frac = (x: number) => ((x % 1) + 1) % 1;

describe("seasonal time-lapse clock (2026-12-13 fs8)", () => {
  it("runs three days, easing in and settling out without going backwards", () => {
    expect(lapseProgress(0)).toBe(0);
    expect(lapseProgress(1)).toBeCloseTo(1);
    let last = -1;
    for (let t = 0; t <= 1.0001; t += 0.01) {
      const p = lapseProgress(t);
      expect(p).toBeGreaterThanOrEqual(last);
      last = p;
    }
    // Slow at both ends, steady in the middle.
    expect(lapseProgress(0.02) - lapseProgress(0)).toBeLessThan(lapseProgress(0.5) - lapseProgress(0.48));
    expect(lapseProgress(1) - lapseProgress(0.98)).toBeLessThan(lapseProgress(0.5) - lapseProgress(0.48));
    expect(lapseClock(0)).toBeCloseTo(LAPSE_CLOCK.start);
    expect(lapseClock(1)).toBeCloseTo(LAPSE_CLOCK.end);
    expect(Math.floor(LAPSE_CLOCK.end) - Math.floor(LAPSE_CLOCK.start)).toBe(3);
  });

  it("starts and ends in ordinary daytime, so the sky hands over without a jump", () => {
    const look = new BlendedTimeOfDay();
    for (const t of [0, 1]) {
      look.at(lapseClock(t));
      expect(look.night).toBe(0);
      expect(look.sunIntensity).toBeCloseTo(TIME_OF_DAY_PRESETS.day.sunIntensity);
      expect(look.lit).toBeCloseTo(TIME_OF_DAY_PRESETS.day.lit);
    }
  });

  it("passes through recognisable sunsets, nights and sunrises, with lit windows at night", () => {
    let nights = 0, inNight = false, lit = 0;
    const look = new BlendedTimeOfDay();
    for (let t = 0; t <= 1; t += 0.002) {
      look.at(lapseClock(t));
      lit = Math.max(lit, look.lit);
      if (look.night === 1 && !inNight) nights++;
      inNight = look.night === 1;
    }
    expect(nights).toBe(3);
    expect(lit).toBe(1);
  });

  it("changes the light gradually: at 60 fps no frame moves it by more than 3 % of the day-night range", () => {
    const a = new BlendedTimeOfDay(), b = new BlendedTimeOfDay();
    const frame = 1 / (LAPSE_SECONDS * 60);
    const range = TIME_OF_DAY_PRESETS.goldenHour.sunIntensity - TIME_OF_DAY_PRESETS.night.sunIntensity;
    for (let t = 0; t < 1; t += frame) {
      a.at(lapseClock(t));
      b.at(lapseClock(t + frame));
      expect(Math.abs(a.sunIntensity - b.sunIntensity) / range).toBeLessThan(0.03);
      expect(Math.abs(a.night - b.night)).toBeLessThan(0.03);
    }
  });

  it("puts the sun on its arc by day and the moon by night, never both low at once", () => {
    for (let c = 0; c < 1; c += 0.01) {
      const sun = arcProgress(c, DAY_CLOCK.sunrise, DAY_CLOCK.sunset);
      const moon = arcProgress(c, DAY_CLOCK.moonrise, DAY_CLOCK.moonset);
      if (frac(c) > 0.3 && frac(c) < 0.7) { expect(sun).not.toBeNull(); expect(moon).toBeNull(); }
      if (frac(c) < 0.18 || frac(c) > 0.82) { expect(sun).toBeNull(); expect(moon).not.toBeNull(); }
    }
    // The arc rises from behind the hills and peaks high in the sky.
    expect(skyArc(0).y).toBeLessThan(5);
    expect(skyArc(0.5).y).toBeGreaterThan(30);
    // The lapse begins where the finale's sun stands (x −32) and ends at the sun's ordinary home (x −37, y 27).
    const start = skyArc(arcProgress(lapseClock(0), DAY_CLOCK.sunrise, DAY_CLOCK.sunset)!);
    const end = skyArc(arcProgress(lapseClock(1), DAY_CLOCK.sunrise, DAY_CLOCK.sunset)!);
    expect(start.x).toBeCloseTo(-32, 0);
    expect(end.x).toBeCloseTo(-37, 0);
    expect(end.y).toBeCloseTo(27, 0);
  });
});
