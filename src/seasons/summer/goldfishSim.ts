import type { GoldfishResult } from "./api.ts";

export const TANK_WIDTH = 960;
export const TANK_HEIGHT = 500;
export const POI_RADIUS = 52;

const FISH_MARGIN = 48;
const CATCH_RADIUS = POI_RADIUS * 0.7;
const MIN_CATCH_SECONDS = 0.15;
const STILL_WEAR = 0.065;
const TAU = Math.PI * 2;

export interface Goldfish {
  x: number;
  y: number;
  heading: number;
  size: number;
  speed: number;
  /** One-based bowl order, or zero while swimming in the tank. */
  caughtIndex: number;
  caughtAt: number;
  catchX: number;
  catchY: number;
}

interface Swimmer extends Goldfish {
  cruise: number;
  targetX: number;
  targetY: number;
  retargetAt: number;
  underFor: number;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/** One deterministic round. The caller advances time in seconds and handles visuals and input. */
export class GoldfishSim {
  time = 0;
  caught = 0;
  broke = false;
  durability = 1;
  submerged = false;
  readonly poi = { x: TANK_WIDTH / 2, y: TANK_HEIGHT / 2 };
  private targetX = this.poi.x;
  private targetY = this.poi.y;
  private readonly swimmers: Swimmer[] = [];
  readonly fish: readonly Goldfish[] = this.swimmers;

  constructor(count = 8, private seed = 0x6e624eb7) {
    const total = clamp(Math.floor(Number.isFinite(count) ? count : 8), 0, 12);
    for (let i = 0; i < total; i++) {
      const x = this.fieldX(), y = this.fieldY();
      const targetX = this.fieldX(), targetY = this.fieldY();
      const cruise = 36 + 33 * this.random();
      this.swimmers.push({
        x, y, targetX, targetY, cruise, speed: cruise,
        heading: Math.atan2(targetY - y, targetX - x), size: 0.8 + 0.4 * this.random(),
        retargetAt: 1.7 + this.random() * 2.6, underFor: 0,
        caughtIndex: 0, caughtAt: 0, catchX: 0, catchY: 0
      });
    }
  }

  get ended() {
    return this.broke || (this.caught > 0 && this.caught === this.fish.length);
  }

  result(hadEndedRound: boolean): GoldfishResult | null {
    if (!this.caught && !this.broke && !hadEndedRound) return null;
    return { caught: this.caught, broke: this.broke };
  }

  aim(x: number, y: number) {
    this.targetX = clamp(x, POI_RADIUS, TANK_WIDTH - POI_RADIUS);
    this.targetY = clamp(y, POI_RADIUS, TANK_HEIGHT - POI_RADIUS);
  }

  lower(x: number, y: number) {
    if (this.submerged || this.ended) return;
    this.aim(x, y);
    // A fingertip has no hover position. Place the poi where it makes contact.
    this.poi.x = this.targetX;
    this.poi.y = this.targetY;
    this.submerged = true;
    for (const fish of this.swimmers) fish.underFor = 0;
  }

  cancel() { this.submerged = false; }

  lift() {
    if (!this.submerged || this.ended) return 0;
    this.submerged = false;
    let caught = 0;
    let wear = 0.004;
    for (const fish of this.swimmers) {
      if (fish.caughtIndex || fish.underFor + 1e-8 < MIN_CATCH_SECONDS || !this.overPoi(fish)) continue;
      fish.caughtIndex = ++this.caught;
      fish.caughtAt = this.time;
      fish.catchX = this.poi.x;
      fish.catchY = this.poi.y;
      const struggle = clamp((fish.speed - fish.cruise) / fish.cruise, 0, 0.75);
      wear += 0.12 * fish.size * (1 + struggle);
      if (++caught === 2) break;
    }
    this.wear(wear);
    return caught;
  }

