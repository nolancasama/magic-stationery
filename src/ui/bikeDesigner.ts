import { audio } from "../audio/audio.ts";
import { renderArt, type Art, type ArtStroke } from "../draw/art.ts";
import { CRAYONS, DEFAULT_WIDTH, INK, PEN_WIDTHS } from "../draw/drawing.ts";
import { wheelOutline } from "../game/bike/contour.ts";
import { eraseArt } from "../game/bike/erase.ts";
import {
  BIKE_CANVAS_HEIGHT, BIKE_CANVAS_WIDTH, DEFAULT_BARS, DEFAULT_SEAT, FRONT_HUB, REAR_HUB,
  bikeCrank, bikeRegionSplit, bikeSteering, handlebarRegion, type PlacementRegion
} from "../game/bike/layout.ts";
import { sample } from "../game/bike/physics.ts";
import { validate, type Problem, type Validation } from "../game/bike/validate.ts";
import type { BikeDesign, P } from "../game/postgame.ts";
import { h } from "./dom.ts";
import "./bikeDesigner.css";

type Stage = 1 | 2 | 3;
type Wheel = "rear" | "front";
type Layer = Wheel | "frame";
type Handle = Wheel | "seat" | "bars";
type Fitting = "seat" | "bars";
type Gesture =
  | { kind: "ink"; id: number; layer: Layer; stroke: ArtStroke; latched: boolean }
  | { kind: "erase"; id: number; layer: Layer; last: P; changed: boolean; latched: boolean }
  | { kind: "handle"; id: number; handle: Handle; offset: P };

interface InkLayer {
  art: Art;
  undo: { art: Art; hub?: P; override?: P }[];
}

interface DesignerOptions {
  design?: BikeDesign;
  touchpadPen?: boolean;
  onTouchpadToggle?: (on: boolean) => void;
  signal?: AbortSignal;
  /** Start at a particular step for a debug view of an existing design. */
  stage?: Stage;
  showProblems?: boolean;
}

const STEPS = {
  1: ["Draw the wheels!", "タイヤを かこう！", "Draw a closed outline on each side. Drag the dots to move the hubs.", "りょうがわに つながった わを かこう。 てんを うごかすと タイヤの ちゅうしんを えらべるよ。"],
  2: ["Draw the frame!", "フレームを かこう！", "Draw only the frame. Don't draw the seat or handlebars. You'll add them next!", "フレームだけ かこう！サドルと ハンドルは かかないでね。つぎに うごかして つけるよ！"],
  3: ["Seat and handlebars", "サドルと ハンドル", "Drag the seat and handlebars onto your frame!", "サドルと ハンドルを フレームの うえに うごかそう！"]
};
/** Stage 2 example (2026-12-07): two wheels and a frame, no seat or handlebars. A guide, not a template. */
const FRAME_EXAMPLE = `<svg viewBox="0 0 100 60" aria-hidden="true">
  <g fill="none" stroke="#8a94a6" stroke-width="3"><circle cx="20" cy="40" r="16"/><circle cx="80" cy="40" r="16"/></g>
  <g fill="none" stroke="#e5533d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    <path d="M20 40 L46 42 L40 18 L70 18 L80 40 M46 42 L70 18 M20 40 L40 18"/></g>
  <g fill="#3c4a5c"><circle cx="20" cy="40" r="2.5"/><circle cx="80" cy="40" r="2.5"/></g></svg>`;
const HANDLES: Record<Handle, [string, string]> = {
  rear: ["Rear hub", "うしろの タイヤの ちゅうしん"], front: ["Front hub", "まえの タイヤの ちゅうしん"],
  seat: ["Seat", "サドル"], bars: ["Handlebars", "ハンドル"]
};
const FITTINGS = ["seat", "bars"] as const;
const LAYER_LABELS: Record<Layer, [string, string]> = {
  rear: ["Rear Wheel", "うしろの タイヤ"], front: ["Front Wheel", "まえの タイヤ"], frame: ["Frame", "フレーム"]
};
const ja = (label: string) => h("span", { class: "ja", lang: "ja" }, label);
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

interface LabelBox extends P { w: number; h: number }

