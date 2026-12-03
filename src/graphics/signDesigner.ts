import { artFromDrawing, type Art } from "../draw/art.ts";
import { DEFAULT_WIDTH, type Drawing, type DrawnStroke } from "../draw/drawing.ts";
import { SIGN_NAME_MAX, type SignDesign } from "../game/save.ts";
import { bounds, type Point } from "../recognition/strokes.ts";

export const SIGN_EXAMPLES = [
  "ART SHOP", "COLOR SHOP", "STAR PRINTS", "HAPPY PRINTS", "MAGIC PRINTS", "RAINBOW SHOP", "MATSUBARA SHOP"
];

export function cleanSignName(name: string): string {
  return name.replace(/[^A-Za-z0-9 .,!?&'-]/g, "").slice(0, SIGN_NAME_MAX);
}

/** Track the unvisited boxes separately from the ones the child has finished with magic. */
export type SignLetter =
  | { kind: "handwritten"; art: Art }
  | { kind: "space" | "magic" | "pending" };

export const canWriteSignLetter = (letter: string) => /^[A-Za-z0-9]$/.test(letter);

export function signLetterBoxes(name: string, oldName = "", old: SignLetter[] = []): SignLetter[] {
  return [...name].map((letter, i) => {
    if (oldName[i] === letter && old[i]) return old[i];
    if (letter === " ") return { kind: "space" };
    return { kind: canWriteSignLetter(letter) ? "pending" : "magic" };
  });
}

export function reusableLetter(name: string, letters: readonly SignLetter[], i: number) {
  return letters.findIndex((box, at) => at !== i && box.kind === "handwritten" && name[at] === name[i]);
}

export function reuseSignLetter(letters: readonly SignLetter[], from: number, to: number): SignLetter[] {
  const source = letters[from];
  if (source?.kind !== "handwritten" || !letters[to]) return letters.slice();
  return letters.map((letter, i) => i === to ? source : letter);
}

export function finishSignLetters(letters: readonly SignLetter[]): SignLetter[] {
  return letters.map((letter) => letter.kind === "pending" ? { kind: "magic" } : letter);
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** The sign's eraser removes a whole stroke when it touches the ink. */
export function strokeNear(stroke: DrawnStroke, [x, y]: Point, radius: number): boolean {
  const reach = radius + (stroke.width ?? DEFAULT_WIDTH) / 2;
  return stroke.points.some(([ax, ay], i) => {
    const [bx, by] = stroke.points[i + 1] ?? stroke.points[i];
    const dx = bx - ax, dy = by - ay;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    return Math.hypot(x - ax - dx * t, y - ay - dy * t) <= reach;
  });
}

/** Keep the strokes and their crop in the sign's coordinate system. */
export function cropSignInk(drawing: Drawing, width: number, height: number): {
  art: Art;
  at: NonNullable<SignDesign["decoAt"]>;
} | null {
  const b = bounds(drawing.strokes.map((s) => s.points));
  if (!b) return null;
  const widest = Math.max(DEFAULT_WIDTH, ...drawing.strokes.map((s) => s.width ?? DEFAULT_WIDTH));
  const pad = widest / 2 + 1;
  const art = artFromDrawing(drawing);
  const x = b.minX - pad;
  const y = b.minY - pad;
  const left = clamp(x, 0, width);
  const top = clamp(y, 0, height);
  const w = clamp(x + art.w, 0, width) - left;
  const h = clamp(y + art.h, 0, height) - top;
  if (!w || !h) return null;
  return {
    art: positionInk(art, w, h, x - left, y - top),
    at: { x: left / width, y: top / height, w: w / width, h: h / height }
  };
}

function positionInk(art: Art, w: number, h: number, dx: number, dy: number): Art {
  return {
    ...art, w, h,
    strokes: art.strokes.map((stroke) => ({
      ...stroke, p: stroke.p.map((value, i) => value + (i % 2 ? dy : dx))
    })),
    fills: art.fills?.map((fill) => ({ ...fill, x: fill.x + dx, y: fill.y + dy }))
  };
}

/** A freehand composition keeps the spaces the child left on their drawing board. */
export function freeSignArt(ink: ReturnType<typeof cropSignInk>, width: number, height: number): Art | null {
  return ink && positionInk(ink.art, width, height, ink.at.x * width, ink.at.y * height);
}
