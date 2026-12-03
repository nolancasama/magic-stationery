/**
 * One stay in a level room (2026-12-04). The child may leave any place before it is finished, so every
 * shared wait of a level script (a spoken line, a question, a click, a drawing, someone walking in)
 * ends with `LeftRoom` once the child has left: the script unwinds at that point, its `finally` blocks
 * tidy up, and nothing keeps running behind the town. Short scenes that must not be cut in half run in
 * `hold`: a wish to leave then waits for their end.
 */
export class LeftRoom extends Error {
  constructor() {
    super("The player left the room");
    this.name = "LeftRoom";
  }
}

export class Visit {
  private readonly controller = new AbortController();
  private held = 0;
  private wanted = false;
  readonly signal = this.controller.signal;
  /** Settles when the child leaves, whether or not a script was still running. */
  readonly left = new Promise<void>((resolve) => this.signal.addEventListener("abort", () => resolve(), { once: true }));

  get leaving(): boolean {
    return this.signal.aborted;
  }

  /** True if the child leaves now, false if a scene has to finish first (they leave right after it). */
  leave(): boolean {
    if (this.held) {
      this.wanted = true;
      return false;
    }
    if (!this.leaving) this.controller.abort(new LeftRoom());
    return true;
  }

  check() {
    if (this.leaving) throw this.signal.reason;
  }

  async hold<T>(scene: () => Promise<T>): Promise<T> {
    this.check();
    this.held++;
    try {
      return await scene();
    } finally {
      this.held--;
      if (!this.held && this.wanted) this.leave();
    }
  }
}

/** A signal that follows two others (`AbortSignal.any` is too new for older Chromebooks). */
export function followSignals(a: AbortSignal, b: AbortSignal): { signal: AbortSignal; release(): void } {
  const controller = new AbortController();
  const sources = [a, b];
  const listeners = sources.map((source) => () => controller.abort(source.reason));
  const release = () => sources.forEach((source, i) => source.removeEventListener("abort", listeners[i]));
  sources.forEach((source, i) => {
    if (source.aborted) controller.abort(source.reason);
    else source.addEventListener("abort", listeners[i], { once: true });
  });
  return { signal: controller.signal, release };
}
