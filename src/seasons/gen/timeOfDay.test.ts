import { DirectionalLight, Fog, HemisphereLight, Scene } from "three";
import { expect, it } from "vitest";
import { applyTimeOfDayLighting, isTimeOfDay, litUniform, TIME_OF_DAYS, TIME_OF_DAY_PRESETS } from "./timeOfDay.ts";

it("accepts the four selectable presets and gives each its own sky, fog and lighting", () => {
  expect(TIME_OF_DAYS).toEqual(["morning", "day", "goldenHour", "night"]);
  expect(TIME_OF_DAYS.every(isTimeOfDay)).toBe(true);
  expect(isTimeOfDay("dusk")).toBe(false);
  expect(isTimeOfDay(null)).toBe(false);

  for (const field of ["horizon", "zenith", "fog", "sun", "sunIntensity", "hemisphere", "hemisphereIntensity"] as const) {
    expect(new Set(TIME_OF_DAYS.map((time) => TIME_OF_DAY_PRESETS[time][field])).size).toBe(4);
  }
  for (const time of TIME_OF_DAYS) {
    const [near, far] = TIME_OF_DAY_PRESETS[time].fogRange;
    expect(near).toBeGreaterThan(0);
    expect(far).toBeGreaterThan(near);
  }
});

it("uses the two existing lights, increases emissive strength at night and restores it on returning to day", () => {
  const scene = new Scene();
  const sun = new DirectionalLight();
  const hemisphere = new HemisphereLight();
  scene.add(sun, hemisphere);
  const fog = new Fog("#ffffff", 45, 172);
  const apply = (time: "day" | "night") => applyTimeOfDayLighting(time, sun, hemisphere, fog, 0, 0, 0);

  apply("night");
  expect(scene.children.filter((object) => object instanceof DirectionalLight || object instanceof HemisphereLight)).toHaveLength(2);
  expect(litUniform.value).toBe(1);
  expect(sun.intensity).toBeLessThan(TIME_OF_DAY_PRESETS.day.sunIntensity);
  expect(hemisphere.intensity).toBeLessThan(TIME_OF_DAY_PRESETS.day.hemisphereIntensity);
  expect(fog.far).toBeLessThan(TIME_OF_DAY_PRESETS.day.fogRange[1]);

  apply("day");
  expect(litUniform.value).toBe(0);
  expect(sun.intensity).toBe(TIME_OF_DAY_PRESETS.day.sunIntensity);
  expect(hemisphere.intensity).toBe(TIME_OF_DAY_PRESETS.day.hemisphereIntensity);
  expect([fog.near, fog.far]).toEqual(TIME_OF_DAY_PRESETS.day.fogRange);
});
