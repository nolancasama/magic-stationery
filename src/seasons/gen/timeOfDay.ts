import { Color, type ColorRepresentation, type DirectionalLight, type Fog, type HemisphereLight } from "three";

export const TIME_OF_DAYS = ["morning", "day", "goldenHour", "night"] as const;
export type TimeOfDay = typeof TIME_OF_DAYS[number];

export const TIME_OF_DAY_PRESETS = {
  morning: {
    sun: "#ffe0b5", sunIntensity: 1.18, sunPosition: [-21, 12, 15],
    hemisphere: "#f8edfd", groundLight: "#a7a5bb", hemisphereIntensity: 1.78,
    horizon: "#ffe4d8", zenith: "#81b6e4", skyTint: 0.58,
    fog: "#f9e5db", fogRange: [38, 156], cloud: "#fff0eb", lit: 0,
  },
  day: {
    sun: "#fff2d9", sunIntensity: 1.35, sunPosition: [-10, 24, 13],
    hemisphere: "#fff8e4", groundLight: "#96a6a6", hemisphereIntensity: 2,
    horizon: "#e8f4ef", zenith: "#67aeca", skyTint: 0,
    fog: "#def1f0", fogRange: [45, 172], cloud: "#ffffff", lit: 0,
  },
  goldenHour: {
    sun: "#ffbb71", sunIntensity: 1.38, sunPosition: [24, 9, 10],
    hemisphere: "#ffe3d9", groundLight: "#aaa0bb", hemisphereIntensity: 1.48,
    horizon: "#ffc596", zenith: "#9b9ac8", skyTint: 0.8,
    fog: "#ebbeae", fogRange: [42, 157], cloud: "#ffe1c3", lit: 0.3,
  },
  night: {
    sun: "#a6c4f6", sunIntensity: 0.35, sunPosition: [12, 20, -11],
    hemisphere: "#9db7eb", groundLight: "#62759d", hemisphereIntensity: 0.72,
    horizon: "#41577e", zenith: "#152741", skyTint: 0.96,
    fog: "#3b4d70", fogRange: [27, 133], cloud: "#52688c", lit: 1,
  },
} as const;

export interface TimePreset {
  sun: ColorRepresentation; sunIntensity: number; sunPosition: readonly number[];
  hemisphere: ColorRepresentation; groundLight: ColorRepresentation; hemisphereIntensity: number;
  horizon: ColorRepresentation; zenith: ColorRepresentation; skyTint: number;
  fog: ColorRepresentation; fogRange: readonly number[]; cloud: ColorRepresentation; lit: number;
}

/**
 * The summer evening (2026-12-13): 0 leaves the chosen time of day alone; above 0 the light is a continuous blend
 * day → golden hour (0.5) → night (1), set by the summer scenery while the matsuri evening falls.
 */
export const eveningBlend = { value: 0 };
const COLOUR_KEYS = ["sun", "hemisphere", "groundLight", "horizon", "zenith", "fog", "cloud"] as const;
const blended = {
  sun: new Color(), hemisphere: new Color(), groundLight: new Color(), horizon: new Color(), zenith: new Color(),
  fog: new Color(), cloud: new Color(), sunIntensity: 1, hemisphereIntensity: 1, skyTint: 0, lit: 0,
  sunPosition: [0, 0, 0], fogRange: [0, 0]
};
const scratch = new Color();

/** The preset in force: the chosen time of day, or the evening blend while it runs. */
export function presetFor(time: TimeOfDay): TimePreset {
  const e = eveningBlend.value;
  if (e <= 0) return TIME_OF_DAY_PRESETS[time];
  const [a, b, t] = e < 0.5
    ? [TIME_OF_DAY_PRESETS.day, TIME_OF_DAY_PRESETS.goldenHour, e / 0.5]
    : [TIME_OF_DAY_PRESETS.goldenHour, TIME_OF_DAY_PRESETS.night, Math.min(1, (e - 0.5) / 0.5)];
  const k = t * t * (3 - 2 * t);
  for (const key of COLOUR_KEYS) blended[key].set(a[key]).lerp(scratch.set(b[key]), k);
  blended.sunIntensity = a.sunIntensity + (b.sunIntensity - a.sunIntensity) * k;
  blended.hemisphereIntensity = a.hemisphereIntensity + (b.hemisphereIntensity - a.hemisphereIntensity) * k;
  blended.skyTint = a.skyTint + (b.skyTint - a.skyTint) * k;
  blended.lit = a.lit + (b.lit - a.lit) * k;
  for (let i = 0; i < 3; i++) blended.sunPosition[i] = a.sunPosition[i] + (b.sunPosition[i] - a.sunPosition[i]) * k;
  for (let i = 0; i < 2; i++) blended.fogRange[i] = a.fogRange[i] + (b.fogRange[i] - a.fogRange[i]) * k;
  return blended;
}

/** Shared emissive strength for Seasons windows, streetlights and lanterns. */
export const litUniform = { value: TIME_OF_DAY_PRESETS.day.lit as number };

