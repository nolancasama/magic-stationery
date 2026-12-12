/**
 * Behaviour checks for the fix pass, in the real game at Chromebook size:
 * - slow time answers through the real prompt + recogniser wrapper, with a
 *   scripted fake SpeechRecognition (pauses, browser cutting the session short);
 * - WASD / arrow movement (camera-relative, blocked by furniture and people),
 *   click-to-move still working, keys ignored while drawing;
 * - pen widths in the drawing panel, kept per stroke;
 * - the shopkeeper's head turning towards the player from different sides.
 */
import { expect, test, type Page } from "@playwright/test";
import type { AskSpec } from "../../src/ui/ask.ts";
import { answerSentence, sentenceBuilder, sentenceChoice } from "./englishHelpers.ts";

type Step = { at: number; text?: string; final?: boolean; end?: boolean };

/** A fake recogniser that plays `window.__speech` (results at times, optionally ending early like a non-continuous browser). */
async function installFakeSpeech(page: Page, startup?: { ttsCancelDelayMs: number; audioDelayMs: number }) {
  await page.addInitScript((startup) => {
    type Session = { continuous: boolean; requestedAt: number; audioStartAt?: number };
    const state = window as unknown as {
      __speech: Step[][];
      __sessions: Session[];
      __speechStartCalls?: number;
      __ttsBusyUntil?: number;
    };
    if (startup) {
      // Opt-in engine timing: cancellation returns before the audio service is free.
      // This is a scripted race, not a claim about Chrome's actual cancellation delay.
      const synth = window.speechSynthesis;
      const cancel = synth.cancel.bind(synth);
      Object.defineProperty(synth, "speaking", { configurable: true, get: () => performance.now() < (state.__ttsBusyUntil ?? 0) });
      Object.defineProperty(synth, "pending", { configurable: true, get: () => false });
      synth.cancel = () => {
        cancel();
        state.__ttsBusyUntil = performance.now() + startup.ttsCancelDelayMs;
      };
    }
    class FakeRec {
      lang = "";
      interimResults = true;
      maxAlternatives = 1;
      continuous = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      onstart: (() => void) | null = null;
      onaudiostart: (() => void) | null = null;
      onaudioend = null;
      onsoundstart: (() => void) | null = null;
      onsoundend = null;
      onspeechstart: (() => void) | null = null;
      onspeechend = null;
      private timers: number[] = [];
      private done = false;
      start() {
        state.__speechStartCalls = (state.__speechStartCalls ?? 0) + 1;
        if (startup && performance.now() < (state.__ttsBusyUntil ?? 0)) {
          throw new DOMException("The cancelled speech service is still closing", "InvalidStateError");
        }
        state.__sessions = state.__sessions ?? [];
        const session: Session = { continuous: this.continuous, requestedAt: performance.now() };
        state.__sessions.push(session);
        const script = state.__speech.shift() ?? [];
        const results: { transcript: string; isFinal: boolean }[] = [];
        this.onstart?.();
        const audioStart = () => {
          if (this.done) return;
          session.audioStartAt = performance.now();
          this.onaudiostart?.();
        };
        if (startup) this.timers.push(window.setTimeout(audioStart, startup.audioDelayMs));
        else audioStart();
        let speaking = false;
        for (const s of script) {
          this.timers.push(
            window.setTimeout(() => {
              if (this.done) return;
              if (s.end) return this.finish();
              if (s.text && !speaking) {
                speaking = true;
                this.onsoundstart?.();
                this.onspeechstart?.();
              }
              const last = results[results.length - 1];
              if (last && !last.isFinal) results.pop();
              results.push({ transcript: s.text ?? "", isFinal: !!s.final });
              const list = results.map((r) => Object.assign([{ transcript: r.transcript }], { isFinal: r.isFinal }));
              this.onresult?.({ resultIndex: list.length - 1, results: list });
            }, s.at)
          );
        }
      }
      private finish() {
        if (this.done) return;
        this.done = true;
        this.timers.forEach((t) => window.clearTimeout(t));
        this.onend?.();
      }
      stop() {
        window.setTimeout(() => this.finish(), 30);
      }
      abort() {
        this.finish();
      }
    }
    // Replace both names: Chromium 153+ has a native unprefixed SpeechRecognition, which the game
    // prefers. Faking only the webkit one let the real recogniser run, hear silence, and never answer.
    const w = window as unknown as { SpeechRecognition: unknown; webkitSpeechRecognition: unknown };
    w.SpeechRecognition = FakeRec;
    w.webkitSpeechRecognition = FakeRec;
  }, startup);
}

