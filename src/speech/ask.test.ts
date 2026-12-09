import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRecognitionState } from "./recognition.ts";
import { AskPrompt, getSpeechAttempts, markSpeechTiming, type SpeechTimings } from "../ui/ask.ts";
import { Dialogue } from "../ui/dialogue.ts";
import { tts } from "./tts.ts";
import type { PhraseId } from "./phrases.ts";

// The prompt needs only basic elements here. CSS and browser interaction are covered in fixes.spec.ts.
class Element extends EventTarget {
  parentElement?: Element;
  classList = { add() {}, remove() {}, toggle() {} };
  style = {};
  append(...children: unknown[]) {
    for (const child of children) if (child instanceof Element) child.parentElement = this;
  }
  appendChild(child: Element) { this.append(child); }
  replaceChildren(...children: unknown[]) { this.append(...children); }
  setAttribute() {}
  querySelector() { return null; }
}

type Step = { at: number; text?: string; final?: boolean; end?: boolean; speechEnd?: boolean; speechStart?: boolean; error?: string };
let scripts: Step[][];
let sessions: FakeRecognition[];
/** ms before the fake microphone opens (0: at once, like the Playwright fake). */
let audioDelay = 0;
let startDelay = 0;

/** Replay the same result and stop timing as the scripted Playwright recogniser. */
/** Chrome-like timing: abort() ends 600 ms later, and a start while another session is live dies at once. */
let chromeLike = false;
let clashes = 0;
let errorOnAbort = false;
const liveSessions = new Set<FakeRecognition>();

class FakeRecognition {
  onerror?: (event: { error: string }) => void;
  onstart?: () => void;
  onresult?: (event: unknown) => void;
  onend?: () => void;
  onaudiostart?: () => void;
  onsoundstart?: () => void;
  onspeechstart?: () => void;
  onspeechend?: () => void;
  private timers: number[] = [];
  private abortErrorEmitted = false;

  start() {
    sessions.push(this);
    if (chromeLike && liveSessions.size) {
      clashes++;
      window.setTimeout(() => {
        this.onerror?.({ error: "aborted" });
        this.onend?.();
      }, 10);
      return;
    }
    liveSessions.add(this);
    if (startDelay) this.timers.push(window.setTimeout(() => this.onstart?.(), startDelay));
    else this.onstart?.();
    const results: ({ transcript: string }[] & { isFinal: boolean })[] = [];
    if (audioDelay) this.timers.push(window.setTimeout(() => this.onaudiostart?.(), audioDelay));
    else this.onaudiostart?.();
    let speaking = false;
    for (const step of scripts.shift() ?? []) {
      this.timers.push(window.setTimeout(() => {
        if (step.end) return this.abort();
        if (step.error) { this.onerror?.({ error: step.error }); return; }
        if (step.speechEnd) return this.onspeechend?.();
        if (step.speechStart) return this.onspeechstart?.();
        if (step.text && !speaking) {
          speaking = true;
          this.onsoundstart?.();
          this.onspeechstart?.();
        }
        if (results.at(-1)?.isFinal === false) results.pop();
        results.push(Object.assign([{ transcript: step.text ?? "" }], { isFinal: !!step.final }));
        this.onresult?.({ resultIndex: results.length - 1, results });
      }, step.at));
    }
  }

  stop() {
    this.timers.push(window.setTimeout(() => this.abort(), 30));
  }

  abort() {
    if (errorOnAbort && !this.abortErrorEmitted) {
      this.abortErrorEmitted = true;
      this.onerror?.({ error: "aborted" });
    }
    for (const timer of this.timers) window.clearTimeout(timer);
    const end = () => {
      liveSessions.delete(this);
      this.onend?.();
    };
    if (chromeLike) window.setTimeout(end, 600);
    else end();
  }

  lateResult(text: string) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal: true })] });
    this.onend?.();
  }
}

let pressMic: () => void;
let parent: HTMLElement;

