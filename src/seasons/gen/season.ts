export type Season = "spring" | "summer" | "autumn" | "winter";
type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export function seasonOfMonth(month: Month): Season {
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

interface SeasonPalette {
  readonly ground: string;
  readonly grass: string;
  readonly foliage: readonly string[];
  readonly mountainLow: string;
  readonly mountainHigh: string;
  readonly sky: string;
  readonly fog: string;
  readonly evergreen: string;
  readonly blossom?: string;
}

export const SEASON_PALETTE: Readonly<Record<Season, SeasonPalette>> = {
  spring: {
    ground: "#d0daa4", grass: "#9fca69",
    foliage: ["#8fc052", "#bacc68", "#6da052", "#eaa5bd"],
    mountainLow: "#7fa459", mountainHigh: "#b6c580",
    sky: "#d2ebf2", fog: "#dcecea", evergreen: "#537f58", blossom: "#eaa5bd",
  },
  summer: {
    ground: "#a8bd73", grass: "#6f9d4d",
    foliage: ["#507c3c", "#769e4c", "#365f46", "#8caf55"],
    mountainLow: "#3c754c", mountainHigh: "#789a60",
    sky: "#acd9ed", fog: "#d2e5df", evergreen: "#365f46",
  },
  autumn: {
    ground: "#d4b984", grass: "#bca35c",
    foliage: ["#bb4c40", "#d58140", "#deaf4f", "#895c48", "#527551"],
    mountainLow: "#a67b4c", mountainHigh: "#c59771",
    sky: "#dfdfed", fog: "#ede2db", evergreen: "#527551",
  },
  winter: {
    ground: "#d8dfe0", grass: "#b2b9b4",
    foliage: ["#8c8276", "#aca096", "#ccc6bc", "#647d73"],
    mountainLow: "#82766c", mountainHigh: "#b8b6b9",
    sky: "#cfdeec", fog: "#e5eaf1", evergreen: "#647d73",
  },
};
