import type { EatingItem } from "./api.ts";

export const WIDTH = 1200;
export const HEIGHT = 540;
export const MOUTH_X = 1020;
export const MIN_Y = 94;
export const MAX_Y = HEIGHT - 94;
export const ITEM_SIZE = 72;
export const ITEM_RADIUS = 34;
export const MOUTH_RADIUS = 24;
export const REACH = ITEM_RADIUS + MOUTH_RADIUS;
export const HEAD_SPEED = 480;
export const STEP = 1 / 120;
export const ENTRY_X = -ITEM_SIZE / 2;
export const EXIT_X = WIDTH + ITEM_SIZE / 2;

/**
 * Performance-driven difficulty (2026-12-13 fs8, DESIGN_DECISIONS "Plan review: resident arrival fix, eating game…").
 * Every food eaten raises the pace (speed of everything on screen and how often new things come); every toy eaten
 * lowers it, so a struggling child recovers. Tune here only.
 */
export const BALANCE = {
  /** Pixels per second at pace 1 (the old round started at 195). */
  baseSpeed: 200,
  minPace: 1,
  maxPace: 3,
  /** Pace × (1 + eatBoost) per food eaten. */
  eatBoost: 0.08,
  /** Pace × (1 − mistakeCut) per toy eaten. */
  mistakeCut: 0.28,
  /** 1/s: how quickly the felt pace follows its target, so nothing on screen jumps. */
  paceEase: 3,
  /** [pace, seconds between new things], interpolated. */
  intervals: [[1, 1.2], [1.5, 0.8], [2, 0.5], [3, 0.36]] as readonly (readonly [number, number])[],
  lanes: 5,
  /** The first few things are always food, and toys never come before this much play. */
  openingFood: 3,
  firstToyAt: 4.5,
  /** Share of toys at the slowest and the fastest pace. */
  toyShare: [0.28, 0.42] as const,
  maxToyRun: 2,
  /**
   * Free distance behind the last thing in a lane before another may enter it: wider than two mouth reaches, so
   * food right behind a toy can still be eaten without the toy.
   */
  laneGap: REACH * 2 + 44,
  /** Two toys are never this close in x, so the head always has a safe lane. */
  toyGap: ITEM_SIZE * 2.2
} as const;

export interface Flier {
  item: EatingItem;
  x: number;
  y: number;
  lane: number;
  eaten: boolean;
}

export const clampY = (y: number) => Math.max(MIN_Y, Math.min(MAX_Y, y));

export function roundSeconds(seconds = 50): number {
  return Number.isNaN(seconds) ? 50 : Math.max(45, Math.min(60, seconds));
}

export function touchesMouth(x: number, y: number, headY: number): boolean {
  const dx = x - MOUTH_X;
  const dy = y - headY;
  return dx * dx + dy * dy <= REACH * REACH;
}

export function laneY(lane: number) {
  return MIN_Y + lane * (MAX_Y - MIN_Y) / (BALANCE.lanes - 1);
}

export function clampPace(pace: number) {
  return Math.max(BALANCE.minPace, Math.min(BALANCE.maxPace, pace));
}

export function spawnInterval(pace: number) {
  const table = BALANCE.intervals;
  if (pace <= table[0][0]) return table[0][1];
  for (let i = 1; i < table.length; i++) {
    const [p1, s1] = table[i], [p0, s0] = table[i - 1];
    if (pace <= p1) return s0 + (s1 - s0) * (pace - p0) / (p1 - p0);
  }
  return table[table.length - 1][1];
}

/** One round's live field. Pure: the overlay steps it and draws it. */
export class EatingRound {
  time = 0;
  /** The pace everything moves at now; eases toward `target`. */
  pace: number = BALANCE.minPace;
  target: number = BALANCE.minPace;
  readonly fliers: Flier[] = [];
  spawned = 0;
  private spawnIn = 0.6;
  private toyRun = 0;
  private lastItem?: EatingItem;
  private lastLane = -1;

  constructor(private readonly food: readonly EatingItem[], private readonly things: readonly EatingItem[],
    private readonly random = Math.random) {}

  get speed() { return BALANCE.baseSpeed * this.pace; }

  /** Food eaten: faster. A toy eaten: slower, never below the start. */
  ate(edible: boolean) {
    this.target = clampPace(this.target * (edible ? 1 + BALANCE.eatBoost : 1 - BALANCE.mistakeCut));
  }

  /** Advances the field; returns things that just entered (for naming them aloud). */
  step(dt: number): Flier[] {
    this.time += dt;
    this.pace = clampPace(this.pace + (this.target - this.pace) * (1 - Math.exp(-BALANCE.paceEase * dt)));
    const move = this.speed * dt;
    for (const flier of this.fliers) flier.x += move;
    for (let i = this.fliers.length - 1; i >= 0; i--) {
      if (this.fliers[i].x >= EXIT_X || this.fliers[i].eaten) this.fliers.splice(i, 1);
    }
    const entered: Flier[] = [];
    this.spawnIn -= dt;
    if (this.spawnIn <= 0) {
      const flier = this.spawn();
      // A blocked spawn tries again shortly rather than waiting a whole interval.
      this.spawnIn = flier ? spawnInterval(this.pace) : 0.08;
      if (flier) entered.push(flier);
    }
    return entered;
  }

  private spawn(): Flier | null {
    const toyAllowed = this.things.length > 0 && this.spawned >= BALANCE.openingFood && this.time >= BALANCE.firstToyAt
      && this.toyRun < BALANCE.maxToyRun
      && this.fliers.every((other) => other.item.edible || other.x - ENTRY_X >= BALANCE.toyGap);
    const share = BALANCE.toyShare[0] + (BALANCE.toyShare[1] - BALANCE.toyShare[0])
      * (this.pace - BALANCE.minPace) / (BALANCE.maxPace - BALANCE.minPace);
    const toy = toyAllowed && this.random() < share;
    const free: number[] = [];
    for (let lane = 0; lane < BALANCE.lanes; lane++) {
      if (this.spawned < 2 && (lane === 0 || lane === BALANCE.lanes - 1)) continue; // gentle opening: middle lanes
      if (this.fliers.some((other) => other.lane === lane && other.x - ENTRY_X < BALANCE.laneGap)) continue;
      free.push(lane);
    }
    if (!free.length) return null;
    const choices = free.length > 1 ? free.filter((lane) => lane !== this.lastLane) : free;
    const lane = choices[Math.floor(this.random() * choices.length)];
    const pool = toy ? this.things : this.food;
    const index = Math.floor(this.random() * pool.length);
    const item = pool[index] === this.lastItem && pool.length > 1 ? pool[(index + 1) % pool.length] : pool[index];
    const flier: Flier = { item, x: ENTRY_X, y: laneY(lane), lane, eaten: false };
    this.fliers.push(flier);
    this.spawned++;
    this.toyRun = toy ? this.toyRun + 1 : 0;
    this.lastItem = item;
    this.lastLane = lane;
    return flier;
  }
}
