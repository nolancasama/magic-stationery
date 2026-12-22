/**
 * The speaking prompt. Everything the student says goes through ask():
 *  - command: one target sentence ("Do you have a pen?");
 *  - choice: several possible sentences ("Yes, I do." / "No, I don't.").
 *    In tap mode, pick a meaning first, then build the sentence. The game
 *    decides afterwards whether the answer was true.
 *
 * Speech first, taps are a rescue (sibling-game lessons): one press = one
 * bounded session; a complete, unambiguous interim can be accepted at once; only heard
 * wrong/unclear speech is a miss. Miss 1 try again, miss 2 the sentence is read
 * aloud, miss 3 opens the sentence builder. Permission/hardware errors, no
 * recogniser, or the teacher's "mic off" switch go to taps at once. Silence
 * never counts; after two silent sessions the sentence is modelled once.
 */
import { audio } from "../audio/audio.ts";
import { choiceLabels, sentenceWords, type BuildContext, type CorrectionCategory } from "../speech/build.ts";
import { PHRASES, type PhraseId } from "../speech/phrases.ts";
import { endsWithPlease, isCredibleSpeech, isSpeechPrefix, judgeSpeech } from "../speech/match.ts";
import { HARD_ERRORS, recognition, type ListenHandle, type RecognitionTiming } from "../speech/recognition.ts";
import { PHRASE_SUPPORT, showsWholeSentence, speakingLevel, starter, type PhrasePractice, type SupportUsed } from "../speech/support.ts";
import { tts } from "../speech/tts.ts";
import { audioKey, audioReplayGuard, guardAudioButton } from "../speech/audioGuard.ts";
import { portraitOf, voiceOf, type Speaker } from "./dialogue.ts";
import { h } from "./dom.ts";
import { SentenceBuilder } from "./sentenceBuilder.ts";

export interface AskSpec {
  kind: "command" | "choice";
  options: PhraseId[];
  /** Recognise additional spoken replies the speaker can respond to without offering them as choices. */
  speechOnlyOptions?: PhraseId[];
  question?: { who: Speaker; en: string; ja?: string };
  /** Japanese help line. */
  help?: string;
  /** Read the target aloud when the prompt opens (first time a phrase is met). */
  model?: boolean;
  goal?: { en: string; ja: string };
  frame?: string;
  /**
   * A gentle tip with a listen button ("Try saying 'eight thirty' together."),
   * shown after a miss, or at once when `hintNow` (a retry after a wrong answer).
   */
  hint?: { en: string; ja: string; say: string };
  hintNow?: boolean;
  /** Optional conversation: one gentle speech retry, then taps. */
  briefRetry?: boolean;
  /** Other scene answers for use in written feedback. */
  distractors?: PhraseId[];
  countNoun?: BuildContext["countNoun"];
  /** Highlight the scene clock if it shows this time, and return a function to clear the highlight. */
  highlightClock?(time: [number, number]): (() => void) | undefined;
  signal?: AbortSignal;
}

/** Quiet time before taking a shorter answer (the child may still say "thirty" or "please"). */
const SETTLE_MS = 3000;
/** Quiet time after a finished sentence that matched nothing before it counts as said. */
const ENDPOINT_MS = 1000;
/** Time to continue a recognisable prefix, including after an early browser endpoint. */
const CONTINUE_MS = 3000;
const SUCCESS_MS = 200;
/** After native onstart, allow engines without audiostart a short readiness grace. */
const LIVE_FALLBACK_MS = 450;
/**
 * Nothing heard this long after the mic went live: the child most likely spoke while it was still
 * starting (2026-12-02 investigation: a short answer said at the press is lost before audiostart).
 * Ask them to say it again in the same session instead of letting it run out into "press again".
 */
const NUDGE_MS = 2500;
/** Nothing at all heard this long after going live: end as silence (the cap was 9 s). */
const NO_SPEECH_MS = 6500;

export interface AskEnv {
  micAllowed(): boolean;
  japanese(): boolean;
  practice?(id: PhraseId): PhrasePractice | undefined;
  recordPractice?(id: PhraseId, support: SupportUsed): void;
}

type Mode = "speech" | "tap";
const SUPPORT_WEIGHT: Record<SupportUsed, number> = { none: 0, partial: 1, full: 2 };

type SpeechTiming = RecognitionTiming | "press" | "listening" | "listeningFallback" | "nudge" | "firstInterim" | "firstMatchingTranscript" | "firstMatchingInterim" | "final" | "judgeDone" | "accepted" | "promptResolved" | "npcLineStart" | "ttsCancel" | "ttsReady";
export type SpeechTimings = Partial<Record<SpeechTiming, number>>;

