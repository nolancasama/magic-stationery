import type { PetId } from "./pets.ts";

export type NekoAction = "quiet" | "sigh" | "tidy" | "glance" | "pace" | "run" | "frenzy" | "slump" | "surprise";
/** Cage index refers to the caller's list of released pets, never a doorway. */
export type NekoTarget = "counter" | 0 | 1 | 2 | 3;
export interface NekoLine { readonly en: string; readonly ja: string }
export interface NekoPanicState {
  level: number;
  action: NekoAction;
  revision: number;
  target?: NekoTarget;
  /** An event: present only on the update which starts a bubble. */
  line?: NekoLine;
}

export const NEKO_ESCAPE_LINES: Readonly<Record<PetId, NekoLine>> = {
  cat: { en: "My cat!", ja: "わたしの ねこ！" },
  dog: { en: "My dog!", ja: "わたしの いぬ！" },
  bird: { en: "My bird!", ja: "わたしの とり！" },
  snake: { en: "A snake!", ja: "へび！" }
};
const PANIC_LINES: readonly NekoLine[] = [
  { en: "Oh no!", ja: "たいへん！" },
  { en: "Come back!", ja: "もどって きて！" }
];

/** Count only saved release flags; drawing, visits and animation never affect panic. */
export function nekoPanicLevel(pets: Partial<Record<PetId, { released: boolean }>>): number {
  return Number(pets.cat?.released === true) + Number(pets.dog?.released === true)
    + Number(pets.bird?.released === true) + Number(pets.snake?.released === true);
}

/** Small independent deterministic stream, so other game randomness cannot perturb tests. */
export function nekoRng(seed = 0x4e454b4f): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/** Pure behaviour controller: no scene, clock, DOM, persistent save or frame allocations. */
export class NekoPanic {
  readonly state: NekoPanicState = { level: 0, action: "quiet", revision: 0 };
  private remaining = 0;
  private quietNext = false;
  private barkIn = 0;
  private pending: PetId[] = [];
  private surpriseIn = 0;
  private paused = false;
  private resumeAction: NekoAction = "quiet";
  private resumeTarget: NekoTarget | undefined;

  /** The visual reaction starts on the next tick, even when speech is temporarily blocked. */
  release(id: PetId): void {
    this.pending.push(id);
    this.surpriseIn = id === "snake" ? 2.8 : 1.35;
    this.remaining = 0;
  }

  update(level: number, dt: number, rng: () => number, paused = false, allowBark = true): NekoPanicState {
    const state = this.state;
    state.line = undefined;
    level = Math.max(0, Math.min(4, Math.floor(level)));
    if (state.level !== level) {
      state.level = level;
      this.remaining = 0;
      this.quietNext = false;
    }
    if (paused) {
      if (!this.paused) {
        this.resumeAction = state.action;
        this.resumeTarget = state.target;
        state.revision++;
      }
      this.paused = true;
      state.action = "quiet";
      state.target = undefined;
      return state;
    }
    if (this.paused) {
      this.paused = false;
      state.action = this.resumeAction;
      state.target = this.resumeTarget;
      state.revision++;
    }
    dt = Math.max(0, dt);
    this.barkIn = Math.max(0, this.barkIn - dt);
    if (allowBark && this.barkIn === 0 && this.pending.length) {
      state.line = NEKO_ESCAPE_LINES[this.pending.shift()!];
      this.barkIn = 2.5 + rng() * 2;
    }
    if (this.surpriseIn > 0) {
      if (state.action !== "surprise") state.revision++;
      this.surpriseIn = Math.max(0, this.surpriseIn - dt);
      state.action = "surprise";
      state.target = undefined;
      this.quietNext = true;
      return state;
    }
    this.remaining -= dt;
    if (this.remaining > 0) return state;
    state.revision++;
    state.target = undefined;
    if (this.quietNext) {
      state.action = level === 4 ? "slump" : rng() < 0.35 ? "sigh" : "quiet";
      this.remaining = 3.5 + rng() * 4.5;
    } else {
      if (level === 0) state.action = rng() < 0.5 ? "tidy" : "glance";
      else if (level === 1) state.action = rng() < 0.6 ? "glance" : "pace";
      else state.action = level === 2 ? "pace" : level === 3 ? "run" : "frenzy";
      if (level > 0) state.target = rng() < 0.35 ? "counter" : Math.min(level - 1, Math.floor(rng() * level)) as 0 | 1 | 2 | 3;
      this.remaining = (level >= 3 ? 2 : 1.5) + rng() * 3;
      if (level > 0 && !state.line && allowBark && this.barkIn === 0 && rng() < 0.6) {
        state.line = PANIC_LINES[rng() < 0.5 ? 0 : 1];
        this.barkIn = 4 + rng() * 4;
      }
    }
    this.quietNext = !this.quietNext;
    return state;
  }
}
