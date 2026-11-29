import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HARD_ERRORS, recognition, resetRecognitionState, type ListenHandlers } from "./recognition.ts";

type StartScript = { throws?: string; audio?: boolean };
let scripts: StartScript[];
let starts: FakeRecognition[];
let live: Set<FakeRecognition>;
let overlaps: number;
let closeDelay: number;
let errorOnAbort: boolean;

/** Native end is independent of stop/abort: Chrome can release the mic later. */
class FakeRecognition {
  onstart: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onresult: ((event: unknown) => void) | null = null;
  onerror: ((event: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  private closing = false;

  start() {
    starts.push(this);
    const script = scripts.shift() ?? {};
    if (script.throws) throw Object.assign(new Error(script.throws), { name: script.throws });
    if (live.size) overlaps++;
    live.add(this);
    this.onstart?.();
    if (script.audio) this.onaudiostart?.();
  }

  stop() { this.abort(); }
  abort() {
    if (this.closing) return;
    this.closing = true;
    if (errorOnAbort) this.onerror?.({ error: "aborted" });
    if (closeDelay) window.setTimeout(() => this.finish(), closeDelay);
    else this.finish();
  }
  finish() {
    live.delete(this);
    this.onend?.();
  }
  error(error: string) { this.onerror?.({ error }); }
  result(text: string, isFinal = true) {
    this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });
  }
}

function handlers() {
  return {
    onResult: vi.fn(), onError: vi.fn(), onEnd: vi.fn(), onActivity: vi.fn(),
    onTiming: vi.fn(), onRetry: vi.fn()
  } satisfies ListenHandlers;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("window", { setTimeout, clearTimeout, SpeechRecognition: FakeRecognition });
  resetRecognitionState();
  scripts = [];
  starts = [];
  live = new Set();
  overlaps = 0;
  closeDelay = 0;
  errorOnAbort = false;
});

afterEach(() => {
  resetRecognitionState();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("recognition session ownership", () => {
  it("waits for the previous native onend even when closing exceeds 800ms", async () => {
    closeDelay = 900;
    const previous = recognition.listen(handlers());
    await vi.advanceTimersByTimeAsync(0);
    expect(starts).toHaveLength(1);
    previous.abort();
    recognition.listen(handlers());
    await vi.advanceTimersByTimeAsync(899);
    expect(starts).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(101);
    expect(starts).toHaveLength(2);
    expect(overlaps).toBe(0);
  });

  it("ignores stale native handlers after ownership passes to another attempt", async () => {
    const old = handlers();
    const oldHandle = recognition.listen(old);
    await vi.advanceTimersByTimeAsync(0);
    const native = starts[0];
    const staleResult = native.onresult;
    const staleError = native.onerror;
    const staleEnd = native.onend;
    oldHandle.abort();
    const current = handlers();
    recognition.listen(current);
    await vi.advanceTimersByTimeAsync(0);
    staleResult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "old answer" }], { isFinal: true })] });
    staleError?.({ error: "not-allowed" });
    staleEnd?.();
    expect(old.onResult).not.toHaveBeenCalled();
    expect(old.onError).not.toHaveBeenCalled();
    expect(old.onEnd).not.toHaveBeenCalled();
    starts.at(-1)!.result("new answer");
    expect(current.onResult).toHaveBeenCalledWith(["new answer"], true);
    expect(current.onEnd).not.toHaveBeenCalled();
  });

  it("does not start a queued attempt canceled while the previous native closes", async () => {
    closeDelay = 600;
    recognition.listen(handlers());
    await vi.advanceTimersByTimeAsync(0);
    const queued = recognition.listen(handlers());
    queued.abort();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(1);
    expect(overlaps).toBe(0);
  });

  it("waits for TTS settling before requesting native start", async () => {
    let settle!: () => void;
    const ready = new Promise<void>((resolve) => { settle = resolve; });
    const h = handlers();
    recognition.listen(h, 7000, false, () => ready);
    await vi.advanceTimersByTimeAsync(500);
    expect(starts).toHaveLength(0);
    expect(h.onTiming).not.toHaveBeenCalledWith("recognitionStart");
    settle();
    await vi.advanceTimersByTimeAsync(0);
    expect(starts).toHaveLength(1);
  });

  it("cancels a stop received before TTS settling instead of starting afterward", async () => {
    let settle!: () => void;
    const ready = new Promise<void>((resolve) => { settle = resolve; });
    const h = handlers();
    const handle = recognition.listen(h, 7000, false, () => ready);
    handle.stop();
    settle();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(0);
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });
});

