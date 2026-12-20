import { mainColour, type Art } from "./art.ts";
import { softTint } from "./fill.ts";

// Game target IDs, recognition labels, and the corresponding 3D category IDs.
export const WHITE_DEFAULT_CATEGORIES = new Set(["milk", "milk-carton", "egg", "soccerBall", "soccer ball", "soccer-ball", "panda", "cloud", "snowflake", "sheep", "baseball"]);
export const DARK_NEUTRAL_MAX_LUMINANCE = 0.25;
/**
 * Chroma (max - min channel, 0..1), not relative saturation: the palette's black crayon is the
 * blue-grey #263238 (chroma 0.07 but saturation 0.32). The default magic ink #2f3a75 (chroma
 * 0.27) is a deliberate navy and keeps its tint.
 */
export const DARK_NEUTRAL_MAX_CHROMA = 0.12;
export const WHITE_AUTO_FILL = "#fbfaf6";

export function autoFillColour(art: Art, category?: string): string {
  const colour = mainColour(art);
  if (category && WHITE_DEFAULT_CATEGORIES.has(category)) {
    const n = parseInt(colour.slice(1), 16);
    const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (luminance <= DARK_NEUTRAL_MAX_LUMINANCE && max - min <= DARK_NEUTRAL_MAX_CHROMA) return WHITE_AUTO_FILL;
  }
  return softTint(colour);
}
