/**
 * The magic pen's sketchbook. Freehand drawing with mouse, touchpad or touch;
 * Undo / Clear / Hint / Finish; crayon colours; live guesses from the pen;
 * the help ladder (example picture, then a dotted stencil to trace).
 *
 * Touchpad pen mode (optional): click to put the pen down, move to draw,
 * click again to lift it - for children who cannot hold the button and move.
 */
import { audio } from "../audio/audio.ts";
import { CRAYONS, DEFAULT_WIDTH, INK, PEN_WIDTHS, renderDrawing, type Crayon, type Drawing, type DrawnFill, type DrawnStroke, type PenWidth } from "../draw/drawing.ts";
import { floodRegion, growIntoLines } from "../draw/fill.ts";
import { bounds, type Point } from "../recognition/strokes.ts";
import { tts } from "../speech/tts.ts";
import { PEN_VOICE } from "../game/cast.ts";
import { eraseArt } from "../game/bike/erase.ts";
import { artToDrawing } from "../draw/art.ts";
import { shapeStrokes, type ShapeKind } from "../draw/shapes.ts";
import { h } from "./dom.ts";
import { DrawBubbleVisibility } from "./drawBubble.ts";
import { audioKey, audioReplayGuard, guardAudioButton } from "../speech/audioGuard.ts";

export interface DrawSpec {
  /** "pencil" — shown big. */
  word: string;
  /** "a pencil" for speech. */
  wordWithArticle: string;
  ja: string;
  /** Help level to start at: 0 none, 1 example, 2 stencil. */
  help: number;
  /** Report the help level reached by a voluntary Hint press. */
  onHint?: (level: number) => void;
  example: Drawing | null;
  /** Emoji/glyph shown by Hint when there is no example drawing (word picture books). */
  reference?: string;
  /** Replaces the default Japanese title ("「X」を かこう！"). */
  promptJa?: string;
  /** Star the crayon the customer asked for (after a wrong colour). */
  starColor?: string | null;
  /** Start with this crayon selected. */
  color?: string;
  /** A colour the drawing should have ("red" crayon): shown in the title. */
  colorWord?: { en: string; ja: string; hex: string } | null;
  touchpadPen: boolean;
  firstTime?: boolean;
  /**
   * Writing a character instead of drawing a thing (Level 2): the title, the
   * spoken prompt and the bubble come from here, and the paper shows
   * worksheet-style writing lines.
   */
  writing?: { title: string; ja: string; say: string };
  /**
   * Free drawing (2026-12-02: toy store and graphics shop designs): anything is accepted, the pen
   * only guesses when requested, Finish is always ready. `base` is already on the paper and stays (Undo and Clear
   * leave it): a customer's recognised picture, with decorations added around it.
   */
  free?: FreeDrawing;
  /**
   * The product the drawing goes on (2026-12-02 overhaul): the paper takes the product's colour
   * (a blue T-shirt is blue paper) and a label says the pens can be any colour. Product colour and
   * ink colour are separate choices.
   */
  paper?: PaperSpec;
}

export interface PaperSpec {
  color: string;
  en: string;
  ja: string;
}

export interface FreeDrawing {
  title: string;
  ja: string;
  say: string;
  guess?: (drawing: Drawing) => Guess | null;
  base?: Drawing;
  editableBase?: boolean;
  /** Fit the (locked) base into this part of the paper (fractions of width / height). */
  fitBase?: { x: number; y: number; w: number; h: number };
  /** Faint guide lines under the drawing (a toy's outline, where its wheels go); never part of it. */
  guide?: (g: CanvasRenderingContext2D, W: number, H: number) => void;
  /** Exact canvas-space editable seed; unlike a decorative base it is not fitted or locked. */
  initial?: (W: number, H: number) => Drawing;
  /** Stroke-only engineering layer: offer an eraser instead of the paint bucket. */
  eraser?: boolean;
  shapes?: boolean;
  /** Reject Finish in place with a message and a marker in canvas pixels. */
  validate?: (drawing: Drawing) => DrawingProblem | null;
  confirmCancel?: () => Promise<boolean>;
}

export interface DrawingProblem {
  en: string;
  ja: string;
  at: Point;
}

export interface Guess {
  text: string;
  isTarget: boolean;
  message?: string;
  ja?: string;
}

export type DrawEvent = { kind: "finish" | "assist"; drawing: Drawing; rect: DOMRect } | { kind: "cancel" };

export interface DrawDeps {
  guess(d: Drawing): Guess | null;
  japanese(): boolean;
  onTouchpadToggle(on: boolean): void;
  /** Closing the panel would throw away what the child has drawn: ask. */
  confirmDiscard(): Promise<boolean>;
}

const LINE = DEFAULT_WIDTH;

function crayonSvg(hex: string): string {
  return `<svg viewBox="0 0 40 70" xmlns="http://www.w3.org/2000/svg"><path d="M8 22 L20 2 L32 22Z" fill="${hex}"/><rect x="8" y="20" width="24" height="48" rx="4" fill="${hex}"/><rect x="8" y="30" width="24" height="26" fill="#fff" opacity=".45"/><rect x="8" y="33" width="24" height="3" fill="#000" opacity=".2"/><rect x="8" y="50" width="24" height="3" fill="#000" opacity=".2"/></svg>`;
}

