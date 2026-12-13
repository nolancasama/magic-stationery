import { audio } from "../../audio/audio.ts";
import type { ArtStroke } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import { shopMenu, type Line } from "../../game/toys/shopMenu.ts";
import { audioKey, audioReplayGuard, guardAudioButton } from "../../speech/audioGuard.ts";
import { tts } from "../../speech/tts.ts";
import { h } from "../../ui/dom.ts";
import { YUKATA_TEMPLATE, type YukataDesign } from "./api.ts";
import { clipStroke, isPaintPoint, PAINT_REGIONS, stampStrokes, YukataDraft, type YukataMotif } from "./yukataArt.ts";

export interface YukataDesignerOptions {
  /** A previous design to start from (revision). */
  initial?: YukataDesign | null;
}

const PROMPT = "Make a yukata!";
const { w, h: height, body, sleeves, obi, collarDepth } = YUKATA_TEMPLATE;
const PALETTE = [
  ["indigo", "Indigo", "あいいろ", "#3f5fa8"], ["navy", "Navy", "こんいろ", "#243153"],
  ["white", "White", "しろ", "#fffdf5"], ["pink", "Pink", "ピンク", "#ed93b4"],
  ["red", "Red", "あか", "#c93e52"], ["yellow", "Yellow", "きいろ", "#f8d265"],
  ["green", "Green", "みどり", "#369877"], ["purple", "Purple", "むらさき", "#8758a9"],
  ["gold", "Gold", "きんいろ", "#e0a33a"], ["sky", "Sky blue", "そらいろ", "#68bee5"]
] as const;
const MOTIFS: readonly [YukataMotif, string, Line][] = [
  ["dots", "⠕", ["Dots", "みずたま"]], ["star", "☆", ["Star", "ほし"]],
  ["flower", "❀", ["Sakura", "さくら"]], ["wave", "◠", ["Wave", "なみ"]],
  ["stripe", "╱", ["Stripes", "しま"]], ["heart", "♡", ["Heart", "ハート"]]
];
const STAMP_SPACING = 34;

const STYLES = `
.yukata-dialog {
  position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none;
  margin: 0; padding: 12px; border: 0; background: transparent; color: var(--ink, #32254a);
}
.yukata-dialog[open] { display: grid; place-items: center; }
.yukata-dialog::backdrop { background: rgba(28, 20, 52, .64); }
.yukata-dialog .yukata-panel {
  display: grid; grid-template-columns: minmax(0, 1fr) minmax(420px, .9fr); grid-template-rows: auto minmax(0, 1fr);
  gap: 14px 18px; width: min(100%, 1040px); height: min(100%, 704px); padding: 16px 20px;
  background: #fff6e4; border-radius: 28px; box-shadow: 0 18px 50px #1c143473; overflow: auto;
}
.yukata-dialog .draw-head { flex-wrap: wrap; }
.yukata-dialog .yukata-preview { display: grid; place-items: center; container-type: size; min-height: 0; }
.yukata-dialog .yukata-preview canvas {
  position: static; display: block; width: min(100cqw, 80cqh); height: auto; aspect-ratio: 4 / 5;
  touch-action: none; cursor: crosshair;
}
.yukata-dialog .yukata-tools { display: flex; flex-direction: column; gap: 12px; align-self: center; }
.yukata-dialog .yukata-label { display: flex; align-items: baseline; gap: 8px; margin-bottom: 4px; font-weight: 800; }
.yukata-dialog .ja { color: var(--ink-soft, #625477); font-size: .76em; }
.yukata-dialog .yukata-row { display: flex; flex-wrap: wrap; gap: 5px; }
.yukata-dialog .tool {
  min-width: 44px; min-height: 44px; height: auto; border-radius: 12px; padding: 4px 10px;
  justify-content: center; font-size: 15px; line-height: 1.15;
}
.yukata-dialog .tool[aria-pressed=true] { outline: 3px solid #6840ad; outline-offset: -3px; }
.yukata-dialog .yukata-swatch { padding: 0; width: 44px; border: 3px solid white; }
.yukata-dialog .yukata-swatch[aria-pressed=true] { outline-offset: -1px; }
.yukata-dialog .yukata-swatch[aria-pressed=true]::after { content: "✓"; font-size: 18px; color: #fff; text-shadow: 0 1px 3px #20152e, 0 0 3px #20152e; }
.yukata-dialog .yukata-motif { flex: 1; padding-inline: 4px; flex-direction: column; gap: 1px; font-size: 12px; }
.yukata-dialog .yukata-motif .ja { font-size: 10px; }
.yukata-dialog .yukata-symbol { font-size: 22px; line-height: 1; }
.yukata-dialog .yukata-actions { margin-top: 6px; }
.yukata-dialog .yukata-actions .tool { flex: 1; }
.yukata-dialog .tool.finish { margin: 0; }
.yukata-dialog .tool.finish .ja { color: #fff; }
.yukata-dialog .tool:disabled { opacity: .48; }
@media (max-width: 760px), (max-height: 635px) {
  .yukata-dialog .yukata-panel { grid-template-columns: 1fr; grid-template-rows: auto auto auto; }
  .yukata-dialog .yukata-preview { height: min(52vh, 430px); }
}
`;

