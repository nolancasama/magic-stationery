export const TOP_GOAL = 10;
const TURN = 2 * Math.PI;
const WINDOW = 0.25;
const SAMPLE_LIMIT = 256;
const DECAY = 0.42;

/** Samples are in seconds and in units of the dial radius. */
export class CircularInput {
  private readonly times = new Float64Array(SAMPLE_LIMIT);
  private readonly angles = new Float64Array(SAMPLE_LIMIT);
  private head = 0;
  private count = 0;
  private net = 0;
  private travel = 0;
  private previousAngle: number | undefined;

  reset() {
    this.head = this.count = this.net = this.travel = 0;
    this.previousAngle = undefined;
  }

  sample(x: number, y: number, time: number) {
    if (x * x + y * y < 0.15 ** 2) {
      this.previousAngle = undefined;
      return;
    }
    const angle = Math.atan2(y, x);
    const previous = this.previousAngle;
    this.previousAngle = angle;
    if (previous === undefined) return;
    let delta = angle - previous;
    if (delta <= -Math.PI) delta += TURN;
    else if (delta > Math.PI) delta -= TURN;
    if (Math.abs(delta) > 100 * Math.PI / 180) return;
    this.expire(time);
    if (this.count === SAMPLE_LIMIT) this.removeOldest();
    const tail = (this.head + this.count) % SAMPLE_LIMIT;
    this.times[tail] = time;
    this.angles[tail] = delta;
    this.count++;
    this.net += delta;
    this.travel += Math.abs(delta);
  }

  turnsPerSecond(now: number): number {
    this.expire(now);
    const last = (this.head + this.count - 1 + SAMPLE_LIMIT) % SAMPLE_LIMIT;
    const displacement = Math.abs(this.net);
    if (!this.count || now - this.times[last] > 0.10 ||
        displacement < 0.55 || displacement < this.travel * 0.65) return 0;
    return displacement / (TURN * WINDOW);
  }

  private expire(time: number) {
    while (this.count && this.times[this.head] <= time - WINDOW) this.removeOldest();
  }

  private removeOldest() {
    const angle = this.angles[this.head];
    this.net -= angle;
    this.travel -= Math.abs(angle);
    this.head = (this.head + 1) % SAMPLE_LIMIT;
    this.count--;
  }
}

export interface TopState {
  phase: "ready" | "spinning" | "fallen" | "finished";
  seconds: number;
  momentum: number;
  angle: number;
}

export function newTop(): TopState {
  return { phase: "ready", seconds: 0, momentum: 0, angle: 0 };
}

/** Advances the caller-owned state in place, without allocating each frame. */
export function stepTop(s: TopState, dt: number, turnsPerSecond: number, press: boolean) {
  if (s.phase === "ready" && (press || turnsPerSecond > 0)) {
    s.phase = "spinning";
    s.momentum = 0.65;
  }
  if (s.phase !== "spinning") return;
  // Ease into a saturated gain at 1.6 turns/s. Faster input earns the same gain.
  const effort = Math.min(1, turnsPerSecond / 1.6);
  const gain = 0.95 * effort * (2 - effort);
  s.momentum = Math.max(0, Math.min(1, s.momentum + (gain - DECAY) * dt + (press ? 0.48 : 0)));
  s.seconds = Math.min(TOP_GOAL, s.seconds + dt + 1e-12);
  s.angle = (s.angle + s.momentum * dt * 11) % TURN;
  if (s.momentum === 0) s.phase = "fallen";
  else if (s.seconds === TOP_GOAL) s.phase = "finished";
}
