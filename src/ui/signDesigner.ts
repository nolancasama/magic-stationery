import { audio } from "../audio/audio.ts";
import { artFromDrawing, renderArt } from "../draw/art.ts";
import { CRAYONS, DEFAULT_WIDTH, INK, PEN_WIDTHS, type Drawing, type DrawnStroke } from "../draw/drawing.ts";
import type { Game } from "../game/game.ts";
import { SIGN_NAME_MAX, SIGN_TEXT_DEFAULT, SIGN_TEXT_MIN, type SignDesign } from "../game/save.ts";
import { composedSignLayout, renderSign } from "../graphics/signArt.ts";
import {
  SIGN_EXAMPLES, canWriteSignLetter, cleanSignName, cropSignInk, finishSignLetters,
  freeSignArt, reusableLetter, reuseSignLetter, signLetterBoxes, strokeNear, type SignLetter
} from "../graphics/signDesigner.ts";
import { bounds, type Point } from "../recognition/strokes.ts";
import type { Spot } from "../world/areas/room.ts";
import { GRAPHICS_SIGN_ASPECT } from "../world/areas/townLayout.ts";
import { h } from "./dom.ts";
import "./signDesigner.css";

type Stage = "letters" | "design";
type ResolveSign = (design: SignDesign | null) => void;
const BOARD_WIDTH = 800;
const BOARD_HEIGHT = Math.round(BOARD_WIDTH / GRAPHICS_SIGN_ASPECT);
const WHITE = { en: "white", ja: "しろ", hex: "#ffffff" };
const BACKGROUNDS = [
  { en: "cream", ja: "クリーム", hex: "#fff3d6" },
  WHITE,
  { en: "pink", ja: "ピンク", hex: "#ffd9e7" },
  { en: "orange", ja: "オレンジ", hex: "#ffdaa8" },
  { en: "yellow", ja: "きいろ", hex: "#fff09f" },
  { en: "mint", ja: "ミント", hex: "#c8efe1" },
  { en: "blue", ja: "あお", hex: "#cdeaff" },
  { en: "lavender", ja: "ラベンダー", hex: "#e5dcff" },
  INK
];

const japanese = (label: string) => h("span", { class: "ja" }, label);

