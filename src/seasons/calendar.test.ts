import { describe, expect, it } from "vitest";
import { judgeSpeech } from "../speech/match.ts";
import { PHRASES } from "../speech/phrases.ts";
import {
  currentMonth, monthName, monthPhrase, MONTHS, MONTH_PHRASES, monthsInSeasons,
  seasonOfMonth, seasonPhrase, SEASONS, SEASON_PHRASES, travelMonthPhrase
} from "./calendar.ts";

describe("Four Seasons calendar", () => {
  it("uses local calendar months and groups December through February as winter", () => {
    expect(currentMonth(new Date(2026, 11, 9))).toBe(12);
    expect(MONTHS.map(seasonOfMonth)).toEqual([
      "winter", "winter", "spring", "spring", "spring", "summer", "summer", "summer", "autumn", "autumn", "autumn", "winter"
    ]);
  });

  it.each(MONTHS)("judges month %i uniquely, including its name alone", (month) => {
    const id = monthPhrase(month);
    const monthOptions = MONTH_PHRASES.map((option) => PHRASES[option]);
    expect(judgeSpeech([PHRASES[id].en], monthOptions)).toMatchObject({ kind: "match", id });
    expect(judgeSpeech([monthName(month)], monthOptions)).toMatchObject({ kind: "match", id });
  });

  it.each(MONTHS)("matches a travel request for month %i", (month) => {
    const id = travelMonthPhrase(month);
    const options = MONTHS.map((value) => PHRASES[travelMonthPhrase(value)]);
    expect(judgeSpeech([`I want to go to ${monthName(month)}.`], options)).toMatchObject({ kind: "match", id });
  });

  it("offers only months in the teacher's open seasons", () => {
    expect(monthsInSeasons(["spring", "winter"])).toEqual([1, 2, 3, 4, 5, 12]);
    expect(monthsInSeasons(["autumn"])).toEqual([9, 10, 11]);
  });

  it.each(SEASONS)("judges %s uniquely so Cal can respond to a wrong season", (season) => {
    const id = seasonPhrase(season);
    const seasonOptions = SEASON_PHRASES.map((option) => PHRASES[option]);
    expect(judgeSpeech([PHRASES[id].en], seasonOptions)).toMatchObject({ kind: "match", id });
    expect(judgeSpeech([season], seasonOptions)).toMatchObject({ kind: "match", id });
  });

  it("accepts the common autumn alternative and keeps multiple season words ambiguous", () => {
    const seasonOptions = SEASON_PHRASES.map((option) => PHRASES[option]);
    expect(judgeSpeech(["It's fall"], seasonOptions)).toMatchObject({ kind: "match", id: "itsAutumn" });
    expect(judgeSpeech(["spring or summer"], seasonOptions)).toMatchObject({ kind: "unclear" });
    expect(judgeSpeech(["December"], seasonOptions)).toMatchObject({ kind: "none" });
  });

  it("recognises the destination while keeping other destinations distinct", () => {
    const destination = PHRASES.wantFourSeasonsTown;
    const options = [destination, PHRASES.wantOriginalTown, PHRASES.wantStationeryStore];
    for (const transcript of ["I want to go to Four Seasons Town.", "I wanna go to 4 Season Town"]) {
      expect(judgeSpeech([transcript], options)).toMatchObject({ kind: "match", id: destination.id });
    }
    expect(judgeSpeech(["I want to go home"], options)).toMatchObject({ kind: "match", id: "wantOriginalTown" });
    expect(judgeSpeech(["I want to go to town"], options)).toMatchObject({ kind: "none" });
  });
});
