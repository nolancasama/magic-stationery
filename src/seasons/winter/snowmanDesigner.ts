import { h } from "../../ui/dom.ts";
import { scarfCanvas } from "../autumn/clothes.ts";
import {
  SNOWMAN_ARMS, SNOWMAN_EYES, SNOWMAN_HATS, SNOWMAN_MOUTHS, SNOWMAN_NOSES,
  type ScarfLook, type SnowmanDesign
} from "./api.ts";

const COLOURS = [
  ["red", "Red", "あか", "#c0392b"], ["blue", "Blue", "あお", "#2e86c1"],
  ["green", "Green", "みどり", "#27ae60"], ["yellow", "Yellow", "きいろ", "#f1c40f"],
  ["purple", "Purple", "むらさき", "#8e44ad"], ["pink", "Pink", "ピンク", "#ed93b4"]
] as const;

const LABELS = {
  coal: ["Coal", "すみ"], buttons: ["Buttons", "ボタン"], sleepy: ["Sleepy", "ねむそう"],
  carrot: ["Carrot", "にんじん"], smile: ["Smile", "にっこり"], open: ["Open", "あーん"],
  pebbles: ["Pebbles", "こいし"], bucket: ["Bucket", "バケツ"], knit: ["Knit hat", "ニットぼう"],
  top: ["Top hat", "シルクハット"], sticks: ["Sticks", "えだ"], mittens: ["Mittens", "てぶくろ"],
  none: ["None", "なし"], autumn: ["My autumn scarf", "あきの マフラー"]
} as const;

const STYLES = `
.snowman-designer {
  padding: 16px; border: none; border-radius: 24px; width: min(1000px, 96vw);
  max-height: 96dvh; color: #213953; background: #f7fbff;
  font: 700 16px/1.2 system-ui, sans-serif;
}
.snowman-designer::backdrop { background: #14294299; }
.snowman-designer[open] {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.75fr);
  grid-template-rows: auto minmax(0, 1fr); gap: 12px 18px;
}
.snowman-designer header { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; }
.snowman-designer h2 { margin: 0 auto 0 0; font-size: 23px; }
.snowman-designer span { display: block; font-size: .78em; margin-top: 2px; }
.snowman-designer canvas {
  position: static; width: 100%; height: 100%; object-fit: contain; min-height: 0;
  border-radius: 18px; background: linear-gradient(#b6def5, #e4f5ff);
}
.snowman-designer .choices { overflow-y: auto; padding: 3px; display: grid; gap: 8px; }
.snowman-designer [role=group] { display: flex; gap: 6px; align-items: center; }
.snowman-designer .label { flex: 0 0 98px; }
.snowman-designer button {
  min-width: 56px; min-height: 56px; padding: 5px 8px; border: 2px solid #c3d8e8;
  border-radius: 13px; background: white; color: #213953; font: inherit; font-size: 15px;
  cursor: pointer; touch-action: manipulation;
}
.snowman-designer [role=group] button { flex: 1 1 0; }
.snowman-designer [role=group] .swatch { flex: 0 0 56px; padding: 0; border: 3px solid white; }
.snowman-designer button[aria-pressed=true] { outline: 3px solid #265887; outline-offset: -2px; }
.snowman-designer button[aria-pressed=true]:not(.swatch) { background: #d3eeff; }
.snowman-designer .swatch[aria-pressed=true]::after {
  content: "✓"; color: white; font-size: 23px; text-shadow: 0 1px 4px #192946;
}
.snowman-designer .done { background: #147563; color: white; border-color: #147563; }
@media (max-width: 820px) {
  .snowman-designer[open] { grid-template-columns: 1fr; grid-template-rows: auto min(28dvh, 210px) minmax(0, 1fr); }
  .snowman-designer [role=group] { flex-wrap: wrap; }
  .snowman-designer .label { flex-basis: 100%; }
  .snowman-designer h2 { font-size: 18px; }
}
`;

