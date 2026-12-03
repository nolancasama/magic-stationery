/**
 * What the toy store's toys look like (2026-12-02): flat 2D toys built from the child's real drawing.
 * The toy's fixed structure (a kite's spars, a car's wheels, a kendama's cups) gives the function;
 * the child's artwork gives the appearance. No toy is ever turned into a 3D model.
 *
 * Every toy is drawn by the functions here, both in the 2D play stage (game/toys/*) and on the shop's
 * shelves (as a texture on a plane), so they always look the same. Moving pieces are separate sprites
 * (a car's wheels, a kendama's ball) made once per design; nothing here is redrawn per frame except
 * by `drawTop` / `drawKite`, which only composite already-made canvases.
 *
 * Canvas units are pixels; every sprite records its own anchor points.
 */
import { renderArt, type Art } from "../draw/art.ts";
import { drawArtInto } from "../draw/artTexture.ts";
import { interior } from "../draw/fill.ts";
import type { Design, ToyKind } from "../game/save.ts";

/** Natural body colours when the customer did not ask for one. */
export const TOY_COLOURS: Record<ToyKind, string> = {
  kite: "#fff6dc", car: "#e53935", top: "#fdd835", kendama: "#e53935", plush: "#ffffff"
};

const INK = "#4a3426";
const WOOD = "#d9a86c";
const WOOD_DARK = "#a87442";

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement("canvas");
  c.width = Math.round(w);
  c.height = Math.round(h);
  const g = c.getContext("2d")!;
  g.lineCap = "round";
  g.lineJoin = "round";
  return [c, g];
}

/** A lighter or darker version of a #rrggbb colour (k < 1 darker, k > 1 lighter towards white). */
export function tone(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => (k <= 1 ? v * k : v + (255 - v) * (k - 1)));
  return "#" + ch.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}

// ------------------------------------------------------------------ the child's own toy shape
type Box = { x: number; y: number; w: number; h: number };

/** Where `art` lands when fitted into `box` (proportions kept), centred or standing on the box's floor. */
export function fitArt(art: Art, box: Box, align: "center" | "bottom" = "center"): Box {
  const s = Math.min(box.w / Math.max(1, art.w), box.h / Math.max(1, art.h));
  const w = art.w * s, h = art.h * s;
  return { x: box.x + (box.w - w) / 2, y: align === "bottom" ? box.y + box.h - h : box.y + (box.h - h) / 2, w, h };
}

/** The art's lines and fills drawn at `at` (no automatic fill: the toy's own colour shows through). */
function paintArt(g: CanvasRenderingContext2D, art: Art, at: Box) {
  const r = renderArt(art, Math.ceil(Math.max(at.w, at.h)), { autoFill: false });
  g.drawImage(r.canvas, at.x, at.y, at.w, at.h);
}

/**
 * Where a drawing goes on a tall narrow handle: as wide as the handle, repeated down it when it is not
 * tall itself (a pattern wrapped round the stick). Fitting it once would shrink a round or wide drawing
 * to a mark nobody can see.
 */
export function handleRows(art: { w: number; h: number }, box: Box): Box[] {
  const one = fitArt({ ...art, lw: 1, strokes: [] }, box);
  const n = Math.max(1, Math.min(6, Math.floor(box.h / (one.h * 1.08))));
  const step = box.h / n;
  return Array.from({ length: n }, (_, i) => ({ ...one, y: box.y + step * (i + 0.5) - one.h / 2 }));
}

/** The art with every line at least `px` pixels wide once drawn at `at`. */
function withMinLine(art: Art, at: Box, px: number): Art {
  const min = (px * art.w) / at.w;
  return { ...art, lw: Math.max(art.lw, min), strokes: art.strokes.map((s) => (s.w ? { ...s, w: Math.max(s.w, min) } : s)) };
}

/** A copy of a mask canvas in one colour. */
function tinted(mask: HTMLCanvasElement, colour: string): HTMLCanvasElement {
  const [c, g] = canvas(mask.width, mask.height);
  g.drawImage(mask, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = colour;
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

/** Monotone-chain convex hull of grid points. */
function hull(points: [number, number][]): [number, number][] {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: [number, number][] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: [number, number][] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p[i]) <= 0) upper.pop();
    upper.push(p[i]);
  }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

export interface BodyShape {
  /** Opaque wherever the toy's body is. */
  mask: HTMLCanvasElement;
  /** Where the art itself is drawn. */
  at: Box;
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  /** The body's lowest pixel row in column x (canvas px), or -1. */
  bottomAt(x: number): number;
  /** The nearest opaque pixel to a proposed attachment point. */
  nearest(x: number, y: number): { x: number; y: number };
  /** True when the child's lines did not enclose a usable shape and the outline round them was used. */
  hulled: boolean;
}

/**
 * The toy's body as the child drew it: every area their lines close, plus the lines themselves.
 * Small gaps close (lines thickened for the test). When the lines enclose little (an open doodle, a
 * stick figure), the shape is the outline round everything they drew, so no drawing is ever lost and
 * the toy still has a body. Null when nothing was drawn.
 */