export interface SpeechAttempt {
  id: number;
  retryCount: number;
  timings: SpeechTimings;
  events: { event: SpeechTiming | "error" | "retry" | "matcherRejected"; ms: number; session: number; error?: string; transcript?: string }[];
  /** Which press this was in its prompt (1 = first), and how recently the game had been talking. */
  context?: { prompt: number; press: number; msSinceTts: number | null };
  /** How the press ended: accepted, heard but rejected (matcher), silence, or a browser error. */
  outcome?: "accepted" | "rejected" | "silence" | "error";
}

/** Median and 95th percentile (nearest rank) of a list of milliseconds; null when empty. */
export function percentiles(values: number[]): { n: number; median: number; p95: number } | null {
  if (!values.length) return null;
  const v = values.slice().sort((a, b) => a - b);
  const rank = (p: number) => v[Math.min(v.length - 1, Math.max(0, Math.ceil(p * v.length) - 1))];
  return { n: v.length, median: Math.round(rank(0.5)), p95: Math.round(rank(0.95)) };
}

/**
 * Speech-attempt timings grouped the way the 2026-12-02 investigation needs them: first press in a
 * prompt vs later presses, right after the game talked (< 1.5 s) vs not. Times are ms from the press:
 * audio ready (audiostart, or the fallback), first transcript, acceptance. Counts: retries, browser
 * errors, heard-but-rejected. Memory only; no audio is ever kept.
 */
export function summarizeSpeechAttempts(attempts: readonly SpeechAttempt[]) {
  const group = (filter: (a: SpeechAttempt) => boolean) => {
    const list = attempts.filter(filter);
    const times = (mark: SpeechTiming) => list.map((a) => a.timings[mark]).filter((t): t is number => t !== undefined);
    const ready = list.map((a) => a.timings.audioStart ?? a.timings.listeningFallback).filter((t): t is number => t !== undefined);
    return {
      presses: list.length,
      audioReady: percentiles(ready),
      firstTranscript: percentiles(list.map((a) => a.timings.firstInterim ?? a.timings.final).filter((t): t is number => t !== undefined)),
      accepted: percentiles(times("accepted")),
      retries: list.reduce((n, a) => n + a.retryCount, 0),
      errors: list.filter((a) => a.outcome === "error").length,
      rejected: list.filter((a) => a.outcome === "rejected").length,
      silence: list.filter((a) => a.outcome === "silence").length,
      nudged: list.filter((a) => a.timings.nudge !== undefined).length
    };
  };
  const afterTts = (a: SpeechAttempt) => a.context?.msSinceTts !== null && a.context?.msSinceTts !== undefined && a.context.msSinceTts < 1500;
  return {
    all: group(() => true),
    firstPress: group((a) => a.context?.press === 1),
    laterPress: group((a) => (a.context?.press ?? 1) > 1),
    afterTts: group(afterTts),
    noTts: group((a) => !afterTts(a))
  };
}
const speechAttempts: SpeechAttempt[] = [];
let nextAttempt = 0;
/** Temporary diagnostics: memory only, relative milliseconds, last 20 button presses. */
export function getSpeechAttempts(): SpeechAttempt[] {
  return speechAttempts.map((attempt) => ({
    ...attempt,
    timings: Object.fromEntries(Object.entries(attempt.timings).map(([mark, at]) => [mark, at - attempt.timings.press!])),
    events: attempt.events.map((event) => ({ ...event }))
  }));
}

declare global {
  interface Window {
    __speechDebug?: boolean;
    __speechTimings?: SpeechTimings;
  }
}

/** Debug timestamps in milliseconds on the performance.now() clock, for the last mic attempt. */
export function markSpeechTiming(timings: SpeechTimings | undefined, mark: SpeechTiming, transcript?: string) {
  if (!timings) return;
  const now = performance.now();
  const attempt = speechAttempts.find((item) => item.timings === timings);
  if (attempt) {
    const ms = now - (timings.press ?? now);
    // Bounded even if a broken engine floods result events; transcripts are cut short (diagnosis
    // needs the first words, not what a child said at length).
    if (attempt.events.length < 160) attempt.events.push({ event: mark, ms, session: attempt.events.filter((event) => event.event === "recognitionStart").length + (mark === "recognitionStart" ? 1 : 0), ...(transcript ? { transcript: transcript.slice(0, 40) } : {}) });
  }
  if (mark !== "judgeDone" && timings[mark] !== undefined) return;
  timings[mark] = now;
  if (window.__speechDebug) console.debug("[speech]", mark, now - (timings.press ?? now));
}