function preview(ctx: CanvasRenderingContext2D, design: SnowmanDesign, pattern: HTMLCanvasElement | null) {
  const { balls, eyes, nose, mouth, hat, hatColour, arms, scarf } = design;
  const head = balls[balls.length - 1];
  const scale = Math.min(134 / balls[0], 390 / (2 * balls.reduce((sum, r) => sum + r, 0) + head));
  const ink = "#28354b";
  ctx.clearRect(0, 0, 480, 540);
  ctx.save();
  ctx.translate(240, 490);
  ctx.scale(scale, scale);
  ctx.lineCap = "round";
  function oval(x: number, y: number, w: number, height: number, colour: string | CanvasGradient) {
    ctx.beginPath();
    ctx.ellipse(x, y, w, height, 0, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  }
  function line(x: number, y: number, endX: number, endY: number, width: number, colour: string) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.lineWidth = width;
    ctx.strokeStyle = colour;
    ctx.stroke();
  }
  oval(0, 0, balls[0] * 1.28, balls[0] * .15, "#a4cbe2");
  for (const [index, r] of balls.entries()) {
    ctx.translate(0, -r * .94);
    if (index === 1 && arms !== "none") {
      for (const side of [-1, 1]) {
        const x = side * r * 1.48;
        line(0, 0, x, -r * .52, r * .09, "#81512f");
        if (arms === "sticks") line(x * .84, -r * .43, x * .88, -r * .74, r * .065, "#81512f");
        else {
          oval(x, -r * .62, r * .19, r * .25, "#d45353");
          oval(x - side * r * .17, -r * .57, r * .1, r * .12, "#d45353");
        }
      }
    }
    const snow = ctx.createRadialGradient(-r * .3, -r * .4, r * .3, 0, 0, r);
    snow.addColorStop(0, "#fff");
    snow.addColorStop(.76, "#eef8ff");
    snow.addColorStop(1, "#bed9eb");
    oval(0, 0, r, r * .96, snow);
    if (index < balls.length - 1) ctx.translate(0, -r * .94);
  }
  ctx.scale(head, head);
  if (scarf !== "none") {
    const colour = scarf === "autumn" ? "#c0392b" : scarf;
    oval(0, .82, .74, .17, colour);
    ctx.fillStyle = colour;
    ctx.fillRect(.27, .82, .34, .78);
    if (scarf === "autumn" && pattern) {
      ctx.save();
      ctx.beginPath();
      ctx.ellipse(0, .82, .74, .17, 0, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(pattern, -.74, .65, 1.48, .34);
      ctx.restore();
      ctx.drawImage(pattern, 0, 0, 256, 96, .27, .82, .34, .78);
    }
  }
  for (const x of [-.34, .34]) {
    if (eyes === "sleepy") {
      ctx.beginPath();
      ctx.arc(x, -.13, .12, 0, Math.PI);
      ctx.lineWidth = .055;
      ctx.strokeStyle = ink;
      ctx.stroke();
    } else if (eyes !== "none") {
      oval(x, -.13, .105, .105, ink);
      if (eyes === "buttons") {
        for (const offset of [-.035, .035]) oval(x + offset, -.13, .016, .016, "#fff");
      }
    }
  }
  if (nose === "coal") oval(0, .1, .11, .11, ink);
  if (nose === "carrot") {
    ctx.fillStyle = "#ec8023";
    ctx.beginPath();
    ctx.moveTo(-.08, 0);
    ctx.lineTo(.48, .16);
    ctx.lineTo(-.08, .23);
    ctx.fill();
  }
  if (mouth === "open") oval(0, .43, .18, .15, ink);
  if (mouth === "pebbles") {
    for (const x of [-.32, -.16, 0, .16, .32]) oval(x, .47 - x * x, .055, .055, ink);
  }
  if (mouth === "smile") {
    ctx.beginPath();
    ctx.arc(0, .13, .34, .35, Math.PI - .35);
    ctx.strokeStyle = ink;
    ctx.lineWidth = .055;
    ctx.stroke();
  }
  ctx.fillStyle = hatColour;
  if (hat === "knit") {
    oval(0, -.78, .73, .52, hatColour);
    oval(0, -1.31, .18, .18, hatColour);
    ctx.fillRect(-.78, -.8, 1.56, .24);
  } else if (hat !== "none") {
    ctx.fillRect(-.55, -1.43, 1.1, .68);
    oval(0, -1.43, .55, .1, hatColour);
    if (hat === "top") {
      ctx.fillStyle = ink;
      ctx.fillRect(-.55, -.97, 1.1, .16);
      oval(0, -.75, .88, .1, hatColour);
    } else {
      oval(0, -.75, .64, .09, hatColour);
      line(.54, -1.3, .66, -.91, .035, ink);
    }
  }
  ctx.restore();
}

function label(en: string, ja: string) {
  return h("div", {}, en, h("span", { lang: "ja" }, ja));
}

export function decorateSnowman(ui: HTMLElement, draft: SnowmanDesign, scarf: ScarfLook | null): Promise<SnowmanDesign | null> {
  const design = { ...draft, balls: [...draft.balls] };
  if (!scarf && design.scarf === "autumn") design.scarf = "none";
  const pattern = scarf ? scarfCanvas(scarf) : null;
  const canvas = h("canvas", { width: 480, height: 540, "aria-label": "Snowman · ゆきだるま" });
  const ctx = canvas.getContext("2d")!;
  const controls = h("div", { class: "choices" });
  const dialog = h("dialog", { class: "snowman-designer", "data-test": "snowman-designer", "aria-labelledby": "snowman-title" });
  function row<K extends "eyes" | "nose" | "mouth" | "hat" | "hatColour" | "arms" | "scarf">(
    key: K, en: string, ja: string, values: readonly SnowmanDesign[K][]
  ) {
    const group = h("div", { role: "group", "aria-label": en + " · " + ja }, h("div", { class: "label" }, label(en, ja)));
    const buttons: HTMLButtonElement[] = values.map((value) => {
      const colour = COLOURS.find((item) => item[3] === value);
      const id = colour?.[0] ?? String(value);
      const [name, kana] = colour ? [colour[1], colour[2]] : LABELS[id as keyof typeof LABELS];
      const button = h("button", {
        type: "button", "data-test": "snowman-part-" + (key === "hatColour" ? "hat-colour" : key) + "-" + id,
        "aria-pressed": String(design[key] === value),
        class: colour ? "swatch" : undefined,
        style: colour ? { backgroundColor: colour[3] } : undefined,
        "aria-label": name + " · " + kana,
        onclick: () => {
          design[key] = value;
          buttons.forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
          preview(ctx, design, pattern);
        }
      }, colour ? null : label(name, kana));
      return button;
    });
    group.append(...buttons);
    controls.append(group);
  }
  row("eyes", "Eyes", "め", SNOWMAN_EYES);
  row("nose", "Nose", "はな", SNOWMAN_NOSES);
  row("mouth", "Mouth", "くち", SNOWMAN_MOUTHS);
  row("hat", "Hat", "ぼうし", SNOWMAN_HATS);
  row("hatColour", "Hat colour", "ぼうしの いろ", COLOURS.map((item) => item[3]));
  row("arms", "Arms", "うで", SNOWMAN_ARMS);
  row("scarf", "Scarf", "マフラー", [
    ...COLOURS.slice(0, 5).map((item) => item[3]), ...(scarf ? ["autumn" as const] : []), "none"
  ]);

  return new Promise((resolve) => {
    let result: SnowmanDesign | null = null;
    function finish(value: SnowmanDesign | null) {
      result = value;
      dialog.close();
    }
    dialog.append(h("style", {}, STYLES), h("header", {},
      h("h2", { id: "snowman-title" }, label("Decorate your snowman!", "ゆきだるまを かざろう！")),
      h("button", { type: "button", "data-test": "snowman-designer-cancel", onclick: () => finish(null) }, label("Cancel", "やめる")),
      h("button", { type: "button", class: "done", "data-test": "snowman-designer-done", onclick: () => finish(design) }, label("Done", "できた！"))
    ), canvas, controls);
    dialog.addEventListener("keydown", (event) => event.stopPropagation());
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(result);
    });
    preview(ctx, design, pattern);
    ui.append(dialog);
    dialog.showModal();
  });
}
