import { mainColour, type Art } from "./art.ts";
import { softTint } from "./fill.ts";

// Game target IDs, recognition labels, and the corresponding 3D category IDs.
export const WHITE_DEFAULT_CATEGORIES = new Set(["milk", "milk-carton", "egg", "soccerBall", "soccer ball", "soccer-ball", "panda", "cloud", "snowflake", "sheep", "baseball"]);
export const DARK_NEUTRAL_MAX_LUMINANCE = 0.25;
export const DARK_NEUTRAL_MAX_SATURATION = 0.18;
export const WHITE_AUTO_FILL = "#fbfaf6";

export function autoFillColour(art: Art, category?: string): string {
  const colour = mainColour(art);
  if (category && WHITE_DEFAULT_CATEGORIES.has(category)) {
    const n = parseInt(colour.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    const saturation = max === 0 ? 0 : (max - min) / max;
    if (luminance <= DARK_NEUTRAL_MAX_LUMINANCE && saturation <= DARK_NEUTRAL_MAX_SATURATION) return WHITE_AUTO_FILL;
  }
  return softTint(colour);
}
