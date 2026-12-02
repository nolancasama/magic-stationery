/**
 * Browser text-to-speech (adapted from monster-island).
 * - Never blocks the game: if speech is missing or never reports "end", the
 *   promise resolves after a time based on the text length.
 * - Reports speaking state so music can duck and the microphone never opens
 *   while the game itself is talking.
 */

type Listener = (speaking: boolean) => void;

const synth: SpeechSynthesis | null = typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null;

let voice: SpeechSynthesisVoice | null = null;
let rateScale = 1;
let speaking = 0;
let muted = false;
const listeners = new Set<Listener>();
const live = new Set<SpeechSynthesisUtterance>(); // keep references: Chrome drops events of GC'd utterances
const pending = new Set<() => void>();
let cancelGeneration = 0;
let cancelUntil = 0;

const PREFERRED = [/Google US English/i, /Samantha/i, /Microsoft (Aria|Jenny|Ana|Zira)/i, /en[-_]US/i];

function chooseVoice(): void {
  if (!synth) return;
  const voices = synth.getVoices();
  if (!voices.length) return;
  const english = voices.filter((v) => /^en([-_]|$)/i.test(v.lang));
  for (const re of PREFERRED) {
    const v = english.find((x) => re.test(x.name) || re.test(x.lang));
    if (v) {
      voice = v;
      return;
    }
  }
  voice = english[0] ?? null;
}

if (synth) {
  chooseVoice();
  synth.addEventListener?.("voiceschanged", chooseVoice);
}

/** performance.now() when the game last stopped talking (speech diagnostics: mic presses right after a line). */
let quietSince: number | null = null;

function setSpeaking(delta: number) {
  const before = speaking > 0;
  speaking = Math.max(0, speaking + delta);
  const now = speaking > 0;
  if (before && !now && typeof performance !== "undefined") quietSince = performance.now();
  if (before !== now) listeners.forEach((l) => l(now));
}

export interface Voice {
  pitch: number;
  rate: number;
}

export const tts = {
  available: Boolean(synth),

  onSpeakingChange(l: Listener): () => void {
    listeners.add(l);
    return () => listeners.delete(l);
  },

  isSpeaking(): boolean {
    return speaking > 0;
  },

  /** Milliseconds since the game last spoke (0 while speaking, null if it never has). */
  msSinceSpeech(): number | null {
    if (speaking > 0) return 0;
    return quietSince === null ? null : performance.now() - quietSince;
  },

  /** 1 = normal classroom speed, < 1 = slower. */
  setRate(scale: number) {
    rateScale = scale;
  },

  /** Muted speech still resolves after its estimated duration (pacing stays the same). */
  setMuted(on: boolean) {
    muted = on;
  },

  speak(text: string, v: Voice = { pitch: 1.1, rate: 0.92 }): Promise<void> {
    const generation = cancelGeneration;
    const estimate = 700 + (text.length * 70) / rateScale;
    return new Promise((resolve) => {
      let done = false;
      let timer = 0;
      let utterance: SpeechSynthesisUtterance | null = null;
      setSpeaking(+1);
      const finish = () => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        if (utterance) live.delete(utterance);
        pending.delete(finish);
        setSpeaking(-1);
        resolve();
      };
      pending.add(finish);
      if (!synth || muted) {
        timer = window.setTimeout(finish, muted ? Math.min(estimate, 1400) : estimate);
        return;
      }
      if (!voice) chooseVoice();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang ?? "en-US";
      if (voice) u.voice = voice;
      u.rate = v.rate * rateScale;
      u.pitch = v.pitch;
      utterance = u;
      live.add(u);
      u.onend = finish;
      u.onerror = finish;
      // Watchdog: some Chromebooks never fire onend.
      timer = window.setTimeout(finish, estimate * 2.2 + 1500);
      if (generation !== cancelGeneration) {
        finish();
        return;
      }
      try {
        synth.speak(u);
      } catch {
        finish();
      }
    });
  },

  cancel() {
    cancelGeneration++;
    const busy = speaking > 0 || synth?.speaking || synth?.pending;
    try {
      // An idle cancel can itself disturb Chrome's speech service during mic startup.
      if (busy && synth) {
        synth.cancel();
        cancelUntil = performance.now() + 150;
      }
    } catch {
      /* ignore */
    }
    // Browser cancel does not reliably report onend. Release duck/mic state now.
    pending.forEach((finish) => finish());
  },

  /** Cancel the model/NPC voice and let Chrome release the shared audio service. */
  prepareToListen(): Promise<void> | void {
    this.cancel();
    if (!synth || performance.now() >= cancelUntil && !synth.speaking && !synth.pending) return;
    const deadline = performance.now() + 1000;
    return new Promise((resolve) => {
      const check = () => {
        const now = performance.now();
        if (now >= deadline || now >= cancelUntil && !synth.speaking && !synth.pending) resolve();
        else window.setTimeout(check, 25);
      };
      check();
    });
  }
};
