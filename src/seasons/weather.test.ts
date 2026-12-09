import { describe, expect, it } from "vitest";
import { artFromDrawing } from "../draw/art.ts";
import type { Stroke } from "../recognition/strokes.ts";
import { acceptRainDrawing, defaultWeather, weatherAllowed } from "./weather.ts";

function drawing(...strokes: Stroke[]) {
  return artFromDrawing({ strokes: strokes.map((points) => ({ points, color: "#1e88e5" })) });
}

describe("Sunny's contextual rain drawing", () => {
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

it("limits snow to winter unless free weather is enabled and keeps winter arrivals snow-free", () => {
  expect(weatherAllowed("snowflake", "summer", false)).toBe(false);
  expect(weatherAllowed("snowflake", "summer", true)).toBe(true);
  expect(weatherAllowed("snowflake", "winter", false)).toBe(true);
  expect(defaultWeather("winter")).toBe("cloud");
});