function paint(ctx: CanvasRenderingContext2D, draft: YukataDraft, active: ArtStroke[]) {
  ctx.clearRect(0, 0, w, height);
  const path = new Path2D();
  const left = sleeves[0], right = sleeves[1];
  for (const [x, y] of [
    [body.x, body.y], [body.x + body.w, body.y], [right.x, right.y], [right.x + right.w, right.y],
    [right.x + right.w, right.y + right.h], [right.x, right.y + right.h],
    [body.x + body.w, body.y + body.h], [body.x, body.y + body.h], [body.x, left.y + left.h],
    [left.x, left.y + left.h], [left.x, left.y], [body.x, left.y]
  ]) path.lineTo(x, y);
  path.closePath();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.fillStyle = draft.base;
  ctx.fill(path);
  ctx.save();
  ctx.beginPath();
  for (const r of PAINT_REGIONS) ctx.rect(r.x, r.y, r.w, r.h);
  ctx.clip();
  for (const strokes of [draft.strokes(), active]) {
    for (const { c, p, w: width = draft.lw } of strokes) {
      ctx.beginPath();
      if (p.length === 2) {
        ctx.fillStyle = c;
        ctx.arc(p[0], p[1], width / 2, 0, 2 * Math.PI);
        ctx.fill();
      } else {
        ctx.lineWidth = width;
        ctx.strokeStyle = c;
        ctx.moveTo(p[0], p[1]);
        for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
        ctx.stroke();
      }
    }
  }
  ctx.restore();

  ctx.strokeStyle = "#29203b70";
  ctx.lineWidth = 2;
  ctx.stroke(path);
  ctx.beginPath();
  for (const [x, y, endX, endY] of [
    [left.x + 12, 93, left.x + 12, 254], [right.x + right.w - 12, 93, right.x + right.w - 12, 254],
    [body.x + 20, obi.y + obi.h + 15, body.x + 13, body.y + body.h - 15],
    [body.x + body.w - 23, obi.y + obi.h + 15, body.x + body.w - 36, body.y + body.h - 15]
  ]) {
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
  }
  ctx.strokeStyle = "#29203b35";
  ctx.stroke();

  const collar = new Path2D();
  collar.moveTo(body.x + 4, body.y + 3);
  collar.lineTo(w / 2, collarDepth);
  collar.lineTo(body.x + body.w - 4, body.y + 3);
  collar.moveTo(w / 2, collarDepth);
  collar.lineTo(body.x + 35, obi.y);
  ctx.strokeStyle = "#29203b88";
  ctx.lineWidth = 10;
  ctx.stroke(collar);
  ctx.strokeStyle = "#ffffff58";
  ctx.lineWidth = 6;
  ctx.stroke(collar);
  ctx.fillStyle = draft.obi;
  ctx.fillRect(obi.x, obi.y, obi.w, obi.h);
  ctx.strokeStyle = "#29203b70";
  ctx.lineWidth = 2;
  ctx.strokeRect(obi.x, obi.y, obi.w, obi.h);
  ctx.strokeStyle = "#ffffff50";
  ctx.strokeRect(obi.x + 5, obi.y + 7, obi.w - 10, obi.h - 14);
}