export function bodyShape(art: Art, W: number, H: number, box: Box, align: "center" | "bottom" = "center", closeOutline = true): BodyShape | null {
  if (!art.strokes.length) return null;
  const at = fitArt(art, box, align);
  const [, lg] = canvas(W, H);
  paintArt(lg, art, at);
  const alpha = lg.getImageData(0, 0, W, H).data;
  const line = new Uint8Array(W * H);
  let count = 0;
  for (let i = 0; i < W * H; i++) if (alpha[i * 4 + 3] > 40) { line[i] = 1; count++; }
  if (count < 12) return null;
  // Thicken the lines by r px so an outline with a small gap still closes.
  const r = Math.max(2, Math.round(Math.min(W, H) * 0.014));
  let fat = line;
  for (let pass = 0; pass < r; pass++) {
    const next = fat.slice();
    for (let i = 0; i < W * H; i++) {
      if (fat[i]) continue;
      const x = i % W;
      if ((x > 0 && fat[i - 1]) || (x < W - 1 && fat[i + 1]) || (i >= W && fat[i - W]) || (i < W * (H - 1) && fat[i + W])) next[i] = 1;
    }
    fat = next;
  }
  const inside = interior(fat, W, H);
  const body = new Uint8Array(W * H);
  let area = 0;
  const pts: [number, number][] = [];
  for (let i = 0; i < W * H; i++) {
    if (inside[i] || fat[i]) { body[i] = 1; area++; }
    if (closeOutline && line[i] && (i % 3 === 0)) pts.push([i % W, (i / W) | 0]);
  }
  const outline = hull(pts);
  let hullArea = 0;
  for (let i = 0; i < outline.length; i++) {
    const [x1, y1] = outline[i], [x2, y2] = outline[(i + 1) % outline.length];
    hullArea += x1 * y2 - x2 * y1;
  }
  hullArea = Math.abs(hullArea) / 2;
  const [mc, mg] = canvas(W, H);
  const hulled = closeOutline && outline.length >= 3 && area < hullArea * 0.45;
  if (hulled) {
    // Rounded outline round the whole drawing, plus the thickened lines (nothing pokes out).
    mg.fillStyle = "#000";
    mg.strokeStyle = "#000";
    mg.lineWidth = r * 2;
    mg.beginPath();
    outline.forEach(([x, y], i) => (i ? mg.lineTo(x, y) : mg.moveTo(x, y)));
    mg.closePath();
    mg.fill();
    mg.stroke();
    const img = mg.getImageData(0, 0, W, H);
    for (let i = 0; i < W * H; i++) if (fat[i]) img.data[i * 4 + 3] = 255;
    mg.putImageData(img, 0, 0);
  } else {
    const img = mg.createImageData(W, H);
    for (let i = 0; i < W * H; i++) if (body[i]) img.data[i * 4 + 3] = 255;
    mg.putImageData(img, 0, 0);
  }
  const m = mg.getImageData(0, 0, W, H).data;
  let minX = W, minY = H, maxX = -1, maxY = -1;
  for (let i = 0; i < W * H; i++) {
    if (m[i * 4 + 3] < 128) continue;
    const x = i % W, y = (i / W) | 0;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  if (maxX < 0) return null;
  return {
    mask: mc, at, bounds: { minX, minY, maxX, maxY }, hulled,
    bottomAt(x: number) {
      const cx = Math.max(0, Math.min(W - 1, Math.round(x)));
      for (let y = H - 1; y >= 0; y--) if (m[(y * W + cx) * 4 + 3] >= 128) return y;
      return -1;
    },
    nearest(x: number, y: number) {
      let best = { x: minX, y: minY };
      let distance = Infinity;
      for (let py = minY; py <= maxY; py++) {
        for (let px = minX; px <= maxX; px++) {
          if (m[(py * W + px) * 4 + 3] < 128) continue;
          const next = (px - x) ** 2 + (py - y) ** 2;
          if (next < distance) {
            best = { x: px, y: py };
            distance = next;
          }
        }
      }
      return best;
    }
  };
}

/** Place a small decoration over the body art, clipped by the caller to the toy's surface. */
function paintDecoration(g: CanvasRenderingContext2D, art: Art, x: number, y: number, w: number, h: number) {
  paintArt(g, art, fitArt(art, { x: x - w / 2, y: y - h / 2, w, h }));
}

/** Fit the whole drawing on a round surface, using the full radius for round drawings. */
function fitRoundArt(art: Art, x: number, y: number, radius: number): Box {
  const cx = art.w / 2, cy = art.h / 2;
  let extent = Math.max(1, cx - 1, cy - 1);
  for (const stroke of art.strokes) {
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      extent = Math.max(extent, Math.hypot(stroke.p[i] - cx, stroke.p[i + 1] - cy) + (stroke.w ?? art.lw) / 2);
    }
  }
  const scale = radius / extent;
  return { x: x - cx * scale, y: y - cy * scale, w: art.w * scale, h: art.h * scale };
}

