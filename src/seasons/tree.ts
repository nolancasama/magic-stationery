import { Color, SRGBColorSpace } from "three";
import type { Art, ArtFill, ArtStroke } from "../draw/art.ts";
import type { Season } from "./calendar.ts";
import { seasonPalette } from "./gen/season.ts";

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

function woodyInk({ h, s, l }: { h: number; s: number; l: number }) {
  return l < 0.29 || (s < 0.17 && l < 0.79) || (h <= 0.16 && s < 0.65 && l < 0.63);
}

function strokeBounds({ p }: ArtStroke) {
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (let i = 0; i + 1 < p.length; i += 2) {
    left = Math.min(left, p[i]); right = Math.max(right, p[i]);
    top = Math.min(top, p[i + 1]); bottom = Math.max(bottom, p[i + 1]);
  }
  return { left, top, right, bottom };
}

function splitAtTrunkLine(stroke: ArtStroke, line: number) {
  const parts: { stroke: ArtStroke; canopy: boolean }[] = [];
  const { p } = stroke;
  let canopy = p[1] < line;
  let points = p.slice(0, 2);
  for (let i = 2; i + 1 < p.length; i += 2) {
    const nextCanopy = p[i + 1] < line;
    if (nextCanopy !== canopy) {
      const t = (line - p[i - 1]) / (p[i + 1] - p[i - 1]);
      const x = p[i - 2] + (p[i] - p[i - 2]) * t;
      points.push(x, line);
      parts.push({ stroke: { ...stroke, p: points }, canopy });
      canopy = nextCanopy;
      points = [x, line];
    }
    points.push(p[i], p[i + 1]);
  }
  parts.push({ stroke: { ...stroke, p: points }, canopy });
  return parts;
}

/** Classify the ink and bucket fills once, keeping the child's crop and stroke order. */
export function separateSakura(art: Art) {
  const colour = new Color();
  const hsl = { h: 0, s: 0, l: 0 };
  const isWood = (ink: string) => woodyInk(colour.set(ink).getHSL(hsl, SRGBColorSpace));
  const marks = art.strokes.map((stroke) => ({ ...strokeBounds(stroke), stroke, woody: isWood(stroke.c) }));
  // A short stroke reaching the bottom supplies the trunk's upper end. A continuous outline may span the whole tree.
  const stems = marks.filter(({ top, bottom }) => bottom > art.h * 0.8 && top > art.h * 0.38 && top < art.h * 0.7);
  const trunkLine = stems.length ? Math.min(...stems.map(({ top }) => top)) : art.h * 0.58;
  const colourSeparates = marks.some(({ woody, bottom }) => woody && bottom >= art.h * 0.75) &&
    marks.some(({ woody, top }) => !woody && top < trunkLine);
  const hasCrownOutline = marks.some(({ stroke: { p }, right, left }) =>
    right - left > art.w * 0.45 && p.length >= 8 &&
    Math.hypot(p[0] - p[p.length - 2], p[1] - p[p.length - 1]) < (right - left) * 0.45);
  const alreadyBare = !colourSeparates && !hasCrownOutline && !(art.fills ?? []).some(({ y }) => y < trunkLine) &&
    bareWinterTree(art);
  const strokes = marks.flatMap(({ stroke, woody, top, bottom }) => {
    if (alreadyBare || colourSeparates) return [{ stroke, canopy: !alreadyBare && !woody }];
    if (bottom <= trunkLine) return [{ stroke, canopy: true }];
    if (top >= trunkLine) return [{ stroke, canopy: false }];
    return splitAtTrunkLine(stroke, trunkLine);
  });
  const fills = (art.fills ?? []).map((fill) => ({ fill,
    canopy: !alreadyBare && (colourSeparates ? !isWood(fill.c) : fill.y < trunkLine) }));
  return { art, trunkLine, strokes, fills };
}

export function seasonalSakuraArt(tree: ReturnType<typeof separateSakura>, season: Season, variant = 0) {
  const branchFills: ArtFill[] = [], canopyFills: ArtFill[] = [];
  const swatches = seasonPalette(season).foliage;
  const replacements = new Map<string, string>();
  const colour = new Color(), hsl = { h: 0, s: 0, l: 0 };
  const paintCanopy = <T extends { c: string }>(mark: T): T => {
    let replacement = replacements.get(mark.c);
    if (!replacement) {
      const originalLight = colour.set(mark.c).getHSL(hsl, SRGBColorSpace).l;
      const swatch = swatches[(variant + replacements.size) % swatches.length];
      const { h, s, l } = colour.set(swatch).getHSL(hsl, SRGBColorSpace);
      replacement = `#${colour.setHSL(h, s, l + (originalLight - 0.5) * 0.24, SRGBColorSpace).getHexString()}`;
      replacements.set(mark.c, replacement);
    }
    return { ...mark, c: replacement };
  };

  for (const { fill, canopy } of tree.fills) {
    if (!canopy) branchFills.push(fill);
    else if (season !== "winter") canopyFills.push(season === "spring" ? fill : paintCanopy(fill));
  }
  if (season === "spring") return { art: tree.art, branchFills, canopyFills };
  const strokes = tree.strokes.filter(({ canopy }) => !canopy || season !== "winter")
    .map(({ stroke, canopy }) => canopy ? paintCanopy(stroke) : stroke);
  return { art: { ...tree.art, strokes, fills: [...branchFills, ...canopyFills] }, branchFills, canopyFills };
}