export class DrawPanel {
  readonly veil: HTMLDivElement;
  private panel: HTMLDivElement;
  private title: HTMLDivElement;
  private titleJa: HTMLDivElement;
  private closeBtn: HTMLButtonElement;
  private wrap: HTMLDivElement;
  private ink: HTMLCanvasElement;
  private stencil: HTMLCanvasElement;
  private bubble: HTMLDivElement;
  private bubbleVisibility: DrawBubbleVisibility;
  private lastProximityCheck = 0;
  private listenBtn: HTMLButtonElement;
  private padHint: HTMLDivElement;
  private paperTag: HTMLDivElement;
  private example: HTMLDivElement;
  private exampleCanvas: HTMLCanvasElement;
  private finishBtn: HTMLButtonElement;
  private assistBtn: HTMLButtonElement;
  private padBtn: HTMLButtonElement;
  private palette: HTMLDivElement;
  private colorName: HTMLDivElement;
  private pop: HTMLDivElement;
  private strokes: DrawnStroke[] = [];
  /** Paint-bucket fills (colouring in), and the order of strokes/fills for Undo. */
  private fills: DrawnFill[] = [];
  private actions: ("s" | "f" | { strokes: DrawnStroke[]; fills: DrawnFill[] })[] = [];
  private eraserBtn!: HTMLButtonElement;
  private erasing = false;
  private eraseLast: Point | null = null;
  private eraseSaved = false;
  private fillMode = false;
  private fillBtn!: HTMLButtonElement;
  private shapeBar: HTMLDivElement;
  private shapeTool: ShapeKind | "pen" = "pen";
  private shapeFilled = false;
  private shapeAnchor: Point | null = null;
  /** Hidden in free drawing: there is no target picture to hint at. */
  private hintBtn!: HTMLButtonElement;
  private current: DrawnStroke | null = null;
  private color: Crayon = INK;
  private spec: DrawSpec | null = null;
  private problem: DrawingProblem | null = null;
  private help = 0;
  private resolve: ((e: DrawEvent) => void) | null = null;
  private confirmingCancel = false;
  private dpr = 1;
  private guessTimer = 0;
  private lastGuessText = "";
  private lastSpoken = 0;
  private penDown = false;
  private pointerId = -1;
  private lastMove = { x: 0, y: 0, t: 0 };

  constructor(parent: HTMLElement, private deps: DrawDeps) {
    this.title = h("div", { class: "title" });
    this.titleJa = h("div", { class: "ja" });
    const listen = this.listenBtn = h("button", { class: "round-btn", "aria-label": "Listen", "data-test": "draw-listen" }, "🔊");
    listen.addEventListener("click", () => {
      audio.click();
      this.speakPrompt();
    });
    const close = this.closeBtn = h("button", { class: "round-btn close", "aria-label": "Close", "data-test": "draw-close" }, "✕");
    close.addEventListener("click", async () => {
      audio.click();
      const confirm = this.spec?.free?.confirmCancel ?? (this.actions.length ? this.deps.confirmDiscard : undefined);
      if (!confirm) {
        this.cancel();
        return;
      }
      const pending = this.resolve;
      if (!pending || this.confirmingCancel) return;
      this.confirmingCancel = true;
      this.current = null;
      this.penDown = false;
      this.updatePadHint();
      audio.scratchStop();
      try {
        if (await confirm() && pending === this.resolve) this.cancel();
      } finally {
        this.confirmingCancel = false;
      }
    });
    this.stencil = h("canvas", { class: "stencil" });
    this.ink = h("canvas", { class: "ink", "data-test": "draw-canvas" });
    this.bubble = h("div", { class: "pen-bubble" });
    this.bubbleVisibility = new DrawBubbleVisibility((visible, immediate) => {
      this.bubble.dataset.visibility = visible ? "visible" : "hidden";
      this.bubble.classList.toggle("bubble-hidden", !visible);
      this.bubble.classList.toggle("bubble-immediate", immediate);
    }, () => this.inkUnderBubble());
    this.padHint = h("div", { class: "pad-hint" });
    this.paperTag = h("div", { class: "paper-tag hidden", "data-test": "paper-tag" });
    this.wrap = h("div", { class: "paper-wrap pen-cursor" }, h("div", { class: "paper-lines" }), this.stencil, this.ink, this.bubble, this.padHint, this.paperTag);
    const tool = (ico: string, en: string, ja: string, test: string, on: () => void, extra = "") => {
      const b = h("button", { class: `tool ${extra}`, "data-test": test }, h("span", { class: "ico" }, ico), h("span", {}, en, h("span", { class: "ja" }, ja)));
      b.addEventListener("click", () => {
        audio.click();
        on();
      });
      return b;
    };
    this.exampleCanvas = h("canvas", { width: "300", height: "300" });
    this.example = h("div", { class: "example hidden" }, this.exampleCanvas, h("div", { class: "cap" }, "Like this! ", h("span", { class: "ja" }, "こんなふうに")));
    this.finishBtn = tool("✨", "Finish", "できた！", "draw-finish", () => this.finish(), "finish");
    this.assistBtn = tool("✏️", "Finish with Help", "おてつだいで かんせい", "draw-assist", () => this.finish("assist"), "assist hidden");
    this.padBtn = tool("🖱️", "Click pen", "クリックで かく", "draw-pad", () => this.setTouchpad(!this.padMode, true), "toggle");
    this.shapeBar = h("div", { class: "shape-bar" });
    for (const [kind, icon, en, ja] of [["pen", "✎", "Pen", "ペン"], ["line", "╱", "Line", "せん"], ["rectangle", "▭", "Rectangle", "ながしかく"], ["square", "□", "Square", "ましかく"], ["triangle", "△", "Triangle", "さんかく"], ["circle", "○", "Circle", "まる"]] as const) {
      const button = h("button", { type: "button", "data-test": `shape-${kind}`, title: `${en} ${ja}` }, h("b", {}, icon), h("span", {}, en, h("small", {}, ja)));
      button.addEventListener("click", () => { audio.click(); this.selectShape(kind); });
      this.shapeBar.appendChild(button);
    }
    const filled = h("button", { type: "button", "data-test": "shape-filled", title: "Outline / Filled" }, h("b", {}, "◐"), h("span", {}, "Filled", h("small", {}, "ぬりつぶし")));
    filled.addEventListener("click", () => { audio.click(); this.shapeFilled = !this.shapeFilled; filled.classList.toggle("on", this.shapeFilled); filled.setAttribute("aria-pressed", String(this.shapeFilled)); });
    this.shapeBar.appendChild(filled);
    const side = h(
      "div",
      { class: "draw-side" },
      this.shapeBar,
      h("div", { class: "tool-row" }, tool("↶", "Undo", "もどす", "draw-undo", () => this.undo()), tool("🗑️", "Clear", "けす", "draw-clear", () => this.clear())),
      h("div", { class: "tool-row" }, (this.hintBtn = tool("💡", "Hint", "ヒント", "draw-hint", () => this.hint())), (this.fillBtn = tool("🎨", "Fill", "ぬる", "draw-fill", () => this.setFillMode(!this.fillMode), "toggle"))),
      this.padBtn,
      (this.eraserBtn = tool("⌫", "Eraser", "けしゴム", "draw-eraser", () => {
        if (this.spec?.free?.shapes) { this.selectShape("pen"); this.erasing = true; this.eraserBtn.classList.add("on"); this.updateShapeButtons(); return; }
        this.current = null;
        this.eraseLast = null;
        this.penDown = false;
        this.erasing = !this.erasing;
        this.eraserBtn.classList.toggle("on", this.erasing);
        this.updatePadHint();
      }, "toggle")),
      this.example,
      this.assistBtn,
      this.finishBtn
    );
    this.palette = h("div", { class: "palette" });
    this.colorName = h("div", { class: "color-name" });
    for (const c of CRAYONS) {
      const b = h("button", { class: "crayon-btn", "data-color": c.id, title: c.en, "aria-label": c.en, html: crayonSvg(c.hex) });
      b.addEventListener("click", () => this.pick(c, true));
      this.palette.appendChild(b);
    }
    this.palette.appendChild(this.colorName);
    this.pop = h("div", { class: "word-pop" });
    // Pen widths: each button shows its own line; the choice applies to the next line drawn.
    this.widths = h("div", { class: "widths", role: "radiogroup", "aria-label": "Pen width" });
    const names: Record<PenWidth, [string, string]> = { thin: ["Thin", "ほそい"], medium: ["Medium", "ふつう"], thick: ["Thick", "ふとい"], extra: ["Extra thick", "とても ふとい"] };
    for (const key of Object.keys(PEN_WIDTHS) as PenWidth[]) {
      const px = PEN_WIDTHS[key];
      const b = h("button", { class: "width-btn", "data-width": key, "data-test": `width-${key}`, title: names[key][0], "aria-label": names[key][0], role: "radio" }, h("i", { style: { width: `${Math.max(4, px)}px`, height: `${Math.max(4, px)}px` } }));
      b.addEventListener("click", () => {
        audio.click();
        this.setWidth(key, true);
      });
      this.widths.appendChild(b);
    }
    this.panel = h(
      "div",
      { class: "draw-panel" },
      h("div", { class: "draw-head" }, h("div", {}, this.title, this.titleJa), listen, close),
      this.wrap,
      side,
      this.palette,
      this.widths,
      this.pop
    );
    this.setWidth("medium", false);
    this.veil = h("div", { class: "draw-veil hidden" }, this.panel);
    parent.appendChild(this.veil);
    this.bindPointer();
    window.addEventListener("resize", () => this.fit());
  }

