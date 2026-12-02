/**
 * How the graphics shop's sign looks (2026-12-02): one renderer for the designer's live preview, the
 * board outside and the small copy inside, built from the saved SignDesign (never saved as an image).
 *
 * - typed:   the name in a big rounded font.
 * - letters: each handwritten letter is the child's own strokes, fitted into its letter cell; letters
 *            finished "with magic" (null) use the font. Strokes take the text colour; shapes never change.
 * - free:    the whole drawn sign, fitted to the board; an optional typed label goes in a small pill.
 * Decorations (any picture) sit where they were drawn (`decoAt`), behind the name.
 * Long names wrap onto two lines at a space before they would shrink below a readable size.
 */
import type { Art } from "../draw/art.ts";
import { drawArtInto } from "../draw/artTexture.ts";
import type { SignDesign } from "../game/save.ts";
import { GRAPHICS_SIGN_ASPECT } from "../world/areas/townLayout.ts";

export const SIGN_FONT = `"Arial Rounded MT Bold", "Hiragino Maru Gothic ProN", "Segoe UI", Arial, sans-serif`;
/** Letter cell width per cell height; a space is narrower. */
const CELL = 0.66;
const SPACE = 0.38;
/** Below this line height (share of the board's height) a long name wraps instead. */
const MIN_LINE = 0.34;

function recolour(a: Art, c: string): Art {
  return { ...a, strokes: a.strokes.map((s) => ({ ...s, c })), fills: a.fills?.map((f) => ({ ...f, c })) };
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  return "#" + [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * k).toString(16).padStart(2, "0")).join("");
}

/** Split into lines (one, or two at the space nearest the middle). */
export function signLines(name: string, wrap: boolean): { text: string; start: number }[] {
  if (!wrap || name.length < 2) return [{ text: name, start: 0 }];
  const mid = name.length / 2;
  let cut = -1;
  for (let i = 1; i < name.length - 1; i++) {
    if (name[i] === " " && (cut < 0 || Math.abs(i - mid) < Math.abs(cut - mid))) cut = i;
  }
  if (cut < 0 || Math.max(cut, name.length - cut - 1) > 15) cut = Math.floor(mid);
  const start = name[cut] === " " ? cut + 1 : cut;
  return [{ text: name.slice(0, cut), start: 0 }, { text: name.slice(start), start }];
}

const widthOf = (text: string) => [...text].reduce((w, ch) => w + (ch === " " ? SPACE : CELL), 0);

/** Where each letter cell goes, as fractions of the board (for the designer to hit-test letters). */
export function letterCells(d: Pick<SignDesign, "name" | "layout">): { i: number; x: number; y: number; w: number; h: number }[] {
  const name = d.name.trim() ? d.name : "";
  if (!name) return [];
  const A = GRAPHICS_SIGN_ASPECT;
  const fit = (lines: { text: string }[]) => Math.min(0.8 / lines.length, (0.9 * A) / Math.max(...lines.map((l) => widthOf(l.text))));
  let lines = signLines(name, false);
  let line = fit(lines);
  if (line < MIN_LINE) {
    lines = signLines(name, true);
    line = fit(lines);
  }
  line *= d.layout.s;
  const cells: { i: number; x: number; y: number; w: number; h: number }[] = [];
  const top = d.layout.y - (line * lines.length) / 2;
  lines.forEach((l, li) => {
    let x = d.layout.x * A - (widthOf(l.text) * line) / 2;
    [...l.text].forEach((ch, k) => {
      const w = (ch === " " ? SPACE : CELL) * line;
      if (ch !== " ") cells.push({ i: l.start + k, x: x / A, y: top + li * line, w: w / A, h: line });
      x += w;
    });
  });
  return cells;
}

/** Render a sign onto a canvas of width `px` (height from the board's aspect). */
export function renderSign(d: SignDesign, px = 1024, canvas = document.createElement("canvas")): HTMLCanvasElement {
  const W = (canvas.width = px);
  const H = (canvas.height = Math.round(px / GRAPHICS_SIGN_ASPECT));
  const g = canvas.getContext("2d")!;
  g.lineCap = "round";
  g.lineJoin = "round";
  const r = H * 0.12;
  g.fillStyle = d.bg;
  g.beginPath();
  g.roundRect(3, 3, W - 6, H - 6, r);
  g.fill();
  g.lineWidth = H * 0.035;
  g.strokeStyle = shade(d.bg, 0.78);
  g.stroke();
  if (d.deco && d.decoAt) {
    const b = d.decoAt;
    drawArtInto(g, d.deco, b.x * W, b.y * H, b.w * W, b.h * H, { pad: 0, autoFill: false });
  }
  if (d.method === "free") {
    const label = d.name.trim();
    if (d.free) drawArtInto(g, d.free, 0, 0, W, label ? H * 0.8 : H, { pad: 0.04, autoFill: false });
    if (label) {
      const scale = H * d.layout.s;
      g.font = `bold ${Math.round(scale * 0.12)}px ${SIGN_FONT}`;
      const tw = Math.min(W * 0.96, g.measureText(label).width + scale * 0.12);
      const th = scale * 0.15;
      const x = Math.max(tw / 2 + W * 0.02, Math.min(W - tw / 2 - W * 0.02, W * d.layout.x));
      const y = Math.max(th / 2 + H * 0.02, Math.min(H - th / 2 - H * 0.02, H * d.layout.y));
      g.fillStyle = "rgba(255,255,255,0.85)";
      g.beginPath();
      g.roundRect(x - tw / 2, y - th / 2, tw, th, scale * 0.07);
      g.fill();
      g.fillStyle = d.fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(label, x, y, tw - scale * 0.12);
    }
    return canvas;
  }
  for (const c of letterCells(d)) {
    const ch = d.name[c.i];
    const art = d.method === "letters" ? d.letters[c.i] : null;
    const x = c.x * W, y = c.y * H, w = c.w * W, h = c.h * H;
    if (art) {
      drawArtInto(g, recolour(art, d.fg), x, y, w, h, { pad: 0.1, autoFill: false });
    } else {
      g.font = `bold ${Math.round(h * 0.82)}px ${SIGN_FONT}`;
      g.fillStyle = d.fg;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(ch, x + w / 2, y + h * 0.55, w * 1.05);
    }
  }
  return canvas;
}
