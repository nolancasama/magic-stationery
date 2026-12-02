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
import type { Art } from "../draw/art.ts";
import { drawArtInto } from "../draw/artTexture.ts";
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
  return { body: c, wheel: wc, wheels, wheelR };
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
  g.roundRect(cx - 17, crossY, 34, 214, 12);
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
  // The child's picture on the handle too, small (the ball carries the big one).
  sticker(g, cx - 15, crossY + 50, 30, 52, 8);
  drawArtInto(g, d.art, cx - 15, crossY + 50, 30, 52, { pad: 0.04 });
  const ballR = 46;
  const [bc, bg] = canvas(ballR * 2 + 6, ballR * 2 + 6);
  const o = ballR + 3;
  const colour = d.color ?? TOY_COLOURS.kendama;
  bg.fillStyle = colour;
  bg.beginPath();
  bg.arc(o, o, ballR, 0, Math.PI * 2);
  bg.fill();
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
export function plushSprite(d: Design, px = 300): HTMLCanvasElement {
  const pad = Math.round(px * 0.08);
  const inner = px - pad * 2;
  const [art] = canvas(inner, inner);
  const ag = art.getContext("2d")!;
  drawArtInto(ag, d.art, 0, 0, inner, inner, { pad: 0.01 });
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
  return c;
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
    const tail = [0, 1, 2, 3].map((i) => ({ x: at.x + Math.sin(i * 1.2) * px * 0.05, y: at.y + size * 0.5 + i * px * 0.06 }));
    drawKite(g, k, at, size, -0.12, tail, kiteBows());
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