  private padMode = false;
  private widths: HTMLDivElement;
  /** Pen width for the next line (canvas px). Kept between drawings. */
  private width: number = LINE;

  setWidth(key: PenWidth, user: boolean) {
    this.width = PEN_WIDTHS[key];
    this.widths.querySelectorAll(".width-btn").forEach((b) => {
      const on = (b as HTMLElement).dataset.width === key;
      b.classList.toggle("sel", on);
      b.setAttribute("aria-checked", String(on));
    });
    if (user) {
      const ja: Record<PenWidth, string> = { thin: "ほそい ペン", medium: "ふつうの ペン", thick: "ふとい ペン", extra: "とても ふとい ペン" };
      const en: Record<PenWidth, string> = { thin: "Thin pen!", medium: "Medium pen!", thick: "Thick pen!", extra: "Extra thick pen!" };
      this.setBubble(en[key], ja[key]);
    }
  }

  get isOpen(): boolean {
    return !this.veil.classList.contains("hidden");
  }

  /** Strokes and fills at the start of `strokes` / `fills` that Undo and Clear keep (free mode's base). */
  private locked = { strokes: 0, fills: 0 };

  open(spec: DrawSpec) {
    this.spec = spec;
    this.problem = null;
    const base = spec.free?.base;
    this.strokes = base ? base.strokes.map((st) => ({ color: st.color, points: st.points.slice(), width: st.width })) : [];
    this.fills = base?.fills ? base.fills.map((f) => ({ ...f })) : [];
    this.locked = { strokes: this.strokes.length, fills: this.fills.length };
    this.actions = [];
    this.erasing = false;
    this.eraseLast = null;
    this.eraseSaved = false;
    this.eraserBtn.classList.remove("on");
    this.eraserBtn.style.display = spec.free?.eraser ? "" : "none";
    this.fillBtn.style.display = spec.free?.eraser && !spec.free?.shapes ? "none" : "";
    this.panel.classList.toggle("has-shapes", !!spec.free?.shapes);
    this.shapeBar.style.display = spec.free?.shapes ? "" : "none";
    this.shapeFilled = false;
    this.shapeBar.querySelector('[data-test="shape-filled"]')?.classList.remove("on");
    this.selectShape("pen");
    this.setFillMode(false);
    this.current = null;
    this.penDown = false;
    this.lastGuessText = "";
    this.panel.classList.remove("celebrate", "leaving");
    this.setAssist(false);
    this.hintBtn.classList.remove("hint-nudge");
    this.pop.classList.remove("show");
    const cw = spec.colorWord;
    const wr = spec.writing;
    this.panel.classList.toggle("writing", !!wr);
    const fr = spec.free;
    this.closeBtn.setAttribute("aria-label", fr?.confirmCancel ? "Cancel" : "Close");
    this.title.innerHTML = fr ? fr.title : wr
      ? wr.title.replace(spec.word, `<span class="word">${spec.word}</span>`)
      : cw
        ? `Draw a <span style="color:${cw.hex}">${cw.en}</span> <span class="word">${spec.word}</span>!`
        : `Draw ${spec.wordWithArticle.replace(spec.word, `<span class="word">${spec.word}</span>`)}!`;
    this.titleJa.textContent = this.deps.japanese() ? (fr ? fr.ja : wr ? wr.ja : cw ? `${cw.ja}の ${spec.ja}を かこう！` : spec.promptJa ?? `「${spec.ja}」を かこう！`) : "";
    this.veil.classList.remove("hidden");
    this.bubbleVisibility.start();
    const paper = spec.paper;
    this.wrap.style.background = paper ? paper.color : "";
    this.wrap.classList.toggle("tinted", !!paper);
    this.paperTag.classList.toggle("hidden", !paper);
    if (paper) {
      this.paperTag.innerHTML = `${paper.en}${this.deps.japanese() ? `<span class="ja">${paper.ja}</span>` : ""}`;
    }
    this.fit();
    if (fr?.initial) {
      const { width, height } = this.canvasRect;
      const seed = fr.initial(width, height);
      this.strokes = seed.strokes.map((s) => ({ ...s, points: s.points.slice() }));
      this.fills = (seed.fills ?? []).map((f) => ({ ...f }));
      this.locked = { strokes: 0, fills: 0 };
      this.actions = [...this.strokes.map(() => "s" as const), ...this.fills.map(() => "f" as const)];
    }
    const fitTo = fr?.fitBase && this.strokes.length ? bounds(this.strokes.map((s) => s.points)) : null;
    if (fitTo && fr?.fitBase) {
      // The recognised picture, scaled into its place on the toy (it stays locked).
      const { width, height } = this.canvasRect;
      const box = { x: fr.fitBase.x * width, y: fr.fitBase.y * height, w: fr.fitBase.w * width, h: fr.fitBase.h * height };
      const bw = Math.max(1, fitTo.maxX - fitTo.minX), bh = Math.max(1, fitTo.maxY - fitTo.minY);
      const scale = Math.min(box.w / bw, box.h / bh);
      const x0 = box.x + (box.w - bw * scale) / 2 - fitTo.minX * scale;
      const y0 = box.y + (box.h - bh * scale) / 2 - fitTo.minY * scale;
      for (const stroke of this.strokes) {
        stroke.points = stroke.points.map(([x, y]) => [x0 + x * scale, y0 + y * scale]);
        stroke.width = Math.max(2, (stroke.width ?? LINE) * Math.min(1, scale));
      }
      for (const fill of this.fills) {
        fill.x = x0 + fill.x * scale;
        fill.y = y0 + fill.y * scale;
      }
    }
    const crop = fr?.editableBase && bounds(this.strokes.map((s) => s.points));
    if (crop) {
      const maxX = Math.max(1, crop.maxX);
      const maxY = Math.max(1, crop.maxY);
      const { width, height } = this.canvasRect;
      const scale = Math.min(1, width * 0.76 / maxX, height * 0.76 / maxY);
      const x0 = (width - maxX * scale) / 2;
      const y0 = (height - maxY * scale) / 2;
      for (const stroke of this.strokes) {
        stroke.points = stroke.points.map(([x, y]) => [x0 + x * scale, y0 + y * scale]);
        stroke.width = (stroke.width ?? LINE) * scale;
      }
      for (const fill of this.fills) {
        fill.x = x0 + fill.x * scale;
        fill.y = y0 + fill.y * scale;
      }
      this.locked = { strokes: 0, fills: 0 };
      this.actions = [...this.strokes.map(() => "s" as const), ...this.fills.map(() => "f" as const)];
    }
    this.pick(CRAYONS.find((c) => c.hex === spec.color) ?? this.color, false);
    this.palette.querySelectorAll(".crayon-btn").forEach((b) => b.classList.toggle("want", !!spec.starColor && (b as HTMLElement).dataset.color === CRAYONS.find((c) => c.hex === spec.starColor)?.id));
    this.help = 0;
    this.setHelp(spec.help);
    this.setTouchpad(spec.touchpadPen, false);
    if (fr) this.setBubble(fr.say, "すきなように かいてね！ できたら ✨ をおしてね！");
    else if (wr) this.setBubble(spec.firstTime ? "Write it big, on the lines!" : wr.say, spec.firstTime ? "せんに あわせて おおきく かいてね。できたら ✨ をおしてね！" : "");
    else this.setBubble(spec.firstTime ? "Draw with your mouse or finger!" : `Draw ${spec.wordWithArticle}!`, spec.firstTime ? "マウスや ゆびで かいてね。できたら ✨ をおしてね！" : "");
    this.finishBtn.classList.toggle("ready", !!fr);
    this.hintBtn.style.visibility = fr ? "hidden" : "";
    this.redraw();
    this.speakPrompt();
  }