interface Api {
  speechAttempts(): { retryCount: number; events: { event: string; ms: number }[]; timings: Record<string, number | undefined> }[];
  game: {
    ask(spec: AskSpec): Promise<string>;
    say(who: "penny", en: string): Promise<void>;
    dialogue: { onSpeaking: ((who: string, speaking: boolean) => void) | null; autoNext: boolean };
    save: { settings: { mic: boolean } };
    asker: { ask(spec: unknown): Promise<string> };
    player: { position: { x: number; z: number }; drive: { x: number; y: number } };
    cast: Record<string, { position: { x: number; z: number }; heading: number; head: { rotation: { y: number } }; lookTarget: unknown }>;
    draw: { open(spec: unknown): void; next(): Promise<unknown>; isOpen: boolean; drawing: { strokes: { width?: number; points: [number, number][] }[] }; canvasRect: DOMRect };
    room: unknown;
    canWalk: boolean;
  };
}

async function openStore(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&scene=store" + query);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __ms?: Api }).__ms?.game.room), { timeout: 15000 }).toBe(true);
  await expect(page.locator("canvas").first()).toBeVisible();
  return errors;
}

/** Ask the 8:30 question through the real prompt, press the mic, and return the answer. */
async function answerTime(page: Page, sessions: Step[][], hintNow = false) {
  await page.evaluate((s) => ((window as unknown as { __speech: Step[][] }).__speech = s), sessions);
  const started = () => page.evaluate(() => (window as unknown as { __sessions?: unknown[] }).__sessions?.length ?? 0);
  const before = await started();
  const answer = page.evaluate(
    (hintNow) =>
      (window as unknown as { __ms: Api }).__ms.game.asker.ask({
        kind: "choice",
        options: ["itsEight", "itsEightThirty"],
        hint: { en: "Try saying “eight thirty” together.", ja: "「エイト・サーティ」を つなげて いってみよう！", say: "Eight thirty." },
        hintNow
      }),
    hintNow
  );
  await page.click("[data-test=mic]");
  // Fail fast if the scripted recogniser is not the one listening (a real one waits for a voice forever).
  await expect.poll(started, { timeout: 3000, message: "the fake recogniser was not started" }).toBeGreaterThan(before);
  return answer;
}

test("a complete supermarket interim resolves without waiting for the final or success hold", async ({ page }) => {
  await installFakeSpeech(page);
  await page.goto("/?e2e=1&scene=store");
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __ms?: Api }).__ms?.game.room), {
    timeout: 15_000, message: "HARNESS_PRECONDITION_FAILED: game room did not initialize"
  }).toBe(true);

  await page.evaluate(() => {
    const w = window as unknown as Window & { __ms: Api; __speech: Step[][]; __marketSpeechAnswer?: string };
    w.__speechDebug = true;
    w.__speech = [[{ at: 100, text: "I want apples, please." }, { at: 800, text: "I want apples, please.", final: true }]];
    void w.__ms.game.ask({
      kind: "choice", options: ["wantApples", "wantOranges", "wantTomatoes", "wantCarrots", "wantEggs"]
    }).then((id) => { w.__marketSpeechAnswer = id; });
  });
  const mic = page.locator("[data-test=mic]");
  await expect(mic, "HARNESS_PRECONDITION_FAILED: prompt mic is not visible").toBeVisible();
  await expect(mic, "HARNESS_PRECONDITION_FAILED: prompt mic is not enabled").toBeEnabled();
  await mic.click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __sessions?: unknown[] }).__sessions?.length ?? 0), {
    message: "HARNESS_PRECONDITION_FAILED: scripted recogniser did not start"
  }).toBe(1);
  await expect.poll(() => page.evaluate(() => window.__speechTimings?.audioStart), {
    message: "HARNESS_PRECONDITION_FAILED: scripted microphone did not open"
  }).not.toBeUndefined();
  await expect.poll(() => page.evaluate(() => window.__speechTimings?.firstInterim), {
    message: "HARNESS_PRECONDITION_FAILED: scripted interim was not delivered"
  }).not.toBeUndefined();
  await expect.poll(() => page.evaluate(() => (window as Window & { __marketSpeechAnswer?: string }).__marketSpeechAnswer)).toBe("wantApples");
  const timing = await page.evaluate(() => window.__speechTimings!);
  expect(timing.firstMatchingInterim).toBeGreaterThanOrEqual(timing.firstInterim!);
  expect(timing.final).toBeUndefined();
  const latency = timing.promptResolved! - timing.firstInterim!;
  console.log(`[market speech] complete interim → prompt resolved: ${latency.toFixed(1)} ms`);
  expect(latency).toBeLessThan(150);
});

