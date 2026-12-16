/**
 * The matsuri ground. 2026-12-16 (DESIGN_DECISIONS "Plan review: summer expansion"): moved from the strip south of
 * the lake to the east grounds (FESTIVAL_ZONE). A north–south lane runs along the lake's east side from a lantern gate
 * at the south; the stalls stand on its east side with counters turned west-south-west (towards the lane and the
 * lake, and three-quarters towards the north-looking follow camera). The lake side has benches and the fireworks
 * launch station. Pure data so the scenery, navigation, spots and tests share it.
 */
import { FESTIVAL_ZONE } from "../layout.ts";
import type { Seat, XZ } from "./api.ts";

/** The lane's centre line (x) and its south (gate) and north ends (z). */
export const LANE = { x: 46.7, south: -4.6, north: -21, width: 3.2 } as const;

/** Rotation about y; 0 = counter faces south (+z). West-south-west: -π/2 + 0.45. */
const FACE_LANE = -Math.PI / 2 + 0.45;

/**
 * Stall centre and heading. Index order = setStalls order for the food stalls (0, 1, 2); the goldfish stall is
 * GOLDFISH_STALL, between food 2 and food 3 so the lane alternates eating and playing.
 */
export const STALLS = [
  { x: 49.6, z: -7.4, heading: FACE_LANE },
  { x: 49.6, z: -10.8, heading: FACE_LANE },
  { x: 49.6, z: -18.2, heading: FACE_LANE }
] as const;
export const GOLDFISH_STALL = { x: 49.7, z: -14.5, heading: FACE_LANE } as const;
export const STALL_SIZE = { w: 2.3, d: 1.25 } as const;
export const GOLDFISH_SIZE = { w: 2.7, d: 1.6 } as const;

/**
 * The launch station: a small wooden deck on the lawn between the lake and the lane (clear of the lane's lantern row,
 * so nothing hangs over the control or in front of the sky), the control facing the lake (west).
 */
export const LAUNCH_STATION = { x: 43.2, z: -12.6, heading: -Math.PI / 2 } as const;

type Placed = { x: number; z: number; heading: number };
const rotAbout = (s: Placed, dx: number, dz: number): XZ => ({
  x: s.x + dx * Math.cos(s.heading) + dz * Math.sin(s.heading),
  z: s.z - dx * Math.sin(s.heading) + dz * Math.cos(s.heading)
});
const rot = (s: typeof STALLS[number], dx: number, dz: number) => rotAbout(s, dx, dz);
const seat = (p: XZ, look: XZ): Seat => ({ x: p.x, z: p.z, look });

/** A point in a stall's own frame (dx across the counter, dz toward its front). */
export function stallPoint(i: number, dx: number, dz: number): XZ { return rot(STALLS[i], dx, dz); }
export function placedPoint(s: Placed, dx: number, dz: number): XZ { return rotAbout(s, dx, dz); }

/** The stall's walking obstacle: a capsule along its width. */
function capsuleOf(s: Placed, w: number) {
  const a = rotAbout(s, -w / 2 + 0.3, 0.1), b = rotAbout(s, w / 2 - 0.3, 0.1);
  return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.55 };
}
export function stallCapsule(i: number) { return capsuleOf(STALLS[i], STALL_SIZE.w); }
export function goldfishCapsule() { return capsuleOf(GOLDFISH_STALL, GOLDFISH_SIZE.w); }
/** Only the console blocks (the deck is walkable; the child stands right behind the console). */
export function launchCapsule() {
  const a = rotAbout(LAUNCH_STATION, -0.3, 0.15), b = rotAbout(LAUNCH_STATION, 0.3, 0.15);
  return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.36 };
}

export function stallFront(i: number): Seat { const s = STALLS[i]; return seat(rot(s, 0, 1.3), { x: s.x, z: s.z }); }
export function stallKeeper(i: number): Seat { const s = STALLS[i]; return seat(rot(s, 0, -0.95), rot(s, 0, 3)); }
export function goldfishFront(): Seat { const s = GOLDFISH_STALL; return seat(rotAbout(s, 0, 1.45), { x: s.x, z: s.z }); }
export function goldfishKeeper(): Seat { const s = GOLDFISH_STALL; return seat(rotAbout(s, 0.75, -0.9), rotAbout(s, 0, 3)); }
/** The player stands behind the control (lane side), looking over it and the lake. */
export function launchFront(): Seat {
  const s = LAUNCH_STATION;
  return seat(rotAbout(s, 0, -0.6), rotAbout(s, 0, 6));
}
export function launchKeeper(): Seat {
  const s = LAUNCH_STATION;
  // Just off the deck's back corner beside the arch post, watching the child: right of the child in the launch view,
  // clear of the launch panel.
  return seat(rotAbout(s, 1.15, -1.25), rotAbout(s, 0, -0.2));
}

/**
 * Lantern poles in two rows along the lane (west edge, then east edge, south to north); strings run along each row
 * and across the lane between facing poles.
 */
// The lake-side row is evenly spaced; the stall-side row stands in the gaps between counters, so no pole
// sits in front of a stall (or blocks the goldfish tank's close view).
const STALL_GAPS = [LANE.south - 0.4, -9.1, -12.6, -16.4, LANE.north + 1];
export const LANTERN_ROWS: readonly (readonly XZ[])[] = [0, 1].map((side) => {
  const x = side ? LANE.x + LANE.width / 2 + 0.15 : LANE.x - LANE.width / 2 - 0.15;
  if (side) return STALL_GAPS.map((z) => ({ x, z }));
  const out: XZ[] = [];
  for (let z = LANE.south - 0.4; z >= LANE.north + 0.5; z -= 3.3) out.push({ x, z });
  return out;
});
export const LANTERN_POLES: readonly XZ[] = LANTERN_ROWS.flat();

/** Benches facing the lake: the lane's lake side, then the promenade south of the lake. */
export const BENCHES: readonly Seat[] = [
  seat({ x: 44.6, z: -7.6 }, { x: 38, z: -11 }),
  seat({ x: 44.7, z: -16.6 }, { x: 38, z: -15 }),
  seat({ x: 44.8, z: -19.6 }, { x: 38, z: -17 }),
  seat({ x: 25.5, z: -7.4 }, { x: 25.5, z: -14 }),
  seat({ x: 31.5, z: -7.2 }, { x: 31.5, z: -14 }),
  seat({ x: 38.6, z: -7.4 }, { x: 37.5, z: -14 })
];

/** Open lane ground for gathering and chatting (pairs face each other a little across the lane's middle). */
export function festivalSeats(): Seat[] {
  const out: Seat[] = [];
  for (let i = 0; i < 8; i++) {
    const z = LANE.south - 1.6 - i * 2.05;
    const side = i % 2 ? 0.55 : -0.55;
    out.push(seat({ x: LANE.x + side, z }, { x: LANE.x - side, z: z - 0.7 }));
  }
  return out;
}

/** The gate at the lane's south end, where the promenade path arrives. */
export const FESTIVAL_GATE: XZ = { x: LANE.x, z: LANE.south + 0.2 };
/** Kept for older callers: where residents walk in to the festival. */
export const FESTIVAL_ENTRY: XZ = FESTIVAL_GATE;

export const FESTIVAL_BOUNDS = FESTIVAL_ZONE;
