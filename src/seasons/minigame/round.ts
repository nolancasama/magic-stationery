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

export interface Flight {
  item: EatingItem;
  y: number;
  speed: number;
  enters: number;
  arrives: number;
  leaves: number;
  eaten: boolean;
}

export const clampY = (y: number) => Math.max(MIN_Y, Math.min(MAX_Y, y));

export function roundSeconds(seconds = 50): number {
  return Number.isNaN(seconds) ? 50 : Math.max(45, Math.min(60, seconds));
}

export function flightX(flight: Flight, time: number): number {
  return MOUTH_X + (time - flight.arrives) * flight.speed;
}

export function touchesMouth(x: number, y: number, headY: number): boolean {
  const dx = x - MOUTH_X;
  const dy = y - headY;
  return dx * dx + dy * dy <= REACH * REACH;
}

/** Space the arrivals at the mouth, even as later items cross the field faster. */
export function planRound(
  food: readonly EatingItem[], things: readonly EatingItem[], seconds: number, random = Math.random
): Flight[] {
  const flights: Flight[] = [];
  const middle = (MIN_Y + MAX_Y) / 2;
  let toyRun = 0;
  let introducedToy = false;
  let lastItem: EatingItem | undefined;
  let lastY = middle;
  let arrives = 5.6;
  while (arrives <= seconds - 0.42) {
    const progress = (arrives - 5.6) / (seconds - 5.6);
    const speed = 195 + 150 * progress;
    const lanes = progress < 0.08 ? 1 : progress < 0.32 ? 3 : progress < 0.64 ? 5 : 7;
    const lane = Math.floor(random() * lanes);
    let y = middle;
    if (lanes > 1) {
      const laneY = MIN_Y + lane * (MAX_Y - MIN_Y) / (lanes - 1);
      // Early courses stay near the middle. Introduce the full height gradually.
      const spread = Math.min(1, 0.5 + progress);
      y = middle + (laneY - middle) * spread;
      if (y === lastY) y = middle - (laneY - middle) * spread;
    }
    const toy: boolean = things.length > 0 && progress >= 0.19 && toyRun < 2 &&
      (!introducedToy || random() < 0.16 + 0.30 * progress);
    introducedToy ||= toy;
    toyRun = toy ? toyRun + 1 : 0;
    const pool = toy ? things : food;
    const index = Math.floor(random() * pool.length);
    const item = pool[index] === lastItem && pool.length > 1 ? pool[(index + 1) % pool.length] : pool[index];
    flights.push({
      item, y, speed, arrives, eaten: false,
      enters: arrives + (ENTRY_X - MOUTH_X) / speed,
      leaves: arrives + (EXIT_X - MOUTH_X) / speed
    });
    lastItem = item;
    lastY = y;
    arrives += 2.12 - 0.73 * progress;
  }
  return flights;
}