export class AskPrompt {
  readonly el: HTMLDivElement;
  private q: HTMLDivElement;
  private cards: HTMLDivElement;
  private supportPanel: HTMLDivElement;
  private hintButton: HTMLButtonElement;
  private builderHost: HTMLDivElement;
  private builder: SentenceBuilder | null = null;
  private hintStep = 0;
  private choiceModelHelp = false;
  private supportUsed = new Map<PhraseId, SupportUsed>();
  private corrected = new Set<CorrectionCategory>();
  private mic: HTMLButtonElement;
  private meter: HTMLElement;
  private status: HTMLDivElement;
  private heard: HTMLDivElement;
  private label: HTMLDivElement;
  private resolve: ((id: PhraseId) => void) | null = null;
  private spec: AskSpec | null = null;
  private mode: Mode = "speech";
  private misses = 0;
  private silent = 0;
  private modelled = false;
  private handle: ListenHandle | null = null;
  private blocked = false;
  private lastPress = 0;
  private sessionId: symbol | null = null;
  private pending: { id: PhraseId; heard: string } | null = null;
  private partial = "";
  private lastHeard = "";
  /** Our own end-of-answer timer (continuous listening has no browser endpoint). */
  private quietTimer = 0;
  private acceptTimer = 0;
  /** Readiness grace measured from native onstart, never from the press. */
  private liveTimer = 0;
  private nudgeTimer = 0;
  private silenceTimer = 0;
  private stoppedByUs = false;
  private hintEl: HTMLDivElement;
  private timings?: SpeechTimings;
  private attempt?: SpeechAttempt;
  /** Test hook. */
  onSession: ((state: string) => void) | null = null;

  constructor(parent: HTMLElement, private env: AskEnv) {
    this.q = h("div", { class: "q" });
    this.label = h("div", { class: "label" }, "Say it!");
    this.cards = h("div", { class: "cards" });
    this.hintButton = h("button", { type: "button", class: "speaking-hint", "data-test": "speaking-hint", onclick: () => this.nextHint() }, "Hint");
    this.supportPanel = h("div", { class: "speaking-support", "data-test": "speaking-support" }, this.label, this.cards, this.hintButton);
    this.builderHost = h("div", { class: "sentence-builder-host", hidden: true });
    this.mic = h("button", { class: "mic", "aria-label": "Microphone", "data-test": "mic" }, "🎤");
    this.meter = h("i");
    this.status = h("div", { class: "status", role: "status" });
    this.heard = h("div", { class: "heard" });
    this.hintEl = h("div", { class: "ask-hint hidden", "data-test": "ask-hint" });
    this.el = h(
      "div",
      { class: "ask hidden" },
      this.q,
      this.supportPanel,
      h("div", { class: "mic-col" }, this.mic, h("div", { class: "meter" }, this.meter)),
      this.status,
      this.heard,
      this.builderHost,
      this.hintEl
    );
    this.mic.addEventListener("click", () => this.press());
    window.addEventListener("keydown", (e) => {
      const button = (e.target as HTMLElement | null)?.tagName === "BUTTON";
      if (e.key === " " && this.resolve && this.mode === "speech" && (!button || e.target === this.mic)) {
        e.preventDefault();
        if (!e.repeat) this.press();
      }
    });
    parent.appendChild(this.el);
  }

  get open(): boolean {
    return this.resolve !== null;
  }

  private promptCount = 0;
  private pressesInPrompt = 0;

  ask(spec: AskSpec): Promise<PhraseId> {
    this.finish();
    if (spec.signal?.aborted) return Promise.reject(spec.signal.reason);
    this.promptCount++;
    this.pressesInPrompt = 0;
    this.spec = spec;
    this.misses = 0;
    this.silent = 0;
    this.modelled = false;
    this.hintStep = 0;
    this.choiceModelHelp = false;
    this.supportUsed.clear();
    this.corrected.clear();
    this.heard.textContent = "";
    this.mode = this.speechUsable() ? "speech" : "tap";
    if (spec.question) {
      this.q.innerHTML = `<span class="mini">${portraitOf(spec.question.who)}</span><span>${spec.question.en.replace(/\*\*/g, "")}</span>`;
      if (spec.question.ja && this.env.japanese()) {
        this.q.lastElementChild?.append(h("span", { class: "ja ask-question-ja" }, spec.question.ja));
      }
      this.q.style.display = "";
    } else this.q.style.display = "none";
    this.el.classList.remove("hidden");
    if (this.mode === "speech") this.renderSupport();
    else this.openBuilder();
    this.showHint(!!spec.hintNow);
    if (this.mode === "speech") {
      this.setStatus("Tap the mic and speak!", "マイクを おして、えいごで いってね！");
      if (spec.model) void this.modelSentence();
    } else this.setTapStatus();
    return new Promise((resolve, reject) => {
      const abort = () => {
        this.finish();
        reject(spec.signal?.reason);
      };
      spec.signal?.addEventListener("abort", abort, { once: true });
      this.resolve = (id) => {
        spec.signal?.removeEventListener("abort", abort);
        resolve(id);
      };
    });
  }

  private speechUsable(): boolean {
    return this.env.micAllowed() && recognition.supported && !this.blocked;
  }