test("the first mic press after an NPC line survives TTS cancellation settling and accepts a final answer", async ({ page }) => {
  await installFakeSpeech(page, { ttsCancelDelayMs: 100, audioDelayMs: 200 });
  await openStore(page);
  await page.evaluate(() => {
    const w = window as unknown as Window & {
      __ms: Api;
      __speech: Step[][];
      __ttsBusyUntil: number;
      __npcFirstPressAnswer?: string;
      __speechStatuses: { text: string; at: number }[];
    };
    w.__speechDebug = true;
    w.__speech = [[{ at: 500, text: "Do you have a pencil?", final: true }]];
    w.__ttsBusyUntil = Infinity;
    w.__speechStatuses = [];
    const status = document.querySelector(".ask .status")!;
    const observer = new MutationObserver(() => w.__speechStatuses.push({ text: status.textContent ?? "", at: performance.now() }));
    observer.observe(status, { childList: true });
    const game = w.__ms.game;
    game.dialogue.autoNext = false;
    void (async () => {
      await game.say("penny", "Now ask me for a pencil.");
      w.__npcFirstPressAnswer = await game.ask({ kind: "command", options: ["doYouHavePencil"], model: false });
      observer.disconnect();
    })();
  });
  const next = page.locator("[data-test=next]");
  await expect(next).toBeVisible();
  await expect(next).not.toHaveClass(/ghost/);
  await next.click();
  // The prompt opens directly after Next cancels the NPC line: no readiness sleep.
  await page.locator("[data-test=mic]").click();
  await expect.poll(() => page.evaluate(() => (window as Window & { __npcFirstPressAnswer?: string }).__npcFirstPressAnswer)).toBe("doYouHavePencil");
  const result = await page.evaluate(() => {
    const w = window as unknown as Window & {
      __ms: Api;
      __speechStartCalls: number;
      __sessions: unknown[];
      __speechStatuses: { text: string; at: number }[];
    };
    return { attempts: w.__ms.speechAttempts(), starts: w.__speechStartCalls, sessions: w.__sessions.length, statuses: w.__speechStatuses, timing: w.__speechTimings! };
  });
  expect(result.attempts).toHaveLength(1);
  expect(result.attempts[0].retryCount).toBeLessThanOrEqual(1);
  expect(result.starts).toBeLessThanOrEqual(2);
  expect(result.sessions).toBe(1);
  expect(result.statuses.some(({ text }) => text.startsWith("Getting ready…"))).toBe(true);
  const ready = result.statuses.filter(({ text }) => text.startsWith("Speak now!"));
  expect(ready.length).toBeGreaterThan(0);
  expect(ready.every(({ at }) => at >= result.timing.audioStart!)).toBe(true);
  const events = result.attempts[0].events.map(({ event }) => event);
  for (const event of ["press", "recognitionStart", "recognizerStarted", "audioStart", "speechStart", "final", "accepted"]) expect(events).toContain(event);
  expect(result.attempts[0].timings.accepted).toBeGreaterThanOrEqual(result.attempts[0].timings.final!);
});