function overlaps(a: LabelBox, b: LabelBox, gap = 0) {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

/** A full-screen editor over the caller's scene. The caller can then run the test ride. */
export function openBikeDesigner(parent: HTMLElement, options: DesignerOptions = {}): Promise<BikeDesign | null> {
  if (options.signal?.aborted) return Promise.resolve(null);
  return new Promise((resolve) => new BikeDesigner(parent, options, resolve));
}

class BikeDesigner {
  private readonly dialog = h("dialog", { class: "card bike-designer", "aria-labelledby": "bike-heading", "data-test": "bike-designer" });
  private readonly canvas = h("canvas", { "data-test": "bike-canvas", tabindex: "0", "aria-label": "Bicycle drawing canvas" });
  private readonly board = h("div", { class: "bike-board" }, this.canvas);
  private readonly preview = h("canvas", { "aria-label": "Current bike viewed from the side" });
  private readonly problems = h("div", { class: "bike-problems", "data-test": "bike-problems", "aria-live": "polite" });
  private readonly metrics = h("div", { class: "bike-metrics", "data-test": "bike-metrics", hidden: true });
  private readonly padHint = h("p", { class: "bike-pad-hint", "aria-live": "polite" });
  private readonly paint = this.canvas.getContext("2d")!;
  private readonly previewPaint = this.preview.getContext("2d")!;
  private readonly w: number;
  private readonly ht: number;
  private readonly scale: number;
  private readonly layers: Record<Layer, InkLayer>;
  private readonly hubs: Record<Wheel, P>;
  private readonly hubOverrides: Partial<Record<Wheel, P>> = {};
  private seat: P;
  private bars: P;
  private readonly handles: Record<Handle, HTMLButtonElement>;
  private readonly labels: Record<Fitting, HTMLSpanElement>;
  private readonly boardResize = new ResizeObserver(() => { if (this.stage === 3) this.schedulePaint(); });
  private placement: { wheels: Validation["wheels"]; seat: PlacementRegion; bars: PlacementRegion; forSeat: P } | null = null;
  private readonly filledArt: Partial<Record<Layer, { art: Art; canvas: HTMLCanvasElement }>> = {};
  private stage: Stage;
  private help = false;
  private checked: boolean;
  private engineering = false;
  private touchpad: boolean;
  private color: string = INK.hex;
  private width: number = DEFAULT_WIDTH;
  private tool: "pen" | "eraser" = "pen";
  private eraserRadius = 24;
  private cursor: P | null = null;
  private gesture: Gesture | null = null;
  private raf = 0;
  private visibleProblems: Problem[] = [];
  private readonly endButton = this.button("Test Ride!", "ためしてみよう！", "test-ride", () => {
    this.finish();
    const design = this.design();
    if (validate(design).status !== "incomplete") this.close(design);
  }, "primary");

  constructor(parent: HTMLElement, private readonly options: DesignerOptions, private readonly resolve: (design: BikeDesign | null) => void) {
    const design = options.design && structuredClone(options.design);
    this.w = design?.frame.w ?? BIKE_CANVAS_WIDTH;
    this.ht = design?.frame.h ?? BIKE_CANVAS_HEIGHT;
    this.scale = this.w / BIKE_CANVAS_WIDTH;
    this.canvas.width = Math.ceil(this.w);
    this.canvas.height = Math.ceil(this.ht);
    this.preview.width = 264;
    this.preview.height = Math.max(1, Math.round(this.preview.width * this.ht / this.w));
    this.layers = {
      rear: { art: design?.rear.art ?? this.blank(), undo: [] },
      front: { art: design?.front.art ?? this.blank(), undo: [] },
      frame: { art: design?.frame ?? this.blank(), undo: [] }
    };
    this.hubs = { rear: this.guidePoint(REAR_HUB), front: this.guidePoint(FRONT_HUB) };
    if (design) {
      this.hubOverrides.rear = design.rear.hub;
      this.hubOverrides.front = design.front.hub;
    }
    this.seat = design?.seat ?? this.guidePoint(DEFAULT_SEAT);
    this.bars = design?.bars ?? this.guidePoint(DEFAULT_BARS);
    this.handles = {
      rear: this.marker("rear"), front: this.marker("front"), seat: this.marker("seat"), bars: this.marker("bars")
    };
    this.labels = { seat: this.fittingLabel("seat"), bars: this.fittingLabel("bars") };
    this.stage = options.stage ?? 1;
    this.checked = options.showProblems ?? false;
    this.touchpad = options.touchpadPen ?? false;
    this.updateHub("rear");
    this.updateHub("front");
    this.bindBoard();
    this.dialog.addEventListener("cancel", (event) => { event.preventDefault(); this.close(null); });
    options.signal?.addEventListener("abort", this.abort, { once: true });
    parent.append(this.dialog);
    this.show(this.stage);
    this.dialog.showModal();
    if (this.stage === 3) this.positionLabels();
    this.boardResize.observe(this.board);
  }

  private blank(): Art {
    return { w: this.w, h: this.ht, lw: DEFAULT_WIDTH * this.scale, strokes: [] };
  }

  private design(): BikeDesign {
    return {
      rear: { art: this.layers.rear.art, hub: this.hubs.rear },
      front: { art: this.layers.front.art, hub: this.hubs.front },
      frame: this.layers.frame.art, seat: this.seat, bars: this.bars
    };
  }

  private guidePoint(point: P): P {
    return { x: point.x * this.scale, y: point.y * this.ht / BIKE_CANVAS_HEIGHT };
  }

  private button(en: string, translation: string, name: string, action: () => void, variant = "") {
    return h("button", {
      type: "button", class: `bike-button ${variant}`, "data-test": `bike-${name}`,
      onclick: () => { audio.unlock(); audio.click(); action(); }
    }, en, ja(translation));
  }

  private marker(handle: Handle) {
    const [label, translation] = HANDLES[handle];
    const marker = h("button", {
      type: "button", class: "bike-handle", "data-handle": handle, "data-test": `bike-${handle}-handle`,
      title: `${label} / ${translation}`, "aria-label": `Move ${label.toLowerCase()}`
    });
    marker.addEventListener("keydown", (event) => {
      const offset = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[event.key];
      if (!offset) return;
      event.preventDefault();
      event.stopPropagation();
      const at = this.handlePoint(handle);
      const delta = this.scale * (event.shiftKey ? 10 : 2);
      this.moveHandle(handle, { x: at.x + offset[0] * delta, y: at.y + offset[1] * delta });
      this.refresh();
    });
    this.board.append(marker);
    return marker;
  }

  private fittingLabel(fitting: Fitting) {
    const [label, translation] = HANDLES[fitting];
    const badge = h("span", { class: "bike-fitting-label", "data-test": `bike-${fitting}-label`, "aria-hidden": "true" }, label, " ", ja(translation));
    this.board.append(badge);
    return badge;
  }

  private show(stage: Stage) {
    this.finish();
    this.cursor = null;
    this.stage = stage;
    if (stage === 3) this.checked = true;
    this.dialog.dataset.stage = String(stage);
    const [title, translation, tip, tipJa] = STEPS[stage];
    const help = this.button("Help", "ヒント", "help", () => {
      this.help = !this.help;
      help.setAttribute("aria-pressed", String(this.help));
      this.redraw();
    });
    help.setAttribute("aria-pressed", String(this.help));
    const layers = stage === 1 ? ["rear", "front"] as const : ["frame"] as const;
    const paper = h("div", { class: "bike-paper" }, stage === 3 ? null : h("div", {
      class: "bike-region-headers", "data-test": "bike-region-headers",
      style: { gridTemplateColumns: stage === 1 ? `${100 * bikeRegionSplit(this.w) / this.w}% 1fr` : "1fr" }
    }, ...layers.map((layer) => this.inkActions(layer))), this.board);
    const panel = h("div", { class: "bike-editor" }, paper);
    if (stage !== 3) panel.append(this.penTools(), this.padHint);
    const engineering = this.button("Engineering view", "しくみを みる", "engineering", () => {
      this.engineering = !this.engineering;
      engineering.setAttribute("aria-expanded", String(this.engineering));
      this.refresh();
    });
    engineering.setAttribute("aria-expanded", String(this.engineering));
    engineering.setAttribute("aria-controls", "bike-metrics");
    this.metrics.id = "bike-metrics";
    const sidebar = h("aside", { class: "bike-sidebar" },
      h("figure", { class: "bike-preview" }, h("figcaption", {}, "Bike preview", ja("じてんしゃの プレビュー")), this.preview),
      this.problems, stage === 3 ? engineering : null, this.metrics);
    const back = stage > 1 ? this.button("Back", "もどる", "back", () => this.show(stage === 3 ? 2 : 1)) : null;
    const next = stage < 3
      ? this.button("Next", "つぎへ", "next", () => this.show(stage === 1 ? 2 : 3), "primary")
      : this.endButton;
    this.dialog.replaceChildren(
      h("header", { class: "bike-header" },
        h("div", {}, h("h2", { id: "bike-heading", tabindex: "-1" }, title, ja(translation)), h("p", { "data-test": "bike-tip" }, tip, ja(tipJa))),
        stage === 2 ? h("figure", { class: "bike-frame-example", "data-test": "bike-frame-example" },
          h("div", { html: FRAME_EXAMPLE }), h("figcaption", {}, "Example: any frame shape is OK", ja("れい：どんな かたちでも いいよ"))) : null,
        h("div", { class: "bike-header-actions" }, stage !== 3 ? help : null, this.button("Cancel", "やめる", "cancel", () => this.close(null)))
      ),
      h("div", { class: "bike-workbench" }, panel, sidebar),
      h("footer", { class: "bike-footer" }, back, h("span", { class: "bike-step", "aria-label": `Step ${stage} of 3` }, `${stage} / 3`), next)
    );
    this.refresh();
    if (this.dialog.open) this.dialog.querySelector<HTMLElement>("#bike-heading")?.focus({ preventScroll: true });
  }

  private penTools() {
    const tools = h("div", { class: "bike-pen-tools" });
    const selectTool = (tool: "pen" | "eraser") => {
      this.finish();
      this.tool = tool;
      tools.replaceWith(this.penTools());
      this.refresh();
    };
    const toggles = ([["pen", "✎ Pen", "ペン"], ["eraser", "Eraser", "けしゴム"]] as const).map(([tool, en, translation]) => {
      const button = this.button(en, translation, `tool-${tool}`, () => selectTool(tool));
      if (tool === "eraser") button.prepend(h("i", { class: "bike-eraser-icon", "aria-hidden": "true" }));
      button.setAttribute("aria-pressed", String(this.tool === tool));
      return button;
    });
    const colorPicker = h("input", { type: "color", value: this.color, "aria-label": "Custom pen colour", "data-test": "bike-custom-colour" });
    const swatches = CRAYONS.map((crayon) => h("button", {
      type: "button", class: "bike-swatch", title: `${crayon.en} / ${crayon.ja}`,
      "aria-label": crayon.en, "aria-pressed": String(this.color === crayon.hex),
      style: `--bike-swatch:${crayon.hex}`, "data-test": `bike-ink-${crayon.id}`
    }));
    const selectColor = (color: string) => {
      this.finish();
      this.color = color;
      colorPicker.value = color;
      swatches.forEach((button, i) => button.setAttribute("aria-pressed", String(CRAYONS[i].hex === color)));
      if (this.tool !== "pen") selectTool("pen");
    };
    swatches.forEach((button, i) => button.addEventListener("click", () => selectColor(CRAYONS[i].hex)));
    colorPicker.addEventListener("input", () => selectColor(colorPicker.value));
    const widths = Object.entries(PEN_WIDTHS).map(([name, width]) => h("button", {
      type: "button", class: "bike-width", title: name, "aria-label": `${name} pen`,
      "aria-pressed": String(this.width === width), style: `--bike-width:${width}px`, "data-test": `bike-width-${name}`
    }, h("i")));
    Object.values(PEN_WIDTHS).forEach((width, i) => widths[i].addEventListener("click", () => {
      this.finish();
      this.width = width;
      widths.forEach((button, index) => button.setAttribute("aria-pressed", String(index === i)));
    }));
    const pad = this.button("Touchpad pen", "タッチパッドの ペン", "touchpad", () => {
      this.finish();
      this.touchpad = !this.touchpad;
      pad.setAttribute("aria-pressed", String(this.touchpad));
      this.options.onTouchpadToggle?.(this.touchpad);
      this.updatePadHint();
    });
    pad.setAttribute("aria-pressed", String(this.touchpad));
    const sizes = ([["small", 14, "Small", "ちいさい"], ["medium", 24, "Medium", "ふつう"], ["large", 40, "Large", "おおきい"]] as const).map(([name, radius, en, translation]) => {
      const button = this.button(en, translation, `eraser-${name}`, () => {
        this.finish();
        this.eraserRadius = radius;
        tools.replaceWith(this.penTools());
        this.redraw();
      });
      button.setAttribute("aria-pressed", String(this.eraserRadius === radius));
      return button;
    });
    tools.append(h("div", { role: "group", "aria-label": "Drawing tools" }, ...toggles),
      h("div", { role: "group", "aria-label": "Pen colours", hidden: this.tool !== "pen" }, ...swatches, colorPicker),
      h("div", { role: "group", "aria-label": "Pen widths", hidden: this.tool !== "pen" }, ...widths),
      h("div", { role: "group", "aria-label": "Eraser sizes", hidden: this.tool !== "eraser" }, ...sizes), pad);
    return tools;
  }

  private inkActions(layer: Layer) {
    const [label, translation] = LAYER_LABELS[layer];
    const clear = this.button("Clear", "ぜんぶ けす", `${layer}-clear`, () => {
      this.finish();
      if (!this.layers[layer].art.strokes.length) return;
      this.setInk(layer, this.blank());
      if (layer !== "frame") {
        delete this.hubOverrides[layer];
        this.hubs[layer] = this.guidePoint(layer === "rear" ? REAR_HUB : FRONT_HUB);
      }
      this.refresh();
    });
    return h("div", { class: "bike-ink-actions", role: "group", "aria-label": label, "data-test": `bike-${layer}-header` },
      h("span", { class: "bike-region-title" }, label, " / ", ja(translation)),
      h("div", { class: "bike-region-buttons" }, this.button("Undo", "もどす", `${layer}-undo`, () => this.undo(layer)), clear));
  }

  private setInk(layer: Layer, art: Art) {
    const state = this.layers[layer];
    state.undo.push({ art: state.art, hub: layer === "frame" ? undefined : this.hubs[layer], override: layer === "frame" ? undefined : this.hubOverrides[layer] });
    state.art = art;
    if (layer !== "frame") this.updateHub(layer);
  }

  private undo(layer: Layer) {
    this.finish();
    const state = this.layers[layer];
    const previous = state.undo.pop();
    if (!previous) return;
    state.art = previous.art;
    if (layer !== "frame") {
      this.hubOverrides[layer] = previous.override;
      this.hubs[layer] = previous.hub!;
    }
    this.refresh();
  }

  private updateHub(wheel: Wheel) {
    const override = this.hubOverrides[wheel];
    if (override) this.hubs[wheel] = override;
    else {
      const outline = wheelOutline(this.layers[wheel].art);
      if (outline.ok) this.hubs[wheel] = outline.centroid;
    }
  }

  private handlePoint(handle: Handle) {
    return handle === "rear" || handle === "front" ? this.hubs[handle] : this[handle];
  }

  private markerPoint(handle: Handle): P {
    const at = this.handlePoint(handle);
    if (handle === "rear" || handle === "front" || (at.x >= 0 && at.x <= this.w && at.y >= 0 && at.y <= this.ht)) return at;
    // Keep imported off-paper fittings selectable while reporting their saved position.
    const margin = Math.min(12 * this.scale, this.ht / 2);
    return { x: clamp(at.x, margin, this.w - margin), y: clamp(at.y, margin, this.ht - margin) };
  }

  private moveHandle(handle: Handle, point: P) {
    const margin = Math.min(12 * this.scale, this.ht / 2);
    const at = { x: clamp(point.x, margin, this.w - margin), y: clamp(point.y, margin, this.ht - margin) };
    if (handle === "rear" || handle === "front") {
      this.hubOverrides[handle] = at;
      this.hubs[handle] = at;
    } else {
      const region = this.placement?.[handle];
      if (region?.outline.length) this[handle] = region.clamp(at);
    }
  }

  private bindBoard() {
    const point = (event: PointerEvent): P => {
      const rect = this.canvas.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * this.w / rect.width, y: (event.clientY - rect.top) * this.ht / rect.height };
    };
    this.board.addEventListener("pointerdown", (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const at = point(event);
      if (this.gesture) {
        if (this.gesture.kind !== "handle" && this.gesture.latched && this.gesture.id === event.pointerId) {
          this.extendGesture(at);
          this.finish();
        }
        return;
      }
      const handle = (event.target as HTMLElement).dataset.handle as Handle | undefined;
      if (handle) {
        (event.target as HTMLElement).focus({ preventScroll: true });
        const start = this.markerPoint(handle);
        this.gesture = { kind: "handle", id: event.pointerId, handle, offset: { x: start.x - at.x, y: start.y - at.y } };
      } else if (this.stage !== 3) {
        const layer = this.stage === 2 ? "frame" : at.x < bikeRegionSplit(this.w) ? "rear" : "front";
        if (this.tool === "pen" && this.layers[layer].art.strokes.length >= 200) return;
        const latched = this.touchpad && event.pointerType === "mouse";
        if (this.tool === "eraser") this.gesture = { kind: "erase", id: event.pointerId, layer, last: at, changed: false, latched };
        else {
          const stroke: ArtStroke = { c: this.color, w: this.width * this.scale, p: [] };
          this.gesture = { kind: "ink", id: event.pointerId, layer, stroke, latched };
        }
        this.cursor = at;
        this.extendGesture(at);
        this.updatePadHint();
        if (latched) { event.preventDefault(); return; }
      } else return;
      event.preventDefault();
      this.board.setPointerCapture(event.pointerId);
    });
    const move = (event: PointerEvent) => {
      const gesture = this.gesture;
      if (event.pointerType === "mouse" || gesture) {
        this.cursor = point(event);
        if (this.tool === "eraser") this.schedulePaint();
      }
      if (!gesture || gesture.id !== event.pointerId) return;
      const at = point(event);
      if (gesture.kind === "handle") {
        this.moveHandle(gesture.handle, { x: at.x + gesture.offset.x, y: at.y + gesture.offset.y });
        this.schedulePaint();
      } else this.extendGesture(at);
    };
    this.board.addEventListener("pointermove", move);
    this.board.addEventListener("pointerup", (event) => {
      if (this.gesture?.id !== event.pointerId || (this.gesture.kind !== "handle" && this.gesture.latched)) return;
      move(event);
      if (event.pointerType !== "mouse") this.cursor = null;
      this.finish();
    });
    this.board.addEventListener("lostpointercapture", (event) => {
      if (this.gesture?.id === event.pointerId) this.finish();
    });
    this.board.addEventListener("pointercancel", (event) => {
      this.cursor = null;
      if (this.gesture?.id === event.pointerId) this.finish();
    });
    this.board.addEventListener("pointerleave", () => {
      this.cursor = null;
      if (this.gesture && this.gesture.kind !== "handle" && this.gesture.latched) this.finish();
      this.schedulePaint();
    });
  }

  private extendGesture(point: P) {
    const gesture = this.gesture;
    if (gesture?.kind !== "erase") { this.extendStroke(point); return; }
    const state = this.layers[gesture.layer];
    const art = eraseArt(state.art, [gesture.last, point], this.eraserRadius * this.scale);
    gesture.last = point;
    if (art === state.art) { this.schedulePaint(); return; }
    if (!gesture.changed) {
      this.setInk(gesture.layer, art);
      gesture.changed = true;
    } else {
      state.art = art;
      if (gesture.layer !== "frame") this.updateHub(gesture.layer);
    }
    this.checked = true;
    this.refresh();
  }

  private extendStroke(point: P) {
    if (this.gesture?.kind !== "ink") return;
    const { p, w } = this.gesture.stroke;
    const margin = (w ?? DEFAULT_WIDTH) / 2;
    const x = clamp(point.x, margin, this.w - margin);
    const y = clamp(point.y, margin, this.ht - margin);
    // Respect the existing Art save limits, with subpixel redundancy removed as the pen moves.
    if (p.length >= 4000 || (p.length && Math.hypot(p[p.length - 2] - x, p[p.length - 1] - y) < 1)) return;
    p.push(x, y);
    this.schedulePaint();
  }

  private finish() {
    const gesture = this.gesture;
    if (!gesture) return;
    this.gesture = null;
    if (this.board.hasPointerCapture(gesture.id)) this.board.releasePointerCapture(gesture.id);
    if (gesture.kind === "ink") {
      const art = this.layers[gesture.layer].art;
      this.setInk(gesture.layer, { ...art, strokes: [...art.strokes, gesture.stroke] });
    }
    this.refresh();
  }

  private updatePadHint() {
    const down = this.gesture && this.gesture.kind !== "handle" && this.gesture.latched;
    this.padHint.hidden = !this.touchpad;
    this.padHint.replaceChildren(this.tool === "eraser"
      ? down ? "Click to stop erasing" : "Click to start erasing"
      : down ? "Click to lift the pen" : "Click to start drawing",
    ja(this.tool === "eraser" ? down ? "クリックで けすのを やめる" : "クリックで けしはじめる" : down ? "クリックで ペンを はなす" : "クリックで かきはじめる"));
  }

  private refresh() {
    const design = this.design();
    const result = validate(design);
    this.placement = this.stage === 3 ? { ...result.placement, wheels: result.wheels, forSeat: this.seat } : null;
    const data = this.dialog.dataset;
    data.status = result.status;
    for (const layer of ["rear", "front", "frame"] as const) {
      data[`${layer}Strokes`] = String(this.layers[layer].art.strokes.length);
      const undo = this.dialog.querySelector<HTMLButtonElement>(`[data-test=bike-${layer}-undo]`);
      const clear = this.dialog.querySelector<HTMLButtonElement>(`[data-test=bike-${layer}-clear]`);
      if (undo) undo.disabled = !this.layers[layer].undo.length;
      if (clear) clear.disabled = !this.layers[layer].art.strokes.length;
    }
    this.endButton.disabled = result.status === "incomplete";
    this.updatePadHint();
    this.showIssues(result.problems);
    this.metrics.hidden = !this.engineering || this.stage !== 3;
    if (!this.metrics.hidden) this.showMetrics(result.status === "incomplete" ? null : design);
    this.redraw();
  }

  private showIssues(problems: Problem[]) {
    const stageFor = (part: Problem["part"]): Stage => part === "rear" || part === "front" ? 1 : part === "frame" ? 2 : 3;
    this.visibleProblems = this.checked ? problems.filter((problem) =>
      problem.severity === "incomplete" && (this.stage === 3 || stageFor(problem.part) === this.stage)
    ) : [];
    this.problems.hidden = !this.visibleProblems.length;
    this.problems.replaceChildren(
      h("h3", {}, "Before you ride", ja("のる まえに")),
      h("ol", {}, ...this.visibleProblems.map((problem, index) => h("li", {},
        h("button", {
          type: "button", "data-problem": problem.code, "data-part": problem.part,
          "data-x": problem.at.x, "data-y": problem.at.y,
          onclick: () => {
            const stage = stageFor(problem.part);
            if (stage !== this.stage) this.show(stage);
            if (problem.part === "seat" || problem.part === "bars") this.handles[problem.part].focus();
            else this.canvas.focus();
          }
        }, h("span", { class: "bike-problem-number", "aria-hidden": "true" }, String(index + 1)),
        h("span", {}, problem.en, ja(problem.ja)))
      )))
    );
  }

  private showMetrics(design: BikeDesign | null) {
    if (!design) {
      this.metrics.replaceChildren(h("p", {}, "Finish your bike to see how it rides.", ja("じてんしゃを かんせいさせると、 はしりかたが わかるよ。")));
      return;
    }
    const { metrics, feedback } = sample(design);
    const entries = [
      ["Roundness · rear / front", `${Math.round(metrics.rearRoundness * 100)}% / ${Math.round(metrics.frontRoundness * 100)}%`],
      ["Bumpiness · height range", `${(metrics.heightPeakToPeak * 100).toFixed(1)} cm`],
      ["Average speed", `${metrics.averageSpeed.toFixed(2)} m/s`],
      ["Stability · pitch rate", `${(metrics.pitchRateRms * 180 / Math.PI).toFixed(1)}°/s`]
    ];
    this.metrics.replaceChildren(h("p", {}, feedback.en, ja(feedback.ja)),
      h("dl", {}, ...entries.flatMap(([label, value]) => [h("dt", {}, label), h("dd", {}, value)])));
  }

  private schedulePaint() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => { this.raf = 0; this.redraw(); });
  }

  private redraw() {
    const g = this.paint;
    g.setTransform(this.canvas.width / this.w, 0, 0, this.canvas.height / this.ht, 0, 0);
    g.clearRect(0, 0, this.w, this.ht);
    g.lineCap = g.lineJoin = "round";
    if (this.stage === 1) this.wheelZones(g);
    if (this.stage === 3) this.placementGuides(g);
    this.drawBike(g, this.stage > 1, this.stage === 3);
    if (this.stage === 2) {
      this.drawHub(g, this.hubs.rear);
      this.drawHub(g, this.hubs.front);
      if (this.help || this.visibleProblems.length) this.frameGuides(g);
    }
    this.drawProblemRings(g);
    this.canvas.classList.toggle("bike-erasing", this.tool === "eraser" && this.stage !== 3);
    if (this.cursor && this.tool === "eraser" && this.stage !== 3) {
      g.beginPath();
      g.arc(this.cursor.x, this.cursor.y, this.eraserRadius * this.scale, 0, Math.PI * 2);
      g.lineWidth = 3 * this.scale;
      g.strokeStyle = "white";
      g.stroke();
      g.lineWidth = 1.5 * this.scale;
      g.strokeStyle = "#6550a4";
      g.stroke();
    }
    for (const handle of Object.keys(this.handles) as Handle[]) {
      const marker = this.handles[handle];
      const point = this.handlePoint(handle);
      const markerAt = this.markerPoint(handle);
      marker.hidden = this.stage !== (handle === "rear" || handle === "front" ? 1 : 3);
      marker.style.left = `${100 * markerAt.x / this.w}%`;
      marker.style.top = `${100 * markerAt.y / this.ht}%`;
      this.dialog.dataset[handle] = `${point.x.toFixed(2)},${point.y.toFixed(2)}`;
    }
    for (const fitting of FITTINGS) this.labels[fitting].hidden = this.stage !== 3;
    if (this.stage === 3) this.positionLabels();
    const p = this.previewPaint;
    p.setTransform(this.preview.width / this.w, 0, 0, this.preview.height / this.ht, 0, 0);
    p.clearRect(0, 0, this.w, this.ht);
    p.lineJoin = p.lineCap = "round";
    this.drawBike(p, true, !!this.layers.frame.art.strokes.length);
  }

  private positionLabels() {
    const width = this.board.clientWidth, height = this.board.clientHeight;
    if (!width || !height) return;
    const edge = 4, gap = 6;
    const handles = FITTINGS.map((fitting) => {
      const at = this.markerPoint(fitting);
      const w = this.handles[fitting].offsetWidth, h = this.handles[fitting].offsetHeight;
      return { x: at.x * width / this.w - w / 2, y: at.y * height / this.ht - h / 2, w, h };
    });
    const candidates = FITTINGS.map((fitting, i) => {
      const label = this.labels[fitting];
      const w = label.offsetWidth, h = label.offsetHeight;
      const handle = handles[i];
      const at = (x: number, y: number): LabelBox => ({
        x: clamp(x, edge, width - edge - w), y: clamp(y, edge, height - edge - h), w, h
      });
      const beside = handle.y + (handle.h - h) / 2;
      const left = at(handle.x - w - gap, beside);
      const right = at(handle.x + handle.w + gap, beside);
      const centre = handle.x + (handle.w - w) / 2;
      return [
        ...(i === 0 ? [left, right] : [right, left]),
        at(centre, handle.y - h - gap), at(centre, handle.y + handle.h + gap),
        at(edge, edge), at(width - edge - w, edge),
        at(edge, height - edge - h), at(width - edge - w, height - edge - h)
      ].filter((box) => handles.every((handle) => !overlaps(box, handle)));
    });
    // Keep both badges at the closest preferred sides that fit together.
    const positions = [candidates[0][0], candidates[1][0]];
    let rank = Infinity;
    candidates[0].forEach((seat, i) => candidates[1].forEach((bars, j) => {
      if (i + j >= rank || overlaps(seat, bars, gap)) return;
      positions[0] = seat;
      positions[1] = bars;
      rank = i + j;
    }));
    FITTINGS.forEach((fitting, i) => {
      const box = positions[i];
      if (!box) return;
      this.labels[fitting].style.left = `${box.x}px`;
      this.labels[fitting].style.top = `${box.y}px`;
    });
  }

  private placementGuides(g: CanvasRenderingContext2D) {
    const placement = this.placement;
    if (!placement) return;
    if (placement.forSeat !== this.seat) {
      placement.bars = handlebarRegion(this.design(), placement.wheels, this.seat);
      placement.forSeat = this.seat;
    }
    g.save();
    g.lineWidth = 1.5 * this.scale;
    g.setLineDash([5 * this.scale, 4 * this.scale]);
    for (const fitting of FITTINGS) {
      const outline = placement[fitting].outline;
      if (!outline.length) continue;
      g.beginPath();
      g.moveTo(outline[0].x, outline[0].y);
      for (let i = 1; i < outline.length; i++) g.lineTo(outline[i].x, outline[i].y);
      g.closePath();
      g.fillStyle = fitting === "seat" ? "#7256a815" : "#20877d15";
      g.strokeStyle = fitting === "seat" ? "#7256a876" : "#20877d76";
      g.fill();
      g.stroke();
    }
    g.restore();
  }

  private wheelZones(g: CanvasRenderingContext2D) {
    const inset = 8 * this.scale;
    const split = bikeRegionSplit(this.w);
    for (const [i, center] of [REAR_HUB, FRONT_HUB].entries()) {
      const x = (i === 0 ? 0 : split) + inset;
      const width = (i === 0 ? split : this.w - split) - inset * 2;
      g.beginPath();
      g.roundRect(x, inset, width, this.ht - inset * 2, 14 * this.scale);
      g.fillStyle = i === 0 ? "#f0f1fd" : "#edf8f3";
      g.fill();
      if (!this.help) continue;
      const at = this.guidePoint(center);
      g.beginPath();
      g.arc(at.x, at.y, 120 * this.scale, 0, Math.PI * 2);
      g.strokeStyle = "#7486a6";
      g.lineWidth = 2 * this.scale;
      g.setLineDash([6 * this.scale, 7 * this.scale]);
      g.stroke();
      g.setLineDash([]);
    }
  }

  private frameGuides(g: CanvasRenderingContext2D) {
    for (const point of [this.hubs.rear, bikeSteering(this.hubs.rear, this.hubs.front), this.seat, bikeCrank(this.hubs.rear, this.hubs.front)]) {
      this.drawHub(g, point, "#158274");
    }
  }

  private drawHub(g: CanvasRenderingContext2D, point: P, color = "#6550a4") {
    g.beginPath();
    g.arc(point.x, point.y, 5 * this.scale, 0, Math.PI * 2);
    g.fillStyle = color;
    g.fill();
    g.strokeStyle = "white";
    g.lineWidth = 2 * this.scale;
    g.stroke();
  }

  private drawProblemRings(g: CanvasRenderingContext2D) {
    const radius = 18 * this.scale;
    this.visibleProblems.forEach(({ at }, index) => {
      const x = clamp(at.x, radius, this.w - radius);
      const y = clamp(at.y, radius, this.ht - radius);
      g.beginPath();
      g.arc(x, y, radius, 0, Math.PI * 2);
      g.strokeStyle = "#bb6417";
      g.lineWidth = 3 * this.scale;
      g.stroke();
      const labelX = clamp(x + radius, radius, this.w - radius);
      const labelY = clamp(y - radius, radius, this.ht - radius);
      g.beginPath();
      g.arc(labelX, labelY, 9 * this.scale, 0, Math.PI * 2);
      g.fillStyle = "#a7530d";
      g.fill();
      g.fillStyle = "white";
      g.font = `700 ${12 * this.scale}px sans-serif`;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.fillText(String(index + 1), labelX, labelY);
    });
  }

  private drawBike(g: CanvasRenderingContext2D, frame: boolean, fittings: boolean) {
    this.drawLayer(g, "rear");
    this.drawLayer(g, "front");
    if (frame) this.drawLayer(g, "frame");
    if (fittings) this.drawFittings(g);
  }

  private drawLayer(g: CanvasRenderingContext2D, layer: Layer) {
    const art = this.layers[layer].art;
    if (art.fills?.length) {
      let fill = this.filledArt[layer];
      if (fill?.art !== art) {
        fill = { art, canvas: renderArt(art, BIKE_CANVAS_WIDTH, { autoFill: false }).canvas };
        this.filledArt[layer] = fill;
      }
      g.drawImage(fill.canvas, 0, 0, art.w, art.h);
    } else for (const stroke of art.strokes) this.drawStroke(g, stroke, art.lw);
    if (this.gesture?.kind === "ink" && this.gesture.layer === layer) this.drawStroke(g, this.gesture.stroke, art.lw);
  }

  private drawStroke(g: CanvasRenderingContext2D, stroke: ArtStroke, defaultWidth: number) {
    const { p, c } = stroke;
    if (p.length < 2) return;
    const width = stroke.w ?? defaultWidth;
    g.beginPath();
    if (p.length === 2) {
      g.arc(p[0], p[1], width / 2, 0, Math.PI * 2);
      g.fillStyle = c;
      g.fill();
      return;
    }
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.lineWidth = width;
    g.strokeStyle = c;
    g.stroke();
  }

  private drawFittings(g: CanvasRenderingContext2D) {
    const s = this.scale;
    const rear = this.hubs.rear;
    const crank = bikeCrank(rear, this.hubs.front);
    g.strokeStyle = "#566176";
    g.lineWidth = 3 * s;
    g.beginPath();
    g.moveTo(rear.x, rear.y - 10 * s);
    g.lineTo(crank.x, crank.y - 20 * s);
    g.moveTo(rear.x, rear.y + 10 * s);
    g.lineTo(crank.x, crank.y + 20 * s);
    g.stroke();
    g.beginPath();
    g.arc(rear.x, rear.y, 10 * s, 0, Math.PI * 2);
    g.moveTo(crank.x + 20 * s, crank.y);
    g.arc(crank.x, crank.y, 20 * s, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.moveTo(crank.x - 24 * s, crank.y - 24 * s);
    g.lineTo(crank.x + 24 * s, crank.y + 24 * s);
    g.stroke();
    g.strokeStyle = "#293453";
    g.lineWidth = 8 * s;
    g.beginPath();
    g.moveTo(crank.x - 35 * s, crank.y - 24 * s);
    g.lineTo(crank.x - 13 * s, crank.y - 24 * s);
    g.moveTo(crank.x + 13 * s, crank.y + 24 * s);
    g.lineTo(crank.x + 35 * s, crank.y + 24 * s);
    g.moveTo(this.bars.x - 12 * s, this.bars.y);
    g.lineTo(this.bars.x + 12 * s, this.bars.y);
    g.stroke();
    g.lineWidth = 12 * s;
    g.beginPath();
    g.moveTo(this.seat.x - 36 * s, this.seat.y + 6 * s);
    g.lineTo(this.seat.x + 36 * s, this.seat.y + 6 * s);
    g.stroke();
  }

  private abort = () => this.close(null);

  private close(design: BikeDesign | null) {
    this.options.signal?.removeEventListener("abort", this.abort);
    this.boardResize.disconnect();
    cancelAnimationFrame(this.raf);
    this.gesture = null;
    this.dialog.close();
    this.dialog.remove();
    this.resolve(design);
  }
}