  private noteSupport(id: PhraseId, amount: SupportUsed) {
    if (SUPPORT_WEIGHT[amount] > SUPPORT_WEIGHT[this.supportUsed.get(id) ?? "none"]) this.supportUsed.set(id, amount);
  }

  private modelButton(id: PhraseId) {
    return h("button", {
      type: "button", class: "listen", "aria-label": "Listen",
      onclick: (event: MouseEvent) => { audio.click(); this.noteSupport(id, "full"); void this.speakModelButton(event.currentTarget as HTMLButtonElement, PHRASES[id].en); }
    }, "🔊");
  }

  private renderSupport() {
    const spec = this.spec!;
    this.cards.innerHTML = "";
    const tap = this.mode === "tap";
    this.el.setAttribute("data-mode", this.mode);
    const choices = spec.options.map((id) => PHRASES[id]);
    const labels = choiceLabels(choices);
    const ids = this.builder ? [this.builder.state.target] : spec.options;
    this.supportPanel.setAttribute("data-hint", String(this.hintStep));
    this.hintButton.textContent = this.hintStep === 3 ? "🔊 Hint" : "Hint";
    this.label.textContent = tap ? (this.builder ? "Build the sentence" : "") : "Say it!";
    for (const [index, id] of ids.entries()) {
      const p = PHRASES[id];
      const authored = PHRASE_SUPPORT[id];
      const support = { goal: spec.goal ?? authored?.goal, frame: spec.frame ?? authored?.frame };
      const level = speakingLevel(this.env.practice?.(id), support, spec.model);
      if (index === 0) this.supportPanel.setAttribute("data-level", level);
      const shown = this.hintStep >= 2 ? "full" : this.hintStep === 1 ? "partial"
        : tap ? "none" : level === "learn" ? "full" : level === "practice" ? "partial" : "none";
      if (tap && shown === "none") continue;
      this.noteSupport(id, shown);
      const text = shown === "full" ? p.en : shown === "partial" ? starter(p.en, support) : support.goal?.en;
      const ja = this.env.japanese() ? shown === "none" ? support.goal?.ja : shown === "full" ? p.ja : undefined : undefined;
      // Whenever the whole sentence the child should say is on screen (the model itself, or a goal
      // such as "Say: This is for you."), it can be heard: one 🔊 per card, at every level and hint step.
      const listen = showsWholeSentence(text, p.en) || this.choiceModelHelp;
      const choice = shown === "partial" && ids.length > 1 ? labels[index] : undefined;
      this.cards.appendChild(h("div", { class: "say-card", "data-phrase": tap ? undefined : id, "data-level": level },
        h("span", {}, choice ? h("span", { class: "ask-choice-word" }, choice) : null, text, ja ? h("span", { class: "ja" }, ja) : null),
        listen ? this.modelButton(id) : null
      ));
    }
    this.mic.style.display = tap ? "none" : "";
    this.meter.parentElement!.style.display = tap ? "none" : "";
  }

  private nextHint() {
    if (!this.resolve || this.acceptTimer || this.builder?.state.correction) return;
    audio.click();
    this.hintStep = Math.min(3, this.hintStep + 1);
    this.renderSupport();
    const ids = this.builder ? [this.builder.state.target] : this.spec!.options;
    if (this.hintStep === 3 && ids.length === 1) {
      this.noteSupport(ids[0], "full");
      void this.speakModel(PHRASES[ids[0]].en);
    }
  }

  private openBuilder(id?: PhraseId) {
    const spec = this.spec!;
    const choices = spec.options.map((option) => PHRASES[option]);
    this.builder?.dispose();
    this.builder = null;
    this.supportPanel.inert = this.hintEl.inert = false;
    this.builderHost.hidden = false;
    if (!id && spec.kind === "choice" && choices.length > 1) {
      const labels = choiceLabels(choices);
      const meaning = h("div", { class: "sentence-meaning", "data-test": "sentence-meaning" },
        ...choices.map((phrase, index) => h("div", { class: "sentence-choice" },
          h("button", {
            type: "button", "data-choice": phrase.id,
            onclick: () => { audio.click(); this.openBuilder(phrase.id); this.setTapStatus(); }
          }, labels[index]),
          this.modelButton(phrase.id)
        ))
      );
      this.builderHost.replaceChildren(meaning);
    } else {
      const target = PHRASES[id ?? spec.options[0]];
      const back = choices.length > 1 ? h("button", {
        type: "button", class: "sentence-meaning-back", onclick: () => {
          audio.click();
          this.openBuilder();
          this.setTapStatus();
        }
      }, "Change choice") : null;
      this.builder = new SentenceBuilder({
        target, choices, japanese: this.env.japanese(), corrected: this.corrected,
        context: {
          question: spec.question?.en,
          countNoun: spec.countNoun,
          sceneAlternatives: spec.distractors?.map((option) => PHRASES[option])
        },
        listen: (text, button) => { void this.speakModelButton(button, text); },
        support: (phrase, amount) => this.noteSupport(phrase, amount),
        accept: (phrase) => this.acceptBuild(phrase),
        onCorrection: (open) => {
          this.supportPanel.inert = this.hintEl.inert = open;
          if (back) back.disabled = open;
        },
        highlightClock: spec.highlightClock
      });
      this.builderHost.replaceChildren(this.builder.el);
      if (back) this.builder.el.appendChild(back);
    }
    this.renderSupport();
  }