test.describe("slow time answers (8:30)", () => {
  // Each answer takes a few seconds; a stalled prompt should fail the test, not the whole run.
  test.describe.configure({ timeout: 60_000 });
  test.beforeEach(async ({ page }) => {
    await installFakeSpeech(page);
  });

  const said = (...parts: [number, string, boolean?][]): Step[] => parts.map(([at, text, final]) => ({ at, text, final: final ?? true }));

  test("normal speed, with and without It's", async ({ page }) => {
    await openStore(page);
    expect(await answerTime(page, [said([300, "it's eight thirty"])])).toBe("itsEightThirty");
    expect(await answerTime(page, [said([300, "eight thirty"])])).toBe("itsEightThirty");
    expect(await answerTime(page, [said([300, "8:30"])])).toBe("itsEightThirty");
  });

  test("an unambiguous interim starts the NPC reply after the success feedback", async ({ page }) => {
    await openStore(page);
    const answer = page.evaluate(async (steps) => {
      const w = window as unknown as Window & { __ms: Api; __speech: Step[][] };
      w.__speechDebug = true;
      w.__speech = [steps];
      const game = w.__ms.game;
      const status = document.querySelector(".ask .status")!;
      const states: string[] = [];
      const observer = new MutationObserver(() => states.push(status.textContent ?? ""));
      observer.observe(status, { childList: true });
      const previous = game.dialogue.onSpeaking;
      const replyStarted = new Promise<void>((resolve) => {
        game.dialogue.onSpeaking = (who, speaking) => {
          previous?.(who, speaking);
          const timings = w.__speechTimings;
          if (who === "penny" && speaking && timings?.promptResolved !== undefined) {
            timings.npcLineStart = performance.now();
            game.dialogue.onSpeaking = previous;
            resolve();
          }
        };
      });
      const id = await game.ask({ kind: "choice", options: ["itsEight", "itsEightThirty"], model: false });
      void game.say("penny", "Thank you!");
      await replyStarted;
      observer.disconnect();
      return { id, states, timings: w.__speechTimings! };
    }, said([100, "it's", false], [300, "eight thirty", false], [500, "eight thirty"]));
    await page.click("[data-test=mic]");
    const { id, states, timings: t } = await answer;
    expect(id).toBe("itsEightThirty");
    expect(states.some((state) => state.startsWith("Speak now!"))).toBe(true);
    expect(states.some((state) => state.startsWith("I hear you…"))).toBe(true);
    expect(states.some((state) => state.startsWith("Great!"))).toBe(true);
    expect(t.recognitionStart! - t.press!).toBeLessThan(100);
    expect(t.audioStart).toBeGreaterThanOrEqual(t.recognitionStart!);
    expect(t.soundStart).toBeGreaterThanOrEqual(t.audioStart!);
    expect(t.speechStart).toBeGreaterThanOrEqual(t.soundStart!);
    expect(t.firstInterim).toBeGreaterThanOrEqual(t.speechStart!);
    expect(t.firstMatchingInterim).toBeGreaterThan(t.firstInterim!);
    expect(t.accepted! - t.judgeDone!).toBeLessThan(100);
    expect(t.promptResolved! - t.accepted!).toBeGreaterThanOrEqual(195);
    expect(t.promptResolved! - t.accepted!).toBeLessThan(400);
    expect(t.npcLineStart! - t.promptResolved!).toBeLessThan(100);
    expect(t.final).toBeUndefined();
  });

  test("a pencil question can continue after a pause and an early browser endpoint", async ({ page }) => {
    await openStore(page);
    const answer = page.evaluate(() => {
      const w = window as unknown as Window & { __ms: Api; __speech: Step[][] };
      w.__speech = [[{ at: 300, text: "Do you have", final: true }, { at: 600, end: true }], [{ at: 2100, text: "a pencil", final: false }]];
      return w.__ms.game.asker.ask({ kind: "command", options: ["doYouHavePencil"] });
    });
    await page.click("[data-test=mic]");
    expect(await answer).toBe("doYouHavePencil");
    expect(await page.evaluate(() => (window as unknown as { __sessions: unknown[] }).__sessions.length)).toBe(2);
  });

  test("slowly, with a short pause and with a longer pause", async ({ page }) => {
    await openStore(page);
    // "eight" (final) ... 1.2 s ... "thirty"
    expect(await answerTime(page, [said([300, "eight"], [1500, "thirty"])])).toBe("itsEightThirty");
    // "it's" ... "eight" ... 2.5 s ... "thirty"
    expect(await answerTime(page, [said([300, "it's", false], [700, "it's eight"], [3200, "thirty"])])).toBe("itsEightThirty");
  });

  test("the browser stops listening after 'eight': the next words are joined on", async ({ page }) => {
    await openStore(page);
    const sessions = [[{ at: 300, text: "eight", final: true }, { at: 600, end: true }], said([900, "thirty"])];
    expect(await answerTime(page, sessions)).toBe("itsEightThirty");
    const s = await page.evaluate(() => (window as unknown as { __sessions: { continuous: boolean }[] }).__sessions.length);
    expect(s).toBe(2);
  });

  test("'eight' alone, then quiet, is taken as eight o'clock (the truth check decides)", async ({ page }) => {
    await openStore(page);
    const t0 = Date.now();
    expect(await answerTime(page, [said([300, "eight"])])).toBe("itsEight");
    // It waited for a possible "thirty" first.
    expect(Date.now() - t0).toBeGreaterThan(2800);
  });

  test("after a miss the tip with a listen button appears, and the next try still works", async ({ page }) => {
    await openStore(page);
    await page.evaluate(() => ((window as unknown as { __speech: Step[][] }).__speech = [[{ at: 300, text: "banana", final: true }], [{ at: 300, text: "it's eight thirty", final: true }]]));
    const answer = page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.asker.ask({ kind: "choice", options: ["itsEight", "itsEightThirty"], hint: { en: "Try saying “eight thirty” together.", ja: "x", say: "Eight thirty." } }));
    await expect(page.locator("[data-test=ask-hint]")).toBeHidden();
    await page.click("[data-test=mic]");
    await expect(page.locator("[data-test=ask-hint]")).toBeVisible({ timeout: 6000 });
    await expect(page.locator(".ask .status")).toContainText("Try again!");
    await expect(page.locator("[data-test=ask-hint]")).toContainText("eight thirty");
    await expect(page.locator("[data-test=ask-hint-listen]")).toBeVisible();
    await page.click("[data-test=mic]");
    expect(await answer).toBe("itsEightThirty");
  });

  test("three speech misses offer the sentence builder", async ({ page }) => {
    await openStore(page);
    await page.evaluate(() => {
      const w = window as unknown as { __speech: Step[][]; __states: string[]; __ms: { game: { asker: { onSession: ((s: string) => void) | null } } } };
      w.__speech = [0, 1, 2].map(() => [{ at: 300, text: "banana", final: true }]);
      w.__states = [];
      w.__ms.game.asker.onSession = (s) => w.__states.push(s);
    });
    const answer = page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.asker.ask({ kind: "choice", options: ["itsEight", "itsEightThirty"] }));
    const misses = () => page.evaluate(() => (window as unknown as { __states: string[] }).__states.filter((s) => s === "miss").length);
    for (let i = 1; i <= 3; i++) {
      // The next press still uses the microphone until the third miss has ended.
      await page.click("[data-test=mic]");
      await expect.poll(misses, { timeout: 15000, message: `HARNESS_PRECONDITION_FAILED - speech miss ${i} was not recorded` }).toBe(i);
    }
    await expect(sentenceChoice(page, "itsEightThirty"), "HARNESS_PRECONDITION_FAILED - the time choice is available").toBeVisible();
    await expect(page.locator("[data-test=mic]")).toBeHidden();
    await answerSentence(page, "itsEightThirty");
    expect(await answer).toBe("itsEightThirty");
  });

  test("the teacher's mic-off setting opens the sentence builder directly", async ({ page }) => {
    await openStore(page);
    const answer = page.evaluate(() => {
      const game = (window as unknown as { __ms: Api }).__ms.game;
      game.save.settings.mic = false;
      return game.asker.ask({ kind: "command", options: ["doYouHavePencil"] });
    });
    await expect(sentenceBuilder(page, "doYouHavePencil"), "HARNESS_PRECONDITION_FAILED - the pencil builder is open").toBeVisible();
    await expect(page.locator("[data-test=mic]")).toBeHidden();
    await answerSentence(page, "doYouHavePencil");
    expect(await answer).toBe("doYouHavePencil");
    expect(await page.evaluate(() => (window as Window & { __sessions?: unknown[] }).__sessions?.length ?? 0)).toBe(0);
  });
});

