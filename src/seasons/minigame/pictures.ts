import { renderArt } from "../../draw/art.ts";
import type { Look } from "../../world/characters.ts";
import type { EatingItem } from "./api.ts";
import { ITEM_SIZE } from "./round.ts";

export const FALLBACK_FOOD: readonly EatingItem[] = ["strawberry", "apple", "rice ball", "sandwich"]
  .map((label) => ({ art: null, label, edible: true, kind: label }));
export const FALLBACK_THINGS: readonly EatingItem[] = ["ball", "pencil", "toy car", "kendama"]
  .map((label) => ({ art: null, label, edible: false, kind: label }));

type Pen = CanvasRenderingContext2D;

function canvas(w: number, h: number) {
  const image = document.createElement("canvas");
  image.width = w;
  image.height = h;
  return image;
}

function oval(g: Pen, x: number, y: number, w: number, h: number, fill: string, angle = 0) {
  g.fillStyle = fill;
  g.beginPath();
  g.ellipse(x, y, w, h, angle, 0, 2 * Math.PI);
  g.fill();
}

function shape(g: Pen, path: string, fill: string) {
  g.fillStyle = fill;
  g.fill(new Path2D(path));
}

export function itemPicture(item: EatingItem): HTMLCanvasElement {
  const image = canvas(ITEM_SIZE, ITEM_SIZE);
  const g = image.getContext("2d")!;
  if (item.art) {
    const drawing = renderArt(item.art, ITEM_SIZE).canvas;
    const scale = ITEM_SIZE / Math.max(drawing.width, drawing.height);
    const w = drawing.width * scale;
    const h = drawing.height * scale;
    g.drawImage(drawing, (ITEM_SIZE - w) / 2, (ITEM_SIZE - h) / 2, w, h);
    return image;
  }
  const kind = item.kind.toLowerCase().replaceAll("-", " ");
  switch (kind) {
    case "strawberry":
      shape(g, "M36 19 C65 7 70 30 57 49 Q44 69 36 69 Q28 69 15 49 C2 30 7 7 36 19Z", "#e84161");
      shape(g, "M36 24 L18 13 L32 14 L36 4 L41 15 L56 12Z", "#3c9651");
      for (const [x, y] of [[22, 32], [36, 36], [50, 32], [28, 48], [44, 48], [36, 58]]) {
        oval(g, x, y, 2, 3, "#fff1a6", 0.2);
      }
      break;
    case "apple":
      shape(g, "M36 24 C56 10 71 25 63 47 C59 62 48 71 36 63 C24 71 13 62 9 47 C1 25 16 10 36 24Z", "#dc4b41");
      shape(g, "M35 25 L36 8 L40 8 L39 24Z", "#74452e");
      oval(g, 48, 10, 12, 5, "#42955c", -0.4);
      oval(g, 20, 34, 5, 9, "#ffaca0", 0.4);
      break;
    case "rice ball":
    case "onigiri":
      shape(g, "M28 12 Q36 3 44 12 L65 48 Q74 65 57 66 H15 Q0 65 7 48Z", "#c5aa88");
      shape(g, "M29 15 Q36 7 43 15 L64 51 Q70 62 57 62 H15 Q2 62 8 51Z", "#fffdf2");
      shape(g, "M25 43 H47 V65 H25Z", "#3a5148");
      break;
    case "sandwich":
      shape(g, "M8 56 L27 12 Q31 5 39 11 L65 44 Q70 51 65 62 L15 67 Q7 65 8 56Z", "#c88b4f");
      shape(g, "M10 56 L37 27 L66 45 L63 56 L52 53 L42 60 L30 57 L19 64Z", "#5ca150");
      shape(g, "M10 53 L27 13 Q31 8 39 14 L64 43 Q69 47 61 48 L15 56 Q7 57 10 53Z", "#ffedbe");
      break;
    case "pencil":
      shape(g, "M8 63 L14 44 L51 7 Q55 3 61 8 L65 12 Q68 17 64 22 L27 59Z", "#edab35");
      shape(g, "M8 63 L14 44 L27 59Z", "#f0cc9e");
      shape(g, "M8 63 L11 54 L17 60Z", "#493846");
      shape(g, "M49 9 L51 7 Q55 3 61 8 L65 12 Q68 17 64 22 L62 24Z", "#ed819f");
      break;
    case "car":
    case "toy car":
      shape(g, "M4 47 Q4 38 16 36 L27 20 Q29 17 36 17 H48 Q53 17 58 34 Q68 37 68 43 V53 H4Z", "#3e8eb0");
      shape(g, "M22 34 L30 23 H39 V34Z M43 23 H49 Q52 24 54 34 H43Z", "#e6fbff");
      oval(g, 17, 53, 10, 10, "#3f3653");
      oval(g, 55, 53, 10, 10, "#3f3653");
      oval(g, 17, 53, 4, 4, "#e0ccd0");
      oval(g, 55, 53, 4, 4, "#e0ccd0");
      break;
    case "kendama":
      shape(g, "M23 57 Q50 64 54 29 H56 Q54 67 26 60Z", "#795447");
      shape(g, "M24 23 H29 L31 32 H44 L41 43 H32 L34 61 Q34 66 27 66 Q20 66 20 61 L22 43 H12 L9 32 H22Z", "#cc884a");
      oval(g, 54, 20, 14, 14, "#c94d79");
      oval(g, 50, 14, 5, 3, "#f6acbd", -0.3);
      break;
    case "ball":
      oval(g, 36, 36, 31, 31, "#796ac2");
      shape(g, "M9 47 Q33 49 58 13 Q66 19 67 30 Q44 56 15 57Z", "#f6c95e");
      oval(g, 22, 21, 8, 4, "#c7b7f6", -0.5);
      break;
    default:
      return itemPicture(item.edible ? FALLBACK_FOOD[3] : FALLBACK_THINGS[0]);
  }
  return image;
}

