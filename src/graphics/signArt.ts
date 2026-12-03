/**
 * How the graphics shop's sign looks (2026-12-02): one renderer for the designer's live preview, the
 * board outside and the small copy inside, built from the saved SignDesign (never saved as an image).
 *
 * Composed signs keep the name over full-board ink. Older signs keep their saved letter cells,
 * decorations and freehand label placement.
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
const MARGIN_X = 0.045;
const MARGIN_Y = 0.1;
const METRIC_SIZE = 1000;

interface TextInk {
  left: number;
  right: number;
  ascent: number;
  descent: number;
}

interface FittedText {
  fontSize: number;
  width: number;
  height: number;
  /** Baseline positions relative to the top left of the fitted block, in ems. */
  lines: { text: string; x: number; y: number }[];
}

/** Find the largest unclipped type size, comparing one line with every two-line word break. */
export function fitSignText(
  name: string, width: number, height: number, measure: (text: string) => TextInk, fraction = 1
): FittedText | null {
  const text = name.trim();
  if (!text) return null;
  const candidates = [[text]];
  for (const space of text.matchAll(/ +/g)) {
    const index = space.index ?? 0;
    candidates.push([text.slice(0, index), text.slice(index + space[0].length)]);
  }

  let best: FittedText | null = null;
  for (const candidate of candidates) {
    const ink = candidate.map(measure);
    const w = Math.max(...ink.map((m) => m.left + m.right));
    let h = 0;
    const positions = ink.map((m, i) => {
      if (i) h += 0.14;
      const lineWidth = m.left + m.right;
      const line = { text: candidate[i], x: (w - lineWidth) / 2 + m.left, y: h + m.ascent };
      h += m.ascent + m.descent;
      return line;
    });
    const fontSize = Math.min(width * (1 - 2 * MARGIN_X) / w, height * (1 - 2 * MARGIN_Y) / h) * fraction;
    if (!best || fontSize > best.fontSize) best = { fontSize, width: w * fontSize, height: h * fontSize, lines: positions };
  }
  return best;
}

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

function measureSignType(g: CanvasRenderingContext2D, text: string): TextInk {
  const m = g.measureText(text);
  return {
    left: m.actualBoundingBoxLeft / METRIC_SIZE,
    right: m.actualBoundingBoxRight / METRIC_SIZE,
    ascent: m.actualBoundingBoxAscent / METRIC_SIZE,
    descent: m.actualBoundingBoxDescent / METRIC_SIZE
  };
}

/** Shared by the editor's move controls and each rendered copy of the sign. */
export function composedSignLayout(g: CanvasRenderingContext2D, d: SignDesign, width: number, height: number) {
  const fraction = d.textSize === "fill" ? 1 : d.textSize ?? 1;
  let dx = 0, dy = 0, s = d.layout.s;
  let fit: FittedText | null = null;
  if (d.method === "letters") {
    const cells = letterCells({ name: d.name, layout: { x: 0.5, y: 0.5, s: 1 } });
    for (const c of cells) {
      dx = Math.max(dx, 0.5 - c.x, c.x + c.w - 0.5);
      dy = Math.max(dy, 0.5 - c.y, c.y + c.h - 0.5);
    }
    if (dx && dy) s = Math.min((0.5 - MARGIN_X) / dx, (0.5 - MARGIN_Y) / dy) * fraction;
    dx *= s;
    dy *= s;
  } else {
    g.save();
    g.font = `bold ${METRIC_SIZE}px ${SIGN_FONT}`;
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    fit = fitSignText(d.name, width, height, (text) => measureSignType(g, text), fraction);
    g.restore();
    if (fit) {
      dx = fit.width / (2 * width);
      dy = fit.height / (2 * height);
    }
  }
  const clamp = (v: number, radius: number) => Math.max(radius, Math.min(1 - radius, v));
  return { fit, layout: { x: clamp(d.layout.x, dx + MARGIN_X), y: clamp(d.layout.y, dy + MARGIN_Y), s } };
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
  if (d.textSize !== undefined) {
    g.save();
    g.clip();
    if (d.free) drawArtInto(g, d.free, 0, 0, W, H, { pad: 0, autoFill: false });
    const { fit, layout } = composedSignLayout(g, d, W, H);
    if (fit) {
      const zoom = fit.fontSize / METRIC_SIZE;
      g.translate(layout.x * W - fit.width / 2, layout.y * H - fit.height / 2);
      g.scale(zoom, zoom);
      g.font = `bold ${METRIC_SIZE}px ${SIGN_FONT}`;
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.fillStyle = d.fg;
      for (const line of fit.lines) g.fillText(line.text, line.x * METRIC_SIZE, line.y * METRIC_SIZE);
    } else if (d.method === "letters") drawLetters(g, { ...d, layout }, W, H);
    g.restore();
    return canvas;
  }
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
  drawLetters(g, d, W, H);
  return canvas;
}

function drawLetters(g: CanvasRenderingContext2D, d: SignDesign, W: number, H: number) {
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
}