  private setStatus(en: string, ja?: string) {
    const html = `${en}${ja && this.env.japanese() ? ` <span class="ja">${ja}</span>` : ""}`;
    if (this.status.innerHTML !== html) this.status.innerHTML = html;
  }

  /** The spec's tip, with a button that plays the sentence clearly. */
  private showHint(on: boolean) {
    const hint = this.spec?.hint;
    this.hintEl.classList.toggle("hidden", !on || !hint);
    if (!on || !hint) return;
    const words = (text: string) => ` ${sentenceWords(text).join(" ").toLowerCase()} `;
    const record = (text: string, fallback: SupportUsed) => {
      for (const id of this.spec?.options ?? []) this.noteSupport(id, words(text).includes(words(PHRASES[id].en)) ? "full" : fallback);
    };
    record(hint.en, "partial");
    this.hintEl.innerHTML = "";
    const listen = h("button", { class: "listen", "aria-label": "Listen", "data-test": "ask-hint-listen" }, "🔊");
    listen.addEventListener("click", (e) => {
      e.stopPropagation();
      audio.click();
      record(hint.say, "partial");
      void this.speakModelButton(listen, hint.say);
    });
    this.hintEl.append(h("span", {}, "💡 ", hint.en), this.env.japanese() ? h("span", { class: "ja" }, hint.ja) : "", listen);
  }

  private setTapStatus() {
    if (this.builder) this.setStatus("Tap words to build your answer.", "ことばを タップして ぶんを つくろう！");
    else this.setStatus("Choose your answer.", "こたえたい ことばを えらぼう！");
  }

  private async speakModel(text: string) {
    await guardAudioButton(undefined, audioKey(text, voiceOf("narrator")), () => this.playModel(text));
  }

  private async playModel(text: string) {
    if (this.acceptTimer) return;
    if (this.sessionId) {
      this.clearSession();
      this.setStatus("Tap the mic and speak!", "マイクを おして、えいごで いってね！");
    }
    // One sentence at a time: a second 🔊 press replaces the first instead of queueing.
    tts.cancel();
    audio.duck(true);
    await tts.speak(text, voiceOf("narrator"));
    audio.duck(false);
  }

  private speakModelButton(button: HTMLButtonElement, text: string) {
    return guardAudioButton(button, audioKey(text, voiceOf("narrator")), () => this.playModel(text));
  }

  /**
   * Read the target sentence aloud (only when asked for: `spec.model`, or as help after misses
   * or silence). 2026-11-29: a list of choices is never read out (each card has its own 🔊),
   * and the mic stays usable: pressing it stops the reading and listens at once (before, the
   * mic was disabled for the whole reading and an early press was silently ignored).
   */
  private async modelSentence() {
    if (this.modelled || !this.spec) return;
    this.modelled = true;
    if (this.spec.options.length !== 1) {
      this.choiceModelHelp = true;
      this.renderSupport();
      this.setStatus("Tap 🔊 to listen. Then say it!", "🔊 で きいてから いってみよう！");
      return;
    }
    this.noteSupport(this.spec.options[0], "full");
    await this.speakModel(PHRASES[this.spec.options[0]].en);
  }

  private acceptBuild(id: PhraseId) {
    if (!this.resolve || this.mode !== "tap") return;
    audio.sparkle(4);
    void tts.speak(PHRASES[id].en, voiceOf("player"));
    this.finish(id);
  }

  private press() {
    if (!this.resolve || this.mode !== "speech" || this.mic.disabled) return;
    if (!this.speechUsable()) return this.forceTap();
    const now = performance.now();
    if (this.sessionId) {
      // A deliberate second press means "I'm done". Ignore accidental double-clicks.
      if (now - this.lastPress >= 350) this.handle?.stop();
      return;
    }
    this.lastPress = now;
    this.timings = window.__speechTimings = {};
    this.attempt = {
      id: ++nextAttempt, retryCount: 0, timings: this.timings, events: [],
      context: { prompt: this.promptCount, press: ++this.pressesInPrompt, msSinceTts: tts.msSinceSpeech() }
    };
    speechAttempts.push(this.attempt);
    if (speechAttempts.length > 20) speechAttempts.shift();
    markSpeechTiming(this.timings, "press");
    this.pending = null;
    this.partial = "";
    this.lastHeard = "";
    this.heard.textContent = "";
    this.startSession();
  }