/** One sign workbench for the name, its letters, and the finishing touches. */
class SignDesigner {
  private stage: Stage = "design";
  private readonly panel = h("section", { class: "card gfx-sign-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "gfx-sign-title" });
  private readonly veil = h("div", { class: "modal-veil gfx-sign-veil", "data-test": "gfx-sign" }, this.panel);
  private preview: HTMLCanvasElement | null = null;
  private previewFrame = 0;
  private letterBoxes: SignLetter[] = [];
  private writing: number | null = null;
  private reuse: { from: number; to: number } | null = null;
  private writingExit: "magic" | "cancel" | null = null;
  private strokes: DrawnStroke[] = [];
  private readonly undoStack: DrawnStroke[][] = [];
  private tool: "pen" | "eraser" = "pen";
  private crayon = INK.hex;
  private penWidth: number = DEFAULT_WIDTH;
  private readonly draft: SignDesign & { textSize: NonNullable<SignDesign["textSize"]> } = {
    method: "typed", name: "", letters: [], free: null, deco: null, decoAt: null,
    bg: BACKGROUNDS[0].hex, fg: INK.hex, layout: { x: 0.5, y: 0.5, s: 1 }, textSize: SIGN_TEXT_DEFAULT
  };

  constructor(private readonly game: Game, private readonly near: Spot, private readonly resolve: ResolveSign) {
    this.game.ui.append(this.veil);
    this.game.focus(this.near.view);
    this.game.dialogue.hide();
    this.game.engine.setLensShift(0);
    this.game.engine.renderEvery = 2;
    this.show("design");
    if (new URLSearchParams(window.location.search).get("e2e") === "1") {
      (window as SignTestWindow).__ms_gfxSign = this.hooks();
    }
  }

  private button(en: string, ja: string, id: string, onClick: () => void, variant = "") {
    return h("button", {
      type: "button", class: `gfx-sign-button ${variant}`, "data-test": `gfx-sign-${id}`,
      onclick: () => { audio.click(); onClick(); }
    }, en, ja ? japanese(ja) : null);
  }

  private title(en: string, ja: string) {
    return h("h2", { id: "gfx-sign-title" }, en, japanese(ja));
  }

  private show(stage: Stage, focusTest?: string) {
    this.stage = stage;
    this.panel.dataset.stage = stage;
    this.preview = null;
    window.cancelAnimationFrame(this.previewFrame);
    this.previewFrame = 0;
    const content = stage === "letters" ? this.lettersStep() : this.designStep();
    this.panel.replaceChildren(...content);
    this.paintPreview();
    const focus = focusTest ? this.panel.querySelector<HTMLElement>(`[data-test="${focusTest}"]`) : null;
    focus?.focus({ preventScroll: true });
  }

  private examples(setName: (name: string) => void) {
    const choices = SIGN_EXAMPLES.map((name) => {
      const b = this.button(name, "", "example", () => setName(name));
      b.dataset.name = name;
      return b;
    });
    return h("div", { class: "gfx-sign-examples", "aria-label": "Example shop names", "data-test": "gfx-sign-examples" }, ...choices);
  }

  private lettersStep() {
    const boxes = this.letterBoxes.map((box, i) => {
      if (box.kind === "space") return h("span", { class: "gfx-sign-letter-space", "aria-hidden": "true" });
      const letter = this.draft.name[i];
      const art = box.kind === "handwritten" ? renderArt(box.art, 92, { autoFill: false }).canvas : letter;
      return h("button", {
        type: "button", class: "gfx-sign-letter-box", "data-test": "gfx-sign-letter", "data-index": i,
        "data-state": box.kind, "aria-label": canWriteSignLetter(letter) ? `Write ${letter}${box.kind === "pending" ? "" : " again"}` : letter,
        "aria-current": this.reuse?.to === i ? "step" : undefined, disabled: !canWriteSignLetter(letter),
        onclick: () => { audio.click(); this.selectLetter(i); }
      }, art);
    });
    const reuse = this.reuse;
    const prompt = reuse ? h("div", { class: "gfx-sign-reuse", "data-test": "gfx-sign-reuse" },
      h("p", {}, `Use your ${this.draft.name[reuse.to]} again?`, japanese(`「${this.draft.name[reuse.to]}」を もういちど つかう？`)),
      this.button("Use Again", "もういちど つかう", "use-again", () => this.useAgain(), "primary"),
      this.button("Write Again", "かきなおす", "write-again", () => { void this.writeLetter(reuse.to); })
    ) : null;
    return [this.title("Write your letters", "もじを かこう"),
      h("p", { class: "gfx-sign-note" }, "Choose a box to write it again.", japanese("はこを えらぶと かきなおせるよ。")),
      h("div", { class: "gfx-sign-letter-boxes" }, ...boxes),
      prompt,
      this.actions(this.back(() => { this.reuse = null; this.show("design", "gfx-sign-letters"); }), this.cancelButton(),
        this.button("Finish with Magic", "まほうで かんせい", "magic", () => this.finishWithMagic(), "primary"))
    ].filter((el) => el !== null);
  }

  private nextLetter() {
    const next = this.letterBoxes.findIndex((box) => box.kind === "pending");
    if (next >= 0) this.selectLetter(next);
  }

  private selectLetter(i: number) {
    if (this.stage !== "letters" || this.writing !== null || !canWriteSignLetter(this.draft.name[i] ?? "")) return;
    const from = reusableLetter(this.draft.name, this.letterBoxes, i);
    if (from < 0) void this.writeLetter(i);
    else {
      this.reuse = { from, to: i };
      this.show("letters", "gfx-sign-use-again");
    }
  }

  private async writeLetter(i: number) {
    this.reuse = null;
    this.writing = i;
    this.veil.hidden = true;
    const magic = this.button("Finish with Magic", "まほうで かんせい", "magic-writing", () => this.finishWithMagic(), "writing-magic");
    const cancel = this.cancelButton("cancel-writing");
    const writingHeader = this.game.draw.veil.querySelector(".draw-head");
    const drawClose = writingHeader?.querySelector("[data-test=draw-close]") ?? null;
    writingHeader?.insertBefore(magic, drawClose);
    writingHeader?.insertBefore(cancel, drawClose);
    try {
      const result = await this.game.writeGlyph(this.draft.name[i], this.near, { cancellable: true });
      const drawing = result?.drawings[0];
      if (drawing?.strokes.length) this.letterBoxes[i] = { kind: "handwritten", art: artFromDrawing(drawing) };
      this.writing = null;
      const exit = this.writingExit;
      this.writingExit = null;
      if (exit === "cancel") {
        this.close(null);
        return;
      }
      this.veil.hidden = false;
      this.game.engine.renderEvery = 2;
      if (exit === "magic") this.finishWithMagic();
      else {
        this.show("letters");
        if (result) this.nextLetter();
      }
    } finally {
      magic.remove();
      cancel.remove();
    }
  }

  private useAgain() {
    if (!this.reuse) return;
    this.letterBoxes = reuseSignLetter(this.letterBoxes, this.reuse.from, this.reuse.to);
    this.reuse = null;
    this.show("letters");
    this.nextLetter();
  }

  private finishWithMagic() {
    if (this.stage !== "letters") return;
    if (this.writing !== null) {
      this.writingExit ??= "magic";
      this.game.draw.cancel();
      return;
    }
    this.letterBoxes = finishSignLetters(this.letterBoxes);
    this.reuse = null;
    this.show("design");
  }

  private designStep() {
    const name = h("input", {
      type: "text", "data-test": "gfx-sign-name", id: "gfx-sign-name", value: this.draft.name,
      autocomplete: "off", autocapitalize: "off", spellcheck: "false"
    });
    const count = h("output", { for: name.id, class: "gfx-sign-count" });
    const textColour = this.swatches("Text colour", "もじの いろ", "fg", [WHITE, ...CRAYONS]);
    const layout = this.layoutControls();
    const confirm = this.button("Confirm", "これで けってい", "confirm", () => this.confirm(), "primary");
    const write = this.button("Write Letters", "もじを かく", "letters", () => {
      this.draft.method = "letters";
      this.moveName(0, 0);
      this.show("letters");
      this.nextLetter();
    });
    const remove = this.button("Remove text", "もじを けす", "remove-text", () => setName(""));
    const sync = () => {
      const hasText = !!this.draft.name.trim();
      confirm.disabled = !hasText && !this.strokes.length;
      remove.disabled = !this.draft.name;
      write.disabled = !/[A-Za-z0-9]/.test(this.draft.name);
      textColour.disabled = layout.disabled = !hasText;
      count.value = `${this.draft.name.length} / ${SIGN_NAME_MAX}`;
    };
    const setName = (value: string) => {
      const clean = cleanSignName(value);
      this.letterBoxes = signLetterBoxes(clean, this.draft.name, this.letterBoxes);
      this.draft.name = name.value = clean;
      this.draft.method = "typed";
      this.moveName(0, 0);
      sync();
    };
    name.addEventListener("input", () => {
      const caret = cleanSignName(name.value.slice(0, name.selectionStart ?? name.value.length)).length;
      setName(name.value);
      name.setSelectionRange(caret, caret);
    });
    const { board, tools } = this.inkTools(sync);
    sync();
    return [this.title("Make Your Shop Sign!", "おみせの かんばんを つくろう！"), board, tools,
      this.examples(setName),
      h("div", { class: "gfx-sign-field" },
        h("label", { for: name.id }, "Shop name (optional)", japanese("おみせの なまえ（なくても いいよ）")),
        name, count, write, remove),
      h("div", { class: "gfx-sign-design-controls" },
        this.swatches("Background", "はいけい", "bg", BACKGROUNDS),
        textColour, layout),
      this.actions(this.cancelButton(), confirm)];
  }

  private actions(...buttons: HTMLButtonElement[]) {
    return h("div", { class: "gfx-sign-actions" }, ...buttons);
  }

  private back(action: () => void) {
    return this.button("Back", "もどる", "back", action);
  }

  private cancelButton(id = "cancel") {
    return this.button("Cancel", "やめる", id, () => {
      if (this.writing === null) this.close(null);
      else {
        this.writingExit = "cancel";
        this.game.draw.cancel();
      }
    });
  }

  private swatches(en: string, ja: string, group: "bg" | "fg" | "ink", colours: readonly { hex: string; en: string; ja: string }[]) {
    return h("fieldset", { class: "gfx-sign-swatches", "data-test": `gfx-sign-${group}` },
      h("legend", {}, en, japanese(ja)),
      ...colours.map((colour) => h("button", {
        type: "button", style: `--swatch:${colour.hex}`, title: `${colour.en} / ${colour.ja}`,
        "data-swatch": group, "data-colour": colour.hex, "aria-label": `${en}: ${colour.en}`,
        "aria-pressed": String((group === "ink" ? this.crayon : this.draft[group]) === colour.hex),
        onclick: () => {
          audio.click();
          if (group === "ink") {
            this.crayon = colour.hex;
            this.selectTool("pen");
            this.syncSwatches();
          } else this.setColours(group === "bg" ? colour.hex : this.draft.bg, group === "fg" ? colour.hex : this.draft.fg);
        }
      }))
    );
  }

  private syncSwatches() {
    this.panel.querySelectorAll<HTMLButtonElement>("[data-swatch]").forEach((b) => {
      const group = b.dataset.swatch;
      const hex = group === "ink" ? this.crayon : group === "bg" ? this.draft.bg : this.draft.fg;
      b.setAttribute("aria-pressed", String(b.dataset.colour === hex));
    });
  }

  private setColours(bg: string, fg: string) {
    if (/^#[\da-f]{6}$/i.test(bg)) this.draft.bg = bg;
    if (/^#[\da-f]{6}$/i.test(fg)) this.draft.fg = fg;
    this.syncSwatches();
    this.refreshPreview();
  }

  private layoutControls() {
    const fraction = () => this.draft.textSize === "fill" ? 1 : this.draft.textSize;
    const size = h("input", {
      id: "gfx-sign-size", "data-test": "gfx-sign-size", type: "range", min: SIGN_TEXT_MIN, max: 1, step: 0.01, value: fraction()
    });
    const presets = [
      ["Small", "ちいさい", "small", 0.34], ["Medium", "ふつう", "medium", SIGN_TEXT_DEFAULT],
      ["Large", "おおきい", "large", 0.8], ["Fill Sign", "かんばん いっぱい", "fill", "fill"]
    ] as const;
    const setSize = (value: typeof this.draft.textSize) => {
      this.draft.textSize = value;
      size.value = String(fraction());
      buttons.forEach((b, i) => b.setAttribute("aria-pressed", String(presets[i][3] === value)));
      this.moveName(0, 0);
    };
    const buttons = presets.map(([en, ja, id, value]) => {
      const button = this.button(en, ja, id, () => setSize(value));
      button.setAttribute("aria-pressed", String(this.draft.textSize === value));
      return button;
    });
    size.addEventListener("input", () => setSize(size.valueAsNumber));
    const moves: [string, string, number, number][] = [
      ["←", "Left", -0.035, 0], ["↑", "Up", 0, -0.08], ["↓", "Down", 0, 0.08], ["→", "Right", 0.035, 0]
    ];
    return h("fieldset", { class: "gfx-sign-layout" }, h("legend", {}, "Move and resize", japanese("いち・おおきさ")),
      h("div", { class: "gfx-sign-arrows" }, ...moves.map(([arrow, name, dx, dy]) => h("button", {
        type: "button", "aria-label": `Move name ${name.toLowerCase()}`,
        onclick: () => { audio.click(); this.moveName(dx, dy); }
      }, arrow))),
      h("label", { for: size.id }, "Size", japanese("おおきさ")), size,
      h("div", { class: "gfx-sign-presets" }, ...buttons)
    );
  }

  private moveName(dx: number, dy: number) {
    const g = this.preview?.getContext("2d");
    if (!g) return;
    const { x, y, s } = this.draft.layout;
    const next = { ...this.draft, layout: { x: x + dx, y: y + dy, s } };
    const { layout } = composedSignLayout(g, next, BOARD_WIDTH, BOARD_HEIGHT);
    this.draft.layout = { x: layout.x, y: layout.y, s };
    this.refreshPreview();
  }

  private selectTool(tool: typeof this.tool) {
    this.tool = tool;
    this.panel.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((b) => {
      b.setAttribute("aria-pressed", String(b.dataset.tool === tool));
    });
    this.preview?.classList.toggle("eraser", tool === "eraser");
  }

  private inkTools(onChange: () => void) {
    const canvas = h("canvas", {
      width: BOARD_WIDTH, height: BOARD_HEIGHT, "data-test": "gfx-sign-paper", "aria-label": "Draw your sign",
      class: this.tool === "eraser" ? "eraser" : ""
    });
    this.preview = canvas;
    const board = h("div", { class: "gfx-sign-board drawing", "data-test": "gfx-sign-preview" }, canvas);
    let current: DrawnStroke | undefined;
    let pointer: number | undefined;
    let before: DrawnStroke[] | undefined;
    let previous: Point | undefined;
    const update = () => {
      undo.disabled = !this.undoStack.length;
      onChange();
      this.refreshPreview();
    };
    const undo = this.button("Undo", "もどす", "undo", () => {
      const snapshot = this.undoStack.pop();
      if (snapshot) this.strokes = snapshot;
      update();
    });
    undo.disabled = !this.undoStack.length;
    const pen = this.button("Pen", "ペン", "pen", () => this.selectTool("pen"));
    const eraser = this.button("Eraser", "けしゴム", "eraser", () => this.selectTool("eraser"));
    for (const [b, tool] of [[pen, "pen"], [eraser, "eraser"]] as const) {
      b.dataset.tool = tool;
      b.setAttribute("aria-pressed", String(tool === this.tool));
    }
    const widths: [string, string, number][] = [
      ["Thin", "ほそい", PEN_WIDTHS.thin], ["Medium", "ふつう", PEN_WIDTHS.medium],
      ["Thick", "ふとい", PEN_WIDTHS.thick], ["Extra thick", "とても ふとい", PEN_WIDTHS.extra]
    ];
    const picker = h("fieldset", { class: "gfx-sign-widths" }, h("legend", {}, "Pen width", japanese("ペンの ふとさ")));
    for (const [en, ja, width] of widths) {
      picker.append(h("button", {
        type: "button", "data-width": width, "aria-label": en, title: `${en} / ${ja}`,
        "aria-pressed": String(this.penWidth === width),
        onclick: () => {
          audio.click();
          this.penWidth = width;
          this.selectTool("pen");
          picker.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.width) === width)));
        }
      }, h("i", { style: `--pen-dot:${width}px` })));
    }
    const point = (event: PointerEvent): Point => {
      const rect = canvas.getBoundingClientRect();
      return [
        Math.max(0, Math.min(BOARD_WIDTH, (event.clientX - rect.left) * BOARD_WIDTH / rect.width)),
        Math.max(0, Math.min(BOARD_HEIGHT, (event.clientY - rect.top) * BOARD_HEIGHT / rect.height))
      ];
    };
    const changeStrokes = (strokes: DrawnStroke[]) => {
      if (before) this.undoStack.push(before);
      before = undefined;
      this.strokes = strokes;
      update();
    };
    const erase = (a: Point, b: Point) => {
      const deltaX = b[0] - a[0], deltaY = b[1] - a[1];
      const steps = Math.max(1, Math.ceil(Math.hypot(deltaX, deltaY) / 12));
      const points = Array.from({ length: steps }, (_, i): Point => [
        a[0] + deltaX * (i + 1) / steps, a[1] + deltaY * (i + 1) / steps
      ]);
      const remaining = this.strokes.filter((s) => !points.some((p) => strokeNear(s, p, 14)));
      if (remaining.length !== this.strokes.length) changeStrokes(remaining);
    };
    canvas.addEventListener("pointerdown", (event) => {
      if (pointer !== undefined || event.button !== 0) return;
      event.preventDefault();
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      before = this.strokes;
      const p = point(event);
      if (this.tool === "eraser") {
        previous = p;
        erase(p, p);
      } else {
        current = { color: this.crayon, points: [p], width: this.penWidth };
        changeStrokes([...this.strokes, current]);
      }
    });
    canvas.addEventListener("pointermove", (event) => {
      if (event.pointerId !== pointer) return;
      const p = point(event);
      if (previous) {
        erase(previous, p);
        previous = p;
      }
      if (!current) return;
      const last = current.points[current.points.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return;
      current.points.push(p);
      this.refreshPreview();
    });
    canvas.addEventListener("lostpointercapture", () => {
      current = undefined;
      pointer = undefined;
      before = undefined;
      previous = undefined;
    });
    const tools = h("div", { class: "gfx-sign-ink-tools" },
      this.swatches("Crayons", "クレヨン", "ink", CRAYONS), picker,
      h("div", { class: "gfx-sign-ink-actions" }, pen, eraser, undo)
    );
    return { board, tools };
  }

  private refreshPreview() {
    if (!this.preview || this.previewFrame) return;
    this.previewFrame = window.requestAnimationFrame(() => {
      this.previewFrame = 0;
      this.paintPreview();
    });
  }

  private currentDesign(): SignDesign {
    const { draft } = this;
    const ink = cropSignInk({ strokes: this.strokes }, BOARD_WIDTH, BOARD_HEIGHT);
    return {
      ...draft, layout: { ...draft.layout },
      letters: this.letterBoxes.map((box) => draft.method === "letters" && box.kind === "handwritten" ? box.art : null),
      free: freeSignArt(ink, BOARD_WIDTH, BOARD_HEIGHT)
    };
  }

  private paintPreview() {
    if (this.preview) renderSign(this.currentDesign(), BOARD_WIDTH, this.preview);
  }

  private confirm() {
    if (this.stage !== "design") return;
    const design = this.currentDesign();
    if (design.free || design.name.trim()) this.close(design);
  }

  private close(design: SignDesign | null) {
    window.cancelAnimationFrame(this.previewFrame);
    this.veil.remove();
    this.game.engine.renderEvery = 1;
    delete (window as SignTestWindow).__ms_gfxSign;
    this.resolve(design);
  }

  private injectLetter(drawing: Drawing) {
    if (this.writing === null || !this.game.draw.isOpen) return;
    const box = bounds(drawing.strokes.map((stroke) => stroke.points));
    if (!box) return;
    const r = this.game.draw.canvasRect;
    const w = box.maxX - box.minX, height = box.maxY - box.minY;
    const scale = Math.min(r.width * 0.65 / Math.max(1, w), r.height * 0.65 / Math.max(1, height));
    this.game.draw.inject({ strokes: drawing.strokes.map((stroke) => ({
      ...stroke, points: stroke.points.map(([x, y]) => [
        (r.width - w * scale) / 2 + (x - box.minX) * scale,
        (r.height - height * scale) / 2 + (y - box.minY) * scale
      ])
    })) });
    this.game.draw.pressFinish();
  }

  private hooks() {
    return {
      state: () => {
        const g = this.preview?.getContext("2d");
        const fit = g && composedSignLayout(g, this.draft, BOARD_WIDTH, BOARD_HEIGHT).fit;
        return {
          stage: this.stage, name: this.draft.name, method: this.draft.method, letters: this.letterBoxes.map((box) => box.kind),
          writing: this.writing, reuse: this.reuse?.to ?? null, freeStrokes: this.strokes.length,
          bg: this.draft.bg, fg: this.draft.fg, layout: { ...this.draft.layout }, textSize: this.draft.textSize,
          fontSize: fit?.fontSize ?? 0
        };
      },
      injectLetter: (drawing: Drawing) => this.injectLetter(drawing),
      setColours: (bg: string, fg: string) => this.setColours(bg, fg)
    };
  }
}

type SignTestWindow = Window & { __ms_gfxSign?: ReturnType<SignDesigner["hooks"]> };

export function designSign(game: Game, near: Spot): Promise<SignDesign | null> {
  return new Promise((resolve) => { new SignDesigner(game, near, resolve); });
}