test("WASD and arrows move the player, furniture and people block, clicks still work, keys ignored while drawing", async ({ page }) => {
  const errors = await openStore(page);
  const pos = () => page.evaluate(() => ({ ...(window as unknown as { __ms: Api }).__ms.game.player.position }));
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.canWalk)).toBe(true);
  const start = await pos();
  // W walks away from the camera (towards the back wall: -z).
  await page.keyboard.down("w");
  await page.waitForTimeout(700);
  await page.keyboard.up("w");
  const afterW = await pos();
  expect(afterW.z).toBeLessThan(start.z - 0.4);
  // Smooth stop: it glides a little after release, then stops.
  await page.waitForTimeout(500);
  const settled = await pos();
  await page.waitForTimeout(300);
  expect(Math.hypot(settled.x - (await pos()).x, settled.z - (await pos()).z)).toBeLessThan(0.01);
  // Arrow left moves left (-x). W stopped the player on the display table's rounded corner,
  // so this also checks gliding round a corner instead of sticking to it.
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(600);
  await page.keyboard.up("ArrowLeft");
  expect((await pos()).x).toBeLessThan(settled.x - 0.3);
  // Holding W for long never passes the counter / back wall.
  await page.keyboard.down("w");
  await page.waitForTimeout(3500);
  await page.keyboard.up("w");
  expect((await pos()).z).toBeGreaterThan(-2.95 + 0.2);
  // People block: walk straight at Ms. Penny from in front of her.
  await page.evaluate(() => {
    const g = (window as unknown as { __ms: { game: Record<string, any> } }).__ms.game;
    g.player.place(-3.5, -0.2 + 0, 0);
    g.cast.penny.place(1.0, 1.6, 0);
    g.player.place(1.0, 2.6, Math.PI);
  });
  await page.keyboard.down("w");
  await page.waitForTimeout(1500);
  await page.keyboard.up("w");
  const p = await pos();
  expect(Math.hypot(p.x - 1.0, p.z - 1.6)).toBeGreaterThan(0.45);
  // Clicking the floor still walks there.
  const box = await page.locator("canvas").first().boundingBox();
  await page.mouse.click((box?.x ?? 0) + (box?.width ?? 0) * 0.3, (box?.y ?? 0) + (box?.height ?? 0) * 0.8);
  await page.waitForTimeout(1600);
  const clicked = await pos();
  expect(Math.hypot(clicked.x - p.x, clicked.z - p.z)).toBeGreaterThan(0.5);
  // While the drawing panel is open, W types nothing and moves no one.
  await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.draw.open({ word: "pencil", wordWithArticle: "a pencil", ja: "えんぴつ", help: 0, example: null, touchpadPen: false }));
  const before = await pos();
  await page.keyboard.down("w");
  await page.waitForTimeout(500);
  await page.keyboard.up("w");
  const after = await pos();
  expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThan(0.01);
  expect(errors).toEqual([]);
});