  private clearQuiet() {
    window.clearTimeout(this.quietTimer);
    this.quietTimer = 0;
  }

  /** End the answer ourselves after a quiet spell (continuous listening). */
  private armQuiet(ms: number) {
    if (this.stoppedByUs) return;
    this.clearQuiet();
    const session = this.sessionId;
    this.quietTimer = window.setTimeout(() => {
      if (session === this.sessionId) this.handle?.stop();
    }, ms);
  }

  /**
   * One listening session. Listening continues through pauses ("eight...
   * thirty"); everything heard so far is judged together. A complete match is
   * taken at once; an answer that could still grow into another option ("eight"
   * when "eight thirty" is on offer) waits for a quiet spell first.
   * `prefix`: what was heard before the browser cut the previous session short.
   */
  private startSession(prefix = "") {
    const spec = this.spec as AskSpec;
    const session = (this.sessionId = Symbol());
    const current = () => session === this.sessionId;
    const timings = this.timings;
    const attempt = this.attempt;
    audio.silence(true);
    this.stoppedByUs = false;
    let live = false;
    /** The browser reported audio capture (not just the fallback grace). */
    let confirmed = false;
    let failed = false;
    /** Speech detected or a transcript arrived in this session (a continuation starts heard). */
    let heardAny = !!prefix;
    const armSilence = () => {
      window.clearTimeout(this.nudgeTimer);
      window.clearTimeout(this.silenceTimer);
      if (heardAny) return;
      this.nudgeTimer = window.setTimeout(() => {
        if (!current() || heardAny || this.stoppedByUs) return;
        markSpeechTiming(timings, "nudge");
        this.setStatus("Say it again — I'm listening!", "もういちど いってね。きいているよ！");
      }, NUDGE_MS);
      this.silenceTimer = window.setTimeout(() => {
        if (current() && !heardAny && !this.stoppedByUs) this.handle?.stop();
      }, NO_SPEECH_MS);
    };
    /**
     * `byAudio`: the browser's audiostart (the mic really captures): a confident "Speak now!" and a
     * soft cue. The fallback (an engine without audiostart) says "Listening…" instead, and upgrades
     * if audiostart comes after all.
     */
    const goLive = (byAudio: boolean) => {
      if (failed || !current() || this.stoppedByUs) return;
      if (byAudio ? confirmed : live) return;
      const first = !live;
      live = true;
      if (byAudio) confirmed = true;
      window.clearTimeout(this.liveTimer);
      if (first) markSpeechTiming(timings, "listening");
      if (!byAudio) markSpeechTiming(timings, "listeningFallback");
      if (first) armSilence();
      if (heardAny) return;
      if (byAudio) {
        audio.listenCue();
        this.mic.className = "mic listening";
        this.setStatus("Speak now!", "きいているよ… はなしてね！");
      } else {
        this.mic.className = "mic listening unconfirmed";
        this.setStatus("Listening… say it!", "きいているよ… いってね！");
      }
    };
    const hearing = () => {
      heardAny = true;
      window.clearTimeout(this.nudgeTimer);
      window.clearTimeout(this.silenceTimer);
      if (!this.stoppedByUs) this.mic.className = "mic listening hearing";
    };
    const starting = () => {
      live = false;
      confirmed = false;
      failed = false;
      this.mic.className = "mic starting";
      this.setStatus("Getting ready… wait!", "じゅんびちゅう… まってね！");
      window.clearTimeout(this.liveTimer);
    };
    starting();
    this.onSession?.(prefix ? "continue" : "listening");
    if (!current()) return;
    const options = [...spec.options, ...(spec.speechOnlyOptions ?? [])].map((id) => PHRASES[id]);
    let browserError = "";
    let speechEnded = false;
    const handle = recognition.listen(
      {
        onTiming: (mark) => {
          // Native onend can arrive after acceptance; record it on its own attempt.
          if (mark === "recognitionEnd" || mark === "closeTimeout" || mark === "abortTimeout") { markSpeechTiming(timings, mark); return; }
          if (!current()) return;
          if (mark === "speechStart") {
            speechEnded = false;
            hearing();
            this.setStatus("I hear you…", "きこえているよ…");
          }
          markSpeechTiming(timings, mark);
          if (mark === "audioStart") goLive(true);
          if (mark === "recognizerStarted" && !live) {
            window.clearTimeout(this.liveTimer);
            this.liveTimer = window.setTimeout(() => goLive(false), LIVE_FALLBACK_MS);
          }
        },
        onRetry: (count) => {
          if (!current()) return;
          browserError = "";
          if (attempt) {
            attempt.retryCount += count;
            attempt.events.push({ event: "retry", ms: performance.now() - timings!.press!, session: attempt.events.filter(({ event }) => event === "recognitionStart").length });
          }
          starting();
        },
        onResult: (raw, isFinal) => {
          if (!current()) return;
          if (!this.env.micAllowed()) return this.forceTap();
          const spoken = raw.map((a) => a.trim()).filter(Boolean);
          if (!spoken.length) return;
          const alts = prefix ? spoken.map((a) => `${prefix} ${a}`) : spoken;
          markSpeechTiming(timings, isFinal ? "final" : "firstInterim", alts[0]);
          hearing();
          this.setStatus("I hear you…", "きこえているよ…");
          const heard = alts[0];
          const changed = this.lastHeard !== heard;
          this.lastHeard = heard;
          this.heard.textContent = `“${heard}…”`;
          const startsOption = isSpeechPrefix(heard, options);
          const politePrefix = startsOption && options.every((option) => endsWithPlease(option.en));
          const j = judgeSpeech(politePrefix ? [heard] : alts, options);
          if (j.kind !== "match" && attempt && attempt.events.length < 160) attempt.events.push({ event: "matcherRejected", ms: performance.now() - timings!.press!, session: attempt.events.filter(({ event }) => event === "recognitionStart").length });
          markSpeechTiming(timings, "judgeDone");
          if (j.kind === "match") {
            markSpeechTiming(timings, "firstMatchingTranscript");
            if (!isFinal) markSpeechTiming(timings, "firstMatchingInterim");
            // Accept a match at once; a complete "…, please" skips the success hold too.
            // Without "please" the short hold lets the child finish the word.
            const complete = endsWithPlease(PHRASES[j.id].en) && endsWithPlease(j.heard);
            if (!j.pending) return this.acceptSpeech(j.id, j.heard, complete);
          }

          const wasWaiting = !!(this.pending || this.partial);
          this.pending = null;
          this.partial = "";
          if (j.kind === "match") {
            this.pending = j;
            if (changed || !this.quietTimer || !wasWaiting) this.armQuiet(SETTLE_MS);
          } else if (startsOption) {
            this.partial = heard;
            if (changed || !this.quietTimer || !wasWaiting) this.armQuiet(CONTINUE_MS);
          } else if (isFinal || speechEnded) {
            if (changed || !this.quietTimer || wasWaiting) this.armQuiet(ENDPOINT_MS);
          } else this.clearQuiet();
        },
        onSpeechEnd: () => {
          if (!current()) return;
          speechEnded = true;
          if (this.lastHeard && !this.pending && !this.partial && !this.quietTimer) this.armQuiet(ENDPOINT_MS);
        },
        onStopping: () => {
          if (!current()) return;
          this.stoppedByUs = true;
          this.clearQuiet();
          this.mic.className = "mic processing";
          this.setStatus("Checking…", "チェックちゅう…");
        },
        onError: (err) => {
          if (!current()) return;
          if (!browserError) browserError = err;
          failed = true;
          window.clearTimeout(this.liveTimer);
          this.mic.className = "mic processing";
          this.setStatus("Checking…", "チェックちゅう…");
          if (attempt && attempt.events.length < 160) attempt.events.push({ event: "error", ms: performance.now() - timings!.press!, session: attempt.events.filter(({ event }) => event === "recognitionStart").length, error: err });
        },
        onEnd: () => {
          if (current()) this.endSession(browserError, !!prefix);
        },
        onActivity: (a) => {
          if (current()) this.meter.style.width = a.speech ? "100%" : a.sound ? "55%" : a.audio ? "12%" : "0";
        }
      },
      prefix ? CONTINUE_MS + 4000 : 9000,
      true,
      () => {
        markSpeechTiming(timings, "ttsCancel");
        const ready = tts.prepareToListen();
        if (ready) return ready.then(() => { markSpeechTiming(timings, "ttsReady"); });
        markSpeechTiming(timings, "ttsReady");
      },
      1 - (attempt?.retryCount ?? 0)
    );
    if (!current()) {
      handle.abort();
      return;
    }
    this.handle = handle;
    if (prefix && !this.quietTimer) this.armQuiet(CONTINUE_MS);
  }