  step(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    if (this.ended) return;

    const follow = 1 - Math.exp(-15 * dt);
    const dx = (this.targetX - this.poi.x) * follow;
    const dy = (this.targetY - this.poi.y) * follow;
    this.poi.x += dx;
    this.poi.y += dy;
    const poiSpeed = Math.hypot(dx, dy) / dt;
    if (this.submerged) {
      const movementWear = clamp((poiSpeed - 145) * 0.0011, 0, 1.15);
      this.wear((STILL_WEAR + movementWear) * dt);
    }
    for (const fish of this.swimmers) {
      if (!fish.caughtIndex) this.swim(fish, dt, poiSpeed);
    }
  }

  private swim(fish: Swimmer, dt: number, poiSpeed: number) {
    let dx = fish.targetX - fish.x, dy = fish.targetY - fish.y;
    if (this.time >= fish.retargetAt || dx * dx + dy * dy < 45 * 45) {
      fish.targetX = this.fieldX();
      fish.targetY = this.fieldY();
      fish.retargetAt = this.time + 2 + this.random() * 3;
      dx = fish.targetX - fish.x;
      dy = fish.targetY - fish.y;
    }

    const targetDistance = Math.max(1, Math.hypot(dx, dy));
    dx /= targetDistance;
    dy /= targetDistance;
    let speed = fish.cruise * (0.97 + 0.13 * Math.sin(this.time * 2 + fish.cruise));
    if (this.submerged) {
      const poiX = this.poi.x - fish.x, poiY = this.poi.y - fish.y;
      const range = 2.4 * POI_RADIUS;
      const distance = Math.hypot(poiX, poiY);
      const near = clamp(1 - distance / range, 0, 1);
      const hurry = clamp((poiSpeed - 55) / 210, 0, 1);
      const influence = near * (0.39 - 2.25 * hurry) / Math.max(12, distance);
      dx += poiX * influence;
      dy += poiY * influence;
      speed += fish.cruise * near * hurry * 0.9;
    }

    // Turn into the tank before reaching its rim.
    const turnMargin = 54;
    dx += 2 * (clamp((FISH_MARGIN + turnMargin - fish.x) / turnMargin, 0, 1)
      - clamp((fish.x - TANK_WIDTH + FISH_MARGIN + turnMargin) / turnMargin, 0, 1));
    dy += 2 * (clamp((FISH_MARGIN + turnMargin - fish.y) / turnMargin, 0, 1)
      - clamp((fish.y - TANK_HEIGHT + FISH_MARGIN + turnMargin) / turnMargin, 0, 1));
    const turn = (Math.atan2(dy, dx) - fish.heading + 3 * Math.PI) % TAU - Math.PI;
    fish.heading = (fish.heading + clamp(turn * 4, -3.5, 3.5) * dt + 3 * Math.PI) % TAU - Math.PI;
    fish.speed += (speed - fish.speed) * (1 - Math.exp(-4 * dt));
    fish.x = clamp(fish.x + Math.cos(fish.heading) * fish.speed * dt, FISH_MARGIN, TANK_WIDTH - FISH_MARGIN);
    fish.y = clamp(fish.y + Math.sin(fish.heading) * fish.speed * dt, FISH_MARGIN, TANK_HEIGHT - FISH_MARGIN);
    fish.underFor = this.submerged && this.overPoi(fish) ? fish.underFor + dt : 0;
  }

  private overPoi(fish: Goldfish) {
    const dx = fish.x - this.poi.x, dy = fish.y - this.poi.y;
    return dx * dx + dy * dy <= CATCH_RADIUS * CATCH_RADIUS;
  }

  private wear(amount: number) {
    this.durability = Math.max(0, this.durability - amount);
    if (this.durability === 0) {
      this.broke = true;
      this.submerged = false;
    }
  }

  private fieldX() { return FISH_MARGIN + this.random() * (TANK_WIDTH - 2 * FISH_MARGIN); }
  private fieldY() { return FISH_MARGIN + this.random() * (TANK_HEIGHT - 2 * FISH_MARGIN); }

  private random() {
    this.seed = (this.seed + 0x6d2b79f5) | 0;
    let bits = Math.imul(this.seed ^ (this.seed >>> 15), this.seed | 1);
    bits ^= bits + Math.imul(bits ^ (bits >>> 7), bits | 61);
    return ((bits ^ (bits >>> 14)) >>> 0) / 4294967296;
  }
}