beforeEach(() => {
  resetRecognitionState();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.spyOn(console, "debug").mockImplementation(() => {});
  const events = new EventTarget();
  vi.stubGlobal("window", Object.assign(events, {
    setTimeout, clearTimeout, __speechDebug: true, SpeechRecognition: FakeRecognition
  }));
  vi.stubGlobal("document", { createElement: () => new Element() });
  pressMic = () => events.dispatchEvent(Object.assign(new Event("keydown"), { key: " " }));
  parent = new Element() as unknown as HTMLElement;
  scripts = [];
  sessions = [];
  audioDelay = 0;
  startDelay = 0;
  chromeLike = false;
  errorOnAbort = false;
  liveSessions.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function relativeTimings() {
  const timing = window.__speechTimings as SpeechTimings;
  return Object.fromEntries(Object.entries(timing).map(([mark, at]) => [mark, at - timing.press!]));
}

function openPrompt(options: PhraseId[] = ["itsEight", "itsEightThirty"]) {
  const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => true });
  const states: string[] = [];
  prompt.onSession = (state) => states.push(state);
  const answer = prompt.ask({ kind: "choice", options });
  return { prompt, states, answer };
}

const marketFoods: PhraseId[] = ["wantApples", "wantOranges", "wantTomatoes", "wantCarrots", "wantEggs"];