/** The body in its colour with a dark edge all round (the felt/paper edge of a real toy). */
function paintBody(g: CanvasRenderingContext2D, shape: BodyShape, colour: string, edge = 4, inside?: (g: CanvasRenderingContext2D) => void) {
  const ink = tinted(shape.mask, INK);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    g.drawImage(ink, Math.cos(a) * edge, Math.sin(a) * edge);
  }
  const fill = tinted(shape.mask, colour);
  if (inside) {
    const fg = fill.getContext("2d")!;
    fg.globalCompositeOperation = "source-atop";
    inside(fg);
  }
  g.drawImage(fill, 0, 0);
}

/**
 * Faint guides for the "make your toy" drawing step: where the toy's body goes, and the fixed
 * parts the game adds (the car's wheels). Never part of the drawing.
 */
export function drawToyGuide(kind: ToyKind, g: CanvasRenderingContext2D, W: number, H: number) {
  g.save();
  g.strokeStyle = "rgba(90,80,140,0.5)";
  g.fillStyle = "rgba(90,80,140,0.12)";
  g.lineWidth = Math.max(3, Math.min(W, H) * 0.008);
  g.setLineDash([g.lineWidth * 3, g.lineWidth * 2.5]);
  const cx = W / 2, cy = H / 2, s = Math.min(W, H);
  g.beginPath();
  if (kind === "kite") {
    g.moveTo(cx, cy - s * 0.42);
    g.lineTo(cx + s * 0.32, cy - s * 0.1);
    g.lineTo(cx, cy + s * 0.42);
    g.lineTo(cx - s * 0.32, cy - s * 0.1);
    g.closePath();
    g.stroke();
  } else if (kind === "car") {
    const w = Math.min(W * 0.8, s * 1.3), h = s * 0.36, x = cx - w / 2, y = cy - h * 0.55;
    g.roundRect(x, y + h * 0.35, w, h * 0.65, h * 0.2);
    g.moveTo(x + w * 0.25, y + h * 0.35);
    g.lineTo(x + w * 0.35, y);
    g.lineTo(x + w * 0.68, y);
    g.lineTo(x + w * 0.8, y + h * 0.35);
    g.stroke();
    // The wheels come with the car: shown solid and faint, where they will go.
    g.setLineDash([]);
    for (const k of [0.22, 0.78]) {
      g.beginPath();
      g.arc(x + w * k, y + h * 1.02, h * 0.24, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
  } else if (kind === "top" || kind === "kendama") {
    g.arc(cx, cy, s * 0.42, 0, Math.PI * 2);
    g.stroke();
  } else if (kind === "plush") {
    g.moveTo(cx - s * 0.38, cy + s * 0.42);
    g.lineTo(cx + s * 0.38, cy + s * 0.42);
    g.stroke();
  }
  g.restore();
}

/** A light sticker behind the art, so a red apple still reads on a red car. */
function sticker(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.save();
  g.fillStyle = "rgba(255,255,255,0.88)";
  g.strokeStyle = "rgba(0,0,0,0.12)";
  g.lineWidth = 2;
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fill();
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ kite
export interface KiteSprite {
  canvas: HTMLCanvasElement;
  /** Where the tail hangs from and where the string's bridle meets the kite. */
  tail: { x: number; y: number };
  bridle: { x: number; y: number };
  colour: string;
}

/** A diamond kite: the child's picture is its face, two crossing spars behind, a dark edge. */
export function kiteSprite(d: Design): KiteSprite {
  const W = 240, H = 300;
  const art = d.creation === "body" ? d.art : d.body;
  const shape = art ? bodyShape(art, W, H, { x: 12, y: 10, w: W - 24, h: H - 22 }) : null;
  if (shape && art) {
    // The child's own kite: the shape they drew is the sail; spars cross it, the tail hangs from its
    // lowest point and the string's bridle meets it a little above the middle.
    const [c, g] = canvas(W, H);
    const colour = d.color ?? TOY_COLOURS.kite;
    const { minX, minY, maxX, maxY } = shape.bounds;
    const mx = (minX + maxX) / 2;
    const crossY = minY + (maxY - minY) * 0.36;
    paintBody(g, shape, colour, 4, (fg) => {
      fg.strokeStyle = "rgba(120,80,40,0.42)";
      fg.lineWidth = 6;
      fg.beginPath();
      fg.moveTo(mx, minY);
      fg.lineTo(mx, maxY);
      fg.moveTo(minX, crossY);
      fg.lineTo(maxX, crossY);
      fg.stroke();
      if (d.creation === "body") {
        paintArt(fg, art, shape.at);
        if (d.decoration) {
          const centre = shape.nearest(mx, (minY + maxY) / 2);
          paintDecoration(fg, d.decoration, centre.x, centre.y, (maxX - minX) * 0.5, (maxY - minY) * 0.45);
        }
      }
    });
    if (d.creation === "body") {
      const tail = shape.nearest(mx, maxY);
      const bridle = shape.nearest(mx, crossY);
      return { canvas: c, tail: { x: tail.x / W, y: tail.y / H }, bridle: { x: bridle.x / W, y: bridle.y / H }, colour };
    }
    paintArt(g, art, shape.at);
    const tailY = shape.bottomAt(mx);
    return {
      canvas: c,
      tail: { x: mx / W, y: (tailY >= 0 ? tailY : maxY) / H },
      bridle: { x: mx / W, y: crossY / H },
      colour
    };
  }
  const [c, g] = canvas(W, H);
  const top = { x: W / 2, y: 8 }, right = { x: W - 8, y: 100 }, bottom = { x: W / 2, y: H - 8 }, left = { x: 8, y: 100 };
  const colour = d.color ?? TOY_COLOURS.kite;
  const diamond = () => {
    g.beginPath();
    g.moveTo(top.x, top.y);
    g.lineTo(right.x, right.y);
    g.lineTo(bottom.x, bottom.y);
    g.lineTo(left.x, left.y);
    g.closePath();
  };
  diamond();
  g.fillStyle = colour;
  g.fill();
  // Spars (seen through the paper).
  g.strokeStyle = "rgba(120,80,40,0.45)";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(top.x, top.y + 4);
  g.lineTo(bottom.x, bottom.y - 4);
  g.moveTo(left.x + 4, left.y);
  g.lineTo(right.x - 4, right.y);
  g.stroke();
  // The picture, clipped to the paper.
  g.save();
  diamond();
  g.clip();
  drawArtInto(g, d.art, 34, 46, W - 68, H - 110, { pad: 0.02 });
  g.restore();
  diamond();
  g.strokeStyle = INK;
  g.lineWidth = 7;
  g.stroke();
  return { canvas: c, tail: { x: bottom.x / W, y: bottom.y / H }, bridle: { x: W / 2 / W, y: 120 / H }, colour };
}

/** One bow of the kite's tail. */
export function tailBow(colour: string): HTMLCanvasElement {
  const [c, g] = canvas(48, 28);
  g.fillStyle = colour;
  g.strokeStyle = INK;
  g.lineWidth = 3;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(24, 14);
    g.lineTo(24 + s * 21, 3);
    g.lineTo(24 + s * 21, 25);
    g.closePath();
    g.fill();
    g.stroke();
  }
  g.beginPath();
  g.arc(24, 14, 4, 0, Math.PI * 2);
  g.fillStyle = INK;
  g.fill();
  return c;
}

const TAIL_COLOURS = ["#e53935", "#fdd835", "#1e88e5", "#43a047", "#fb8c00"];

/**
 * Draw a kite in 2D: `at` is the kite's centre, `size` its height in pixels, `tail` the tail's points
 * (from the kite down; the caller animates them), `angle` the kite's tilt.
 */
export function drawKite(g: CanvasRenderingContext2D, k: KiteSprite, at: { x: number; y: number }, size: number, angle: number, tail: { x: number; y: number }[], bows: HTMLCanvasElement[]) {
  const w = size * (k.canvas.width / k.canvas.height);
  if (tail.length > 1) {
    g.strokeStyle = INK;
    g.lineWidth = Math.max(1.5, size * 0.012);
    g.beginPath();
    g.moveTo(tail[0].x, tail[0].y);
    for (const p of tail.slice(1)) g.lineTo(p.x, p.y);
    g.stroke();
    tail.slice(1).forEach((p, i) => {
      const b = bows[i % bows.length];
      const bw = size * 0.16;
      g.drawImage(b, p.x - bw / 2, p.y - bw * 0.3, bw, bw * 0.58);
    });
  }
  g.save();
  g.translate(at.x, at.y);
  g.rotate(angle);
  g.drawImage(k.canvas, -w / 2, -size / 2, w, size);
  g.restore();
}

export function kiteBows(): HTMLCanvasElement[] {
  return TAIL_COLOURS.map(tailBow);
}

// ------------------------------------------------------------------ car
export interface CarSprite {
  body: HTMLCanvasElement;
  wheel: HTMLCanvasElement;
  /** Wheel centres in body pixels, and their radius. Facing right (+x is the front). */
  wheels: { x: number; y: number }[];
  wheelR: number;
}

/** A side-view toy car facing right: coloured body, cabin windows, lights, the child's picture on the door. */
export function carSprite(d: Design): CarSprite {
  const W = 340, H = 180;
  const colour = d.color ?? TOY_COLOURS.car;
  const [c, g] = canvas(W, H);
  const art = d.creation === "body" ? d.art : d.body;
  const shape = art ? bodyShape(art, W, H, { x: 8, y: 4, w: W - 16, h: H - 40 }, "bottom") : null;
  if (shape && art) {
    // The child's own car body standing on two standard wheels, set under the body at its ends.
    const { minX, minY, maxX, maxY } = shape.bounds;
    const span = maxX - minX;
    const wheelR = Math.round(Math.max(18, Math.min(32, span * 0.11)));
    if (d.creation === "body") {
      const mx = (minX + maxX) / 2;
      const spread = Math.max(wheelR + 2, span * 0.3);
      const xs = [mx - spread, mx + spread];
      const axleY = H - wheelR - 4;
      g.strokeStyle = tone(colour, 0.68);
      g.lineWidth = wheelR * 0.52;
      for (const x of xs) {
        const join = shape.nearest(x, axleY);
        g.beginPath();
        g.moveTo(x, axleY);
        g.lineTo(join.x, join.y);
        g.stroke();
      }
      paintBody(g, shape, colour, 4, (fg) => {
        paintArt(fg, art, shape.at);
        if (d.decoration) {
          const centre = shape.nearest(mx, (minY + maxY) / 2);
          paintDecoration(fg, d.decoration, centre.x, centre.y, span * 0.45, (maxY - minY) * 0.62);
        }
      });
      return { body: c, wheel: wheelSprite(wheelR, colour), wheels: xs.map((x) => ({ x, y: axleY })), wheelR };
    }
    const wheels = [minX + span * 0.2, maxX - span * 0.2].map((x) => {
      const bottom = shape.bottomAt(x);
      return { x, y: Math.min(H - wheelR - 2, (bottom >= 0 ? bottom : maxY) - wheelR * 0.15) };
    });
    paintBody(g, shape, colour);
    paintArt(g, art, shape.at);
    return { body: c, wheel: wheelSprite(wheelR, colour), wheels, wheelR };
  }
  const wheels = [{ x: 84, y: 140 }, { x: 262, y: 140 }];
  const wheelR = 32;
  // Cabin with two windows.
  g.fillStyle = tone(colour, 0.92);
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(92, 66);
  g.lineTo(126, 18);
  g.lineTo(232, 18);
  g.lineTo(276, 66);
  g.closePath();
  g.fill();
  g.stroke();
  g.fillStyle = "#cfefff";
  g.beginPath();
  g.moveTo(114, 62);
  g.lineTo(134, 30);
  g.lineTo(178, 30);
  g.lineTo(178, 62);
  g.closePath();
  g.fill();
  g.beginPath();
  g.moveTo(190, 30);
  g.lineTo(226, 30);
  g.lineTo(254, 62);
  g.lineTo(190, 62);
  g.closePath();
  g.fill();
  // Body.
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(10, 62, W - 20, 82, 26);
  g.fill();
  g.stroke();
  // Wheel arches.
  g.fillStyle = tone(colour, 0.6);
  for (const w of wheels) {
    g.beginPath();
    g.arc(w.x, w.y, wheelR + 7, Math.PI, 0);
    g.fill();
  }
  // Lights: headlight at the front (right), tail light at the back.
  g.fillStyle = "#fff59d";
  g.beginPath();
  g.ellipse(W - 22, 88, 9, 12, 0, 0, Math.PI * 2);
  g.fill();
  g.stroke();
  g.fillStyle = "#ff7043";
  g.beginPath();
  g.roundRect(14, 80, 12, 22, 4);
  g.fill();
  // The child's picture on the door.
  sticker(g, 116, 68, 128, 66, 14);
  drawArtInto(g, d.art, 116, 68, 128, 66, { pad: 0.05 });
  return { body: c, wheel: wheelSprite(wheelR, colour), wheels, wheelR };
}

/** One wheel: tyre, rim, five spokes and a hub in the car's colour (a turning wheel is seen to turn). */
function wheelSprite(wheelR: number, colour: string): HTMLCanvasElement {
  const [wc, wg] = canvas(wheelR * 2 + 4, wheelR * 2 + 4);
  const o = wheelR + 2;
  wg.fillStyle = "#263238";
  wg.beginPath();
  wg.arc(o, o, wheelR, 0, Math.PI * 2);
  wg.fill();
  wg.fillStyle = "#cfd8dc";
  wg.beginPath();
  wg.arc(o, o, wheelR * 0.55, 0, Math.PI * 2);
  wg.fill();
  // Spokes and a coloured hub, so a turning wheel is seen to turn.
  wg.strokeStyle = "#607d8b";
  wg.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    wg.beginPath();
    wg.moveTo(o, o);
    wg.lineTo(o + Math.cos(a) * wheelR * 0.52, o + Math.sin(a) * wheelR * 0.52);
    wg.stroke();
  }
  wg.fillStyle = colour;
  wg.beginPath();
  wg.arc(o, o, wheelR * 0.18, 0, Math.PI * 2);
  wg.fill();
  return wc;
}

/** Draw the car with its left end at (x, y - height) and its wheels turned by `spin` radians. */
export function drawCar(g: CanvasRenderingContext2D, car: CarSprite, x: number, y: number, width: number, spin: number, bounce = 0) {
  const s = width / car.body.width;
  const top = y - car.body.height * s;
  g.drawImage(car.body, x, top + bounce, width, car.body.height * s);
  for (const w of car.wheels) {
    g.save();
    g.translate(x + w.x * s, top + w.y * s);
    g.rotate(spin);
    const r = (car.wheel.width / 2) * s;
    g.drawImage(car.wheel, -r, -r, r * 2, r * 2);
    g.restore();
  }
}

// ------------------------------------------------------------------ spinning top
export interface TopSprite {
  /** The top's face seen from above: the child's picture in a coloured rim with stripes. */
  disc: HTMLCanvasElement;
  colour: string;
}

export function topSprite(d: Design): TopSprite {
  const S = 256;
  const colour = d.color ?? TOY_COLOURS.top;
  const [c, g] = canvas(S, S);
  const o = S / 2;
  g.fillStyle = colour;
  g.beginPath();
  g.arc(o, o, o - 4, 0, Math.PI * 2);
  g.fill();
  // Rim stripes: show the spin even when the picture is round.
  g.fillStyle = tone(colour, 0.7);
  for (let i = 0; i < 12; i += 2) {
    g.beginPath();
    g.moveTo(o, o);
    g.arc(o, o, o - 4, (i / 12) * Math.PI * 2, ((i + 1) / 12) * Math.PI * 2);
    g.closePath();
    g.fill();
  }
  const body = d.creation === "body" ? d.art : d.body;
  if (body) {
    // The child's whole design is the top's face: only a thin striped rim is left round it.
    const face = o * 0.9;
    g.fillStyle = colour;
    g.beginPath();
    g.arc(o, o, face, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.arc(o, o, face, 0, Math.PI * 2);
    g.clip();
    const at = d.creation === "body"
      ? fitRoundArt(body, o, o, face - 3)
      : fitArt(body, { x: o - face * 0.97, y: o - face * 0.97, w: face * 1.94, h: face * 1.94 });
    paintArt(g, body, at);
    if (d.creation === "body" && d.decoration) paintDecoration(g, d.decoration, o, o, face * 0.87, face * 0.87);
    g.restore();
  } else {
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.arc(o, o, o * 0.74, 0, Math.PI * 2);
    g.fill();
    g.save();
    g.beginPath();
    g.arc(o, o, o * 0.74, 0, Math.PI * 2);
    g.clip();
    drawArtInto(g, d.art, o - o * 0.62, o - o * 0.62, o * 1.24, o * 1.24, { pad: 0.02 });
    g.restore();
  }
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.beginPath();
  g.arc(o, o, o - 4, 0, Math.PI * 2);
  g.stroke();
  return { disc: c, colour };
}

/**
 * Draw a spinning top standing on its tip at (x, y). `size` is the disc's diameter in pixels,
 * `spin` the disc's turn (the picture turns with it), `tilt` the lean (radians, wobble), `squash`
 * how flat the disc looks (0.3 seen from the side .. 1 from above).
 */
export function drawTop(g: CanvasRenderingContext2D, t: TopSprite, x: number, y: number, size: number, spin: number, tilt: number, squash = 0.42) {
  const r = size / 2;
  const h = size * 0.62;
  g.save();
  g.translate(x, y);
  g.rotate(tilt);
  // Body: a cone from the disc's rim down to the tip.
  g.fillStyle = tone(t.colour, 0.78);
  g.strokeStyle = INK;
  g.lineWidth = Math.max(2, size * 0.025);
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(-r * 0.98, -h);
  g.ellipse(0, -h, r * 0.98, r * squash, 0, Math.PI, 0, true);
  g.closePath();
  g.fill();
  g.stroke();
  // Wood tip.
  g.fillStyle = WOOD_DARK;
  g.beginPath();
  g.moveTo(0, 2);
  g.lineTo(-size * 0.06, -size * 0.12);
  g.lineTo(size * 0.06, -size * 0.12);
  g.closePath();
  g.fill();
  // The disc in perspective, the picture turning with it.
  g.save();
  g.translate(0, -h);
  g.scale(1, squash);
  g.rotate(spin);
  g.drawImage(t.disc, -r, -r, size, size);
  g.restore();
  // Stem.
  g.fillStyle = WOOD;
  g.beginPath();
  g.roundRect(-size * 0.05, -h - size * 0.22, size * 0.1, size * 0.22, size * 0.03);
  g.fill();
  g.stroke();
  g.restore();
}

// ------------------------------------------------------------------ kendama
export interface KendamaSprite {
  /** The ken: handle, cross-piece with the big cup (left) and small cup (right), spike on top. */
  ken: HTMLCanvasElement;
  /** The ball (tama) with the child's picture and its hole. */
  ball: HTMLCanvasElement;
  /** Points on the ken canvas (pixels): cup centres at the rim, spike tip, string tie, the grip. */
  points: { bigCup: P; smallCup: P; spike: P; tie: P; grip: P };
  /** Cup rim radii (pixels) and the ball's radius at the ken's scale. */
  bigCupR: number;
  smallCupR: number;
  ballR: number;
}
type P = { x: number; y: number };

/**
 * A traditional kendama drawn upright. The cups open sideways (big left, small right) as on a real
 * ken; the play stage turns the ken so the cup in play opens upwards.
 */
export function kendamaSprite(d: Design): KendamaSprite {
  const W = 220, H = 360;
  const [c, g] = canvas(W, H);
  const cx = W / 2;
  const crossY = 96;
  g.strokeStyle = INK;
  g.lineWidth = 5;
  // Handle with the base cup at the bottom.
  g.fillStyle = WOOD;
  g.beginPath();
  // Earlier designs that decorate the handle retain its wider shape.
  const handleW = d.body ? 48 : 34;
  g.roundRect(cx - handleW / 2, crossY, handleW, 214, 12);
  g.fill();
  g.stroke();
  g.beginPath();
  g.moveTo(cx - 40, H - 46);
  g.quadraticCurveTo(cx, H - 22, cx + 40, H - 46);
  g.lineTo(cx + 28, H - 8);
  g.lineTo(cx - 28, H - 8);
  g.closePath();
  g.fill();
  g.stroke();
  // Spike.
  g.fillStyle = WOOD;
  g.beginPath();
  g.moveTo(cx - 12, crossY - 12);
  g.lineTo(cx - 6, 14);
  g.quadraticCurveTo(cx, 4, cx + 6, 14);
  g.lineTo(cx + 12, crossY - 12);
  g.closePath();
  g.fill();
  g.stroke();
  // Cross-piece and the two cups (opening sideways).
  g.fillStyle = tone(WOOD, 0.95);
  g.beginPath();
  g.roundRect(cx - 62, crossY - 22, 124, 44, 16);
  g.fill();
  g.stroke();
  const cup = (x: number, r: number, dir: -1 | 1) => {
    g.fillStyle = WOOD;
    g.beginPath();
    g.moveTo(x - dir * 12, crossY - r * 0.7);
    g.lineTo(x + dir * 14, crossY - r);
    g.quadraticCurveTo(x + dir * 2, crossY, x + dir * 14, crossY + r);
    g.lineTo(x - dir * 12, crossY + r * 0.7);
    g.closePath();
    g.fill();
    g.stroke();
    g.fillStyle = WOOD_DARK;
    g.beginPath();
    g.ellipse(x + dir * 12, crossY, 7, r * 0.9, 0, 0, Math.PI * 2);
    g.fill();
  };
  const bigR = 40, smallR = 30;
  cup(cx - 70, bigR, -1);
  cup(cx + 66, smallR, 1);
  if (d.body) {
    // The child's handle design over the whole handle (below the cross-piece), clipped to it.
    const handle = { x: cx - handleW / 2, y: crossY + 24, w: handleW, h: 190 };
    g.save();
    g.beginPath();
    g.roundRect(handle.x + 2, handle.y, handle.w - 4, handle.h, 10);
    g.clip();
    g.fillStyle = "rgba(255,255,255,0.35)";
    g.fillRect(handle.x, handle.y, handle.w, handle.h);
    const rows = handleRows(d.body, { x: handle.x + 5, y: handle.y + 4, w: handle.w - 10, h: handle.h - 24 });
    const lined = withMinLine(d.body, rows[0], 4);
    for (const at of rows) paintArt(g, lined, at);
    g.restore();
  } else if (d.creation !== "body") {
    // The child's picture on the handle too, small (the ball carries the big one).
    sticker(g, cx - 15, crossY + 50, 30, 52, 8);
    drawArtInto(g, d.art, cx - 15, crossY + 50, 30, 52, { pad: 0.04 });
  }
  const ballR = 46;
  const [bc, bg] = canvas(ballR * 2 + 6, ballR * 2 + 6);
  const o = ballR + 3;
  const colour = d.color ?? TOY_COLOURS.kendama;
  bg.fillStyle = colour;
  bg.beginPath();
  bg.arc(o, o, ballR, 0, Math.PI * 2);
  bg.fill();
  if (d.creation === "body" || d.body) {
    // A designed kendama: the picture covers the whole ball (no white sticker).
    bg.save();
    bg.beginPath();
    bg.arc(o, o, ballR - 2, 0, Math.PI * 2);
    bg.clip();
    const at = d.creation === "body"
      ? fitRoundArt(d.art, o, o, ballR - 3)
      : fitArt(d.art, { x: o - ballR * 0.86, y: o - ballR * 0.78, w: ballR * 1.72, h: ballR * 1.7 });
    paintArt(bg, d.art, at);
    bg.restore();
  } else {
    bg.fillStyle = "#ffffff";
    bg.beginPath();
    bg.arc(o, o + 4, ballR * 0.7, 0, Math.PI * 2);
    bg.fill();
    bg.save();
    bg.beginPath();
    bg.arc(o, o + 4, ballR * 0.7, 0, Math.PI * 2);
    bg.clip();
    drawArtInto(bg, d.art, o - ballR * 0.62, o + 4 - ballR * 0.62, ballR * 1.24, ballR * 1.24, { pad: 0.02 });
    bg.restore();
  }
  // The hole the spike goes into (at the top), and a shine.
  bg.fillStyle = "#3e2723";
  bg.beginPath();
  bg.ellipse(o, o - ballR + 7, 8, 5, 0, 0, Math.PI * 2);
  bg.fill();
  bg.fillStyle = "rgba(255,255,255,0.55)";
  bg.beginPath();
  bg.ellipse(o - ballR * 0.45, o - ballR * 0.4, ballR * 0.16, ballR * 0.1, -0.6, 0, Math.PI * 2);
  bg.fill();
  bg.strokeStyle = INK;
  bg.lineWidth = 5;
  bg.beginPath();
  bg.arc(o, o, ballR, 0, Math.PI * 2);
  bg.stroke();
  return {
    ken: c,
    ball: bc,
    points: {
      bigCup: { x: cx - 84, y: crossY },
      smallCup: { x: cx + 80, y: crossY },
      spike: { x: cx, y: 8 },
      tie: { x: cx, y: crossY + 20 },
      grip: { x: cx, y: 250 }
    },
    bigCupR: bigR,
    smallCupR: smallR,
    ballR
  };
}

// ------------------------------------------------------------------ stuffed animal
/**
 * The child's own drawing as a plush: their picture, puffed out with a soft felt edge and a little
 * shadow. The play stage animates it as a whole (hop, walk, turn, sleep); its outline never changes.
 */
export function plushSprite(d: Design, size = 300): HTMLCanvasElement {
  const px = d.creation === "body" ? 300 : size;
  const pad = Math.round(px * 0.08);
  const inner = px - pad * 2;
  const [art] = canvas(inner, inner);
  const ag = art.getContext("2d")!;
  const frame = { x: 4, y: 4, w: inner - 8, h: inner - 8 };
  const shape = d.creation === "body" ? bodyShape(d.art, inner, inner, frame, "center", false) : null;
  if (shape && d.creation === "body") {
    ag.drawImage(tinted(shape.mask, d.color), 0, 0);
    paintArt(ag, d.art, shape.at);
  } else {
    drawArtInto(ag, d.art, 0, 0, inner, inner, { pad: 0.01 });
  }
  const [c, g] = canvas(px, px);
  const felt = d.color ?? "#fff3e6";
  // Felt edge: the silhouette spread out by drawing it round a small circle, tinted.
  const [sil, sg] = canvas(px, px);
  const rad = px * 0.022;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    sg.drawImage(art, pad + Math.cos(a) * rad, pad + Math.sin(a) * rad);
  }
  sg.globalCompositeOperation = "source-in";
  sg.fillStyle = felt;
  sg.fillRect(0, 0, px, px);
  g.save();
  g.shadowColor = "rgba(60,40,30,0.35)";
  g.shadowBlur = px * 0.03;
  g.shadowOffsetY = px * 0.012;
  g.drawImage(sil, 0, 0);
  g.restore();
  g.drawImage(art, pad, pad);
  if (size === px) return c;
  const [scaled, scaledContext] = canvas(size, size);
  scaledContext.drawImage(c, 0, 0, size, size);
  return scaled;
}

// ------------------------------------------------------------------ shelf pictures
/** The toy at rest, for the shop's shelves and the free-mode gallery (a texture on a plane). */
export function toyPicture(kind: ToyKind, d: Design, px = 256): HTMLCanvasElement {
  if (kind === "plush") return plushSprite(d, px);
  if (kind === "car") {
    // A car is long and low: its picture is too.
    const car = carSprite(d);
    const [c, g] = canvas(px, px * (car.body.height + 6) / car.body.width);
    drawCar(g, car, 0, c.height - 2, px, 0);
    return c;
  }
  const [c, g] = canvas(px, px);
  if (kind === "kite") {
    const k = kiteSprite(d);
    const size = px * 0.7;
    const at = { x: px * 0.5, y: px * 0.38 };
    const angle = -0.12;
    const tailX = (k.tail.x - 0.5) * size * k.canvas.width / k.canvas.height;
    const tailY = (k.tail.y - 0.5) * size;
    const start = d.creation === "body" ? {
      x: at.x + tailX * Math.cos(angle) - tailY * Math.sin(angle),
      y: at.y + tailX * Math.sin(angle) + tailY * Math.cos(angle)
    } : { x: at.x, y: at.y + size * 0.5 };
    const tail = [0, 1, 2, 3].map((i) => ({ x: start.x + Math.sin(i * 1.2) * px * 0.05, y: start.y + i * px * 0.06 }));
    drawKite(g, k, at, size, angle, tail, kiteBows());
  } else if (kind === "top") {
    drawTop(g, topSprite(d), px * 0.5, px * 0.92, px * 0.62, 0, 0, 0.55);
  } else {
    const k = kendamaSprite(d);
    const s = (px * 0.92) / k.ken.height;
    const x = (px - k.ken.width * s) / 2;
    g.drawImage(k.ken, x, px * 0.04, k.ken.width * s, k.ken.height * s);
    // The ball resting in the big cup... shown beside the ken on its string for a clear picture.
    const b = k.ball.width * s;
    g.strokeStyle = INK;
    g.lineWidth = 2;
    const tie = { x: x + k.points.tie.x * s, y: px * 0.04 + k.points.tie.y * s };
    const ball = { x: px * 0.8, y: px * 0.72 };
    g.beginPath();
    g.moveTo(tie.x, tie.y);
    g.quadraticCurveTo(px * 0.7, px * 0.62, ball.x, ball.y - b / 2);
    g.stroke();
    g.drawImage(k.ball, ball.x - b / 2, ball.y - b / 2, b, b);
  }
  return c;
}

/** A blank display card for a toy not made yet: the toy's outline, dotted (the erased shop). */
export function ghostPicture(kind: ToyKind, px = 256): HTMLCanvasElement {
  const blank: Art = { w: 10, h: 10, lw: 1, strokes: [{ c: "#ffffff", p: [5, 5] }] };
  const pic = toyPicture(kind, { art: blank, color: "#ffffff" }, px);
  const [c, g] = canvas(px, px);
  g.globalAlpha = 0.35;
  g.drawImage(pic, 0, 0);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "#9aa4ad";
  g.fillRect(0, 0, px, px);
  return c;
}
