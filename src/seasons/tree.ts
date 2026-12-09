import { Color, SRGBColorSpace } from "three";
import type { Art } from "../draw/art.ts";
import type { Season } from "./calendar.ts";

export function treePrompt(season: Season) {
  return `Draw ${season === "autumn" ? "an" : "a"} ${season} tree!`;
}

function paint(art: Art) {
  const weights = new Map<string, number>();
  function add(color: string, weight: number) { weights.set(color, (weights.get(color) ?? 0) + weight); }
  for (const stroke of art.strokes) {
    let length = 0;
    for (let i = 2; i < stroke.p.length; i += 2) {
      length += Math.hypot(stroke.p[i] - stroke.p[i - 2], stroke.p[i + 1] - stroke.p[i - 1]);
    }
    add(stroke.c, (length + 1) * (stroke.w ?? art.lw));
  }
  // A filled crown should count alongside its outline and trunk.
  for (const fill of art.fills ?? []) add(fill.c, art.w * art.h * 0.085);
  const hsl = { h: 0, s: 0, l: 0 };
  const color = new Color();
  return [...weights].map(([hex, weight]) => ({ ...color.set(hex).getHSL(hsl, SRGBColorSpace), weight }));
}

export function treeColourFits(art: Art, season: Season) {
  if (season === "winter") return true;
  let desired = 0, total = 0;
  for (const { h, s, l, weight } of paint(art)) {
    total += weight;
    const spring = l >= 0.87 || (s > 0.27 && (h >= 0.84 || h <= 0.03) && l >= 0.48);
    const summer = s > 0.18 && h >= 0.19 && h <= 0.48;
    const autumn = s > 0.16 && (h >= 0.96 || h <= 0.18);
    if (season === "spring" ? spring : season === "summer" ? summer : autumn) desired += weight;
  }
  return total > 0 && desired / total >= (season === "spring" ? 0.12 : 0.51);
}

export function bareWinterTree(art: Art) {
  if (art.h < 34 || art.w < 25 || art.strokes.length < 2) return false;
  if (art.strokes.some((stroke) => (stroke.w ?? art.lw) > art.h * 0.11)) return false;
  const colours = paint(art);
  const total = colours.reduce((sum, { weight }) => sum + weight, 0);
  const branchInk = colours.reduce((sum, { h, s, l, weight }) =>
    sum + (l < 0.34 || (h <= 0.15 && l < 0.62 && s < 0.68) ? weight : 0), 0);
  return branchInk >= total * 0.68;
}
