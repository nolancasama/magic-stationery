import type { Voice } from "./tts.ts";

/** Stable key for a spoken utterance. Recorded clips may use their own stable key. */
export function audioKey(text: string, voice: Voice = { pitch: 1.1, rate: 0.92 }): string {
  return JSON.stringify([text, voice.pitch, voice.rate]);
}

type Entry = { buttons: Set<HTMLButtonElement>; monitors: Map<HTMLButtonElement, ReturnType<typeof setInterval>>; promise: Promise<void> };
const buttonOwners = new WeakMap<HTMLButtonElement, Entry>();

/** Shared, source-independent replay guard. A rejected or cancelled playback releases its key. */
export class AudioReplayGuard {
  private active = new Map<string, Entry>();
  private ignored: number[] = [];
  private lastWarning = -Infinity;
  constructor(private now = () => Date.now(), private warning = () => showListenWarning()) {}

  play(button: HTMLButtonElement | undefined, key: string, start: () => Promise<unknown> | void): Promise<void> {
    const existing = this.active.get(key);
    if (existing) {
      if (button) markButton(button, existing);
      const now = this.now();
      this.ignored = this.ignored.filter((time) => now - time <= 3000);
      this.ignored.push(now);
      if (this.ignored.length >= 4 && now - this.lastWarning >= 15000) {
        this.lastWarning = now;
        this.ignored = [];
        this.warning();
      }
      return existing.promise;
    }
    const entry: Entry = { buttons: new Set(), monitors: new Map(), promise: Promise.resolve() };
    if (button) markButton(button, entry);
    this.active.set(key, entry);
    let result: Promise<unknown> | void;
    try { result = start(); } catch { result = undefined; }
    entry.promise = Promise.resolve(result).then(() => {}, () => {}).finally(() => {
      if (this.active.get(key) === entry) this.active.delete(key);
      for (const b of entry.buttons) clearButton(b, entry);
    });
    return entry.promise;
  }

  /** Clear a panel's visual state immediately on navigation; playback still owns its key. */
  clearPanel(panel: Element) {
    for (const entry of this.active.values()) {
      for (const button of entry.buttons) if (panel.contains?.(button)) clearButton(button, entry);
    }
  }
}

function markButton(button: HTMLButtonElement, entry: Entry) {
  if (buttonOwners.get(button) === entry) return;
  buttonOwners.set(button, entry);
  entry.buttons.add(button);
  button.classList.add("audio-playing");
  button.setAttribute("aria-busy", "true");
  // Check only during playback, without reading layout, to handle detached panels.
  if (button.isConnected) {
    const monitor = setInterval(() => {
      if (!button.isConnected || button.closest("[hidden], .hidden")) clearButton(button, entry);
    }, 250);
    entry.monitors.set(button, monitor);
  }
}

function clearButton(button?: HTMLButtonElement, entry?: Entry) {
  if (button && entry) {
    const monitor = entry.monitors.get(button);
    if (monitor) clearInterval(monitor);
    entry.monitors.delete(button);
    entry.buttons.delete(button);
  }
  if (!button || buttonOwners.get(button) !== entry) return;
  buttonOwners.delete(button);
  button.classList.remove("audio-playing");
  button.removeAttribute?.("aria-busy");
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
function showListenWarning() {
  if (typeof document === "undefined" || !document.body) return;
  let toast = document.querySelector<HTMLElement>('[data-test="audio-listen-warning"]');
  if (!toast) {
    toast = document.createElement("div");
    toast.dataset.test = "audio-listen-warning";
    toast.setAttribute("role", "status");
    toast.className = "audio-listen-warning";
    toast.textContent = "Please listen!　さいごまで きいてね！";
    document.body.append(toast);
  }
  clearTimeout(toastTimer);
  const current = toast;
  toastTimer = setTimeout(() => current.remove(), 2400);
}

export const audioReplayGuard = new AudioReplayGuard();

/** Call on each button press; play must settle on end, error, or cancellation. */
export function guardAudioButton(button: HTMLButtonElement | undefined, key: string, play: () => Promise<unknown> | void): Promise<void> {
  return audioReplayGuard.play(button, key, play);
}
