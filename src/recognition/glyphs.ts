/**
 * Written characters for the school and the Graphics Shop. A second small CNN
 * (public/models/glyph-model.bin, trained by
 * tools/sketch-model/build-glyphs.ts + train.py on real handwriting) runs through
 * the same Recognizer class as the sketch model. Recognition is constrained:
 * the game always knows which character it asked for, so look-alikes count
 * (a capital "D" for "d", "l" for "1") and only a confident *other* character
 * gets "That looks like a b!".
 */
import { INK, type Drawing } from "../draw/drawing.ts";
import type { Recognition } from "./recognizer.ts";
import { bounds, type Point, type Stroke } from "./strokes.ts";

export const SCRIBBLE = "scribble";

export const GLYPH_POLICY = {
  /** Below this much ink (canvas px) or this size, nothing has been written yet: no miss. */
  minInk: 30,
  minSize: 18,
  acceptScore: 0.25,
  top3Score: 0.08,
  /** A different character this confident is named ("That looks like a b!"). */
  otherP: 0.45,
  helpAfter: 3
};

/** Model labels that count as the target, with weights. */
export function glyphAccepts(target: string): Record<string, number> {
  const a: Record<string, number> = { [target]: 1 };
  const other = target === target.toLowerCase() ? target.toUpperCase() : target.toLowerCase();
  if (other !== target) a[other] = 1;
  const alike: Record<string, Record<string, number>> = {
    "0": { o: 1, O: 1 },
    "1": { l: 1, I: 1, i: 0.6, "7": 0.3 },
    "2": { z: 0.9, Z: 0.9 },
    "5": { s: 0.6, S: 0.6 },
    "6": { b: 0.5 },
    "9": { g: 0.8, q: 0.8 },
    g: { "9": 0.8, q: 0.5 },
    t: { f: 0.3 },
    m: { n: 0.2 },
    d: { a: 0.3 }
  };
  return { ...a, ...(alike[target] ?? {}) };
}

export function glyphScore(rec: Recognition, target: string): number {
  const acc = glyphAccepts(target);
  let s = 0;
  rec.labels.forEach((label, i) => {
    const w = acc[label];
    if (w) s += w * rec.probs[i];
  });
  return Math.min(1, s);
}

export type GlyphVerdict =
  | { kind: "accept"; how: "model" | "help"; score: number }
  | { kind: "other"; label: string; p: number }
  | { kind: "unclear"; reason: "tooLittle" | "scribble" | "unsure"; countsAsMiss: boolean };

export function judgeGlyph(rec: Recognition, target: string, misses: number): GlyphVerdict {
  if (rec.ink < GLYPH_POLICY.minInk || rec.size < GLYPH_POLICY.minSize) return { kind: "unclear", reason: "tooLittle", countsAsMiss: false };
  const acc = glyphAccepts(target);
  const score = glyphScore(rec, target);
  const best = rec.ranked[0];
  const topIsTarget = !!best && (acc[best.label] ?? 0) >= 0.7;
  const inTop3 = rec.ranked.slice(0, 3).some((r) => (acc[r.label] ?? 0) >= 0.7);
  if (topIsTarget || score >= GLYPH_POLICY.acceptScore || (inTop3 && score >= GLYPH_POLICY.top3Score)) return { kind: "accept", how: "model", score };
  if (misses + 1 >= GLYPH_POLICY.helpAfter) return { kind: "accept", how: "help", score };
  if (best && best.label !== SCRIBBLE && best.p >= GLYPH_POLICY.otherP) return { kind: "other", label: best.label, p: best.p };
  if (best && best.label === SCRIBBLE) return { kind: "unclear", reason: "scribble", countsAsMiss: true };
  return { kind: "unclear", reason: "unsure", countsAsMiss: true };
}

/** "the number 3", "the letter d". */
export function glyphName(target: string): string {
  return /^[0-9]+$/.test(target) ? `the number ${target}` : `the letter ${target}`;
}

export function glyphNameJa(target: string): string {
  if (/^[0-9]+$/.test(target)) return `すうじの「${target}」`;
  return `${/^[A-Z]$/.test(target) ? "おおもじ" : "こもじ"}の「${target}」`;
}

/**
 * Split a drawing into `n` characters written side by side ("12"): strokes are
 * grouped by overlapping horizontal extent, then the closest groups merge until
 * there are `n`. Returns null if there are fewer than `n` separate groups.
 */
