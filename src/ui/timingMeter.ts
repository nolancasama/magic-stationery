/** Timing shared by the gym's two sports. All times are in milliseconds. */
export type TimingOutcome = "miss" | "weak" | "perfect";
export type TimingSport = "baseball" | "badminton";

export const TIMING_CONFIG = {
  perfectWidth: 0.30,
  weakWidth: 0.20,
  perfectGrowth: 0.05,
  maxPerfectWidth: 0.60,
  baseballSweepMs: 1200,
  badmintonSweepMs: 1700,
  sweepGrowthMs: 150,
  baseballMaxSweepMs: 2200,
  badmintonMaxSweepMs: 2800,
  baseballGoodPitch: 4,
  baseballAnyPitch: 6,
  badmintonMissAssist: 4,
  hintIdleBalls: 3,
  feedbackMs: 900,
} as const;

export interface TimingLayout { missEnd: number; perfectStart: number; perfectEnd: number; missStart: number; sweepMs: number }
export function timingLayout(nonPerfect: number, sport: TimingSport, attempt: number): TimingLayout {
  const n = Math.max(0, nonPerfect);
  const perfect = Math.min(TIMING_CONFIG.maxPerfectWidth, TIMING_CONFIG.perfectWidth + n * TIMING_CONFIG.perfectGrowth);
  let perfectStart = (1 - perfect) / 2;
  let weak = Math.min(TIMING_CONFIG.weakWidth, perfectStart);
  if (sport === "baseball" && attempt >= TIMING_CONFIG.baseballAnyPitch) { perfectStart = 0; weak = 0; }
  else if (sport === "baseball" && attempt >= TIMING_CONFIG.baseballGoodPitch) { perfectStart -= weak; weak = 0; }
  const initial = sport === "baseball" ? TIMING_CONFIG.baseballSweepMs : TIMING_CONFIG.badmintonSweepMs;
  const maximum = sport === "baseball" ? TIMING_CONFIG.baseballMaxSweepMs : TIMING_CONFIG.badmintonMaxSweepMs;
  return { missEnd: perfectStart - weak, perfectStart, perfectEnd: 1 - perfectStart,
    missStart: 1 - perfectStart + weak, sweepMs: Math.min(maximum, initial + n * TIMING_CONFIG.sweepGrowthMs) };
}

/** Each ball traverses one sweep, alternating direction on successive attempts. */
export function cursorPosition(elapsedMs: number, sweepMs: number, attempt = 1): number {
  const phase = Math.max(0, Math.min(1, elapsedMs / sweepMs));
  return attempt % 2 === 0 ? 1 - phase : phase;
}

/** 0 at release, 1 at contact, 2 at the end of the incoming path. */
export function ballFlightProgress(elapsedMs: number, sweepMs: number): number {
  return Math.max(0, Math.min(2, 2 * elapsedMs / sweepMs));
}

/** Exact boundary points belong to the more forgiving zone. */
export function timingOutcome(position: number, layout: TimingLayout, sport: TimingSport, attempt: number, failedReturns: number): TimingOutcome {
  const p = Math.max(0, Math.min(1, position));
  let outcome: TimingOutcome = p >= layout.perfectStart && p <= layout.perfectEnd ? "perfect"
    : p >= layout.missEnd && p <= layout.missStart ? "weak" : "miss";
  if (sport === "baseball" && attempt >= TIMING_CONFIG.baseballGoodPitch && outcome === "weak") outcome = "perfect";
  if (sport === "badminton" && failedReturns + 1 >= TIMING_CONFIG.badmintonMissAssist && outcome === "miss") outcome = "weak";
  return outcome;
}

export function outcomeAtTime(eventTime: number, startTime: number, layout: TimingLayout, sport: TimingSport, attempt: number, failedReturns: number): TimingOutcome {
  return timingOutcome(cursorPosition(eventTime - startTime, layout.sweepMs, attempt), layout, sport, attempt, failedReturns);
}

/** Pure one-input gate, also used by the presentation layer. */
export function acceptSwing(active: boolean, alreadySwung: boolean, repeat: boolean): boolean {
  return active && !alreadySwung && !repeat;
}

