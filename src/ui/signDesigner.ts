import { audio } from "../audio/audio.ts";
import { artFromDrawing, renderArt } from "../draw/art.ts";
import { CRAYONS, DEFAULT_WIDTH, INK, PEN_WIDTHS, type Drawing, type DrawnStroke } from "../draw/drawing.ts";
import type { Game } from "../game/game.ts";
import { SIGN_NAME_MAX, type SignDesign, type SignMethod } from "../game/save.ts";
import { renderSign } from "../graphics/signArt.ts";
import {
  SIGN_EXAMPLES, canWriteSignLetter, clampSignLayout, cleanSignName, cropSignInk, finishSignLetters,
  freeSignArt, reusableLetter, reuseSignLetter, signLetterBoxes, signScaleRange, type SignLetter
} from "../graphics/signDesigner.ts";
import { bounds, type Point } from "../recognition/strokes.ts";
import type { Spot } from "../world/areas/room.ts";
import { GRAPHICS_SIGN_ASPECT } from "../world/areas/townLayout.ts";
import { h } from "./dom.ts";
import "./signDesigner.css";

type Stage = "choose" | "examples" | "name" | "method" | "letters" | "free" | "design";
type InkLayer = "free" | "decoration";
type ResolveSign = (design: SignDesign) => void;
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
  private stage: Stage = "choose";
  private readonly panel = h("section", { class: "card gfx-sign-card", role: "dialog", "aria-modal": "true", "aria-labelledby": "gfx-sign-title" });
  private readonly veil = h("div", { class: "modal-veil gfx-sign-veil", "data-test": "gfx-sign" }, this.panel);
  private preview: HTMLCanvasElement | null = null;
  private input: HTMLInputElement | null = null;
  private size: HTMLInputElement | null = null;
  private previewFrame = 0;
  private letterBoxes: SignLetter[] = [];
  private writing: number | null = null;
  private reuse: { from: number; to: number } | null = null;
  private finishAfterWriting = false;
  private closed = false;
  private readonly drawLayers: Record<InkLayer, DrawnStroke[]> = { free: [], decoration: [] };
  private crayon = INK.hex;
  private penWidth: number = DEFAULT_WIDTH;
  private readonly draft: SignDesign = {
    method: "typed", name: "", letters: [], free: null, deco: null, decoAt: null,
    bg: BACKGROUNDS[0].hex, fg: INK.hex, layout: { x: 0.5, y: 0.5, s: 1 }
  };

  constructor(private readonly game: Game, private readonly near: Spot, private readonly resolve: ResolveSign) {
    this.game.ui.append(this.veil);
    this.game.focus(this.near.view);
    this.game.dialogue.hide();
    this.game.engine.setLensShift(0);
    this.game.engine.renderEvery = 2;
    this.show("choose");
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
    this.input = null;
    this.size = null;
    window.cancelAnimationFrame(this.previewFrame);
    this.previewFrame = 0;
    const content = {
      choose: () => this.chooseName(), examples: () => this.chooseExample(), name: () => this.nameStep(),
      method: () => this.methodStep(), letters: () => this.lettersStep(), free: () => this.freeStep(),
      design: () => this.designStep()
    }[stage]();
    this.panel.replaceChildren(...content);
    this.paintPreview();
    const focus = focusTest ? this.panel.querySelector<HTMLElement>(`[data-test="${focusTest}"]`) : null;
    (focus ?? this.input ?? this.panel.querySelector<HTMLElement>(".gfx-sign-choices button, .gfx-sign-actions button:not(:disabled)"))?.focus();
  }

  private chooseName() {
    return [this.title("What is your shop's name?", "おみせの なまえは？"),
      h("div", { class: "gfx-sign-choices" },
        this.button("Make My Own Name", "じぶんで なまえを つくる", "choose-own", () => this.openName(), "primary"),
        this.button("Choose an Example", "れいから えらぶ", "choose-examples", () => this.show("examples")),
        this.button("Draw My Sign Freely", "じゆうに かく", "choose-free", () => this.chooseMethod("free"))
      )];
  }

  private chooseExample() {
    const choices = SIGN_EXAMPLES.map((name) => {
      const b = this.button(name, "", "example", () => { this.setName(name); this.openName(); });
      b.dataset.name = name;
      return b;
    });
    return [this.title("Choose an Example", "れいから えらぶ"),
      h("p", { class: "gfx-sign-note" }, "You can change the name!", japanese("えらんだ あとで なまえを かえられるよ！")),
      h("div", { class: "gfx-sign-choices gfx-sign-examples" }, ...choices),
      this.actions(this.back(() => this.show("choose")))];
  }

  private nameInput(label: string, ja: string, onChange: () => void, onEnter?: () => void) {
    const field = h("input", {
      type: "text", "data-test": "gfx-sign-name", id: "gfx-sign-name", value: this.draft.name,
      autocomplete: "off", autocapitalize: "off", spellcheck: "false", inputmode: "text"
    });
    this.input = field;
    const count = h("output", { for: field.id, class: "gfx-sign-count" });
    const updateCount = () => { count.value = `${this.draft.name.length} / ${SIGN_NAME_MAX}`; };
    updateCount();
    field.addEventListener("input", () => {
      const caret = field.selectionStart ?? field.value.length;
      const left = cleanSignName(field.value.slice(0, caret)).length;
      this.setName(field.value);
      if (field.value !== this.draft.name) {
        field.value = this.draft.name;
        field.setSelectionRange(left, left);
      }
      updateCount();
      onChange();
      this.refreshPreview();
    });
    if (onEnter) field.addEventListener("keydown", (event) => {
      if (event.key === "Enter") onEnter();
    });
    return h("div", { class: "gfx-sign-field" }, h("label", { for: field.id }, label, japanese(ja)), field, count);
  }

  private setName(name: string) {
    const clean = cleanSignName(name);
    this.letterBoxes = signLetterBoxes(clean, this.draft.name, this.letterBoxes);
    this.draft.name = clean;
    this.draft.layout = clampSignLayout(clean, this.draft.method, this.draft.layout);
  }

  private openName() {
    if (this.draft.method === "free") {
      this.draft.method = "typed";
      this.draft.layout = { x: 0.5, y: 0.5, s: 1 };
    }
    this.show("name");
  }

  private nameStep() {
    const next = () => { if (this.draft.name.trim()) this.show("method"); };
    const button = this.button("Next", "つぎへ", "next", next, "primary");
    const sync = () => { button.disabled = !this.draft.name.trim(); };
    sync();
    return [this.title("Make My Own Name", "じぶんで なまえを つくる"),
      this.nameInput("Shop name", "おみせの なまえ", sync, next),
      this.board(),
      this.actions(this.back(() => this.show("choose")), button)];
  }

  private methodStep() {
    return [this.title("How do you want the letters?", "どんな もじに する？"),
      this.board(),
      h("div", { class: "gfx-sign-choices" },
        this.button("Write them myself", "じぶんで かく", "letters", () => this.chooseMethod("letters"), "primary"),
        this.button("Magic letters", "まほうの もじ", "typed", () => this.chooseMethod("typed"))
      ), this.actions(this.back(() => this.show("name")))];
  }

  private chooseMethod(method: SignMethod) {
    if (this.closed || this.writing !== null || (method !== "free" && !this.draft.name.trim())) return;
    if (this.draft.method !== method) {
      this.draft.layout = { x: 0.5, y: method === "free" ? 0.875 : 0.5, s: 1 };
    }
    this.draft.method = method;
    if (method === "letters") {
      this.show("letters");
      this.nextLetter();
    } else this.show(method === "free" ? "free" : "design");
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
      this.actions(this.back(() => { this.reuse = null; this.show("method"); }),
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
    const writingHeader = this.game.draw.veil.querySelector(".draw-head");
    writingHeader?.insertBefore(magic, writingHeader.querySelector("[data-test=draw-close]"));
    try {
      const result = await this.game.writeGlyph(this.draft.name[i], this.near, { cancellable: true });
      const drawing = result?.drawings[0];
      if (drawing?.strokes.length) this.letterBoxes[i] = { kind: "handwritten", art: artFromDrawing(drawing) };
      this.writing = null;
      this.veil.hidden = false;
      this.game.engine.renderEvery = 2;
      if (this.finishAfterWriting) {
        this.finishAfterWriting = false;
        this.finishWithMagic();
      } else {
        this.show("letters");
        if (result) this.nextLetter();
      }
    } finally {
      magic.remove();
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
      this.finishAfterWriting = true;
      this.game.draw.cancel();
      return;
    }
    this.letterBoxes = finishSignLetters(this.letterBoxes);
    this.reuse = null;
    this.show("design");
  }

  private freeStep() {
    const next = this.button("Next", "つぎへ", "next", () => { if (this.drawLayers.free.length) this.show("design"); }, "primary");
    const sync = () => { next.disabled = this.drawLayers.free.length === 0; };
    sync();
    const { board, tools } = this.inkTools("free", sync);
    return [this.title("Draw your sign!", "かんばんを じゆうに かこう"),
      board, tools,
      this.nameInput("Optional label", "なまえを つけても いいよ", () => {}),
      this.actions(this.back(() => this.show("choose")), next)];
  }

  private designStep() {
    const { board, tools } = this.inkTools("decoration");
    const hasText = !!this.draft.name.trim();
    return [this.title("Decorate your sign", "かんばんを かざろう"),
      h("p", { class: "gfx-sign-note" }, "Draw decorations right on the sign.", japanese("かんばんに すきな かざりを かこう。")),
      board, tools,
      h("div", { class: "gfx-sign-design-controls" },
        this.swatches("Background", "はいけい", "bg", BACKGROUNDS),
        hasText ? this.swatches("Text colour", "もじの いろ", "fg", [WHITE, ...CRAYONS]) : null,
        hasText ? this.layoutControls() : null
      ),
      this.actions(
        this.back(() => this.show(this.draft.method === "free" ? "free" : this.draft.method === "letters" ? "letters" : "method")),
        this.button("Confirm", "これで けってい", "confirm", () => this.confirm(), "primary")
      )];
  }

  private board(layer?: InkLayer) {
    const canvasTest = layer === "free" ? "gfx-sign-free-paper" : layer === "decoration" ? "gfx-sign-deco-paper" : null;
    const canvas = h("canvas", {
      width: BOARD_WIDTH, height: BOARD_HEIGHT, "data-test": canvasTest,
      "aria-label": layer === "free" ? "Draw your sign" : layer === "decoration" ? "Draw decorations" : "Sign preview"
    });
    this.preview = canvas;
    return h("div", { class: `gfx-sign-board${layer ? " drawing" : ""}`, "data-test": "gfx-sign-preview" }, canvas);
  }

  private actions(...buttons: HTMLButtonElement[]) {
    return h("div", { class: "gfx-sign-actions" }, ...buttons);
  }

  private back(action: () => void) {
    return this.button("Back", "もどる", "back", action);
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
          if (group === "ink") this.crayon = colour.hex;
          else this.setColours(group === "bg" ? colour.hex : this.draft.bg, group === "fg" ? colour.hex : this.draft.fg);
          this.syncSwatches();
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
    const range = signScaleRange(this.draft.name, this.draft.method);
    const size = h("input", {
      id: "gfx-sign-size", type: "range", min: range.min, max: range.max, step: "any", value: this.draft.layout.s,
      oninput: (event: Event) => this.setLayout({ ...this.draft.layout, s: Number((event.target as HTMLInputElement).value) })
    });
    this.size = size;
    const moves: [string, string, number, number][] = [
      ["←", "Left", -0.035, 0], ["↑", "Up", 0, -0.08], ["↓", "Down", 0, 0.08], ["→", "Right", 0.035, 0]
    ];
    return h("fieldset", { class: "gfx-sign-layout" }, h("legend", {}, "Move and resize", japanese("いち・おおきさ")),
      h("div", { class: "gfx-sign-arrows" }, ...moves.map(([arrow, name, dx, dy]) => h("button", {
        type: "button", "aria-label": `Move name ${name.toLowerCase()}`,
        onclick: () => {
          audio.click();
          const { x, y, s } = this.draft.layout;
          this.setLayout({ x: x + dx, y: y + dy, s });
        }
      }, arrow))),
      h("label", { for: size.id }, "Size", japanese("おおきさ")), size
    );
  }

  private setLayout(layout: SignDesign["layout"]) {
    this.draft.layout = clampSignLayout(this.draft.name, this.draft.method, layout);
    if (this.size) this.size.value = String(this.draft.layout.s);
    this.refreshPreview();
  }

  private inkTools(layer: InkLayer, onChange?: () => void) {
    const board = this.board(layer);
    const canvas = this.preview!;
    const strokes = this.drawLayers[layer];
    let current: DrawnStroke | undefined;
    let pointer: number | undefined;
    const update = () => {
      undo.disabled = clear.disabled = strokes.length === 0;
      onChange?.();
      this.refreshPreview();
    };
    const undo = this.button("Undo", "もどす", `${layer}-undo`, () => { strokes.pop(); current = undefined; update(); });
    const clear = this.button("Clear", "けす", `${layer}-clear`, () => { strokes.length = 0; current = undefined; update(); });
    undo.disabled = clear.disabled = strokes.length === 0;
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
    canvas.addEventListener("pointerdown", (event) => {
      if (pointer !== undefined || event.button !== 0) return;
      event.preventDefault();
      pointer = event.pointerId;
      canvas.setPointerCapture(pointer);
      current = { color: this.crayon, points: [point(event)], width: this.penWidth };
      strokes.push(current);
      update();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!current || event.pointerId !== pointer) return;
      const p = point(event);
      const last = current.points[current.points.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) < 1.5) return;
      current.points.push(p);
      this.refreshPreview();
    });
    canvas.addEventListener("lostpointercapture", () => { current = undefined; pointer = undefined; });
    const tools = h("div", { class: "gfx-sign-ink-tools" },
      this.swatches("Crayons", "クレヨン", "ink", CRAYONS), picker,
      h("div", { class: "gfx-sign-ink-actions" }, undo, clear)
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
    const free = draft.method === "free" ? cropSignInk({ strokes: this.drawLayers.free }, BOARD_WIDTH, BOARD_HEIGHT) : null;
    const deco = cropSignInk({ strokes: this.drawLayers.decoration }, BOARD_WIDTH, BOARD_HEIGHT);
    return {
      ...draft, layout: { ...draft.layout },
      letters: this.letterBoxes.map((box) => draft.method === "letters" && box.kind === "handwritten" ? box.art : null),
      free: freeSignArt(free, BOARD_WIDTH, BOARD_HEIGHT), deco: deco?.art ?? null, decoAt: deco?.at ?? null
    };
  }

  private paintPreview() {
    if (!this.preview) return;
    const design = this.currentDesign();
    if (this.stage === "name" || this.stage === "method") design.method = "typed";
    if (this.stage === "free") {
      // Keep the drawing under the pointer while editing the full-width paper.
      const ink = cropSignInk({ strokes: this.drawLayers.free }, BOARD_WIDTH, BOARD_HEIGHT);
      design.free = null;
      design.deco = ink?.art ?? null;
      design.decoAt = ink?.at ?? null;
    }
    renderSign(design, BOARD_WIDTH, this.preview);
  }

  private confirm() {
    if (this.stage !== "design" || this.closed) return;
    const design = this.currentDesign();
    if (design.method === "free" ? !design.free : !design.name.trim()) return;
    this.closed = true;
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
      state: () => ({
        stage: this.stage, name: this.draft.name, method: this.draft.method, letters: this.letterBoxes.map((box) => box.kind),
        writing: this.writing, reuse: this.reuse?.to ?? null, freeStrokes: this.drawLayers.free.length,
        decorationStrokes: this.drawLayers.decoration.length, bg: this.draft.bg, fg: this.draft.fg, layout: { ...this.draft.layout }
      }),
      setName: (name: string) => {
        if (this.stage === "choose") this.openName();
        if (!this.input) return;
        this.input.value = name;
        this.input.dispatchEvent(new Event("input"));
      },
      chooseMethod: (method: SignMethod) => this.chooseMethod(method),
      selectLetter: (i: number) => this.selectLetter(i),
      injectLetter: (drawing: Drawing) => this.injectLetter(drawing),
      useAgain: () => this.useAgain(),
      finishWithMagic: () => this.finishWithMagic(),
      setColours: (bg: string, fg: string) => this.setColours(bg, fg),
      confirm: () => this.confirm()
    };
  }
}

type SignTestWindow = Window & { __ms_gfxSign?: ReturnType<SignDesigner["hooks"]> };

export function designSign(game: Game, near: Spot): Promise<SignDesign> {
  return new Promise((resolve) => { new SignDesigner(game, near, resolve); });
}