export function splitGlyphs(strokes: readonly Stroke[], n: number): Stroke[][] | null {
  const usable = strokes.filter((s) => s.length > 0);
  if (n <= 1) return [usable.slice()];
  const items = usable
    .map((s) => {
      const b = bounds([s]) as NonNullable<ReturnType<typeof bounds>>;
      return { s, minX: b.minX, maxX: b.maxX };
    })
    .sort((a, b) => a.minX - b.minX);
  const groups: { strokes: Stroke[]; minX: number; maxX: number }[] = [];
  const all = bounds(usable);
  // A little slack: a crossbar that just touches the next digit still belongs to its own.
  const slack = all ? (all.maxX - all.minX) * 0.04 : 0;
  for (const it of items) {
    const g = groups[groups.length - 1];
    if (g && it.minX <= g.maxX - slack) {
      g.strokes.push(it.s);
      g.maxX = Math.max(g.maxX, it.maxX);
    } else groups.push({ strokes: [it.s], minX: it.minX, maxX: it.maxX });
  }
  while (groups.length > n) {
    let k = 0;
    let gap = Infinity;
    for (let i = 0; i + 1 < groups.length; i++) {
      const d = groups[i + 1].minX - groups[i].maxX;
      if (d < gap) {
        gap = d;
        k = i;
      }
    }
    const a = groups[k];
    const b = groups[k + 1];
    groups.splice(k, 2, { strokes: [...a.strokes, ...b.strokes], minX: Math.min(a.minX, b.minX), maxX: Math.max(a.maxX, b.maxX) });
  }
  if (groups.length < n) return null;
  return groups.map((g) => g.strokes);
}

// ---------------------------------------------------------------- example characters
// Hand-made in the print style of Japanese elementary English worksheets
// (single-storey g, t with a crossbar), in the 0-255 space; shown on the Hint
// card and as the dotted trace stencil.
function arc(cx: number, cy: number, r: number, a0: number, a1: number, rx = r): Point[] {
  const pts: Point[] = [];
  const steps = Math.max(6, Math.round(Math.abs(a1 - a0) / 12));
  for (let i = 0; i <= steps; i++) {
    const a = ((a0 + ((a1 - a0) * i) / steps) * Math.PI) / 180;
    pts.push([Math.round(cx + rx * Math.cos(a)), Math.round(cy + r * Math.sin(a))]);
  }
  return pts;
}

const SCHOOL_EXAMPLES: Record<string, Point[][]> = {
  "1": [[[92, 52], [140, 8], [140, 250]]],
  "2": [[...arc(125, 78, 66, 195, 370), [182, 120], [58, 250], [205, 250]]],
  "3": [[...arc(122, 66, 58, 205, 450)], [...arc(122, 188, 64, 270, 520)]],
  "6": [[[178, 14], [128, 36], [86, 82], [60, 140], ...arc(125, 185, 66, 180, 540)]],
  "9": [[...arc(125, 72, 62, 0, 360)], [[187, 72], [186, 165], [176, 250]]],
  d: [[...arc(102, 180, 70, 0, 360, 66)], [[172, 0], [172, 250]]],
  g: [[...arc(108, 85, 66, 0, 360, 62)], [[172, 20], [172, 190], ...arc(112, 190, 60, 0, 160)]],
  m: [[[32, 66], [32, 250]], [[32, 122], ...arc(82, 122, 50, 180, 360), [132, 250]], [[132, 122], ...arc(182, 122, 50, 180, 360), [232, 250]]],
  t: [[[112, 0], [112, 205], ...arc(150, 205, 38, 180, 110)], [[52, 70], [176, 70]]]
};

