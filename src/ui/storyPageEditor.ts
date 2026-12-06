import "./storyPageEditor.css";
import type { Art } from "../draw/art.ts";
import type { Placement, StoryProgress } from "../game/postgame.ts";
import {
  STORY_PAGE_SIZE, clampPlacement, illustrationAspect, pageItems, pictureArea, placementRect, renderPage
} from "../game/story/compose.ts";
import type { Story } from "../game/story/lostBalloon.ts";
import { h } from "./dom.ts";

type Bookstore = StoryProgress;
export type PageEditorResult = "next" | "back" | "cancel";

export interface PageEditorHooks {
  container?: HTMLElement;
  signal?: AbortSignal;
  /** Return Art in these picture coordinates to keep the position of ink within the picture. */
  drawDeco: (frame: { w: number; h: number; deco: Art | null }) => Promise<Art | null>;
}

interface Point { x: number; y: number }
interface Gesture { item: Placement; centre: Point; distance: number }

const LABELS = {
  panda: "パンダ", monkey: "さる", banana: "バナナ", cat: "ねこ",
  rabbit: "うさぎ", balloon: "ふうせん", tree: "き", bird: "とり"
};

const japanese = (text: string) => h("span", { class: "ja", lang: "ja" }, text);

function button(label: string, ja: string, id: string, click: () => void) {
  return h("button", { type: "button", "data-test": `story-page-${id}`, onclick: click }, label, japanese(ja));
}

