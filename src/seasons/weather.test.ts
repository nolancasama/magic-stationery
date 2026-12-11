import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { artFromDrawing } from "../draw/art.ts";
import type { Stroke } from "../recognition/strokes.ts";
import { acceptRainDrawing, acceptWindDrawing, defaultWeather, TownWeather, weatherAllowed } from "./weather.ts";

function drawing(...strokes: Stroke[]) {
  return artFromDrawing({ strokes: strokes.map((points) => ({ points, color: "#1e88e5" })) });
}

describe("contextual rain drawing", () => {
  const cloud = drawing([[0, 60], [24, 26], [72, 4], [98, 38], [147, 55], [105, 77], [0, 60]]);

  it("accepts a recognized cloud, line or squiggle without requiring a rain label", () => {
    expect(acceptRainDrawing(cloud, "cloud")).toBe(true);
    expect(acceptRainDrawing(drawing([[12, 12], [26, 78]]), "line")).toBe(true);
    expect(acceptRainDrawing(drawing([[0, 27], [28, 3], [49, 29], [70, 4], [88, 22]]), "squiggle")).toBe(true);
  });

  it("accepts several short drop strokes and a clear line even when recognition is unavailable", () => {
    expect(acceptRainDrawing(drawing([[12, 12], [7, 33]], [[52, 19], [48, 47]], [[83, 3], [76, 27]]))).toBe(true);
    expect(acceptRainDrawing(drawing([[12, 12], [26, 78]]))).toBe(true);
  });

  it("rejects taps and unmatched contours", () => {
    expect(acceptRainDrawing(drawing([[1, 1]], [[35, 9]], [[90, 29]]), "cloud")).toBe(false);
    expect(acceptRainDrawing(cloud, "house")).toBe(false);
  });
});

describe("contextual wind drawing", () => {
  it("accepts several long curves or open swirls", () => {
    const curve: Stroke = [[0, 20], [20, 5], [45, 0], [70, 10], [100, 20], [125, 10]];
    expect(acceptWindDrawing(drawing(curve, curve.map(([x, y]) => [x + 10, y + 35])))).toBe(true);
    const swirl: Stroke = [[0, 20], [40, 20], [70, 10], [80, 0], [70, -15], [50, -10], [50, 0], [60, 5]];
    expect(acceptWindDrawing(drawing(swirl, swirl.map(([x, y]) => [x, y + 45])))).toBe(true);
  });

  it("rejects taps, tiny curls, straight rain lines and a single curve", () => {
    expect(acceptWindDrawing(drawing([[0, 0]], [[80, 40]]))).toBe(false);
    expect(acceptWindDrawing(drawing([[0, 0], [10, 5], [15, 0], [10, -5]], [[20, 0], [30, 5], [35, 0], [30, -5]]))).toBe(false);
    expect(acceptWindDrawing(drawing([[0, 0], [100, 0]], [[0, 30], [100, 30]]))).toBe(false);
    expect(acceptWindDrawing(drawing([[0, 20], [25, 0], [60, 10], [100, 20]]))).toBe(false);
  });
});

it("limits snow to winter unless free weather is enabled and keeps winter arrivals snow-free", () => {
  expect(weatherAllowed("snowflake", "summer", false)).toBe(false);
  expect(weatherAllowed("snowflake", "summer", true)).toBe(true);
  expect(weatherAllowed("snowflake", "winter", false)).toBe(true);
  expect(defaultWeather("winter")).toBe("cloud");
});

it("eases wind in and out through the normal weather transition", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#ffffff", 45, 172);
  scene.add(new THREE.HemisphereLight(), new THREE.DirectionalLight());
  const root = new THREE.Group();
  const geometry = new THREE.SphereGeometry(1);
  const material = new THREE.ShaderMaterial({ uniforms: {
    horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() }
  } });
  const dome = new THREE.Mesh(geometry, material);
  dome.name = "seasons-sky-dome";
  root.add(dome);
  const weather = new TownWeather(scene, root);
  weather.setWeather("wind", {});
  expect(weather.wind).toBe(0);
  weather.update(1.3);
  expect(weather.wind).toBeCloseTo(0.5);
  weather.update(1.3);
  expect(weather.wind).toBe(1);
  weather.setWeather("sun", {});
  weather.update(1.3);
  expect(weather.wind).toBeCloseTo(0.5);
  weather.update(1.3);
  expect(weather.wind).toBe(0);
  weather.dispose();
  geometry.dispose();
  material.dispose();
});

it("accumulates snow gradually across town and mountain, then melts with weather and resets with season", () => {
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog("#ffffff", 45, 172);
  scene.add(new THREE.HemisphereLight(), new THREE.DirectionalLight());
  const root = new THREE.Group();
  const geometry = new THREE.SphereGeometry(1);
  const material = new THREE.ShaderMaterial({ uniforms: {
    horizon: { value: new THREE.Color() }, zenith: { value: new THREE.Color() }
  } });
  const dome = new THREE.Mesh(geometry, material);
  dome.name = "seasons-sky-dome";
  root.add(dome);
  const weather = new TownWeather(scene, root);
  try {
    weather.setSeason("winter");
    weather.setMountainSnowArea(new THREE.Box3(new THREE.Vector3(-19, 0, -46), new THREE.Vector3(19, 18, -24)));
    weather.setWeather("snowflake", {});
    expect(weather.state().snowCoverage).toBe(0);
    for (let i = 0; i < 12; i++) weather.update(1);
    const early = weather.state();
    expect(early.snowCoverage).toBeGreaterThan(0.1);
    expect(early.snowCoverage).toBeLessThan(0.4);
    expect(early.snowParticles).toBeGreaterThan(0);
    expect(early.mountainSnowParticles).toBeGreaterThan(0);
    for (let i = 0; i < 34; i++) weather.update(1);
    expect(weather.state().snowCoverage).toBe(1);
    // 2026-12-11: a sunny winter day keeps the snow on the ground; it is not tied to the falling snow.
    weather.setWeather("sun", {});
    for (let i = 0; i < 20; i++) weather.update(1);
    expect(weather.state().snowCoverage).toBe(1);
    // Another season: the snow carried over melts gradually (never an instant switch), and is gone in under a minute.
    weather.setSeason("spring");
    expect(weather.state().snowCoverage).toBe(1);
    weather.update(10);
    const melting = weather.state().snowCoverage;
    expect(melting).toBeGreaterThan(0.5);
    expect(melting).toBeLessThan(1);
    for (let i = 0; i < 40; i++) weather.update(1);
    expect(weather.state().snowCoverage).toBe(0);
    weather.setMountainSnowArea(null);
    expect(weather.state().mountainSnowParticles).toBe(0);
  } finally {
    weather.dispose();
    geometry.dispose();
    material.dispose();
  }
});