const GLYPH_EXAMPLES: Record<string, Point[][]> = {
  ...SCHOOL_EXAMPLES,
  "0": [arc(128, 128, 116, -90, 270, 74)],
  "4": [[[147, 10], [51, 158], [199, 158]], [[160, 12], [160, 244]]],
  "5": [[[190, 12], [73, 12], [62, 113], ...arc(124, 175, 67, -113, 137, 71)]],
  "7": [[[53, 15], [198, 15], [97, 243]]],
  "8": [arc(128, 70, 58, 90, 450, 56), arc(128, 184, 57, -90, 270, 73)],
  A: [[[36, 243], [127, 12], [219, 243]], [[71, 157], [183, 157]]],
  B: [[[61, 12], [61, 243]], [...arc(61, 68, 56, -90, 90, 106), ...arc(61, 184, 60, -90, 90, 123)]],
  C: [arc(130, 128, 112, -43, -317, 94)],
  D: [[[61, 12], [61, 243]], arc(61, 128, 116, -90, 90, 139)],
  E: [[[186, 12], [61, 12], [61, 243], [191, 243]], [[61, 123], [170, 123]]],
  F: [[[191, 12], [61, 12], [61, 243]], [[61, 122], [170, 122]]],
  G: [[...arc(131, 128, 112, -42, -345, 95), [220, 127], [145, 127]]],
  H: [[[47, 12], [47, 243]], [[207, 12], [207, 243]], [[47, 126], [207, 126]]],
  I: [[[77, 12], [179, 12]], [[128, 12], [128, 243]], [[77, 243], [179, 243]]],
  J: [[[97, 12], [184, 12]], [[184, 12], [184, 181], ...arc(119, 181, 64, 0, 173, 65)]],
  K: [[[55, 12], [55, 243]], [[198, 12], [55, 130], [205, 243]]],
  L: [[[61, 12], [61, 243], [195, 243]]],
  M: [[[33, 243], [33, 12], [128, 160], [222, 12], [222, 243]]],
  N: [[[47, 243], [47, 12], [207, 243], [207, 12]]],
  O: [arc(128, 128, 116, -90, 270, 94)],
  P: [[[61, 12], [61, 243]], arc(61, 69, 57, -90, 90, 126)],
  Q: [arc(124, 126, 114, -90, 270, 89), [[145, 178], [224, 247]]],
  R: [[[61, 12], [61, 243]], arc(61, 69, 57, -90, 90, 122), [[108, 126], [200, 243]]],
  S: [[...arc(127, 69, 57, -46, -270, 74), ...arc(127, 184, 58, -90, 138, 80)]],
  T: [[[38, 12], [218, 12]], [[128, 12], [128, 243]]],
  U: [[[47, 12], [47, 164], ...arc(128, 164, 79, 180, 0, 81), [209, 12]]],
  V: [[[33, 12], [128, 243], [222, 12]]],
  W: [[[20, 12], [70, 243], [128, 100], [185, 243], [235, 12]]],
  X: [[[43, 12], [212, 243]], [[212, 12], [43, 243]]],
  Y: [[[41, 12], [128, 122], [214, 12]], [[128, 122], [128, 243]]],
  Z: [[[45, 12], [210, 12], [45, 243], [210, 243]]],
  a: [arc(110, 157, 71, 0, 360, 62), [[173, 84], [173, 228]]],
  b: [[[61, 12], [61, 241]], arc(125, 166, 75, 180, 540, 64)],
  c: [arc(130, 155, 72, -43, -317, 72)],
  e: [[[60, 153], [194, 153], ...arc(127, 153, 72, 0, -310, 67)]],
  f: [[[169, 26], ...arc(141, 56, 43, -45, -180), [98, 237]], [[64, 100], [159, 100]]],
  h: [[[61, 12], [61, 241]], [[61, 143], ...arc(124, 143, 54, 180, 360, 63), [187, 241]]],
  i: [[[128, 87], [128, 236]], [[128, 43]]],
  j: [[[148, 87], [148, 194], ...arc(105, 194, 43, 0, 139)], [[148, 40]]],
  k: [[[61, 12], [61, 241]], [[185, 87], [61, 170], [190, 241]]],
  l: [[[122, 12], [122, 243]]],
  n: [[[61, 86], [61, 241]], [[61, 144], ...arc(124, 144, 57, 180, 360, 63), [187, 241]]],
  o: [arc(128, 155, 74, -90, 270, 71)],
  p: [[[61, 50], [61, 241]], arc(125, 113, 62, 180, 540, 64)],
  q: [arc(108, 113, 62, 0, 360, 62), [[170, 50], [170, 241], [201, 205]]],
  r: [[[73, 86], [73, 241]], [[73, 144], ...arc(132, 144, 57, 180, 305, 59)]],
  s: [[...arc(127, 111, 33, -46, -270, 53), ...arc(127, 186, 42, -90, 138, 59)]],
  u: [[[61, 85], [61, 170], ...arc(124, 170, 66, 180, 0, 63), [187, 85]], [[187, 170], [187, 237]]],
  v: [[[49, 86], [128, 237], [207, 86]]],
  w: [[[22, 86], [76, 237], [128, 117], [180, 237], [234, 86]]],
  x: [[[53, 86], [203, 237]], [[203, 86], [53, 237]]],
  y: [[[54, 51], [124, 156]], [[200, 51], [76, 242]]],
  z: [[[54, 86], [200, 86], [54, 237], [200, 237]]]
};

export function glyphExample(target: string): Drawing | null {
  const chars = [...target];
  const parts = chars.map((c) => GLYPH_EXAMPLES[c]);
  if (parts.some((p) => !p)) return null;
  // Several characters ("12") sit side by side, each in its own box.
  const strokes: Point[][] = [];
  parts.forEach((p, i) =>
    p.forEach((st) => strokes.push(st.map(([x, y]) => [x * (chars.length > 1 ? 0.8 : 1) + i * 230, y] as Point)))
  );
  return { strokes: strokes.map((pts) => ({ color: INK.hex, points: pts })) };
}

export const GLYPH_TARGETS = Object.keys(SCHOOL_EXAMPLES);