test("pen widths: four sizes, selected one marked, each line keeps its own width", async ({ page }) => {
  await openStore(page);
  await page.evaluate(() => {
    const d = (window as unknown as { __ms: Api }).__ms.game.draw;
    d.open({ word: "pencil", wordWithArticle: "a pencil", ja: "えんぴつ", help: 0, example: null, touchpadPen: false });
    // A level script always waits for the drawing; the panel only takes input while someone does.
    void d.next();
  });
  await expect(page.locator(".width-btn")).toHaveCount(4);
  await expect(page.locator("[data-test=width-medium]")).toHaveClass(/sel/);
  const r = await page.locator("[data-test=draw-canvas]").boundingBox();
  if (!r) throw new Error("no canvas");
  const line = async (y: number) => {
    await page.mouse.move(r.x + 60, r.y + y);
    await page.mouse.down();
    await page.mouse.move(r.x + 200, r.y + y, { steps: 8 });
    await page.mouse.move(r.x + 340, r.y + y, { steps: 8 });
    await page.mouse.up();
  };
  for (const [key, y] of [["thin", 60], ["medium", 110], ["thick", 170], ["extra", 240]] as const) {
    await page.click(`[data-test=width-${key}]`);
    await expect(page.locator(`[data-test=width-${key}]`)).toHaveClass(/sel/);
    await line(y);
  }
  const widths = await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.draw.drawing.strokes.map((s) => s.width ?? 9));
  expect(widths).toEqual([5, 9, 16, 26]);
  // Undo removes the last line only.
  await page.click("[data-test=draw-undo]");
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.draw.drawing.strokes.length)).toBe(3);
  await page.screenshot({ path: "test-results/pen-widths.png" });
});

