/**
 * Town seating anchors (2026-12-06). Every town bench, the bus-stop bench included, has one
 * anchor: where the seat is, how high, which way a sitter faces, and where the backrest's front
 * face and the seat's front edge are. `sitPoint` turns an anchor into the root position for a
 * character of a given size: hips forward of the backrest by the torso's own radius, never past
 * the seat's front edge. One sitter per seat (`reserveSeat`).
 *
 * Geometry mirrors `TownArea.buildPark` (park benches) and the bus stop in `town.ts`.
 */
import { BENCHES, BENCH_TARGETS, BUS_STOP, benchFacing, type P2 } from "../areas/townLayout.ts";

export interface SeatAnchor {
  id: string;
  /** Seat centre. */
  x: number;
  z: number;
  /** Seat top, metres. */
  seatY: number;
  /** Unit vector the sitter faces. */
  facing: P2;
  /** Backrest front face, metres behind the seat centre. */
  backFront: number;
  /** Seat front edge, metres ahead of the seat centre. */
  seatFront: number;
  width: number;
  /** A walkable spot in front, off the bench's nav footprint (park benches). */
  approach?: P2;
}

/** Both bench kinds: an 8 cm seat board centred at 0.42 m. */
export const BENCH_SEAT_Y = 0.46;
/** The character torso's radius at the hips (unscaled, `WAIST` band in characters.ts). */
export const HIP_RADIUS = 0.2;

export const TOWN_SEATS: readonly SeatAnchor[] = [
  // Bus stop: 0.4 m seat, 6 cm backrest centred 0.22 m south; the sitter faces the road (north).
  { id: "busStop", x: BUS_STOP.x, z: BUS_STOP.z, seatY: BENCH_SEAT_Y, facing: { x: 0, z: -1 }, backFront: 0.19, seatFront: 0.2, width: 1.6 },
  // Park benches: 0.42 m seat, 6 cm backrest centred 0.2 m behind.
  ...BENCHES.map(([x, z, r], i): SeatAnchor => ({
    id: `bench${i}`, x, z, seatY: BENCH_SEAT_Y, facing: benchFacing(r), backFront: 0.17, seatFront: 0.21, width: 1.5, approach: BENCH_TARGETS[i]
  }))
];

export const seatById = (id: string) => TOWN_SEATS.find((s) => s.id === id);

/** Where a character of `scale` puts their root to sit, and a point ahead of them to face. */
export function sitPoint(seat: SeatAnchor, scale: number) {
  const clear = HIP_RADIUS * scale - seat.backFront + 0.03;
  const forward = Math.min(seat.seatFront - 0.02, Math.max(0.04, clear));
  const x = seat.x + seat.facing.x * forward, z = seat.z + seat.facing.z * forward;
  return { x, z, faceX: x + seat.facing.x, faceZ: z + seat.facing.z, seatY: seat.seatY, forward };
}

/** Standing spot in front of the seat (for walking up and getting up). */
export function seatFront(seat: SeatAnchor, distance = 0.55): P2 {
  return { x: seat.x + seat.facing.x * distance, z: seat.z + seat.facing.z * distance };
}

const holders = new Map<string, string>();

/** Claim a seat for `who`; false when someone else holds it. Re-claiming one's own seat is fine. */
export function reserveSeat(id: string, who: string): boolean {
  const holder = holders.get(id);
  if (holder && holder !== who) return false;
  for (const [seat, h] of holders) if (h === who && seat !== id) holders.delete(seat);
  holders.set(id, who);
  return true;
}

export function releaseSeat(who: string) {
  for (const [seat, h] of holders) if (h === who) holders.delete(seat);
}

export const seatHolder = (id: string) => holders.get(id) ?? null;
export const seatOf = (who: string) => [...holders].find(([, h]) => h === who)?.[0] ?? null;
export function freeSeats(): SeatAnchor[] {
  return TOWN_SEATS.filter((s) => s.id !== "busStop" && !holders.has(s.id));
}
export function clearSeats() {
  holders.clear();
}
