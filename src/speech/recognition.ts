/**
 * Thin wrapper around the browser SpeechRecognition API (Chrome / Chromebook).
 * One press = one bounded listening session. The caller judges results.
 * Browser session management is based on monster-island (classroom-tested).
 */

interface RecAlternative {
  transcript: string;
}
interface RecResult {
  readonly length: number;
  readonly isFinal: boolean;
  [index: number]: RecAlternative;
}
interface RecEvent {
  resultIndex: number;
  results: { readonly length: number; [index: number]: RecResult };
}
interface Rec {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: RecEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onaudioend: (() => void) | null;
  onsoundstart: (() => void) | null;
  onsoundend: (() => void) | null;
  onspeechstart: (() => void) | null;
  onspeechend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecCtor = new () => Rec;

function ctor(): RecCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export interface ListenHandlers {
  /** Ranked alternatives of the latest result. */
  onResult(alternatives: string[], isFinal: boolean): void;
  onError(error: string): void;
  /** Called exactly once when the session is over. */
  onEnd(): void;
  onActivity?(activity: ListenActivity): void;
  onSpeechEnd?(): void;
  /** The cap or caller has requested a graceful stop. */
  onStopping?(): void;
  onTiming?(event: RecognitionTiming): void;
  /** A safe startup failure is being retried within the same button press. */
  onRetry?(count: number): void;
}

export type RecognitionTiming = "recognitionStart" | "recognizerStarted" | "audioStart" | "soundStart" | "speechStart" | "recognitionEnd" | "closeTimeout" | "abortTimeout";

export interface ListenActivity {
  sound: boolean;
  speech: boolean;
  audio?: boolean;
  level?: number;
}

export interface ListenHandle {
  /** Finish speaking, retaining results delivered before the recogniser ends. */
  stop(): void;
  /** Cancel and discard all subsequent callbacks. */
  abort(): void;
}

let active: ListenHandle | null = null;
/**
 * The previous native recogniser is still shutting down (abort/stop are asynchronous in Chrome).
 * Installed BEFORE start(), and released by native onend. A broken engine gets
 * 800 ms to close, then another abort and 200 ms to acknowledge it.
 */
let closing: Promise<void> | null = null;

/** Tests only: forget a session left half-closed when fake timers were discarded. */
export function resetRecognitionState() {
  active = null;
  closing = null;
}

/** Errors that mean speech cannot work here (switch to buttons). */
export const HARD_ERRORS = new Set(["not-allowed", "service-not-allowed", "audio-capture", "unsupported", "start-failed"]);

export const recognition = {
  get supported(): boolean {
    return ctor() !== null;
  },

  /**
   * Start one bounded session. Starting another cancels the previous session.
   * `continuous`: keep listening through pauses (the caller decides when the
   * child has finished); results always report everything heard so far in the
   * session, earlier segments joined in front of each alternative of the latest.
   */
  listen(h: ListenHandlers, maxMs = 7000, continuous = false, beforeStart?: () => Promise<void> | void, retryBudget = 1): ListenHandle {
    active?.abort();
    const previous = closing;
    const Ctor = ctor();
    let ended = false;
    let timer = 0;
    let stopTimer = 0;
    let stopping = false;
    let retryTimer = 0;
    let token = 0;
    let retries = 0;
    let closeNative: ((abort: boolean) => void) | null = null;
    let native: Rec | null = null;
    let activity: ListenActivity = { sound: false, speech: false, audio: false };
    const updateActivity = (patch: Partial<ListenActivity>) => {
      if (ended) return;
      activity = { ...activity, ...patch };
      h.onActivity?.(activity);
    };
    const end = (cancelled = false) => {
      if (ended) return;
      ended = true;
      window.clearTimeout(timer);
      window.clearTimeout(stopTimer);
      window.clearTimeout(retryTimer);
      if (active === handle) active = null;
      closeNative?.(true);
      if (!cancelled) {
        h.onActivity?.({ sound: false, speech: false, audio: false });
        h.onEnd();
      }
    };
    const handle: ListenHandle = {
      stop() {
        if (ended || stopping) return;
        stopping = true;
        window.clearTimeout(timer);
        h.onStopping?.();
        if (ended) return;
        // A press while queued/starting must not leave a delayed start behind.
        if (!native) return end();
        // A final result may arrive after stop(), even when there was no interim.
        stopTimer = window.setTimeout(() => end(), 1000);
        closeNative?.(false);
        try { native.stop(); } catch { end(); }
      },
      abort() { end(true); }
    };
    active = handle;
    if (!Ctor) {
      h.onError("unsupported");
      end();
      return handle;
    }
    const begin = () => {
      if (ended || stopping || active !== handle) return;
      const session = ++token;
      const current = () => !ended && token === session && active === handle;
      const rec = native = new Ctor();
      rec.lang = "en-US";
      rec.interimResults = true;
      rec.maxAlternatives = 8;
      rec.continuous = continuous;
      let hadAudio = false;
      let hadSpeech = false;
      let error = "";
      let closed = false;
      let closeTimer = 0;
      let abortTimer = 0;
      let release = () => {};
      const done = new Promise<void>((resolve) => { release = resolve; });
      closing = done;
      const releaseOwner = () => {
        if (closed) return;
        closed = true;
        window.clearTimeout(closeTimer);
        window.clearTimeout(abortTimer);
        if (closing === done) closing = null;
        release();
      };
      const finishNative = (nativeEnded = true) => {
        if (closed) return;
        releaseOwner();
        // Capture native onend even after the prompt accepted and cancelled.
        if (nativeEnded) h.onTiming?.("recognitionEnd");
        if (!current()) return;
        window.clearTimeout(timer);
        window.clearTimeout(stopTimer);
        native = null;
        closeNative = null;
        const safe = error === "InvalidStateError" ||
          (error === "aborted" && !hadAudio && !hadSpeech) ||
          ((error === "network" || error === "audio-capture") && !hadSpeech) ||
          (!error && !hadAudio && !hadSpeech);
        if (!stopping && safe && retries === 0 && retryBudget > 0) {
          retries++;
          activity = { sound: false, speech: false, audio: false };
          h.onRetry?.(retries);
          // InvalidStateError can mean another native service is still releasing.
          if (error === "InvalidStateError") retryTimer = window.setTimeout(begin, 300);
          else begin();
        } else end();
      };
      closeNative = (abort) => {
        if (closed) return;
        if (!closeTimer) closeTimer = window.setTimeout(() => {
          // Do not merely forget an owner at the timeout: abort it first.
          h.onTiming?.("closeTimeout");
          try { rec.abort(); } catch { /* engine already stopped */ }
          if (!closed) abortTimer = window.setTimeout(() => {
            h.onTiming?.("abortTimeout");
            finishNative(false);
          }, 200);
        }, 800);
        if (abort) {
          try { rec.abort(); } catch { /* engine already stopped */ }
        }
      };
      rec.onresult = (e) => {
        if (!current() || closed) return;
        const res = e.results[e.results.length - 1];
        if (!res) return;
        // "eight" ... (pause) ... "thirty" arrive as separate results: join them.
        const before: string[] = [];
        for (let i = 0; i < e.results.length - 1; i++) {
          const t = e.results[i]?.[0]?.transcript?.trim();
          if (t) before.push(t);
        }
        const prefix = before.join(" ");
        const alts: string[] = [];
        for (let k = 0; k < res.length; k++) alts.push(prefix ? `${prefix} ${res[k].transcript.trim()}` : res[k].transcript);
        if (alts.some((text) => text.trim())) {
          hadSpeech = true;
          updateActivity({ sound: true, speech: true });
        }
        h.onResult(alts, res.isFinal);
      };
      rec.onerror = (e) => {
        if (!current() || closed) return;
        const firstError = !error;
        // abort() may itself emit "aborted": retain the initiating failure.
        if (firstError) error = e.error;
        h.onError(e.error);
        // Errors normally precede onend. Also bound engines that omit it.
        if (firstError) closeNative?.(true);
      };
      rec.onend = () => finishNative();
      rec.onstart = () => {
        if (current() && !closed) h.onTiming?.("recognizerStarted");
      };
      rec.onaudiostart = () => {
        if (!current() || closed) return;
        hadAudio = true;
        h.onTiming?.("audioStart");
        updateActivity({ audio: true });
      };
      rec.onaudioend = () => { if (current() && !closed) updateActivity({ audio: false, sound: false, speech: false }); };
      rec.onsoundstart = () => {
        if (!current() || closed) return;
        h.onTiming?.("soundStart");
        updateActivity({ sound: true });
      };
      rec.onsoundend = () => { if (current() && !closed) updateActivity({ sound: false, speech: false }); };
      rec.onspeechstart = () => {
        if (!current() || closed) return;
        hadSpeech = true;
        h.onTiming?.("speechStart");
        updateActivity({ sound: true, speech: true });
      };
      rec.onspeechend = () => {
        if (!current() || closed) return;
        updateActivity({ speech: false });
        h.onSpeechEnd?.();
      };
      // The listening budget begins at the native start, excluding closure/TTS waits.
      timer = window.setTimeout(() => handle.stop(), maxMs);
      try {
        h.onTiming?.("recognitionStart");
        rec.start();
      } catch (err) {
        error = (err as { name?: string })?.name === "InvalidStateError" ? "InvalidStateError" : "start-failed";
        h.onError(error);
        // A throwing start did not create a session, hence no onend is due.
        // Abort defensively before relinquishing the failed start's owner.
        try { rec.abort(); } catch { /* inactive */ }
        finishNative(false);
      }
    };
    const prepare = () => {
      if (ended || stopping || active !== handle) return;
      const ready = beforeStart?.();
      if (ready) void ready.then(() => { if (!ended) begin(); }, () => {
        if (!ended) { h.onError("start-failed"); end(); }
      });
      else begin();
    };
    if (previous) void previous.then(prepare);
    else prepare();
    return handle;
  }
};

export type MicPermission = "granted" | "denied" | "timeout" | "unavailable";

/** Ask for the microphone once, up front. Never waits more than `timeoutMs`. */
export async function requestMicPermission(timeoutMs = 8000): Promise<MicPermission> {
  if (!navigator.mediaDevices?.getUserMedia) return "unavailable";
  const ask = navigator.mediaDevices
    .getUserMedia({ audio: true })
    .then((stream) => {
      stream.getTracks().forEach((t) => t.stop());
      return "granted" as const;
    })
    .catch((err: unknown) => {
      const name = (err as { name?: string })?.name ?? "";
      return name === "NotFoundError" || name === "NotReadableError" ? ("unavailable" as const) : ("denied" as const);
    });
  const timeout = new Promise<MicPermission>((resolve) => window.setTimeout(() => resolve("timeout"), timeoutMs));
  return Promise.race([ask, timeout]);
}