test("drawing instruction replay ignores repeated presses and warns silently", async ({ page }) => {
  await openStore(page);
  await page.evaluate(() => {
    const d = (window as unknown as { __ms: Api }).__ms.game.draw;
    d.open({ word: "pencil", wordWithArticle: "a pencil", ja: "えんぴつ", help: 0, example: null, touchpadPen: false });
    void d.next();
  });
  const listen = page.locator('.draw-head button[aria-label="Listen"]');
  await expect(listen, "HARNESS_PRECONDITION_FAILED - drawing instruction audio is available").toBeVisible();
  await expect(listen, "HARNESS_PRECONDITION_FAILED - opening instruction has finished").not.toHaveAttribute("aria-busy", "true", { timeout: 15000 });
  await page.evaluate(() => {
    const w = window as unknown as { __replayCount: number; __ms: { ttsMuted(on: boolean): void } };
    w.__replayCount = 0;
    // e2e mutes the voice (no speechSynthesis calls at all); count real speak calls instead.
    w.__ms.ttsMuted(false);
    window.speechSynthesis.speak = () => { w.__replayCount++; };
  });
  await listen.evaluate((button: HTMLButtonElement) => { for (let i = 0; i < 6; i++) button.click(); });
  await expect(listen).toHaveAttribute("aria-busy", "true");
  const warning = page.locator('[data-test="audio-listen-warning"]');
  await expect(warning).toHaveCount(1);
  await expect(warning).toBeVisible();
  await expect(warning).toContainText("Please listen!");
  expect(await page.evaluate(() => (window as unknown as { __replayCount: number }).__replayCount)).toBe(1);
});

test("the fading drawing bubble never blocks a touch stroke", async ({ page }) => {
  await openStore(page);
  await page.evaluate(() => {
    const d = (window as unknown as { __ms: Api }).__ms.game.draw;
    d.open({ word: "pencil", wordWithArticle: "a pencil", ja: "えんぴつ", help: 0, example: null, touchpadPen: false });
    void d.next();
  });
  const bubble = page.locator(".pen-bubble");
  const canvas = page.locator("[data-test=draw-canvas]");
  await expect(bubble, "HARNESS_PRECONDITION_FAILED - drawing bubble starts visible").toHaveAttribute("data-visibility", "visible");
  await expect(canvas, "HARNESS_PRECONDITION_FAILED - drawing canvas is visible").toBeVisible();
  const b = await bubble.boundingBox();
  const c = await canvas.boundingBox();
  if (!b || !c) throw new Error("HARNESS_PRECONDITION_FAILED - bubble and canvas have bounds");
  const x = Math.max(b.x + 10, c.x + 10);
  const y = Math.max(b.y + 10, c.y + 10);
  expect(x + 40, "HARNESS_PRECONDITION_FAILED - bubble overlaps the canvas").toBeLessThan(Math.min(b.x + b.width, c.x + c.width));
  expect(y, "HARNESS_PRECONDITION_FAILED - bubble overlaps the canvas").toBeLessThan(Math.min(b.y + b.height, c.y + c.height));
  // This assertion exercises the bubble's timed fade rather than waiting for readiness.
  await expect(bubble).toHaveAttribute("data-visibility", "hidden", { timeout: 7000 });
  const session = await page.context().newCDPSession(page);
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 20, y: y + 10 }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x + 40, y: y + 20 }] });
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const strokes = await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.draw.drawing.strokes);
  expect(strokes).toHaveLength(1);
  expect(strokes[0].points.length).toBeGreaterThanOrEqual(3);
});

test("the shopkeeper looks at the player from different sides, turning her head before her body", async ({ page }) => {
  await openStore(page);
  const check = async (x: number, z: number) => {
    await page.evaluate(([px, pz]) => (window as unknown as { __ms: { game: { player: { place(a: number, b: number, c: number): void } } } }).__ms.game.player.place(px, pz, 0), [x, z]);
    await page.waitForTimeout(1500);
    return page.evaluate(([px, pz]) => {
      const p = (window as unknown as { __ms: Api }).__ms.game.cast.penny;
      const gaze = p.heading + p.head.rotation.y;
      const want = Math.atan2(px - p.position.x, pz - p.position.z);
      let d = gaze - want;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      return { err: Math.abs(d), body: p.heading };
    }, [x, z]);
  };
  // In front of the counter, slightly left, slightly right, and far round to the side.
  for (const [x, z] of [[-2.75, 0.05], [-3.6, 0.3], [-1.9, 0.1]]) {
    const r = await check(x, z);
    expect(r.err, `${x},${z}`).toBeLessThan(0.25);
    // Small moves: her body stays facing the shop.
    expect(Math.abs(r.body), `${x},${z}`).toBeLessThan(0.2);
  }
  const side = await check(-1.4, -1.6);
  expect(side.err).toBeLessThan(0.3);
  expect(Math.abs(side.body)).toBeGreaterThan(0.4);
});