/** Opens the designer; resolves with the child's design, or null when they close it. */
export async function designYukata(g: Game, options: YukataDesignerOptions = {}): Promise<YukataDesign | null> {
  const draft = new YukataDraft(options.initial);
  let pen: string = PALETTE[2][3];
  let width = 9;
  let motif: YukataMotif | null = null;
  let pointer: { id: number; x: number; y: number; distance: number; brush?: ArtStroke } | undefined;
  let frame = 0;
  let confirming = false;
  let editedArt = false;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const canvas = h("canvas", {
    width: Math.round(w * ratio), height: Math.round(height * ratio), "data-test": "yukata-canvas",
    "aria-label": "Yukata drawing canvas · ゆかたの おえかき"
  });
  const ctx = canvas.getContext("2d")!;
  ctx.scale(canvas.width / w, canvas.height / height);
  const dialog = h("dialog", { class: "yukata-dialog", "data-test": "yukata-designer", "aria-label": PROMPT });
  const controls = h("div", { class: "yukata-tools" });
  const listen = h("button", {
    class: "tool", type: "button", "data-test": "yukata-listen", "aria-label": "Listen · きく",
    onclick: () => { void guardAudioButton(listen, audioKey(PROMPT), () => tts.speak(PROMPT)); }
  }, "🔊");
  dialog.append(h("style", {}, STYLES), h("div", { class: "yukata-panel" },
    h("div", { class: "draw-head" }, h("div", {},
      h("div", { class: "title" }, "Make a ", h("span", { class: "word" }, "yukata"), "!"),
      h("div", { class: "ja" }, "ゆかたを つくろう！")), listen),
    h("div", { class: "paper-wrap yukata-preview" }, canvas), controls));

  function button(id: string, [en, ja]: Line, action: () => void, className = "tool") {
    return h("button", { type: "button", class: className, "data-test": `yukata-${id}`,
      onclick: () => { audio.click(); action(); }
    }, h("span", {}, en, h("span", { class: "ja" }, ja)));
  }
  function section([en, ja]: Line, buttons: HTMLButtonElement[]) {
    controls.append(h("div", { role: "group", "aria-label": `${en} · ${ja}` },
      h("div", { class: "yukata-label" }, en, h("span", { class: "ja" }, ja)),
      h("div", { class: "yukata-row" }, ...buttons)));
  }
  const selections: (() => void)[] = [];
  function updateSelections() { for (const select of selections) select(); }
  function colours(kind: string, label: Line, indices: readonly number[], get: () => string, set: (c: string) => void) {
    section(label, indices.map((index) => {
      const [name, en, ja, c] = PALETTE[index];
      const swatch = h("button", {
        type: "button", class: "tool yukata-swatch", title: `${en} · ${ja}`, "aria-label": `${en} · ${ja}`,
        "data-test": `yukata-${kind}-${name}`, style: { backgroundColor: c },
        onclick: () => { audio.click(); set(c); updateSelections(); }
      });
      selections.push(() => swatch.setAttribute("aria-pressed", String(c === get())));
      return swatch;
    }));
  }
  colours("cloth", ["Cloth colour", "きじの いろ"], [0, 1, 2, 3, 4, 5, 6, 7], () => draft.base, (c) => { draft.base = c; redraw(); });
  colours("obi", ["Obi colour", "おびの いろ"], [8, 4, 3, 6, 7, 1], () => draft.obi, (c) => { draft.obi = c; redraw(); });
  section(["Stamps", "スタンプ"], MOTIFS.map(([id, icon, label]) => {
    const tool = button(`stamp-${id}`, label, () => { motif = id; updateSelections(); }, "tool yukata-motif");
    tool.prepend(h("span", { class: "yukata-symbol", "aria-hidden": "true" }, icon));
    selections.push(() => tool.setAttribute("aria-pressed", String(motif === id)));
    return tool;
  }));
  section(["Brush", "ふで"], ([[5, "Thin", "ほそい"], [9, "Medium", "ふつう"], [17, "Thick", "ふとい"]] as const).map(([size, en, ja]) => {
    const tool = button(`brush-${size}`, [en, ja], () => { motif = null; width = size; updateSelections(); });
    selections.push(() => tool.setAttribute("aria-pressed", String(!motif && width === size)));
    return tool;
  }));
  colours("pen", ["Pen colour", "ペンの いろ"], [2, 1, 0, 3, 4, 5, 6, 7, 8, 9], () => pen, (c) => { pen = c; });

  return new Promise((resolve) => {
    function finish(result: YukataDesign | null) {
      cancelAnimationFrame(frame);
      audioReplayGuard.clearPanel(dialog);
      dialog.close();
      dialog.remove();
      resolve(result);
    }
    const undoButton = button("undo", ["Undo", "もどす"], undo);
    const clearButton = button("clear", ["Clear", "けす"], () => {
      void confirm(["Clear the decorations?", "かざりを ぜんぶ けす？"], ["Clear", "けす"], () => {
        draft.clear();
        editedArt = true;
        update();
        redraw();
      });
    });
    controls.append(h("div", { class: "yukata-row yukata-actions" }, undoButton, clearButton,
      button("cancel", ["Cancel", "やめる"], cancel),
      button("done", ["Done", "できた！"], () => finish(draft.design()), "tool finish")));

    function update() {
      undoButton.disabled = clearButton.disabled = draft.groupCount === 0;
      dialog.dataset.paintGroups = String(draft.groupCount);
    }

    function undo() {
      if (!draft.groupCount) return;
      draft.undo();
      editedArt = true;
      update();
      redraw();
    }
    async function confirm(prompt: Line, label: Line, accept: () => void) {
      if (confirming) return;
      confirming = true;
      try {
        if (await shopMenu(g.ui, prompt, [{ value: true, test: "yukata-confirm", label }],
          { cancel: ["Keep designing", "つづける"] })) accept();
      } finally {
        confirming = false;
      }
    }
    function cancel() {
      if (editedArt || draft.base !== (options.initial?.base ?? PALETTE[0][3]) ||
          draft.obi !== (options.initial?.obi ?? PALETTE[8][3])) {
        void confirm(["Stop designing?", "ゆかたづくりを やめる？"], ["Stop", "やめる"], () => finish(null));
      } else finish(null);
    }
    function add(strokes: ArtStroke[]) {
      if (!strokes.length) return;
      draft.add(strokes);
      editedArt = true;
      update();
      redraw();
    }
    function stamp(id: YukataMotif, x: number, y: number) {
      add(stampStrokes(id, x, y, pen, (Math.random() - 0.5) * 0.44));
    }
    function position(e: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      return { x: (e.clientX - rect.left) * w / rect.width, y: (e.clientY - rect.top) * height / rect.height };
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (pointer || e.button !== 0) return;
      const { x, y } = position(e);
      if (!isPaintPoint(x, y)) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      pointer = { id: e.pointerId, x, y, distance: 0 };
      if (motif) stamp(motif, x, y);
      else {
        pointer.brush = { c: pen, p: [x, y], w: width };
        redraw();
      }
    });
    function move(e: PointerEvent) {
      if (!pointer || pointer.id !== e.pointerId) return;
      const { x, y } = position(e);
      const dx = x - pointer.x, dy = y - pointer.y;
      const length = Math.hypot(dx, dy);
      if (!length) return;
      if (pointer.brush) {
        pointer.brush.p.push(x, y);
        redraw();
      } else if (motif) {
        for (let step = STAMP_SPACING - pointer.distance; step <= length; step += STAMP_SPACING) {
          stamp(motif, pointer.x + dx * step / length, pointer.y + dy * step / length);
        }
        pointer.distance = (pointer.distance + length) % STAMP_SPACING;
      }
      pointer.x = x;
      pointer.y = y;
    }
    function end(e: PointerEvent) {
      if (pointer?.id !== e.pointerId) return;
      if (e.type === "pointerup") move(e);
      if (pointer.brush) add(clipStroke(pointer.brush));
      pointer = undefined;
    }
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    canvas.addEventListener("lostpointercapture", end);
    dialog.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        undo();
      }
    });
    dialog.addEventListener("cancel", (e) => { e.preventDefault(); cancel(); });

    update();
    updateSelections();
    g.ui.append(dialog);
    dialog.showModal();
    paint(ctx, draft, []);
  });

  function redraw() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      paint(ctx, draft, pointer?.brush ? clipStroke(pointer.brush) : []);
    });
  }
}
