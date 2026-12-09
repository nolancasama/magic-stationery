import { describe, expect, it } from "vitest";
import { seasonOfMonth, type Season } from "./season.ts";

describe("seasonOfMonth", () => {
  const months: [Parameters<typeof seasonOfMonth>[0], Season][] = [
    [1, "winter"], [2, "winter"], [3, "spring"], [4, "spring"], [5, "spring"], [6, "summer"],
    [7, "summer"], [8, "summer"], [9, "autumn"], [10, "autumn"], [11, "autumn"], [12, "winter"],
  ];
  it.each(months)("maps month %i to %s", (month, season) => {
    expect(seasonOfMonth(month)).toBe(season);
  });
});