/** The caller decides when to mark a page done and persist the result. */
export function openPageEditor(story: Story, i: number, save: Bookstore, hooks: PageEditorHooks): Promise<PageEditorResult> {
  if (hooks.signal?.aborted) return Promise.resolve("cancel");
  return new Promise((resolve, reject) => {
    const { w, h: height } = STORY_PAGE_SIZE;
    const area = pictureArea(w, height);
    const scale = Math.min(2, Math.ceil(window.devicePixelRatio || 1));
    const scene = story.pages[i];
    const items = pageItems(story, i, save).map((item) => clampPlacement(item, illustrationAspect(item.ref, save), area));
    const draft = { done: save.pages[i]?.done ?? false, items, deco: save.pages[i]?.deco ?? null };
    const view = { ...save, pages: save.pages.slice() };
    view.pages[i] = draft;

    let selected = scene.draw ? items.findIndex(({ ref }) => ref === scene.draw) : 0;
    let mode: "edit" | "preview" | "decorate" = "edit";
    let settled = false;
    let frame = 0;
    const pointers = new Map<number, Point>();
    let gesture: Gesture | null = null;
    const returnFocus = document.activeElement;

    const canvas = h("canvas", { width: w * scale, height: height * scale, "data-test": "story-page-canvas",
      "aria-label": scene.sentence });
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Story page canvas is unavailable");
    const ctx = context;
    const selection = h("div", { class: "story-page-selection", "aria-hidden": "true" });
    const page = h("div", { class: "story-page-sheet" }, canvas, selection);
    const choices = items.map(({ ref }, index) => button(ref, LABELS[ref], `select-${ref}`, () => select(index)));
    const smaller = button("−", "ちいさく", "smaller", () => resize(1 / 1.15));
    smaller.setAttribute("aria-label", "Make smaller");
    const larger = button("+", "おおきく", "larger", () => resize(1.15));
    larger.setAttribute("aria-label", "Make bigger");
    const decorate = button("Decorate", "かざる", "decorate", () => void drawDeco());
    const clear = button("Clear decorations", "かざりを けす", "clear", () => {
      draft.deco = null;
      paint();
    });
    const preview = button("Preview", "みてみる", "preview", () => show("preview"));
    const edit = button("Edit page", "もどって なおす", "edit", () => show("edit"));
    const back = button("Back", "もどる", "back", () => finish("back"));
    const cancel = button("Cancel", "やめる", "cancel", () => finish("cancel"));
    const next = button("Next", "つぎへ", "next", () => finish("next"));
    next.classList.add("story-page-primary");
    const tools = h("div", { class: "story-page-tools" },
      h("p", { class: "story-page-hint" }, "Tap a picture, then drag it to move it.", japanese("えを えらんで うごかそう。")),
      h("div", { class: "story-page-choices", role: "group", "aria-label": "Choose a picture" }, ...choices),
      h("div", { class: "story-page-resize", role: "group", "aria-label": "Picture size" }, smaller, larger),
      h("div", { class: "story-page-deco" }, decorate, clear));
    const panel = h("section", { class: "story-page-panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "story-page-heading" },
      page, h("div", { class: "story-page-controls" },
        h("header", {}, h("h2", { id: "story-page-heading" }, story.title),
          h("p", { class: "story-page-number" }, `Page ${i + 1} of ${story.pages.length}`),
          h("p", { class: "story-page-guidance" }, japanese(scene.guidance))),
        tools,
        h("div", { class: "story-page-preview-actions" }, preview, edit),
        h("footer", { class: "story-page-nav" }, back, cancel, next)));
    const overlay = h("div", { class: "story-page-overlay", "data-test": "story-page-editor",
      "data-mode": mode, "data-page": i + 1 }, panel);

    function paint() {
      window.cancelAnimationFrame(frame);
      frame = 0;
      renderPage(ctx, story, i, view, { w, h: height, scale, editor: mode === "edit" });
      selection.hidden = mode !== "edit" || selected < 0;
      if (!selection.hidden) {
        const item = items[selected];
        const rect = placementRect(item, illustrationAspect(item.ref, save), area);
        selection.style.left = `${100 * rect.x / w}%`;
        selection.style.top = `${100 * rect.y / height}%`;
        selection.style.width = `${100 * rect.w / w}%`;
        selection.style.height = `${100 * rect.h / height}%`;
      }
      smaller.disabled = larger.disabled = selected < 0;
      clear.disabled = !draft.deco;
      choices.forEach((choice, index) => choice.setAttribute("aria-pressed", String(selected === index)));
      overlay.dataset.selected = items[selected]?.ref ?? "";
      overlay.dataset.decorated = String(!!draft.deco);
    }

    function show(value: "edit" | "preview") {
      clearGesture();
      mode = value;
      overlay.dataset.mode = mode;
      overlay.hidden = false;
      tools.hidden = preview.hidden = mode === "preview";
      edit.hidden = mode === "edit";
      paint();
      (mode === "preview" ? edit : preview).focus({ preventScroll: true });
    }

    async function drawDeco() {
      if (mode !== "edit") return;
      clearGesture();
      mode = "decorate";
      overlay.dataset.mode = mode;
      overlay.hidden = true;
      try {
        const art = await hooks.drawDeco({ w: Math.round(area.w), h: Math.round(area.h), deco: draft.deco });
        if (settled) return;
        if (art) draft.deco = art;
        show("edit");
        decorate.focus({ preventScroll: true });
      } catch (error) {
        if (!settled) {
          cleanup();
          reject(error);
        }
      }
    }

    function select(index: number) {
      clearGesture();
      selected = index;
      paint();
    }

    function updateItem(item: Placement) {
      items[selected] = clampPlacement(item, illustrationAspect(item.ref, save), area);
      if (!frame) frame = window.requestAnimationFrame(paint);
    }

    function resize(factor: number) {
      if (selected < 0) return;
      const item = items[selected];
      updateItem({ ...item, s: item.s * factor });
    }

    function position(event: PointerEvent): Point {
      const rect = canvas.getBoundingClientRect();
      return { x: (event.clientX - rect.left) * w / rect.width, y: (event.clientY - rect.top) * height / rect.height };
    }

    function touchMeasurements() {
      const [a, b] = pointers.values();
      return b
        ? { centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
        : { centre: a, distance: 1 };
    }

    function beginGesture() {
      gesture = pointers.size && selected >= 0 ? { item: items[selected], ...touchMeasurements() } : null;
    }

    function clearGesture() {
      for (const id of pointers.keys()) if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      pointers.clear();
      gesture = null;
    }

    canvas.addEventListener("pointerdown", (event) => {
      if (mode !== "edit" || event.button !== 0 || pointers.size >= 2) return;
      const point = position(event);
      if (!contains(area, point)) return;
      if (pointers.size === 0) {
        selected = -1;
        for (let index = items.length - 1; index >= 0; index--) {
          const item = items[index];
          if (contains(placementRect(item, illustrationAspect(item.ref, save), area), point)) {
            selected = index;
            break;
          }
        }
        paint();
      }
      if (selected < 0) return;
      pointers.set(event.pointerId, point);
      canvas.setPointerCapture(event.pointerId);
      beginGesture();
    });
    canvas.addEventListener("pointermove", (event) => {
      if (!gesture || !pointers.has(event.pointerId)) return;
      pointers.set(event.pointerId, position(event));
      const { centre, distance } = touchMeasurements();
      const { item } = gesture;
      updateItem({ ...item,
        x: item.x + (centre.x - gesture.centre.x) / area.w,
        y: item.y + (centre.y - gesture.centre.y) / area.h,
        s: item.s * distance / gesture.distance });
    });
    function release(event: PointerEvent) {
      if (pointers.delete(event.pointerId)) beginGesture();
    }
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("lostpointercapture", release);

    function keydown(event: KeyboardEvent) {
      if (event.key !== "Escape" || mode === "decorate") return;
      event.preventDefault();
      if (mode === "preview") show("edit");
      else finish("cancel");
    }

    function abort() { finish("cancel"); }

    function cleanup() {
      settled = true;
      clearGesture();
      window.cancelAnimationFrame(frame);
      overlay.remove();
      window.removeEventListener("keydown", keydown);
      hooks.signal?.removeEventListener("abort", abort);
      if (returnFocus instanceof HTMLElement) returnFocus.focus({ preventScroll: true });
    }

    function finish(result: PageEditorResult) {
      if (settled) return;
      if (result !== "cancel") save.pages[i] = draft;
      cleanup();
      resolve(result);
    }

    (hooks.container ?? document.body).append(overlay);
    window.addEventListener("keydown", keydown);
    hooks.signal?.addEventListener("abort", abort, { once: true });
    show("edit");
  });
}

function contains(rect: { x: number; y: number; w: number; h: number }, point: Point) {
  return point.x >= rect.x && point.x <= rect.x + rect.w && point.y >= rect.y && point.y <= rect.y + rect.h;
}
