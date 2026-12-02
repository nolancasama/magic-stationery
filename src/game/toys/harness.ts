import type { ToyKind } from "../save.ts";

type Activity = {
  state(): { phase: string; [key: string]: unknown };
  advance(seconds: number): void;
  input(key: string, down: boolean): void;
};

let shop: { phase: string; kind: ToyKind | null } = { phase: "idle", kind: null };
let active: { kind: ToyKind; activity: Activity } | null = null;
const enabled = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("e2e") === "1";

const api = {
  state: () => ({ ...shop }),
  stage: () => active && { ...active.activity.state(), kind: active.kind },
  advance(seconds: number) {
    if (Number.isFinite(seconds) && seconds > 0) active?.activity.advance(Math.min(seconds, 60));
  },
  input(key: string, down = true) {
    active?.activity.input(key, down);
  }
};

declare global {
  interface Window {
    __ms_toys?: typeof api;
  }
}

if (enabled) window.__ms_toys = api;

export function shopState(phase: string, kind: ToyKind | null = null) {
  if (enabled) shop = { phase, kind };
}

/** Advance the actual activity and its controls in acceptance tests. */
export function registerActivity(kind: ToyKind, activity: Activity): () => void {
  if (!enabled) return () => {};
  const entry = { kind, activity };
  active = entry;
  return () => {
    if (active === entry) active = null;
  };
}