  private clearSession() {
    this.sessionId = null;
    window.clearTimeout(this.liveTimer);
    window.clearTimeout(this.nudgeTimer);
    window.clearTimeout(this.silenceTimer);
    this.clearQuiet();
    this.handle?.abort();
    this.handle = null;
    audio.silence(false);
    this.meter.style.width = "0";
    this.mic.className = "mic";
  }

  private acceptSpeech(id: PhraseId, heard: string, immediate = false) {
    markSpeechTiming(this.timings, "accepted");
    if (this.attempt) this.attempt.outcome = "accepted";
    if (this.spec?.speechOnlyOptions?.includes(id)) {
      this.finish(id);
      this.onSession?.("match");
      return;
    }
    if (immediate) {
      audio.sparkle(5);
      this.finish(id);
      this.onSession?.("match");
      return;
    }
    this.clearSession();
    this.mic.disabled = true;
    this.setStatus("Great!", "いいね！");
    this.heard.textContent = `“${heard}”`;
    audio.sparkle(5);
    this.cards.querySelector(`[data-phrase="${id}"]`)?.classList.add("good");
    this.acceptTimer = window.setTimeout(() => this.finish(id), SUCCESS_MS);
    this.onSession?.("match");
  }

  private endSession(browserError: string, continued: boolean) {
    const micAllowed = this.env.micAllowed();
    if (this.resolve && !browserError && micAllowed) {
      const prefix = this.pending?.heard ?? this.partial;
      if (prefix && !this.stoppedByUs && !continued) {
        this.clearSession();
        this.startSession(prefix);
        return;
      }
      if (this.pending) return this.acceptSpeech(this.pending.id, this.pending.heard);
    }
    this.clearSession();
    if (!this.resolve) return;
    if (HARD_ERRORS.has(browserError)) {
      this.blocked = true;
      this.forceTap();
      this.onSession?.("blocked");
      return;
    }
    if (!micAllowed) return this.forceTap();
    if (browserError && browserError !== "no-speech") {
      if (this.attempt) this.attempt.outcome = "error";
      this.setStatus("The microphone couldn't connect. Press and try again.", "マイクが つながらなかったよ。もういちど おしてね。");
      this.onSession?.("error");
      return;
    }
    // Only a credible spoken attempt is a miss (2026-12-08 mic-spam fix). Silence, a stop or cancel,
    // a no-speech timeout, speech events with no words, and filler-only transcripts ("uh", "hmm")
    // never advance the miss counter, however often the mic is pressed.
    const spoke = !!this.lastHeard && browserError !== "no-speech" && isCredibleSpeech(this.lastHeard);
    if (this.attempt) this.attempt.outcome = spoke ? "rejected" : "silence";
    if (!spoke) {
      this.silent++;
      this.heard.textContent = "";
      this.onSession?.("silence");
      if (this.silent >= 2 && !this.modelled) {
        this.setStatus("Listen, then say it!", "よく きいて、いってみよう！");
        void this.modelSentence();
      } else this.setStatus("Speak English into the mic!", "マイクに向かって英語を話してみよう！");
      return;
    }
    this.misses++;
    this.onSession?.("miss");
    this.heard.textContent = `I heard: “${this.lastHeard}”`;
    this.showHint(true);
    audio.hmm();
    if (this.spec?.briefRetry) {
      if (this.misses === 1) this.setStatus("Good try! Let's say it together…", "いいね！ いっしょに いってみよう…");
      else this.forceTap();
    } else if (this.misses === 1) this.setStatus("Try again!", "もういちど！");
    else if (this.misses === 2) {
      this.setStatus("Try again! Listen first.", "もういちど！ まず きいてね。");
      this.modelled = false;
      void this.modelSentence();
    } else this.forceTap();
  }

