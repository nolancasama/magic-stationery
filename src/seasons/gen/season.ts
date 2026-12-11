import { DirectionalLight, HemisphereLight, type Scene } from "three";

export type Season = "spring" | "summer" | "autumn" | "winter";
type Month = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12;

export function seasonOfMonth(month: Month): Season {
  if (month >= 3 && month <= 5) return "spring";
  if (month >= 6 && month <= 8) return "summer";
  if (month >= 9 && month <= 11) return "autumn";
  return "winter";
}

export interface SeasonPalette {
  readonly ground: string;
  readonly grass: string;
  readonly foliage: readonly string[];
  readonly mountainFoothill: string;
  readonly mountainLow: string;
  readonly mountainHigh: string;
  readonly hills: { readonly near: string; readonly far: string; readonly snow?: string };
  readonly sky: string;
  readonly skyZenith: string;
  readonly fog: string;
  readonly sun: { readonly color: string; readonly intensity: number; readonly height: number };
  readonly hemisphere: { readonly sky: string; readonly ground: string; readonly intensity: number };
  readonly evergreen: string;
  readonly blossom?: string;
}

export const SEASON_PALETTE: Readonly<Record<Season, SeasonPalette>> = {
  spring: {
    ground: "#b8cb91", grass: "#9cc568",
    foliage: ["#77a64d", "#a2c563", "#63935e", "#b7cc79"],
    mountainFoothill: "#aabd7d", mountainLow: "#7ea257", mountainHigh: "#b4c982",
    hills: { near: "#85ab83", far: "#9bb6bc" },
    sky: "#deeff5", skyZenith: "#8bc3e2", fog: "#d8e9e5",
    sun: { color: "#fff0d6", intensity: 1.24, height: 23 },
    hemisphere: { sky: "#fff9ed", ground: "#a5b0a0", intensity: 2.0 },
    evergreen: "#568163", blossom: "#eaa5bd",
  },
  summer: {
    ground: "#8dad6b", grass: "#649d53",
    foliage: ["#467f48", "#679d4b", "#387253", "#83ae50"],
    mountainFoothill: "#70985e", mountainLow: "#427548", mountainHigh: "#6d985d",
    hills: { near: "#588f74", far: "#7ca8bd" },
    sky: "#92cff1", skyZenith: "#419edc", fog: "#c8e6eb",
    sun: { color: "#fff7e5", intensity: 1.6, height: 31 },
    hemisphere: { sky: "#f0f8ff", ground: "#8ea591", intensity: 1.96 },
    evergreen: "#386a4d",
  },
  autumn: {
    ground: "#c6ad75", grass: "#ad9a57",
    foliage: ["#aa483c", "#ca7438", "#d9a83e", "#8d6146"],
    mountainFoothill: "#b6a16c", mountainLow: "#ad8552", mountainHigh: "#ae8e75",
    hills: { near: "#ad8968", far: "#aea2ad" },
    sky: "#e6e5ed", skyZenith: "#8db6d6", fog: "#eadbcf",
    sun: { color: "#ffdfaa", intensity: 1.42, height: 16 },
    hemisphere: { sky: "#fff5e8", ground: "#aa987f", intensity: 1.9 },
    evergreen: "#4d7558",
  },
  winter: {
    ground: "#cedadd", grass: "#a9b8b8",
    foliage: ["#708e83", "#55786f", "#77958b", "#678782"],
    mountainFoothill: "#b4c2c5", mountainLow: "#87989e", mountainHigh: "#b5c5cf",
    hills: { near: "#8fa7b9", far: "#acbdce", snow: "#e6edf4" },
    sky: "#d7e4f1", skyZenith: "#9bb8d4", fog: "#e0e8f1",
    sun: { color: "#fff4e3", intensity: 1.04, height: 10 },
    hemisphere: { sky: "#eff6ff", ground: "#899eb5", intensity: 1.85 },
    evergreen: "#4d7468",
  },
};

export function seasonPalette(season: Season): SeasonPalette {
  return SEASON_PALETTE[season];
}

/** Keep the existing weather attenuation and flash while changing the clear-day light. */
export function seasonLighting(scene: Scene) {
  const sun = scene.children.find((light): light is DirectionalLight => light instanceof DirectionalLight)!;
  const hemisphere = scene.children.find((light): light is HemisphereLight => light instanceof HemisphereLight)!;
  const clearSun = sun.intensity;
  const clearHemisphere = hemisphere.intensity;
  let palette = seasonPalette("spring");
  return {
    setSeason(season: Season) {
      palette = seasonPalette(season);
      sun.color.set(palette.sun.color);
      sun.position.y = palette.sun.height;
      hemisphere.color.set(palette.hemisphere.sky);
      hemisphere.groundColor.set(palette.hemisphere.ground);
    },
    applyWeather() {
      sun.intensity *= palette.sun.intensity / clearSun;
      hemisphere.intensity *= palette.hemisphere.intensity / clearHemisphere;
    },
  };
}