  private speakPrompt() {
    const spec = this.spec;
    if (!spec) return;
    const text = spec.free ? spec.free.say : spec.writing ? spec.writing.say : spec.colorWord ? `Draw a ${spec.colorWord.en} ${spec.word}!` : `Draw ${spec.wordWithArticle}!`;
    void guardAudioButton(this.listenBtn, audioKey(text, PEN_VOICE), () => tts.speak(text, PEN_VOICE));
  }

  /** Read the actual ink layer only when considering an idle return. */
  private inkUnderBubble(): boolean {
    const bubble = this.bubble.getBoundingClientRect();
    const canvas = this.canvasRect;
    const x = Math.max(0, Math.floor((bubble.left - canvas.left) * this.dpr));
    const y = Math.max(0, Math.floor((bubble.top - canvas.top) * this.dpr));
    const right = Math.min(this.ink.width, Math.ceil((bubble.right - canvas.left) * this.dpr));
    const bottom = Math.min(this.ink.height, Math.ceil((bubble.bottom - canvas.top) * this.dpr));
    if (right <= x || bottom <= y) return false;
    const pixels = this.ink.getContext("2d")!.getImageData(x, y, right - x, bottom - y).data;
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i]) return true;
    return false;
  }

  /** Wait for Finish or Close. */
  next(): Promise<DrawEvent> {
    return new Promise((resolve) => (this.resolve = resolve));
  }

  private emit(e: DrawEvent) {
    const r = this.resolve;
    this.resolve = null;
    audio.scratchStop();
    r?.(e);
  }

  cancel() {
    this.emit({ kind: "cancel" });
  }

  get canvasRect(): DOMRect {
    return this.ink.getBoundingClientRect();
  }

  get drawing(): Drawing {
    const d: Drawing = { strokes: this.strokes.map((s) => (s.width && s.width !== LINE ? { color: s.color, points: s.points.slice(), width: s.width } : { color: s.color, points: s.points.slice() })) };
    if (this.fills.length) d.fills = this.fills.map((f) => ({ ...f }));
    return d;
  }

  private fit() {
    if (!this.isOpen) return;
    const r = this.wrap.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    for (const c of [this.ink, this.stencil]) {
      c.width = Math.max(1, Math.round(r.width * this.dpr));
      c.height = Math.max(1, Math.round(r.height * this.dpr));
    }
    this.redraw();
    this.drawStencil();
  }

  // ------------------------------------------------------------ input
  private pos(e: PointerEvent): Point {
    const r = this.ink.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  }

  private bindPointer() {
    const start = (p: Point) => {
      if (this.erasing) {
        this.eraseSaved = false;
        this.eraseLast = p;
        this.eraseTo(p);
        return;
      }
      this.current = { color: this.color.hex, points: [p], width: this.width };
      this.strokes.push(this.current);
      this.actions.push("s");
      this.dot(p);
      this.lastMove = { x: p[0], y: p[1], t: performance.now() };
    };
    const end = () => {
      if (this.eraseLast) {
        this.eraseLast = null;
        this.eraseSaved = false;
      }
      this.bubbleVisibility.strokeEnd();
      if (!this.current) return;
      this.current = null;
      audio.scratchStop();
      this.scheduleGuess(250, true);
    };
    this.ink.addEventListener("pointerdown", (e) => {
      if (!this.resolve) return;
      e.preventDefault();
      audio.unlock();
      // A second finger (or a resting palm) never hijacks the line being drawn.
      if ((this.current || this.eraseLast) && !this.padMode && e.pointerId !== this.pointerId) return;
      this.bubbleVisibility.strokeStart();
      if (this.problem) {
        this.problem = null;
        this.drawStencil();
      }
      this.pointerId = e.pointerId;
      const p = this.pos(e);
      if (this.spec?.free?.shapes && this.shapeTool !== "pen" && !this.erasing && !this.fillMode) {
        if (this.padMode && this.shapeAnchor) { this.commitShape(p); this.penDown = false; }
        else { this.shapeAnchor = p; this.penDown = true; if (!this.padMode) this.ink.setPointerCapture(e.pointerId); }
        this.updatePadHint();
        return;
      }
      if (this.fillMode) {
        this.tryFill(p);
        this.bubbleVisibility.strokeEnd();
        return;
      }
      if (this.padMode) {
        this.penDown = !this.penDown;
        if (this.penDown) start(p);
        else end();
        this.updatePadHint();
        return;
      }
      this.ink.setPointerCapture(e.pointerId);
      start(p);
    });
    this.ink.addEventListener("pointermove", (e) => {
      if (this.shapeAnchor && (this.padMode || e.pointerId === this.pointerId)) { this.previewShape(this.pos(e)); return; }
      const proximityTime = performance.now();
      if (proximityTime - this.lastProximityCheck >= 80) {
        this.lastProximityCheck = proximityTime;
        const r = this.bubble.getBoundingClientRect();
        this.bubbleVisibility.input(e.clientX >= r.left - 48 && e.clientX <= r.right + 48 && e.clientY >= r.top - 48 && e.clientY <= r.bottom + 48);
      }
      if (this.eraseLast && e.pointerId === this.pointerId) {
        this.eraseTo(this.pos(e));
        return;
      }
      if (!this.current || e.pointerId !== this.pointerId) return;
      const p = this.pos(e);
      const pts = this.current.points;
      const last = pts[pts.length - 1];
      const d = Math.hypot(p[0] - last[0], p[1] - last[1]);
      if (d < 1.5) return;
      pts.push(p);
      this.segment(last, p, this.current.color, this.current.width ?? LINE);
      const now = performance.now();
      const speed = Math.hypot(p[0] - this.lastMove.x, p[1] - this.lastMove.y) / Math.max(1, now - this.lastMove.t);
      this.lastMove = { x: p[0], y: p[1], t: now };
      audio.scratchLevel(Math.min(1, speed * 0.8));
      this.scheduleGuess(500, false);
    });
    const up = (e: PointerEvent) => {
      if (this.shapeAnchor && !this.padMode && e.pointerId === this.pointerId) { if (e.type === "pointerup") this.commitShape(this.pos(e)); else { this.shapeAnchor = null; this.redraw(); } this.penDown = false; return; }
      if (!this.padMode && e.pointerId === this.pointerId) end();
    };
    this.ink.addEventListener("pointerup", up);
    this.ink.addEventListener("pointercancel", up);
  }

  private setTouchpad(on: boolean, user: boolean) {
    this.shapeAnchor = null;
    this.padMode = on;
    if (!on && this.penDown) {
      this.penDown = false;
      this.current = null;
      this.eraseLast = null;
    }
    this.padBtn.classList.toggle("on", on);
    this.updatePadHint();
    if (user) this.deps.onTouchpadToggle(on);
  }

  private updatePadHint() {
    const ja = this.deps.japanese();
    if (this.padMode && this.erasing) this.padHint.textContent = this.penDown ? "Click to stop erasing" : "Click to start erasing";
    else if (!this.padMode) this.padHint.innerHTML = "";
    else if (this.penDown) this.padHint.innerHTML = `✏️ Pen down — click to lift${ja ? ' <span class="ja">クリックで ペンを はなす</span>' : ""}`;
    else this.padHint.innerHTML = `Click to start drawing${ja ? ' <span class="ja">クリックで かきはじめる</span>' : ""}`;
  }

  // ------------------------------------------------------------ painting
  /** Reuse the geometric eraser; one Undo restores the entire drag, including partial cuts. */
  private eraseTo(p: Point) {
    const last = this.eraseLast;
    if (!last) return;
    const { W, H } = this.canvasSize();
    const strokes = this.strokes.slice(this.locked.strokes);
    const art = {
      w: W, h: H, lw: LINE,
      strokes: strokes.map((s) => ({ c: s.color, p: s.points.flat(), w: s.width }))
    };
    const erased = eraseArt(art, [last, p].map(([x, y]) => ({ x, y })), Math.max(10, this.width));
    if (erased !== art) {
      if (!this.eraseSaved) {
        this.actions.push({ strokes: this.strokes, fills: this.fills });
        this.eraseSaved = true;
      }
      this.strokes = [...this.strokes.slice(0, this.locked.strokes), ...artToDrawing(erased).strokes];
      this.redraw();
    }
    this.eraseLast = p;
  }

  private ctx(): CanvasRenderingContext2D {
    const g = this.ink.getContext("2d") as CanvasRenderingContext2D;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.lineWidth = LINE;
    return g;
  }

  private segment(a: Point, b: Point, color: string, width: number) {
    const g = this.ctx();
    g.lineWidth = width;
    g.strokeStyle = color;
    g.beginPath();
    g.moveTo(a[0], a[1]);
    g.lineTo(b[0], b[1]);
    g.stroke();
  }

  private dot(p: Point) {
    const g = this.ctx();
    g.fillStyle = this.color.hex;
    g.beginPath();
    g.arc(p[0], p[1], this.width / 2, 0, Math.PI * 2);
    g.fill();
  }

  /** The line mask at canvas (CSS px) size; lines thickened so small gaps still close. */
  private lineMask(W: number, H: number): Uint8Array {
    const c = document.createElement("canvas");
    c.width = W;
    c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }) as CanvasRenderingContext2D;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#000";
    g.fillStyle = "#000";
    for (const s of this.strokes) {
      const w = s.width ?? LINE;
      g.lineWidth = w * 1.8;
      g.beginPath();
      if (s.points.length === 1) {
        g.arc(s.points[0][0], s.points[0][1], w, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      s.points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.stroke();
    }
    const px = g.getImageData(0, 0, W, H).data;
    const line = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) line[i] = px[i * 4 + 3] > 40 ? 1 : 0;
    return line;
  }

  private canvasSize(): { W: number; H: number } {
    return { W: Math.max(1, Math.round(this.ink.width / this.dpr)), H: Math.max(1, Math.round(this.ink.height / this.dpr)) };
  }

  private setFillMode(on: boolean) {
    if (on && this.spec?.free?.shapes) { this.selectShape("pen"); }
    this.fillMode = on;
    this.fillBtn.classList.toggle("on", on);
    this.wrap.classList.toggle("fill-cursor", on);
    if (this.spec?.free?.shapes) this.updateShapeButtons();
    if (on) this.setBubble("Tap inside a shape to colour it!", "かたちの なかを タップして ぬろう！");
  }

  /** Paint bucket: colour the area around this point, if it is inside the drawing. */
  private tryFill(p: Point) {
    const { W, H } = this.canvasSize();
    const region = floodRegion(this.lineMask(W, H), W, H, p[0], p[1]);
    if (!region) {
      this.feedback("Tap inside a closed shape!", "とじた かたちの なかを タップしてね！");
      return;
    }
    this.fills.push({ x: Math.round(p[0]), y: Math.round(p[1]), color: this.color.hex });
    this.actions.push("f");
    audio.pop(1.6);
    this.redraw();
  }

  /** Fills under the lines (recomputed from their seed points, so Undo stays exact). */
  private drawFills(g: CanvasRenderingContext2D) {
    if (!this.fills.length) return;
    const { W, H } = this.canvasSize();
    const line = this.lineMask(W, H);
    const off = document.createElement("canvas");
    off.width = W;
    off.height = H;
    const og = off.getContext("2d") as CanvasRenderingContext2D;
    const img = og.createImageData(W, H);
    for (const f of this.fills) {
      const r = floodRegion(line, W, H, f.x, f.y);
      if (!r) continue;
      const widest = Math.max(LINE, ...this.strokes.map((s) => s.width ?? LINE));
      const grown = growIntoLines(r, line, W, H, Math.ceil(widest * 0.6));
      const n = parseInt(f.color.slice(1), 16);
      for (let i = 0; i < W * H; i++) {
        if (!grown[i]) continue;
        img.data[i * 4] = (n >> 16) & 255;
        img.data[i * 4 + 1] = (n >> 8) & 255;
        img.data[i * 4 + 2] = n & 255;
        img.data[i * 4 + 3] = 255;
      }
    }
    og.putImageData(img, 0, 0);
    g.drawImage(off, 0, 0, W, H);
  }

  private redraw() {
    const g = this.ctx();
    g.clearRect(0, 0, this.ink.width, this.ink.height);
    this.drawFills(g);
    for (const s of this.strokes) {
      g.strokeStyle = s.color;
      g.fillStyle = s.color;
      g.lineWidth = s.width ?? LINE;
      if (s.points.length === 1) {
        g.beginPath();
        g.arc(s.points[0][0], s.points[0][1], (s.width ?? LINE) / 2, 0, Math.PI * 2);
        g.fill();
        continue;
      }
      g.beginPath();
      s.points.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.stroke();
    }
  }

  private drawStencil() {
    const g = this.stencil.getContext("2d") as CanvasRenderingContext2D;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.stencil.width, this.stencil.height);
    this.stencil.toggleAttribute("data-problem", !!this.problem);
    const guide = this.spec?.free?.guide;
    if (guide || this.problem) {
      g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const w = this.stencil.width / this.dpr, h = this.stencil.height / this.dpr;
      guide?.(g, w, h);
      if (this.problem) {
        const r = 18;
        const [x, y] = this.problem.at;
        g.beginPath();
        g.arc(Math.max(r, Math.min(w - r, x)), Math.max(r, Math.min(h - r, y)), r, 0, 2 * Math.PI);
        g.fillStyle = "rgba(255,167,38,0.27)";
        g.fill();
        g.strokeStyle = "#d84315";
        g.lineWidth = 3;
        g.stroke();
      }
      g.setTransform(1, 0, 0, 1, 0, 0);
      return;
    }
    const ex = this.spec?.example;
    if (this.help < 2 || !ex) return;
    const W = this.stencil.width;
    const H = this.stencil.height;
    const size = Math.min(W, H) * 0.72;
    const img = renderDrawing(ex, { size: Math.round(size), color: "#b9a6e8", lineWidth: Math.max(4, size * 0.018), pad: size * 0.04 });
    g.globalAlpha = 0.55;
    g.setLineDash([]);
    g.drawImage(img, (W - size) / 2, (H - size) / 2);
    g.globalAlpha = 1;
  }

  private undo() {
    if (!this.actions.length) return;
    const last = this.actions.pop();
    if (last && typeof last === "object") {
      this.strokes = last.strokes;
      this.fills = last.fills;
    } else if (last === "f") this.fills.pop();
    else this.strokes.pop();
    this.current = null;
    this.eraseLast = null;
    this.penDown = false;
    this.updatePadHint();
    this.redraw();
    this.scheduleGuess(100, false);
  }

  private selectShape(kind: ShapeKind | "pen") {
    this.shapeTool = kind;
    this.shapeAnchor = null;
    this.penDown = false;
    this.current = null;
    this.eraseLast = null;
    this.erasing = false;
    this.eraserBtn?.classList.remove("on");
    this.fillMode = false;
    this.fillBtn?.classList.remove("on");
    this.wrap.classList.remove("fill-cursor");
    this.updateShapeButtons();
    if (this.isOpen) this.redraw();
  }

  private updateShapeButtons() {
    this.shapeBar.querySelectorAll<HTMLButtonElement>("[data-test^='shape-']:not([data-test='shape-filled'])").forEach((b) => {
      const on = b.dataset.test === `shape-${this.shapeTool}` && !this.erasing && !this.fillMode;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
  }

  private previewShape(p: Point) {
    if (!this.shapeAnchor || this.shapeTool === "pen") return;
    this.redraw();
    const strokes = shapeStrokes(this.shapeTool, this.shapeAnchor, p, { filled: false, width: this.width, color: this.color.hex });
    const g = this.ctx(); g.save(); g.globalAlpha = 0.65; g.setLineDash([8, 5]);
    for (const s of strokes) { g.strokeStyle = s.color; g.lineWidth = s.width ?? LINE; g.beginPath(); s.points.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }
    g.restore();
  }

  private commitShape(p: Point) {
    if (!this.shapeAnchor || this.shapeTool === "pen") return;
    const strokes = shapeStrokes(this.shapeTool, this.shapeAnchor, p, { filled: this.shapeFilled, width: this.width, color: this.color.hex });
    if (strokes.length) { this.actions.push({ strokes: this.strokes.slice(), fills: this.fills.slice() }); this.strokes.push(...strokes); }
    this.shapeAnchor = null; this.bubbleVisibility.strokeEnd(); this.redraw();
  }

  private clear() {
    this.shapeAnchor = null;
    this.strokes = this.strokes.slice(0, this.locked.strokes);
    this.fills = this.fills.slice(0, this.locked.fills);
    this.actions = [];
    this.current = null;
    this.eraseLast = null;
    this.penDown = false;
    this.updatePadHint();
    this.redraw();
    this.finishBtn.classList.toggle("ready", !!this.spec?.free);
    this.setBubble("Let's draw!", "");
    if (this.problem) {
      this.problem = null;
      this.drawStencil();
    }
  }

  private pick(c: Crayon, user: boolean) {
    this.color = c;
    this.palette.querySelectorAll(".crayon-btn").forEach((b) => b.classList.toggle("sel", (b as HTMLElement).dataset.color === c.id));
    this.colorName.innerHTML = `${c.en}${this.deps.japanese() ? `<span class="ja">${c.ja}</span>` : ""}`;
    if (user) {
      audio.click();
      if (c.id !== "ink") void tts.speak(c.en, PEN_VOICE);
    }
  }

  // ------------------------------------------------------------ help & feedback
  setHelp(level: number) {
    this.help = Math.max(this.help, Math.min(2, level));
    const ex = this.spec?.example;
    const ref = ex ? undefined : this.spec?.reference;
    this.example.classList.toggle("hidden", this.help < 1 || (!ex && !ref));
    if (ex && this.help >= 1) renderDrawing(ex, { size: 300, color: "#5a4fcf", lineWidth: 9, pad: 28 }, this.exampleCanvas);
    else if (ref && this.help >= 1) {
      const c = this.exampleCanvas;
      c.width = c.height = 300;
      const g = c.getContext("2d")!;
      g.clearRect(0, 0, 300, 300);
      g.font = "190px system-ui, 'Apple Color Emoji', 'Noto Color Emoji', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillStyle = "#5a4fcf";
      g.fillText(ref, 150, 162);
    }
    this.drawStencil();
  }

  /** Explicit assistance is available only in recognised drawing/writing tasks. */
  setAssist(on: boolean) {
    const show = on && !!this.spec && !this.spec.free;
    this.assistBtn.classList.toggle("hidden", !show);
    this.panel.classList.toggle("has-assist", show);
  }

  private hint() {
    if (!this.spec) return;
    this.hintBtn.classList.remove("hint-nudge");
    this.setHelp(this.help + 1);
    this.spec.onHint?.(this.help);
    void tts.speak(this.spec.writing ? this.spec.writing.say : `${this.spec.wordWithArticle}!`, PEN_VOICE);
    if (this.help >= 2) this.setBubble("Trace the dotted lines!", "うすい せんを なぞってね！");
    else this.setBubble(`Like this! ${this.spec.word}!`, `${this.spec.ja}`);
  }

  setBubble(en: string, ja: string, tone: "" | "yes" = "") {
    const show = this.deps.japanese() && ja;
    this.bubble.classList.toggle("yes", tone === "yes");
    this.bubble.classList.remove("at-bottom");
    this.bubble.innerHTML = `<svg viewBox="0 0 40 40"><g transform="rotate(35 20 20)"><rect x="16" y="4" width="8" height="26" rx="3" fill="#3f51b5"/><rect x="16" y="8" width="8" height="3" fill="#f4c542"/><path d="M16 30 L24 30 L20 37Z" fill="#f4c542"/></g></svg><span>${en}${show ? `<span class="ja">${ja}</span>` : ""}</span>`;
    this.bubble.classList.remove("pop");
    void this.bubble.offsetWidth;
    this.bubble.classList.add("pop");
    this.bubbleVisibility.show();
  }

  feedback(en: string, ja: string) {
    audio.hmm();
    this.setBubble(en, ja);
    this.panel.animate([{ transform: "translateX(0)" }, { transform: "translateX(-8px)" }, { transform: "translateX(8px)" }, { transform: "translateX(0)" }], { duration: 320 });
  }

  /** An unchanged submission needs a calm next step, without failure sounds or shaking. */
  nudge(en: string, ja: string) {
    window.clearTimeout(this.guessTimer);
    this.setBubble(en, ja);
    this.hintBtn.classList.remove("hint-nudge");
    void this.hintBtn.offsetWidth;
    this.hintBtn.classList.add("hint-nudge");
  }

  private scheduleGuess(delay: number, pause: boolean) {
    window.clearTimeout(this.guessTimer);
    this.guessTimer = window.setTimeout(() => this.runGuess(pause), delay);
  }

  private runGuess(pause: boolean) {
    if (!this.spec || !this.strokes.length) return;
    const free = this.spec.free;
    const g = free ? free.guess?.(this.drawing) : this.deps.guess(this.drawing);
    if (!free) this.finishBtn.classList.toggle("ready", !!g?.isTarget);
    if (!g) return;
    const text = g.message ?? (g.isTarget ? `I know! It's ${g.text}!` : `Is it ${g.text}?`);
    if (text === this.lastGuessText) return;
    this.lastGuessText = text;
    this.setBubble(text, g.ja ?? (g.isTarget ? "わかった！ ✨ を おしてね！" : ""), g.isTarget ? "yes" : "");
    const now = performance.now();
    if (pause && now - this.lastSpoken > 2500) {
      this.lastSpoken = now;
      void tts.speak(text, PEN_VOICE);
    }
  }

  private finish(kind: "finish" | "assist" = "finish") {
    if (!this.resolve) return;
    if (kind === "assist" && (this.spec?.free || this.assistBtn.classList.contains("hidden"))) return;
    if (!this.strokes.length) {
      this.feedback("Draw something first!", "まず なにか かいてね！");
      return;
    }
    const drawing = this.drawing;
    if (this.spec?.free?.validate) {
      this.problem = this.spec.free.validate(drawing);
      this.drawStencil();
      if (this.problem) {
        window.clearTimeout(this.guessTimer);
        this.feedback(this.problem.en, this.problem.ja);
        const { height } = this.canvasRect;
        this.bubble.classList.toggle("at-bottom", this.problem.at[1] < height / 2);
        this.bubbleVisibility.show(true);
        void tts.speak(this.problem.en, PEN_VOICE);
        return;
      }
    }
    window.clearTimeout(this.guessTimer);
    if (kind === "assist") this.finishBtn.classList.remove("ready");
    this.emit({ kind, drawing, rect: this.canvasRect });
  }

  /** Accepted: the lines glow and the word pops. */
  async celebrate(word: string, assisted = false): Promise<void> {
    if (assisted) {
      window.clearTimeout(this.guessTimer);
      this.finishBtn.classList.remove("ready");
    }
    this.panel.classList.add("celebrate");
    this.pop.textContent = `${word}!`;
    this.pop.classList.add("show");
    this.setBubble(`Yes! ${word}!`, "やったね！", "yes");
    audio.sparkle(7);
    await new Promise((r) => window.setTimeout(r, 950));
  }

  async leave(): Promise<void> {
    this.bubbleVisibility.stop();
    audioReplayGuard.clearPanel(this.panel);
    this.panel.classList.add("leaving");
    await new Promise((r) => window.setTimeout(r, 330));
    this.veil.classList.add("hidden");
    this.panel.classList.remove("leaving", "celebrate");
    this.pop.classList.remove("show");
  }

  hide() {
    this.bubbleVisibility.stop();
    audioReplayGuard.clearPanel(this.panel);
    this.veil.classList.add("hidden");
    window.clearTimeout(this.guessTimer);
    this.resolve = null;
  }

  /** Test hook: replace the drawing with these strokes (canvas pixels). */
  inject(d: Drawing) {
    const strokes = d.strokes.map((s) => ({ color: s.color, points: s.points.slice(), width: s.width }));
    const fills = (d.fills ?? []).map((f) => ({ ...f }));
    this.strokes = [...this.strokes.slice(0, this.locked.strokes), ...strokes];
    this.fills = [...this.fills.slice(0, this.locked.fills), ...fills];
    this.actions = [...strokes.map(() => "s" as const), ...fills.map(() => "f" as const)];
    this.redraw();
    this.scheduleGuess(10, true);
  }

  /** Test hook: press Finish. */
  pressFinish() {
    this.finish();
  }
}