type DoorTestApi = {
  game: import("../../src/game/game.ts").Game;
  clickPlace(id: "store"): boolean;
  state(): { area: string | null; waiting: string };
};

async function enterStoreForDoorTest(page: Page) {
  // Use the normal town loop so Yes dispatches the real Home button handler.
  await page.addInitScript(() => {
    localStorage.setItem("ms.save.v1", JSON.stringify({
      v: 1, started: true,
      store: { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: {} }
    }));
  });
  await page.goto("/?e2e=1&speed=1");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as DoorTestApi).state().waiting), { timeout: 15000 }).toBe("place");
  expect(await page.evaluate(() => (window.__ms as unknown as DoorTestApi).clickPlace("store"))).toBe(true);
  await expect(page.locator("[data-test=objective]")).toContainText("The shop is open!", { timeout: 15000 });
}

const distanceFromDoor = (page: Page) => page.evaluate(() => {
  const { player, room } = (window.__ms as unknown as DoorTestApi).game;
  return Math.hypot(player.position.x - (room.door.x - 0.7), player.position.z - room.door.z);
});

test("walking up to the exit asks again only after walking away, and Yes goes to town", async ({ page }) => {
  await enterStoreForDoorTest(page);
  await page.evaluate(() => {
    const { player, room } = (window.__ms as unknown as DoorTestApi).game;
    // The aisle along the right wall leaves a clear path for the movement keys.
    player.place(room.door.x - 0.35, room.door.z - 2);
  });
  const bubble = page.locator("[data-test=door-exit]");
  const walkUntil = async (key: string, check: () => Promise<void>) => {
    await page.keyboard.down(key);
    try {
      await check();
    } finally {
      await page.keyboard.up(key);
    }
  };

  await expect(bubble).toBeHidden();
  await walkUntil("ArrowDown", () => expect(bubble).toBeVisible());
  await expect(bubble).toContainText("Do you want to leave?");
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/door-bubble.png` });
  await bubble.getByRole("button", { name: "No" }).click();
  await expect(bubble).toBeHidden();
  // Walk closer while dismissed to catch a prompt that would reopen on the next frame.
  await walkUntil("ArrowDown", () => expect.poll(() => distanceFromDoor(page)).toBeLessThan(0.6));
  await expect(bubble).toBeHidden();
  await walkUntil("w", () => expect.poll(() => distanceFromDoor(page)).toBeGreaterThan(1.65));
  await expect(bubble).toBeHidden();
  await walkUntil("s", () => expect(bubble).toBeVisible());
  await bubble.getByRole("button", { name: "Yes" }).click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as DoorTestApi).state().area)).toBe("town");
  await expect(bubble).toBeHidden();
});

test("clicking the exit from far away walks to it before asking", async ({ page }) => {
  await enterStoreForDoorTest(page);
  const doorPoint = await page.evaluate(() => {
    const { engine, player, room } = (window.__ms as unknown as DoorTestApi).game;
    const { door } = room;
    player.place(door.x - 3.5, door.z);
    return engine.toScreen(player.position.clone().set(door.x + 0.35, 1.25, door.z));
  });
  if (!doorPoint) throw new Error("The store door is outside the camera view");
  const bubble = page.locator("[data-test=door-exit]");
  expect(await distanceFromDoor(page)).toBeGreaterThan(1.6);
  await page.mouse.move(doorPoint.x, doorPoint.y);
  await expect(page.locator(".scene-canvas")).toHaveCSS("cursor", "pointer");
  await page.mouse.click(doorPoint.x, doorPoint.y);
  await expect(bubble).toBeHidden();
  await expect(bubble).toBeVisible();
  expect(await distanceFromDoor(page)).toBeLessThan(0.2);
  await bubble.getByRole("button", { name: "Yes" }).click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as DoorTestApi).state().area)).toBe("town");
});