export interface TimingState {
  sport: TimingSport | null;
  active: boolean;
  zone: TimingOutcome | null;
  lastOutcome: TimingOutcome | null;
  pitchCount: number;
  swingCount: number;
  elapsedMs: number;
  sweepMs: number;
  flightProgress: number | null;
  flightPhase: "incoming" | "outgoing" | "passed" | null;
}
let currentMeter: TimingMeter | null = null;
export function timingState(): Readonly<TimingState> {
  return currentMeter?.state ?? { sport: null, active: false, zone: null, lastOutcome: null, pitchCount: 0, swingCount: 0, elapsedMs: 0, sweepMs: 0, flightProgress: null, flightPhase: null };
}
export function forceNextTimingOutcome(outcome: TimingOutcome): void { currentMeter?.forceNext(outcome); }
export interface TimingBallOptions {
  sport: TimingSport;
  attempt: number;
  nonPerfect: number;
  failedReturns: number;
  idleBalls: number;
  signal?: AbortSignal;
  onSwing?: (outcome: TimingOutcome) => void;
  onStart?: (startTime: number) => void;
}
export interface TimingResult { outcome: TimingOutcome; swung: boolean; elapsedMs: number }

/** A single meter instance for an activity. dispose() also cancels a pending ball. */
export class TimingMeter {
  private readonly root: HTMLDivElement;
  private readonly bar: HTMLDivElement;
  private readonly cursor: HTMLDivElement;
  private readonly hint: HTMLDivElement;
  private readonly feedback: HTMLDivElement;
  private readonly button: HTMLButtonElement;
  private animation = 0;
  private timeout = 0;
  private feedbackTimeout = 0;
  private start = 0;
  private options: TimingBallOptions | null = null;
  private layout: TimingLayout = timingLayout(0, "baseball", 1);
  private resolve: ((result: TimingResult | null) => void) | null = null;
  private forced: TimingOutcome | null = null;
  private _state: TimingState = { sport: null, active: false, zone: null, lastOutcome: null, pitchCount: 0, swingCount: 0, elapsedMs: 0, sweepMs: 0, flightProgress: null, flightPhase: null };

  constructor(parent: HTMLElement = document.getElementById("ui") ?? document.body) {
    currentMeter = this;
    this.root = document.createElement("div");
    this.root.className = "timing-meter";
    this.root.innerHTML = '<div class="timing-feedback" aria-live="polite"></div><div class="timing-bar" role="button" aria-label="Swing"><div class="timing-zones"></div><div class="timing-cursor"></div></div><button class="timing-swing" type="button">SWING!</button><div class="timing-hint">Press Space or tap SWING!<br><span class="ja">スペースか SWINGを おしてね！</span></div>';
    this.bar = this.root.querySelector(".timing-bar")!;
    this.cursor = this.root.querySelector(".timing-cursor")!;
    this.hint = this.root.querySelector(".timing-hint")!;
    this.feedback = this.root.querySelector(".timing-feedback")!;
    this.button = this.root.querySelector(".timing-swing")!;
    this.root.hidden = true;
    parent.appendChild(this.root);
    window.addEventListener("keydown", this.keydown, true);
    this.bar.addEventListener("pointerdown", this.pointer);
    this.button.addEventListener("pointerdown", this.pointer);
  }

  get state(): Readonly<TimingState> {
    const zone = this._state.active && this.options
      ? outcomeAtTime(performance.now(), this.start, this.layout, this.options.sport, this.options.attempt, this.options.failedReturns) : null;
    return { ...this._state, zone, elapsedMs: this._state.active ? Math.max(0, performance.now() - this.start) : this._state.elapsedMs, sweepMs: this.layout.sweepMs };
  }

  forceNext(outcome: TimingOutcome): void { this.forced = outcome; }

  /** Semantic state for the test surface, including flight after input. */
  setFlight(phase: "incoming" | "outgoing" | "passed", progress: number): void {
    this._state.flightPhase = phase;
    this._state.flightProgress = progress;
  }

