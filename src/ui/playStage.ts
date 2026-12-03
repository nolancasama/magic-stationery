import type { Game } from "../game/game.ts";
import type { ToyKind } from "../game/save.ts";
import { registerActivity } from "../game/toys/harness.ts";
import { h } from "./dom.ts";
import "./playStage.css";

export const STAGE_WIDTH = 960;
export const STAGE_HEIGHT = 440;
export const PLAY_STEP = 1 / 60;

export interface PlayText {
  en: string;
  ja: string;
}

export interface PlayResult {
  seconds: number;
  won?: boolean;
}

export interface PlayInput {
  held(key: string): boolean;
  pressed(key: string): boolean;
  /** Canvas press positions, expressed as fractions of its width and height. */
  touches: readonly { x: number; y: number }[];
}

interface PlayStageOptions {
  kind: Exclude<ToyKind, "kite">;
  title: PlayText;
  instruction: PlayText;
  keys: readonly string[];
  buttons?: readonly { key: string; text: PlayText }[];
  update(dt: number, input: PlayInput): PlayResult | undefined;
  draw(g: CanvasRenderingContext2D): void;
  retry(): void;
  state(): { phase: string; [key: string]: unknown };
  status(): PlayText;
  canRetry?: () => boolean;
  confirmStop?: () => Promise<boolean>;
}

/**
 * Shared 2D canvas modal. Each toy owns its rules and scene, while inputs, the clock, modal
 * controls and renderer throttling all share one lifecycle.
 */
