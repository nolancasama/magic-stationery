const MONTH_NAMES = {
  1: "January", 2: "February", 3: "March", 4: "April", 5: "May", 6: "June",
  7: "July", 8: "August", 9: "September", 10: "October", 11: "November", 12: "December"
} as const;

export type Month = keyof typeof MONTH_NAMES;
export const MONTHS = Object.keys(MONTH_NAMES).map(Number) as Month[];

const SEASON_DETAILS = {
  spring: { name: "Spring", ja: "はる", months: [3, 4, 5] },
  summer: { name: "Summer", ja: "なつ", months: [6, 7, 8] },
  autumn: { name: "Autumn", ja: "あき", months: [9, 10, 11] },
  winter: { name: "Winter", ja: "ふゆ", months: [12, 1, 2] }
} as const satisfies Record<string, { name: string; ja: string; months: readonly Month[] }>;

export type Season = keyof typeof SEASON_DETAILS;
export const SEASONS = Object.keys(SEASON_DETAILS) as Season[];

export function isMonth(value: unknown): value is Month {
  return typeof value === "number" && Object.hasOwn(MONTH_NAMES, value);
}

export function currentMonth(date = new Date()): Month {
  return MONTHS[date.getMonth()];
}

export const monthName = (month: Month) => MONTH_NAMES[month];
export const seasonName = (season: Season) => SEASON_DETAILS[season].name;
export const seasonJapanese = (season: Season) => SEASON_DETAILS[season].ja;

export function seasonOfMonth(month: Month): Season {
  return SEASONS.find((season) => SEASON_DETAILS[season].months.some((value) => value === month))!;
}

export function seasonMonthNames(season: Season): string {
  const [first, second, third] = SEASON_DETAILS[season].months.map(monthName);
  return `${first}, ${second} and ${third}`;
}

export const monthPhrase = (month: Month) => `its${monthName(month)}` as const;
export const travelMonthPhrase = (month: Month) => `wantToGoTo${monthName(month)}` as const;
export const seasonPhrase = (season: Season) => `its${seasonName(season)}` as const;
export const MONTH_PHRASES = MONTHS.map(monthPhrase);
export const SEASON_PHRASES = SEASONS.map(seasonPhrase);

export function monthsInSeasons(seasons: readonly Season[]): Month[] {
  return MONTHS.filter((month) => seasons.includes(seasonOfMonth(month)));
}

/** The first unfinished season opens along with every season already completed. */
export function yearOneSeasons(complete: (season: Season) => boolean): Season[] {
  const firstUnfinished = SEASONS.findIndex((season) => !complete(season));
  return firstUnfinished < 0 ? [...SEASONS] : SEASONS.slice(0, firstUnfinished + 1);
}

/** Calendar pages from the saved month to the first day of August. Seasons saves have month granularity. */
export function summerCalendar(start: Month) {
  const days: { month: Month; day: number }[] = [];
  for (const month of MONTHS.slice(start - 1, 7)) {
    const length = new Date(2024, month, 0).getDate();
    for (let day = 1; day <= length; day++) days.push({ month, day });
  }
  days.push({ month: Math.max(start, 8) as Month, day: 1 });
  return days;
}
