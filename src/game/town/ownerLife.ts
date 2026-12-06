/**
 * Restored owners' small outings in town (2026-12-06; DESIGN_DECISIONS "Plan review: town life…").
 * A lightweight finite-state routine: an owner waits at their station, now and then takes one
 * short outing (a stroll to a nearby spot, a chat with another owner, a rest on a free bench or a
 * bow at the shrine) and walks back. This module holds the pure choices; `Game.ownerLife` runs
 * them with the town nav (one route per leg, never per frame).
 */
import type { P2 } from "../../world/areas/townLayout.ts";

export type OwnerState = "atStore" | "walking" | "talking" | "sitting" | "shrine" | "returning";

export type Outing =
  | { kind: "stroll"; to: P2 }
  | { kind: "meet"; with: string; to: P2 }
  | { kind: "bench"; seat: string }
  | { kind: "shrine" };

export const OWNER_LIFE = {
  /** At most this many owners away from their stations at once. */
  maxAway: 2,
  /** Seconds at the station between chances of an outing. */
  waitMin: 7,
  waitSpan: 9,
  /** Chance that a chance becomes an outing. */
  goChance: 0.5,
  /** How far an outing may lead from the owner's own station (metres, straight line). */
  reach: 13,
  shrineReach: 19,
  /** Seated / chatting / bowing for this long (seconds). */
  sitMin: 6, sitSpan: 6,
  chatMin: 4, chatSpan: 3,
  /** The player this close to an owner's station sends an away owner home. */
  playerNear: 3.5,
  /** Conversational distance between two owners. */
  chatGap: 1.1
} as const;

export interface OutingContext {
  /** The owner's own station. */
  home: P2;
  /** How many owners are already away. */
  away: number;
  /** Other owners at their stations and free to chat. */
  partners: { id: string; at: P2 }[];
  /** Free town seats. */
  seats: { id: string; x: number; z: number }[];
  /** Where a visitor stands before the shrine. */
  shrine: P2;
  /** Nearby free spots to stroll to. */
  spots: P2[];
}

const dist = (a: P2, b: P2) => Math.hypot(a.x - b.x, a.z - b.z);

/** Decide whether this owner goes out now, and where. `rnd` returns [0, 1). Null = stay. */
export function chooseOuting(ctx: OutingContext, rnd: () => number = Math.random): Outing | null {
  if (ctx.away >= OWNER_LIFE.maxAway || rnd() >= OWNER_LIFE.goChance) return null;
  const near = (p: P2, reach: number = OWNER_LIFE.reach) => dist(ctx.home, p) <= reach;
  const options: Outing[] = [];
  const partners = ctx.partners.filter((p) => near(p.at));
  if (partners.length) {
    const p = partners[Math.floor(rnd() * partners.length)];
    options.push({ kind: "meet", with: p.id, to: meetPoint(ctx.home, p.at) });
  }
  const seats = ctx.seats.filter((s) => near(s));
  if (seats.length) options.push({ kind: "bench", seat: seats[Math.floor(rnd() * seats.length)].id });
  if (near(ctx.shrine, OWNER_LIFE.shrineReach)) options.push({ kind: "shrine" });
  const spots = ctx.spots.filter((s) => near(s) && dist(ctx.home, s) > 1.5);
  if (spots.length) options.push({ kind: "stroll", to: spots[Math.floor(rnd() * spots.length)] });
  if (!options.length) return null;
  return options[Math.floor(rnd() * options.length)];
}

/** Where the visitor stops to chat: `chatGap` short of the partner, on the visitor's side. */
export function meetPoint(from: P2, partner: P2): P2 {
  const d = dist(from, partner) || 1;
  const k = OWNER_LIFE.chatGap / d;
  return { x: partner.x + (from.x - partner.x) * k, z: partner.z + (from.z - partner.z) * k };
}

/** An away owner heads home when the player walks up to their shop. */
export function shouldReturn(state: OwnerState, home: P2, player: P2): boolean {
  return state !== "atStore" && state !== "returning" && dist(home, player) <= OWNER_LIFE.playerNear;
}

/** Owners away from their stations (anything but atStore). */
export function awayCount(states: Iterable<OwnerState>): number {
  let n = 0;
  for (const s of states) if (s !== "atStore") n++;
  return n;
}