function cssColor(color: Look["skin"]): string {
  if (typeof color === "number") return "#" + color.toString(16).padStart(6, "0");
  return typeof color === "string" ? color : "#" + color.getHexString();
}

export function headPicture(look: Look) {
  const image = canvas(184, 188);
  const g = image.getContext("2d")!;
  const hair = cssColor(look.hair);
  const skin = cssColor(look.skin);
  g.translate(28, 94); // The mouth is the origin used by the collision model.
  if (look.hairStyle === "bob") oval(g, 80, -12, 72, 67, hair);
  if (look.hairStyle === "pigtails") {
    oval(g, 126, -21, 27, 20, hair, -0.5);
    oval(g, 130, 22, 22, 36, hair, -0.25);
    oval(g, 124, 1, 12, 8, "#f5a147");
  }
  if (look.hairStyle === "bun") oval(g, 110, -67, 26, 24, hair);
  oval(g, 71, -7, 70, 69, skin);
  oval(g, 13, -18, 24, 14, skin, -0.28);
  shape(g, "M6 -38 Q14 -80 72 -80 Q137 -85 139 -21 Q137 1 124 11 L104 -27 Q87 -25 76 -49 Q58 -34 39 -46 Q26 -32 6 -38Z", hair);
  if (look.hairStyle === "spiky") {
    shape(g, "M13 -53 L23 -82 L42 -69 L56 -92 L73 -75 L93 -93 L105 -71 L125 -84 L136 -47Z", hair);
  }
  oval(g, 105, 4, 16, 19, skin, 0.2);
  oval(g, 108, 5, 7, 10, "#a64f57", 0.2);
  oval(g, 106, 9, 6, 9, skin, 0.24);
  oval(g, 36, -25, 7, 11, "#392232", -0.12);
  oval(g, 34, -28, 2.5, 3.5, "#fff8ea");
  oval(g, 51, 4, 15, 8, "#e4777e", -0.17);
  return image;
}

/** How the head reacts to a toy (2026-12-13 fs8): short, and matched to the object where we know it. */
export type HeadMood = "chatter" | "surprised" | "beep" | "spit" | "dizzy";

export function mistakeMood(item: EatingItem): HeadMood {
  const name = `${item.kind} ${item.label}`.toLowerCase();
  if (/bike|bicycle|unicycle|scooter/.test(name)) return "chatter";
  if (/kendama|top|yo-?yo|robot/.test(name)) return "surprised";
  if (/car|bus|train|truck/.test(name)) return "beep";
  if (/pencil|eraser|crayon|pen\b|ruler|scissors/.test(name)) return "spit";
  return "dizzy";
}

export function drawHead(g: Pen, head: HTMLCanvasElement, x: number, y: number, time: number, reaction: number,
  style: { combo?: number; mood?: HeadMood } = {}) {
  const mood = reaction < 0 ? style.mood ?? "dizzy" : null;
  const combo = Math.min(10, style.combo ?? 0);
  const shake = mood === "dizzy" || mood === "beep" ? Math.sin(time * 95) * Math.min(6, -reaction * 16) : 0;
  // Teeth chatter: the whole head shivers up and down.
  const shiver = mood === "chatter" ? Math.sin(time * 140) * 3.5 : 0;
  x += shake;
  y += shiver;
  g.drawImage(head, x - 28, y - 94);
  // Bigger, quicker chomps as the combo grows.
  const chew = 40 + combo * 6;
  const open = mood === "chatter" ? 6 + Math.abs(Math.sin(time * 90)) * 5
    : mood === "surprised" ? 21
    : mood === "spit" ? 5
    : mood ? 8 + Math.sin(time * 75) * 4
    : reaction > 0 ? 5 + (1 + Math.cos(reaction * chew)) * (6 + combo * 0.7) : 20 + Math.sin(time * 7) * 2;
  const wide = mood === "surprised" ? 15 : mood === "spit" ? 11 : 24;
  oval(g, x + 7, y, wide, open, "#55253c", -0.13);
  if (open > 10 && mood !== "surprised") oval(g, x + 10, y + open * 0.51, 12, open * 0.36, "#de6780", -0.15);
  oval(g, x + 8, y - open * 0.55, Math.min(14, wide * 0.6), Math.min(5, open * 0.45), "#fff9e6", -0.12);
  if (mood === "chatter") oval(g, x + 8, y + open * 0.55, 13, Math.min(4, open * 0.4), "#fff9e6", -0.12);
  if (mood === "spit") {
    // Puffed cheek.
    oval(g, x + 34, y - 4, 17, 15, "#ffb3a8");
  }
  if (mood === "surprised") {
    oval(g, x + 36, y - 27, 11, 14, "#fffdf6");
    oval(g, x + 34, y - 27, 4.5, 6, "#392232");
    g.fillStyle = "#d2473d";
    g.font = "900 44px sans-serif";
    g.fillText("!", x + 70, y - 70);
  }
  if (mood === "beep") {
    g.fillStyle = "#2f7fb3";
    g.font = "900 26px sans-serif";
    g.fillText("BEEP!", x - 6, y - 78 + Math.sin(time * 30) * 3);
  }
  if (mood === "dizzy") {
    g.fillStyle = "#bc6f12";
    g.font = "bold 31px sans-serif";
    g.fillText("✦", x + 15 + Math.sin(time * 12) * 12, y - 65);
    g.fillText("✦", x + 129, y - 46 + Math.cos(time * 14) * 13);
  }
}