  /** Read-only copy of temporary speech diagnostics for the E2E hook surface. */
  speechAttempts() { return getSpeechAttempts(); }

  /** Read-only state for the browser harness. */
  englishState() {
    if (!this.resolve || !this.spec) return null;
    return { mode: this.mode, options: this.spec.options.slice(), builder: this.builder?.state ?? null, hint: this.hintStep };
  }

  /** Test hook: feed a transcript as if the recogniser heard it. */
  simulate(transcript: string): boolean {
    const spec = this.spec;
    if (!spec || !this.resolve || this.acceptTimer || this.builder?.state.correction) return false;
    const j = judgeSpeech([transcript], [...spec.options, ...(spec.speechOnlyOptions ?? [])].map((id) => PHRASES[id]));
    if (j.kind === "match") {
      this.finish(j.id);
      return true;
    }
    return false;
  }

  /** Test hook: tap mode always reachable. */
  forceTap() {
    if (!this.resolve || this.acceptTimer || this.mode === "tap") return;
    if (this.sessionId) this.clearSession();
    this.mode = "tap";
    this.openBuilder();
    this.setTapStatus();
  }

  private finish(id?: PhraseId) {
    audioReplayGuard.clearPanel(this.el);
    window.clearTimeout(this.acceptTimer);
    this.acceptTimer = 0;
    this.clearSession();
    this.mic.disabled = false;
    const r = this.resolve;
    this.resolve = null;
    this.builder?.dispose();
    this.builder = null;
    this.supportPanel.inert = this.hintEl.inert = false;
    this.builderHost.hidden = true;
    this.builderHost.replaceChildren();
    this.el.classList.add("hidden");
    if (r && id) {
      markSpeechTiming(this.timings, "promptResolved");
      this.env.recordPractice?.(id, this.supportUsed.get(id) ?? "none");
      r(id);
    }
    this.timings = undefined;
  }
}
