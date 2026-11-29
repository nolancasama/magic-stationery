import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetRecognitionState } from "./recognition.ts";
import { AskPrompt, markSpeechTiming, type SpeechTimings } from "../ui/ask.ts";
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
  setAttribute() {}
  querySelector() { return null; }
}

type Step = { at: number; text?: string; final?: boolean; end?: boolean; speechEnd?: boolean };
let scripts: Step[][];
let sessions: FakeRecognition[];
/** ms before the fake microphone opens (0: at once, like the Playwright fake). */
let audioDelay = 0;

/** Replay the same result and stop timing as the scripted Playwright recogniser. */
/** Chrome-like timing: abort() ends 600 ms later, and a start while another session is live dies at once. */
let chromeLike = false;
let clashes = 0;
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
    this.onstart?.();
    const results: ({ transcript: string }[] & { isFinal: boolean })[] = [];
    if (audioDelay) this.timers.push(window.setTimeout(() => this.onaudiostart?.(), audioDelay));
    else this.onaudiostart?.();
    let speaking = false;
    for (const step of scripts.shift() ?? []) {
      this.timers.push(window.setTimeout(() => {
        if (step.end) return this.abort();
        if (step.speechEnd) return this.onspeechend?.();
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
  chromeLike = false;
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
      press: 0, recognitionStart: 0, recognizerStarted: 0, audioStart: 0, listening: 0, soundStart: 100, speechStart: 100,
      firstInterim: 100, firstMatchingInterim: 300, firstMatchingTranscript: 300, judgeDone: 300, accepted: 300,
      promptResolved: 500, npcLineStart: 500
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

  it("says Get ready until the microphone is open, then Listening", async () => {
    audioDelay = 400;
    scripts = [[{ at: 900, text: "here you are" }]];
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    const answer = prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    expect(statusOf(prompt)).toBe("Get ready…");
    await vi.advanceTimersByTimeAsync(399);
    expect(statusOf(prompt)).toBe("Get ready…");
    await vi.advanceTimersByTimeAsync(1);
    expect(statusOf(prompt)).toBe("Listening… Speak now!");
    await vi.advanceTimersByTimeAsync(800);
    expect(await answer).toBe("hereYouAre");
  });

  it("shows Listening anyway when the browser never reports the microphone opening", async () => {
    audioDelay = 60_000;
    scripts = [[]];
    const prompt = new AskPrompt(parent, { micAllowed: () => true, japanese: () => false });
    void prompt.ask({ kind: "command", options: ["hereYouAre"] });
    pressMic();
    await vi.advanceTimersByTimeAsync(1199);
    expect(statusOf(prompt)).toBe("Get ready…");
    await vi.advanceTimersByTimeAsync(1);
    expect(statusOf(prompt)).toBe("Listening… Speak now!");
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
