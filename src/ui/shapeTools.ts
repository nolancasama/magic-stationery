import { shapeStrokes, type ShapeKind } from "../draw/shapes.ts";
import type { DrawnStroke } from "../draw/drawing.ts";
import type { Point } from "../recognition/strokes.ts";
import { h } from "./dom.ts";

export type ShapeTool = ShapeKind | "pen";

/** Shape controls and gesture state; the host owns the surface and its coordinate system. */
export class ShapeTools {
  readonly element = h("div", { class: "shape-bar" });
  private tool: ShapeTool = "pen";
  private filled = false;
  private anchor: Point | null = null;
  private pointerId = -1;
  private filledButton: HTMLButtonElement;

  constructor(private host: {
    point(e: PointerEvent): Point;
    style(): { color: string; width: number };
    preview(strokes: DrawnStroke[]): void;
    commit(strokes: DrawnStroke[]): void;
    onSelect?(kind: ShapeTool): void;
    click?(): void;
  }) {
    for (const [kind, icon, en, ja] of [["pen", "✎", "Pen", "ペン"], ["line", "╱", "Line", "せん"], ["rectangle", "▭", "Rectangle", "ながしかく"], ["roundedRectangle", "▢", "Rounded", "まるい しかく"], ["square", "□", "Square", "ましかく"], ["triangle", "△", "Triangle", "さんかく"], ["circle", "○", "Circle", "まる"]] as const) {
      const button = h("button", { type: "button", "data-test": `shape-${kind}`, title: `${en} ${ja}` }, h("b", {}, icon), h("span", {}, en, h("small", {}, ja)));
      button.addEventListener("click", () => { this.host.click?.(); this.select(kind); });
      this.element.appendChild(button);
    }
    this.filledButton = h("button", { type: "button", "data-test": "shape-filled", title: "Outline / Filled" }, h("b", {}, "◐"), h("span", {}, "Filled", h("small", {}, "ぬりつぶし")));
    this.filledButton.addEventListener("click", () => { this.host.click?.(); this.filled = !this.filled; this.updateFilled(); });
    this.element.appendChild(this.filledButton);
    this.updateButtons();
  }

  get active() { return this.tool !== "pen"; }
  get anchored() { return this.anchor !== null; }

  select(kind: ShapeTool) {
    this.cancel();
    this.tool = kind;
    this.updateButtons();
    this.host.onSelect?.(kind);
  }

  reset() { this.filled = false; this.updateFilled(); this.select("pen"); }
  cancel() { this.anchor = null; }
  updateButtons(enabled = true) {
    this.element.querySelectorAll<HTMLButtonElement>("[data-test^='shape-']:not([data-test='shape-filled'])").forEach((b) => {
      const on = enabled && b.dataset.test === `shape-${this.tool}`;
      b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on));
    });
  }
  private updateFilled() { this.filledButton.classList.toggle("on", this.filled); this.filledButton.setAttribute("aria-pressed", String(this.filled)); }
  private strokes(p: Point, filled: boolean): DrawnStroke[] {
    if (!this.anchor || this.tool === "pen") return [];
    return shapeStrokes(this.tool, this.anchor, p, { ...this.host.style(), filled });
  }
  down(e: PointerEvent, clickClick: boolean): boolean {
    if (!this.active) return false;
    if (clickClick && this.anchor) {
      const strokes = this.strokes(this.host.point(e), this.filled);
      this.anchor = null;
      this.host.commit(strokes);
    } else { this.anchor = this.host.point(e); this.pointerId = e.pointerId; }
    return true;
  }
  move(e: PointerEvent, clickClick: boolean): boolean {
    if (!this.anchor || (!clickClick && e.pointerId !== this.pointerId)) return false;
    this.host.preview(this.strokes(this.host.point(e), false));
    return true;
  }
  up(e: PointerEvent, clickClick: boolean): boolean {
    if (!this.anchor || clickClick || e.pointerId !== this.pointerId) return false;
    if (e.type === "pointercancel") { this.cancel(); this.host.preview([]); }
    else { const strokes = this.strokes(this.host.point(e), this.filled); this.anchor = null; this.host.commit(strokes); }
    return true;
  }
}
