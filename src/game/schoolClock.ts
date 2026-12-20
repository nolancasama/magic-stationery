/**
 * The school's time, derived from the save (2026-12-20). The classroom clock and the clock
 * on the school's tower outside both read it, so they always agree; neither keeps a clock
 * of its own and neither follows real time.
 * - No hands until the child has written 12, 3, 6 and 9 on the classroom clock.
 * - Eight o'clock once it works; half past eight once class has started (the bell).
 */
import { CLOCK_KEYS, type SaveData } from "./save.ts";

export interface ClockTime { h: number; m: number }

export function schoolClockTime(save: SaveData): ClockTime | null {
  const school = save.school;
  if (!CLOCK_KEYS.every((k) => school.glyphs[k])) return null;
  return school.steps.includes("bell") ? { h: 8, m: 30 } : { h: 8, m: 0 };
}

/** Hand angles (radians, clockwise from 12 as a negative z rotation, as both clocks use). */
export function clockHandAngles(t: ClockTime): { hour: number; minute: number } {
  return {
    minute: -(t.m / 60) * Math.PI * 2,
    hour: -(((t.h % 12) + t.m / 60) / 12) * Math.PI * 2
  };
}
