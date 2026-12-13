/**
 * The matsuri ground (2026-12-13): three stalls in a loose arc on FESTIVAL_ZONE's north side, counters facing south
 * (towards the follow camera), gaps between them leading to the lake shore; open ground in front for gathering.
 * Pure data so the scenery, navigation, spots and tests share it.
 */
import { FESTIVAL_ZONE } from "../layout.ts";
import type { Seat, XZ } from "./api.ts";

/** Stall centre and heading (rotation about y; 0 = counter faces south). Footprint STALL_SIZE. */
export const STALLS = [
  { x: 22.7, z: -7.35, heading: 0.28 },
  { x: 26.1, z: -7.75, heading: 0 },
  { x: 29.5, z: -7.3, heading: -0.28 }
] as const;
export const STALL_SIZE = { w: 2.3, d: 1.25 } as const;

const rot = (s: typeof STALLS[number], dx: number, dz: number): XZ => ({
  x: s.x + dx * Math.cos(s.heading) + dz * Math.sin(s.heading),
  z: s.z - dx * Math.sin(s.heading) + dz * Math.cos(s.heading)
});
const seat = (p: XZ, look: XZ): Seat => ({ x: p.x, z: p.z, look });

/** A point in a stall's own frame (dx across the counter, dz toward its front). */
export function stallPoint(i: number, dx: number, dz: number): XZ { return rot(STALLS[i], dx, dz); }

/** The stall's walking obstacle: a capsule along its width. */
export function stallCapsule(i: number) {
  const s = STALLS[i], a = rot(s, -STALL_SIZE.w / 2 + 0.3, 0.2), b = rot(s, STALL_SIZE.w / 2 - 0.3, 0.2);
  return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.5 };
}

export function stallFront(i: number): Seat { const s = STALLS[i]; return seat(rot(s, 0, 1.25), { x: s.x, z: s.z }); }
export function stallKeeper(i: number): Seat { const s = STALLS[i]; return seat(rot(s, 0, -0.95), rot(s, 0, 3)); }

/** Lantern poles: a ring around the open ground (strings run between consecutive poles). */
export const LANTERN_POLES: readonly XZ[] = [
  { x: 20.9, z: -5.0 }, { x: 21.1, z: -8.3 }, { x: 24.4, z: -8.9 }, { x: 27.8, z: -8.9 }, { x: 31.2, z: -8.2 },
  { x: 31.5, z: -4.9 }
];

export function festivalSeats(): Seat[] {
  const out: Seat[] = [];
  const c = { x: (FESTIVAL_ZONE.minX + FESTIVAL_ZONE.maxX) / 2, z: -5.6 };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const p = { x: c.x + Math.cos(a) * 3.6, z: c.z + Math.sin(a) * 1.2 };
    // Pairs face each other a little (chatting) while turned towards the middle.
    out.push(seat(p, { x: c.x + Math.cos(a + 0.6) * 1.2, z: c.z }));
  }
  return out;
}

export const FESTIVAL_ENTRY: XZ = { x: 20.6, z: -6.2 };