describe("one automatic startup retry per press", () => {
  it.each(["network", "audio-capture", "not-allowed"])("retains initiating %s when cleanup emits aborted", async (error) => {
    errorOnAbort = true;
    scripts = [{ audio: true }];
    const h = handlers();
    recognition.listen(h);
    starts[0].error(error);
    await vi.advanceTimersByTimeAsync(1500);
    expect(h.onError.mock.calls.map(([type]) => type)).toEqual([error, "aborted"]);
    expect(starts).toHaveLength(error === "not-allowed" ? 1 : 2);
    expect(h.onRetry).toHaveBeenCalledTimes(error === "not-allowed" ? 0 : 1);
  });

  it("recovers from InvalidStateError and delivers a valid final on the same press", async () => {
    scripts = [{ throws: "InvalidStateError" }, { audio: true }];
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(2);
    expect(h.onRetry).toHaveBeenCalledExactlyOnceWith(1);
    starts[1].result("It's eight thirty.");
    starts[1].finish();
    expect(h.onResult).toHaveBeenCalledWith(["It's eight thirty."], true);
    expect(h.onEnd).toHaveBeenCalledTimes(1);
    expect(overlaps).toBe(0);
  });

  it.each(["aborted", "network", "audio-capture"])("retries %s before any audio", async (error) => {
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].error(error);
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(2);
    expect(h.onRetry).toHaveBeenCalledExactlyOnceWith(1);
    expect(h.onEnd).not.toHaveBeenCalled();
    expect(overlaps).toBe(0);
  });

  it.each(["network", "audio-capture"])("retries %s after audio but before speech", async (error) => {
    scripts = [{ audio: true }];
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].error(error);
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(2);
    expect(h.onRetry).toHaveBeenCalledExactlyOnceWith(1);
  });

  it("retries a native session ending before audiostart", async () => {
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(2);
    expect(h.onRetry).toHaveBeenCalledExactlyOnceWith(1);
    expect(h.onEnd).not.toHaveBeenCalled();
  });

  it("reports no-speech after audio as silence without retrying", async () => {
    scripts = [{ audio: true }];
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].error("no-speech");
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(1);
    expect(h.onError).toHaveBeenCalledWith("no-speech");
    expect(h.onRetry).not.toHaveBeenCalled();
    expect(h.onResult).not.toHaveBeenCalled();
    expect(h.onEnd).toHaveBeenCalledTimes(1);
    expect(HARD_ERRORS.has("no-speech")).toBe(false);
  });

  it.each(["not-allowed", "service-not-allowed"])("forwards %s for immediate answer-card fallback without retry", async (error) => {
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].error(error);
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(1);
    expect(h.onError).toHaveBeenCalledWith(error);
    expect(HARD_ERRORS.has(error)).toBe(true);
    expect(h.onRetry).not.toHaveBeenCalled();
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it.each(["aborted", "network", "audio-capture"])("does not retry %s after speech has started", async (error) => {
    scripts = [{ audio: true }];
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].onspeechstart?.();
    starts[0].error(error);
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    expect(starts).toHaveLength(1);
    expect(h.onRetry).not.toHaveBeenCalled();
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it("never retries a second startup failure on the same press", async () => {
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(0);
    starts[0].error("aborted");
    starts[0].finish();
    await vi.advanceTimersByTimeAsync(1500);
    starts[1].error("network");
    starts[1].finish();
    await vi.advanceTimersByTimeAsync(3000);
    expect(starts).toHaveLength(2);
    expect(h.onRetry).toHaveBeenCalledExactlyOnceWith(1);
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });

  it("does not loop when both native start calls throw InvalidStateError", async () => {
    scripts = [{ throws: "InvalidStateError" }, { throws: "InvalidStateError" }];
    const h = handlers();
    recognition.listen(h);
    await vi.advanceTimersByTimeAsync(5000);
    expect(starts).toHaveLength(2);
    expect(h.onRetry).toHaveBeenCalledExactlyOnceWith(1);
    expect(h.onEnd).toHaveBeenCalledTimes(1);
  });
});