  beginBall(options: TimingBallOptions): Promise<TimingResult | null> {
    this.cancel();
    if (options.signal?.aborted) return Promise.resolve(null);
    this.options = options;
    this.layout = timingLayout(options.nonPerfect, options.sport, options.attempt);
    this._state.active = true;
    this._state.sport = options.sport;
    this._state.pitchCount = options.attempt;
    this.setFlight("incoming", 0);
    this.root.hidden = false;
    this.hint.hidden = options.idleBalls < TIMING_CONFIG.hintIdleBalls;
    this.feedback.textContent = "";
    this.cursor.style.transform = `translateX(${cursorPosition(0, this.layout.sweepMs, options.attempt) * 100}%)`;
    const zones = this.root.querySelector<HTMLElement>(".timing-zones")!;
    const { missEnd, perfectStart, perfectEnd, missStart } = this.layout;
    zones.style.background = `linear-gradient(to right, #ec8195 ${missEnd * 100}%, #ffd979 ${missEnd * 100}% ${perfectStart * 100}%, #62d6a0 ${perfectStart * 100}% ${perfectEnd * 100}%, #ffd979 ${perfectEnd * 100}% ${missStart * 100}%, #ec8195 ${missStart * 100}%)`;
    this.start = performance.now();
    this._state.elapsedMs = 0;
    options.onStart?.(this.start);
    options.signal?.addEventListener("abort", this.cancel, { once: true });
    this.animation = requestAnimationFrame(this.draw);
    return new Promise(resolve => {
      this.resolve = resolve;
      const deadline = this.layout.sweepMs;
      this.timeout = window.setTimeout(() => this.finish("miss", false, deadline), deadline);
    });
  }

  private draw = (time: number): void => {
    if (!this._state.active) return;
    this.cursor.style.transform = `translateX(${cursorPosition(time - this.start, this.layout.sweepMs, this.options!.attempt) * 100}%)`;
    this.animation = requestAnimationFrame(this.draw);
  };
  private keydown = (event: KeyboardEvent): void => {
    if (event.code !== "Space") return;
    event.preventDefault();
    event.stopImmediatePropagation();
    this.swing(event.timeStamp, event.repeat);
  };
  private pointer = (event: PointerEvent): void => {
    event.preventDefault();
    event.stopPropagation();
    this.swing(event.timeStamp, false);
  };
  private swing(time: number, repeat: boolean): void {
    if (!acceptSwing(this._state.active, false, repeat) || !this.options) return;
    const elapsed = Math.max(0, time - this.start);
    const deadline = this.layout.sweepMs;
    if (elapsed > deadline) { this.finish("miss", false, deadline); return; }
    const outcome = this.forced ?? outcomeAtTime(time, this.start, this.layout, this.options.sport, this.options.attempt, this.options.failedReturns);
    this.forced = null;
    this._state.swingCount++;
    this.options.onSwing?.(outcome);
    this.finish(outcome, true, elapsed);
  }
  private finish(outcome: TimingOutcome, swung: boolean, elapsedMs: number): void {
    if (!this._state.active) return;
    this._state.active = false;
    this._state.elapsedMs = elapsedMs;
    this._state.lastOutcome = outcome;
    this.options?.signal?.removeEventListener("abort", this.cancel);
    cancelAnimationFrame(this.animation);
    clearTimeout(this.timeout);
    this.feedback.innerHTML = outcome === "perfect" ? 'PERFECT! <span class="ja">すごい！</span>' : outcome === "weak" ? 'GOOD! <span class="ja">いいね！</span>' : 'MISS <span class="ja">おしい！</span>';
    this.hint.hidden = true;
    clearTimeout(this.feedbackTimeout);
    this.feedbackTimeout = window.setTimeout(() => { this.root.hidden = true; }, TIMING_CONFIG.feedbackMs);
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.({ outcome, swung, elapsedMs });
  }
  cancel = (): void => {
    this.options?.signal?.removeEventListener("abort", this.cancel);
    this._state.active = false;
    cancelAnimationFrame(this.animation);
    clearTimeout(this.timeout);
    clearTimeout(this.feedbackTimeout);
    this.root.hidden = true;
    const resolve = this.resolve;
    this.resolve = null;
    resolve?.(null);
  };
  dispose(): void {
    this.cancel();
    window.removeEventListener("keydown", this.keydown, true);
    this.bar.removeEventListener("pointerdown", this.pointer);
    this.button.removeEventListener("pointerdown", this.pointer);
    this.root.remove();
    if (currentMeter === this) currentMeter = null;
  }
}