export function playStage(game: Game, options: PlayStageOptions) {
  const japanese = game.save.settings.japanese;
  const label = (text: PlayText) => [text.en, japanese ? h("span", { class: "toy-stage__ja" }, text.ja) : null];
  const instruction = h("p", { class: "toy-stage__instruction" }, ...label(options.instruction));
  const title = h("h2", { id: "toy-stage-title" }, ...label(options.title));
  const status = h("div", { class: "toy-stage__status", role: "status" });
  const canvas = h("canvas", {
    width: STAGE_WIDTH, height: STAGE_HEIGHT, tabindex: "0", "aria-label": options.title.en,
    "data-test": "toy-canvas"
  });
  const button = (text: PlayText, test: string, extra = "") => h("button", {
    type: "button", class: `toy-stage__button ${extra}`, "data-test": test
  }, ...label(text));
  const retry = button({ en: "Retry", ja: "もういちど" }, "toy-retry");
  const doneText = { en: "Done ✕", ja: "おわる" };
  const stopText = { en: "Stop", ja: "やめる" };
  const done = button(options.confirmStop ? stopText : doneText, "toy-done", "toy-stage__button--done");
  const actionButtons = options.buttons?.map(({ key, text }) => {
    const action = button(text, `toy-action-${key}`);
    action.onclick = () => pressed.add(key);
    return action;
  }) ?? [];
  const layer = h("div", { class: "toy-stage", "data-test": "toy-stage", "data-kind": options.kind },
    h("section", { class: "toy-stage__panel", role: "dialog", "aria-modal": "true", "aria-labelledby": title.id },
      h("header", { class: "toy-stage__header" }, title, instruction),
      canvas,
      h("footer", { class: "toy-stage__footer" }, status, ...actionButtons, retry, done)));

  const askPanel = game.asker.el;
  const originalAskZ = askPanel.style.zIndex;
  const previousFocus = document.activeElement;
  const inert = Array.from(game.ui.children).filter((el): el is HTMLElement =>
    el instanceof HTMLElement && el !== askPanel && !el.inert);
  for (const el of inert) el.inert = true;
  game.ui.append(layer);
  canvas.focus();
  const previousRenderEvery = game.engine.renderEvery;
  game.engine.renderEvery = Math.max(3, previousRenderEvery);

  const g = canvas.getContext("2d")!;
  const keys = new Set(options.keys);
  const held = new Set<string>();
  const pressed = new Set<string>();
  const touches: { x: number; y: number }[] = [];
  const input: PlayInput = { held: (key) => held.has(key), pressed: (key) => pressed.has(key), touches };
  const lifetime = new AbortController();
  const { signal } = lifetime;
  let pointer: number | null = null;
  let prompting = false;
  let confirming = false;
  let raf = 0;
  let previous = performance.now();
  let accumulated = 0;
  let completed: PlayResult | null = null;
  let statusText: PlayText | undefined;
  let resolveResult: (result: PlayResult | null) => void;
  const result = new Promise<PlayResult | null>((resolve) => { resolveResult = resolve; });
  const clearPulses = () => {
    pressed.clear();
    touches.length = 0;
  };
  const clearInput = () => {
    clearPulses();
    held.clear();
    if (pointer !== null && canvas.hasPointerCapture(pointer)) canvas.releasePointerCapture(pointer);
    pointer = null;
  };
  const close = () => {
    if (signal.aborted) return;
    clearInput();
    lifetime.abort();
    cancelAnimationFrame(raf);
    unregister();
    game.engine.renderEvery = previousRenderEvery;
    askPanel.style.zIndex = originalAskZ;
    layer.remove();
    for (const el of inert) el.inert = false;
    if (previousFocus instanceof HTMLElement && previousFocus.isConnected) previousFocus.focus();
    resolveResult(completed);
  };
  const requestClose = async () => {
    if (confirming || signal.aborted) return;
    if (completed || !options.confirmStop) {
      close();
      return;
    }
    confirming = true;
    clearInput();
    try {
      if (await options.confirmStop()) close();
    } finally {
      confirming = false;
    }
  };
  const setKey = (key: string, down: boolean) => {
    if (!down) held.delete(key);
    else if (!held.has(key)) {
      held.add(key);
      pressed.add(key);
    }
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (confirming) return;
    if (e.code === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      void requestClose();
      return;
    }
    if (prompting || !keys.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === "Space" && e.target instanceof HTMLButtonElement) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (!e.repeat) setKey(e.code, true);
  };
  window.addEventListener("keydown", onKeyDown, { capture: true, signal });
  window.addEventListener("keyup", (e) => setKey(e.code, false), { signal });
  window.addEventListener("blur", clearInput, { signal });
  canvas.addEventListener("pointerdown", (e) => {
    if (prompting || pointer !== null || e.button !== 0) return;
    e.preventDefault();
    canvas.focus();
    const rect = canvas.getBoundingClientRect();
    pointer = e.pointerId;
    canvas.setPointerCapture(pointer);
    touches.push({ x: (e.clientX - rect.left) / rect.width, y: (e.clientY - rect.top) / rect.height });
    setKey("Pointer", true);
  }, { signal });
  const releasePointer = (e: PointerEvent) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    setKey("Pointer", false);
  };
  canvas.addEventListener("pointerup", releasePointer, { signal });
  canvas.addEventListener("lostpointercapture", releasePointer, { signal });
  retry.onclick = () => {
    clearInput();
    options.retry();
    render();
    canvas.focus();
  };
  done.onclick = () => { void requestClose(); };

  const step = () => {
    const next = options.update(PLAY_STEP, input);
    if (next && (!completed || next.seconds < completed.seconds || (next.won && !completed.won))) {
      if (!completed && options.confirmStop) done.replaceChildren(...label(doneText).filter((node) => node !== null));
      completed = next;
    }
    clearPulses();
  };
  function render() {
    g.clearRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    options.draw(g);
    const text = options.status();
    if (statusText?.en !== text.en || statusText?.ja !== text.ja) {
      statusText = text;
      status.replaceChildren(...label(text).filter((node): node is NonNullable<typeof node> => node !== null));
    }
    retry.disabled = prompting || !(options.canRetry?.() ?? true);
    for (const button of actionButtons) button.disabled = prompting;
  }
  const unregister = registerActivity(options.kind, {
    state: options.state,
    input: setKey,
    advance: (seconds) => {
      const steps = Math.round(Math.min(120, Math.max(0, seconds)) / PLAY_STEP);
      for (let i = 0; i < steps && !signal.aborted && !confirming; i++) step();
      if (!signal.aborted) render();
    }
  });
  const frame = (now: number) => {
    if (!confirming) accumulated += Math.min(0.1, Math.max(0, (now - previous) / 1000));
    previous = now;
    while (accumulated >= PLAY_STEP && !signal.aborted && !confirming) {
      step();
      accumulated -= PLAY_STEP;
    }
    if (signal.aborted) return;
    if (!confirming) render();
    raf = requestAnimationFrame(frame);
  };
  render();
  raf = requestAnimationFrame(frame);
  return {
    result,
    signal,
    close,
    setPromptActive(active: boolean) {
      if (signal.aborted) return;
      clearInput();
      prompting = active;
      askPanel.style.zIndex = active ? "13" : originalAskZ;
      layer.classList.toggle("toy-stage--asking", active);
      if (!active) canvas.focus();
    }
  };
}
