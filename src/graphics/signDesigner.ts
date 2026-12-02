import { artFromDrawing, type Art } from "../draw/art.ts";
import { DEFAULT_WIDTH, type Drawing } from "../draw/drawing.ts";
import { SIGN_NAME_MAX, type SignDesign } from "../game/save.ts";
import { bounds } from "../recognition/strokes.ts";
import { GRAPHICS_SIGN_ASPECT } from "../world/areas/townLayout.ts";
import { letterCells } from "./signArt.ts";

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

export function signScaleRange(name: string, method: SignDesign["method"]): { min: number; max: number } {
  const cells = method === "free" ? [] : letterCells({ name, layout: { x: 0.5, y: 0.5, s: 1 } });
  if (!cells.length) return { min: 0.4, max: 1.6 };
  const dx = Math.max(...cells.map((c) => Math.max(0.5 - c.x, c.x + c.w - 0.5)));
  const dy = Math.max(...cells.map((c) => Math.max(0.5 - c.y, c.y + c.h - 0.5)));
  return { min: Math.max(0.4, 0.3 / cells[0].h), max: Math.min(1.6, 0.48 / dx, 0.48 / dy) };
}

export function clampSignLayout(name: string, method: SignDesign["method"], layout: SignDesign["layout"]): SignDesign["layout"] {
  const { min, max } = signScaleRange(name, method);
  const s = clamp(layout.s, min, max);
  let dx = 0;
  let dy = 0;
  if (method === "free") {
    dx = Math.min(0.46, (name.length * 0.12 + 0.12) * s / (2 * GRAPHICS_SIGN_ASPECT));
    dy = 0.075 * s;
  } else {
    for (const cell of letterCells({ name, layout: { x: 0.5, y: 0.5, s } })) {
      dx = Math.max(dx, 0.5 - cell.x, cell.x + cell.w - 0.5);
      dy = Math.max(dy, 0.5 - cell.y, cell.y + cell.h - 0.5);
    }
  }
  return { x: clamp(layout.x, 0.02 + dx, 0.98 - dx), y: clamp(layout.y, 0.02 + dy, 0.98 - dy), s };
}