describe("speech prompt timing", () => {
  it.each([
    ["I want apples, please.", "wantApples"],
    ["I want oranges, please.", "wantOranges"],
    ["I want tomatoes, please.", "wantTomatoes"],
    ["I want carrots, please.", "wantCarrots"],
    ["I want eggs, please.", "wantEggs"],
    ["Three, please.", "threePlease"]
  ] as const)("resolves the complete interim %s without a success hold", async (text, id) => {
    scripts = [[{ at: 100, text }, { at: 800, text, final: true }]];
    const { answer } = openPrompt(id === "threePlease" ? ["onePlease", "threePlease"] : marketFoods);
    pressMic();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await answer).toBe(id);
    const timing = relativeTimings();
    expect(timing.final).toBeUndefined();
    expect(timing.promptResolved - timing.firstInterim).toBe(0);
  });

  it("keeps listening after 'I want' even if a lower-ranked alternative matches", async () => {
    scripts = [[{ at: 1800, text: "I want apples, please." }]];
    const { answer, states } = openPrompt(marketFoods);
    pressMic();
    sessions[0].onresult?.({ resultIndex: 0, results: [Object.assign([
      { transcript: "I want" }, { transcript: "I want apples, please." }
    ], { isFinal: false })] });
    await vi.advanceTimersByTimeAsync(1799);
    expect(states).toEqual(["listening"]);
    expect(relativeTimings().firstMatchingTranscript).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(await answer).toBe("wantApples");
  });

  it.each([false, true])("accepts apples without 'please' at once with the short hold (final: %s)", async (final) => {
    scripts = [[{ at: 100, text: "I want apples", final }]];
    const { answer } = openPrompt(marketFoods);
    pressMic();
    await vi.advanceTimersByTimeAsync(400);
    expect(await answer).toBe("wantApples");
    expect(relativeTimings()).toMatchObject({ firstMatchingTranscript: 100, accepted: 100, promptResolved: 300 });
  });

  it("does not accept a wrong food just because it ends in 'please'", async () => {
    scripts = [[{ at: 100, text: "I want bananas, please." }, { at: 800, text: "I want bananas, please.", final: true }]];
    const { states } = openPrompt(marketFoods);
    pressMic();
    await vi.advanceTimersByTimeAsync(1830);
    expect(states).toEqual(["listening", "miss"]);
    expect(relativeTimings().firstMatchingTranscript).toBeUndefined();
    expect(relativeTimings().accepted).toBeUndefined();
  });

  it("measures a matching interim, prompt resolution and the reply start", async () => {
    scripts = [[{ at: 100, text: "it's" }, { at: 300, text: "eight thirty" }, { at: 500, text: "eight thirty", final: true }]];
    const { answer } = openPrompt();
    const dialogue = new Dialogue(parent);
    dialogue.onSpeaking = (_, speaking) => {
      if (speaking) markSpeechTiming(window.__speechTimings, "npcLineStart");
    };
    void answer.then(() => dialogue.announce("pen", "Thank you!"));
    pressMic();
    await vi.advanceTimersByTimeAsync(900);
    expect(await answer).toBe("itsEightThirty");
    expect(relativeTimings()).toEqual({
      press: 0, ttsCancel: 0, ttsReady: 0, recognitionStart: 0, recognizerStarted: 0, audioStart: 0, listening: 0, soundStart: 100, speechStart: 100,
      firstInterim: 100, firstMatchingInterim: 300, firstMatchingTranscript: 300, judgeDone: 300, accepted: 300,
      recognitionEnd: 300, promptResolved: 500, npcLineStart: 500
    });
  });

  it("measures a shorter answer settling when a longer option is offered", async () => {
    scripts = [[{ at: 300, text: "eight", final: true }]];
    const { answer } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(4000);
    expect(await answer).toBe("itsEight");
    expect(relativeTimings()).toMatchObject({ final: 300, judgeDone: 300, accepted: 3330, promptResolved: 3530 });
  });

  it("measures how long a wrong final takes to count as a miss", async () => {
    scripts = [[{ at: 300, text: "banana", final: true }]];
    const { states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(1329);
    expect(states).toEqual(["listening"]);
    await vi.advanceTimersByTimeAsync(1);
    expect(states).toEqual(["listening", "miss"]);
  });

  it("keeps a pencil prefix through a pause and joins the next session after a browser endpoint", async () => {
    scripts = [[{ at: 300, text: "Do you have", final: true }, { at: 600, end: true }], [{ at: 2100, text: "a pencil" }]];
    const { answer, states } = openPrompt(["doYouHavePencil"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(2699);
    expect(states).toEqual(["listening", "continue"]);
    sessions[0].lateResult("Do you have a pencil?");
    expect(states).toEqual(["listening", "continue"]);
    await vi.advanceTimersByTimeAsync(201);
    expect(await answer).toBe("doYouHavePencil");
    expect(states).toEqual(["listening", "continue", "match"]);
    expect(relativeTimings()).toMatchObject({ final: 300, accepted: 2700, promptResolved: 2900 });
  });

  it("lets an unmatched interim be corrected before the endpoint", async () => {
    scripts = [[{ at: 100, text: "banana" }, { at: 1500, speechEnd: true }, { at: 2300, text: "I like apples" }]];
    const { answer, states } = openPrompt(["iLikeApples"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(2299);
    expect(states).toEqual(["listening"]);
    await vi.advanceTimersByTimeAsync(201);
    expect(await answer).toBe("iLikeApples");
    expect(states).toEqual(["listening", "match"]);
  });

  it("ignores late results and cannot open another session during the success hold", async () => {
    scripts = [[{ at: 100, text: "eight thirty" }], [{ at: 100, text: "here you are" }]];
    const { prompt, answer, states } = openPrompt();
    pressMic();
    pressMic();
    await vi.advanceTimersByTimeAsync(100);
    pressMic();
    sessions[0].lateResult("eight o'clock");
    expect(sessions).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(200);
    expect(await answer).toBe("itsEightThirty");
    const next = prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    sessions[0].lateResult("here you are");
    expect(states).toEqual(["listening", "match", "listening"]);
    await vi.advanceTimersByTimeAsync(300);
    expect(await next).toBe("hereYouAre");
    expect(states).toEqual(["listening", "match", "listening", "match"]);
  });

  it("cancels the success hold when a replacement prompt opens", async () => {
    scripts = [[{ at: 100, text: "eight thirty" }], [{ at: 600, text: "here you are" }]];
    const { prompt, states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(110);
    expect(states).toEqual(["listening", "match"]);
    const next = prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    await vi.advanceTimersByTimeAsync(800);
    expect(await next).toBe("hereYouAre");
  });
});

describe("speech prompt start (2026-11-29 first-try fixes)", () => {
  const statusOf = (prompt: AskPrompt) => (prompt as unknown as { status: { innerHTML: string } }).status.innerHTML;

  it("says Getting ready until the microphone is open, then Speak now", async () => {
    audioDelay = 400;
    scripts = [[{ at: 900, text: "here you are" }]];
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    const answer = prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    expect(statusOf(prompt)).toBe("Getting ready… wait!");
    await vi.advanceTimersByTimeAsync(399);
    expect(statusOf(prompt)).toBe("Getting ready… wait!");
    await vi.advanceTimersByTimeAsync(1);
    expect(statusOf(prompt)).toBe("Speak now!");
    await vi.advanceTimersByTimeAsync(800);
    expect(await answer).toBe("hereYouAre");
  });

  it("uses the onstart grace when the browser never reports audiostart", async () => {
    audioDelay = 60_000;
    scripts = [[]];
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    void prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    await vi.advanceTimersByTimeAsync(449);
    expect(statusOf(prompt)).toBe("Getting ready… wait!");
    await vi.advanceTimersByTimeAsync(1);
    expect(statusOf(prompt)).toBe("Listening… say it!");
  });

  it("never announces readiness while native onstart is still pending", async () => {
    startDelay = 2000;
    audioDelay = 60_000;
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    void prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    await vi.advanceTimersByTimeAsync(2449);
    expect(statusOf(prompt)).toBe("Getting ready… wait!");
    await vi.advanceTimersByTimeAsync(1);
    expect(statusOf(prompt)).toBe("Listening… say it!");
  });

  it("does not announce readiness while a failed startup waits for native onend", async () => {
    audioDelay = 60_000;
    chromeLike = true;
    scripts = [[{ at: 100, error: "aborted" }], [{ at: 100, text: "Here you are.", final: true }]];
    const { prompt, answer } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(699);
    expect(statusOf(prompt)).toContain("Checking…");
    expect(relativeTimings().listening).toBeUndefined();
    await vi.advanceTimersByTimeAsync(501);
    expect(await answer).toBe("hereYouAre");
    expect(getSpeechAttempts().at(-1)!.retryCount).toBe(1);
  });

  it("keeps permission fallback when native cleanup also reports aborted", async () => {
    errorOnAbort = true;
    scripts = [[{ at: 100, error: "not-allowed" }]];
    const { prompt, states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(1000);
    expect(sessions).toHaveLength(1);
    expect(states).toEqual(["listening", "blocked"]);
    expect(prompt.englishState()).toMatchObject({ mode: "tap", builder: null });
    expect(getSpeechAttempts().at(-1)!.events.filter(({ event }) => event === "error").map(({ error }) => error)).toEqual(["not-allowed", "aborted"]);
  });

  it("treats no-speech after audio as silence without retrying or counting a miss", async () => {
    scripts = [[{ at: 100, error: "no-speech" }]];
    const { prompt, states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(1500);
    expect(sessions).toHaveLength(1);
    expect(states).toEqual(["listening", "silence"]);
    expect(statusOf(prompt)).toContain("マイクに向かって英語を話してみよう！");
    expect(getSpeechAttempts().at(-1)!.retryCount).toBe(0);
  });

  it.each([false, true])("diagnoses audio with no result (speech detected: %s) as silence", async (speech) => {
    scripts = [speech ? [{ at: 100, speechStart: true }, { at: 300, end: true }] : [{ at: 300, end: true }]];
    const { states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(1000);
    expect(sessions).toHaveLength(1);
    expect(states).toEqual(["listening", "silence"]);
    const attempt = getSpeechAttempts().at(-1)!;
    expect(attempt.retryCount).toBe(0);
    expect(attempt.timings.audioStart).toBe(0);
    expect(attempt.timings.speechStart).toBe(speech ? 100 : undefined);
    expect(attempt.timings.final).toBeUndefined();
    expect(attempt.timings.accepted).toBeUndefined();
  });

  it("retries an endpoint without audio only once and never announces readiness", async () => {
    audioDelay = 60_000;
    scripts = [[{ at: 100, end: true }], [{ at: 100, end: true }]];
    const { prompt, states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(1500);
    expect(sessions).toHaveLength(2);
    expect(states).toEqual(["listening", "silence"]);
    expect(statusOf(prompt)).toContain("Speak English into the mic!");
    const attempt = getSpeechAttempts().at(-1)!;
    expect(attempt.retryCount).toBe(1);
    expect(attempt.timings.recognizerStarted).toBe(0);
    expect(attempt.timings.audioStart).toBeUndefined();
    expect(attempt.timings.listening).toBeUndefined();
  });

  it.each(["not-allowed", "service-not-allowed"])("switches %s to the microphone-free sentence builder", async (error) => {
    scripts = [[{ at: 100, error }]];
    const { prompt, states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(1500);
    expect(sessions).toHaveLength(1);
    expect(states).toEqual(["listening", "blocked"]);
    expect(statusOf(prompt)).toContain("Choose your answer.");
    expect(prompt.englishState()).toMatchObject({ mode: "tap", builder: null });
  });

  it("does not report a browser failure after a rejected transcript as wrong English", async () => {
    scripts = [[{ at: 100, text: "banana", final: true }, { at: 200, error: "network" }]];
    const { prompt, states } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sessions).toHaveLength(1);
    expect(states).toEqual(["listening", "error"]);
    expect(statusOf(prompt)).toContain("microphone couldn't connect");
    expect(getSpeechAttempts().at(-1)!.events).toEqual(expect.arrayContaining([
      expect.objectContaining({ event: "matcherRejected" }),
      expect.objectContaining({ event: "error", error: "network", ms: 200 })
    ]));
  });

  it("shares the single retry budget with a continuation and records relative diagnostics", async () => {
    audioDelay = 60_000;
    scripts = [
      [{ at: 100, error: "aborted" }],
      [{ at: 100, text: "Do you have", final: true }, { at: 200, end: true }],
      [{ at: 100, error: "aborted" }]
    ];
    const { states } = openPrompt(["doYouHavePencil"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(2000);
    expect(sessions).toHaveLength(3);
    expect(states).toEqual(["listening", "continue", "error"]);
    const attempt = getSpeechAttempts().at(-1)!;
    expect(attempt.retryCount).toBe(1);
    expect(attempt.timings.press).toBe(0);
    expect(attempt.events.filter(({ event }) => event === "recognitionStart")).toHaveLength(3);
    expect(attempt.events).toContainEqual(expect.objectContaining({ event: "final", transcript: "Do you have" }));
    attempt.events.length = 0;
    expect(getSpeechAttempts().at(-1)!.events.length).toBeGreaterThan(0);
  });

  it("keeps only the last 20 presses in the diagnostic ring", async () => {
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    for (let i = 0; i < 21; i++) {
      scripts = [[{ at: 10, error: "no-speech" }]];
      void prompt.ask({ kind: "command", options: ["hereYouAre"] });
      pressMic();
      await vi.advanceTimersByTimeAsync(20);
    }
    const attempts = getSpeechAttempts();
    expect(attempts).toHaveLength(20);
    expect(attempts[0].id).toBe(attempts.at(-1)!.id - 19);
  });

  it("answers the next question with one press while the last recogniser is still closing", async () => {
    chromeLike = true;
    clashes = 0;
    try {
      scripts = [[{ at: 100, text: "Here you are." }], [{ at: 100, text: "Yes, I do." }]];
      const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
      const first = prompt.ask({ kind: "command", options: ["hereYouAre"] });
      pressMic();
      await vi.advanceTimersByTimeAsync(320);
      expect(await first).toBe("hereYouAre");
      // The next question comes at once and the child presses straight away: one press is enough.
      const second = prompt.ask({ kind: "choice", options: ["yesIDo", "noIDont"] });
      pressMic();
      await vi.advanceTimersByTimeAsync(1200);
      expect(await second).toBe("yesIDo");
      expect(clashes).toBe(0);
    } finally {
      chromeLike = false;
      liveSessions.clear();
    }
  });

  it("listens at once when the mic is pressed while the sentence is being read", async () => {
    // Before: the mic was disabled for the whole reading and this press was ignored.
    vi.spyOn(tts, "speak").mockImplementation(() => new Promise(() => {}));
    scripts = [[{ at: 200, text: "here you are" }]];
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    const answer = prompt.ask({ kind: "command", options: ["hereYouAre"], model: true });
    expect(tts.speak).toHaveBeenCalledTimes(1);
    pressMic();
    expect(sessions).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(500);
    expect(await answer).toBe("hereYouAre");
  });

  it("never reads a list of choices aloud", async () => {
    const speak = vi.spyOn(tts, "speak").mockResolvedValue();
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    void prompt.ask({ kind: "choice", options: ["likeYes", "likeNo"], model: true });
    await vi.advanceTimersByTimeAsync(100);
    expect(speak).not.toHaveBeenCalled();
  });
});

describe("speech investigation fixes (2026-12-02)", () => {
  const statusOf = (prompt: AskPrompt) => (prompt as unknown as { status: { innerHTML: string } }).status.innerHTML;

  it("asks to say it again in the same session when nothing is heard after the mic opens", async () => {
    // The child spoke at the press, before audio capture: then repeats when nudged. One press.
    scripts = [[{ at: 3200, text: "Here you are.", final: true }]];
    const { prompt, answer } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(2499);
    expect(statusOf(prompt)).toContain("Speak now!");
    await vi.advanceTimersByTimeAsync(1);
    expect(statusOf(prompt)).toContain("Say it again");
    await vi.advanceTimersByTimeAsync(1000);
    expect(await answer).toBe("hereYouAre");
    const attempt = getSpeechAttempts().at(-1)!;
    expect(attempt.timings.nudge).toBe(2500);
    expect(attempt.outcome).toBe("accepted");
    expect(sessions).toHaveLength(1);
  });

  it("ends a silent session at 6.5 s instead of the 9 s cap, as silence", async () => {
    scripts = [[]];
    const { prompt, states } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(6499);
    expect(states).toEqual(["listening"]);
    await vi.advanceTimersByTimeAsync(1200);
    expect(states).toEqual(["listening", "silence"]);
    expect(statusOf(prompt)).toContain("Speak English into the mic!");
    expect(getSpeechAttempts().at(-1)!.outcome).toBe("silence");
  });

  it("never cuts off slow speech: once speech starts, no silence end", async () => {
    // "Here… you… are" with 1.8 s pauses between the words (past the 6.5 s silence mark overall is fine too).
    scripts = [[{ at: 1500, text: "here" }, { at: 3300, text: "here you" }, { at: 5100, text: "here you are", final: true }]];
    const { answer } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(5600);
    expect(await answer).toBe("hereYouAre");
  });

  it("records heard-but-rejected attempts and the press context", async () => {
    scripts = [[{ at: 200, text: "banana", final: true }]];
    const { states } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(1500);
    expect(states).toEqual(["listening", "miss"]);
    const attempt = getSpeechAttempts().at(-1)!;
    expect(attempt.outcome).toBe("rejected");
    expect(attempt.context).toMatchObject({ press: 1 });
    expect(attempt.events.some((e) => e.event === "matcherRejected")).toBe(true);
  });

  it("accepts any plush command the child chooses", async () => {
    scripts = [[{ at: 150, text: "turn", final: true }]];
    const { answer } = openPrompt(["jump", "walk", "turn", "stop"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(600);
    expect(await answer).toBe("turn");
  });
});

describe("mic presses without speaking never count as misses (2026-12-08)", () => {
  const statusOf = (prompt: AskPrompt) => (prompt as unknown as { status: { innerHTML: string } }).status.innerHTML;
  const inner = (prompt: AskPrompt) => prompt as unknown as { misses: number; mode: string; silent: number };

  it("20 empty presses (stopped, timed out, no-speech, filler noise) leave zero misses and the mic on", async () => {
    const { prompt, states } = openPrompt();
    const kinds = ["stop", "noSpeech", "filler", "speechOnly", "timeout"] as const;
    for (let i = 0; i < 20; i++) {
      const kind = kinds[i % kinds.length];
      scripts.push(
        kind === "noSpeech" ? [{ at: 100, error: "no-speech" }]
          : kind === "filler" ? [{ at: 200, text: ["uh", "hmm", "a", "Oh.", "um uh"][i % 5], final: true }]
          : kind === "speechOnly" ? [{ at: 100, speechStart: true }, { at: 400, end: true }]
          : []
      );
      pressMic();
      if (kind === "stop") {
        await vi.advanceTimersByTimeAsync(400);
        pressMic(); // "I'm done" without saying anything
      }
      await vi.advanceTimersByTimeAsync(kind === "timeout" ? 8000 : 2500);
      expect(inner(prompt).misses).toBe(0);
    }
    expect(states.filter((s) => s === "miss")).toHaveLength(0);
    expect(states.filter((s) => s === "silence")).toHaveLength(20);
    expect(inner(prompt).mode).toBe("speech");
    expect(sessions).toHaveLength(20);
  });

  it("shows the speak-into-the-mic line, not wrong-answer feedback, after an empty press", async () => {
    scripts = [[{ at: 200, text: "uh", final: true }]];
    const { prompt, states } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(2500);
    expect(states).toEqual(["listening", "silence"]);
    expect(statusOf(prompt)).toContain("マイクに向かって英語を話してみよう！");
    expect(statusOf(prompt)).not.toContain("Try again");
    expect(getSpeechAttempts().at(-1)!.outcome).toBe("silence");
  });

  it("three genuine wrong answers still unlock the cards, one miss per press", async () => {
    scripts = [
      [{ at: 200, text: "banana", final: true }],
      [{ at: 200, text: "I like dogs", final: true }, { at: 600, text: "I like dogs very much", final: true }],
      [{ at: 200, text: "seven", final: true }]
    ];
    const { prompt, states } = openPrompt();
    for (let i = 0; i < 3; i++) {
      pressMic();
      await vi.advanceTimersByTimeAsync(3000);
      expect(inner(prompt).misses).toBe(i + 1);
    }
    expect(states.filter((s) => s === "miss")).toHaveLength(3);
    expect(inner(prompt).mode).toBe("tap");
  });

  it("empty presses between genuine attempts do not bring the cards closer", async () => {
    scripts = [
      [{ at: 200, text: "banana", final: true }],
      [], [{ at: 100, error: "no-speech" }], [{ at: 200, text: "hmm", final: true }],
      [{ at: 200, text: "banana", final: true }]
    ];
    const { prompt } = openPrompt();
    for (const wait of [3000, 8000, 2500, 2500, 3000]) {
      pressMic();
      await vi.advanceTimersByTimeAsync(wait);
    }
    expect(inner(prompt).misses).toBe(2);
    expect(inner(prompt).mode).toBe("speech");
  });

  it.each(["No", "Hi", "OK", "8"])("counts a short real answer (%s) as a genuine attempt", async (text) => {
    scripts = [[{ at: 1500, text, final: true }]];
    const { prompt, states } = openPrompt(["hereYouAre"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(4000);
    expect(states).toEqual(["listening", "miss"]);
    expect(inner(prompt).misses).toBe(1);
  });

  it("a filler before the answer does not get in the way of a slow, quiet speaker", async () => {
    scripts = [[{ at: 1200, text: "um" }, { at: 3000, text: "um it's eight thirty", final: true }]];
    const { answer } = openPrompt();
    pressMic();
    await vi.advanceTimersByTimeAsync(4000);
    expect(await answer).toBe("itsEightThirty");
  });

  it("a network failure is not a miss and the next press works normally", async () => {
    scripts = [[{ at: 100, error: "network" }], [{ at: 100, error: "network" }], [{ at: 300, text: "It's eight.", final: true }]];
    const { prompt, states, answer } = openPrompt(["itsEight"]);
    pressMic();
    await vi.advanceTimersByTimeAsync(2000);
    expect(states).toEqual(["listening", "error"]);
    expect(inner(prompt).misses).toBe(0);
    pressMic();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await answer).toBe("itsEight");
  });
});

describe("speech attempt summary", () => {
  it("groups first and later presses, after TTS or not, with median and p95", async () => {
    const { percentiles, summarizeSpeechAttempts } = await import("../ui/ask.ts");
    expect(percentiles([])).toBeNull();
    expect(percentiles([100, 200, 300, 400, 1000])).toEqual({ n: 5, median: 300, p95: 1000 });
    const make = (press: number, msSinceTts: number | null, audioStart: number, accepted?: number) => ({
      id: press, retryCount: 0, events: [], context: { prompt: 1, press, msSinceTts },
      timings: { press: 0, audioStart, ...(accepted !== undefined ? { accepted } : {}) },
      outcome: accepted !== undefined ? "accepted" as const : "silence" as const
    });
    const s = summarizeSpeechAttempts([make(1, 200, 900), make(2, 9000, 300, 1200), make(1, null, 400, 1500)]);
    expect(s.all.presses).toBe(3);
    expect(s.firstPress.presses).toBe(2);
    expect(s.laterPress.audioReady).toEqual({ n: 1, median: 300, p95: 300 });
    expect(s.afterTts.presses).toBe(1);
    expect(s.noTts.accepted).toEqual({ n: 2, median: 1200, p95: 1500 });
    expect(s.all.silence).toBe(1);
  });
});