export function isTimeOfDay(value: unknown): value is TimeOfDay {
  return TIME_OF_DAYS.some((time) => time === value);
}

/** A time-of-day look: one of the presets, or a blend between two of them (the seasonal time-lapse). */
export interface TimeOfDayLook {
  sun: ColorRepresentation; sunIntensity: number; sunPosition: readonly [number, number, number];
  hemisphere: ColorRepresentation; groundLight: ColorRepresentation; hemisphereIntensity: number;
  horizon: ColorRepresentation; zenith: ColorRepresentation; skyTint: number;
  fog: ColorRepresentation; fogRange: readonly [number, number]; cloud: ColorRepresentation; lit: number;
}

/**
 * The day clock (2026-12-13 fs8): 0 and 1 are midnight, 0.5 is noon. Sunrise is about 0.21 and sunset about 0.8;
 * the sun is above the horizon between them, the moon from dusk to dawn.
 */
export const DAY_CLOCK = { sunrise: 0.21, sunset: 0.8, moonrise: 0.78, moonset: 0.24 } as const;
/** Dawn and dusk are wide on purpose: in the time-lapse a day lasts about 6 s, and the light must never flash. */
const CLOCK_KEYS: readonly (readonly [number, TimeOfDay])[] = [
  [0, "night"], [0.14, "night"], [0.29, "morning"], [0.38, "day"], [0.62, "day"], [0.72, "goldenHour"],
  [0.88, "night"], [1, "night"]
];

export class BlendedTimeOfDay implements TimeOfDayLook {
  sun = new Color(); hemisphere = new Color(); groundLight = new Color(); horizon = new Color(); zenith = new Color();
  fog = new Color(); cloud = new Color();
  sunIntensity = 1; hemisphereIntensity = 1; skyTint = 0; lit = 0;
  sunPosition: [number, number, number] = [0, 0, 0];
  fogRange: [number, number] = [0, 0];
  /** 0 by day, 1 at full night. */
  night = 0;
  private readonly other = new Color();

  /** Sets this look for a day-clock value (fraction of a day). */
  at(clock: number) {
    const f = ((clock % 1) + 1) % 1;
    let i = 1;
    while (i < CLOCK_KEYS.length - 1 && CLOCK_KEYS[i][0] < f) i++;
    const [k0, a] = CLOCK_KEYS[i - 1], [k1, b] = CLOCK_KEYS[i];
    const raw = k1 > k0 ? (f - k0) / (k1 - k0) : 0;
    const t = raw * raw * (3 - 2 * raw);
    const p = TIME_OF_DAY_PRESETS[a], q = TIME_OF_DAY_PRESETS[b];
    const mix = (key: "sun" | "hemisphere" | "groundLight" | "horizon" | "zenith" | "fog" | "cloud") =>
      this[key].set(p[key]).lerp(this.other.set(q[key]), t);
    mix("sun"); mix("hemisphere"); mix("groundLight"); mix("horizon"); mix("zenith"); mix("fog"); mix("cloud");
    const lerp = (x: number, y: number) => x + (y - x) * t;
    this.sunIntensity = lerp(p.sunIntensity, q.sunIntensity);
    this.hemisphereIntensity = lerp(p.hemisphereIntensity, q.hemisphereIntensity);
    this.skyTint = lerp(p.skyTint, q.skyTint);
    this.lit = lerp(p.lit, q.lit);
    for (let j = 0; j < 3; j++) this.sunPosition[j] = lerp(p.sunPosition[j], q.sunPosition[j]);
    this.fogRange[0] = lerp(p.fogRange[0], q.fogRange[0]);
    this.fogRange[1] = lerp(p.fogRange[1], q.fogRange[1]);
    this.night = lerp(a === "night" ? 1 : 0, b === "night" ? 1 : 0);
    return this;
  }
}

/** Where along its sky arc a body is (0 rising … 1 setting), or null below the horizon. */
export function arcProgress(clock: number, rise: number, set: number) {
  const f = ((clock % 1) + 1) % 1;
  const length = ((set - rise) % 1 + 1) % 1;
  const along = ((f - rise) % 1 + 1) % 1;
  return along <= length ? along / length : null;
}

export function applyTimeOfDayLighting(time: TimeOfDay | TimeOfDayLook, sun: DirectionalLight, hemisphere: HemisphereLight,
  fog: Fog, darkness: number, rain: number, flash: number) {
  const preset = typeof time === "string" ? presetFor(time) : time;
  const [x, y, z] = preset.sunPosition;
  sun.position.set(x, y, z);
  sun.color.set(preset.sun);
  hemisphere.color.set(preset.hemisphere);
  hemisphere.groundColor.set(preset.groundLight);
  sun.intensity = preset.sunIntensity * (1 - darkness * 0.87) + flash * 0.65;
  hemisphere.intensity = preset.hemisphereIntensity * (1 - darkness * 0.29) + flash * 0.25;
  fog.near = preset.fogRange[0] - rain * 10;
  fog.far = preset.fogRange[1] - rain * 24;
  litUniform.value = preset.lit;
}
