/**
 * One visit of the town bus (pure; 2026-12-04 postgame). The bus enters from +x (screen
 * right), drives -x in the south lane (the left-hand lane for that heading), brakes to a stop
 * with its left-side door at the bus stop, opens the door, waits for the passenger exchange,
 * closes the door and leaves towards -x. There is only ever one bus.
 */

export const BUS_LENGTH = 5.6;
export const BUS_WIDTH = 2.0;
/** Bus centre when stopped; its front door (near the -x front) is then beside the bench recess. */
export const BUS_STOP_X = 6.7;
export const BUS_START_X = 27;
export const BUS_END_X = -34;
/** Front door centre, measured from the bus centre towards the front (-x). */
export const DOOR_FROM_CENTRE = -1.9;
export const CRUISE = 7;
const BRAKE_DIST = BUS_START_X - BUS_STOP_X;
const ARRIVE_T = (2 * BRAKE_DIST) / CRUISE;
const DOOR_T = 0.8;
const ACCEL = 2.2;

export type BusPhase = "gone" | "arriving" | "doorOpening" | "exchange" | "doorClosing" | "leaving";
export type BusPurpose = "drop" | "pick" | "travel";

export interface BusCycle {
  phase: BusPhase;
  purpose: BusPurpose;
  /** Seconds in the current phase. */
  t: number;
  x: number;
  speed: number;
  /** 0 closed .. 1 open. */
  door: number;
}

export function newBusCycle(): BusCycle {
  return { phase: "gone", purpose: "drop", t: 0, x: BUS_START_X, speed: 0, door: 0 };
}

export function startBus(c: BusCycle, purpose: BusPurpose): boolean {
  if (c.phase !== "gone") return false;
  Object.assign(c, { phase: "arriving", purpose, t: 0, x: BUS_START_X, speed: CRUISE, door: 0 });
  return true;
}

export const doorX = (c: BusCycle) => c.x + DOOR_FROM_CENTRE;
/** Shift the body so its fitted door lands at the cycle's door position. */
export const busRootX = (x: number, localDoorX: number) => x + DOOR_FROM_CENTRE - localDoorX;

/** The passenger may step through only while the bus stands still with the door fully open. */
export const canPass = (c: BusCycle) => c.phase === "exchange" && c.door === 1 && c.speed === 0;

/** Advance; `exchanged` = the passenger has finished getting on or off. */
export function stepBus(c: BusCycle, dt: number, exchanged: boolean): void {
  if (c.phase === "gone") return;
  c.t += dt;
  switch (c.phase) {
    case "arriving": {
      // Constant deceleration from cruise to a stop exactly at BUS_STOP_X.
      const u = Math.min(1, c.t / ARRIVE_T);
      c.x = BUS_STOP_X + BRAKE_DIST * (1 - u) * (1 - u);
      c.speed = CRUISE * (1 - u);
      if (u >= 1) next(c, "doorOpening");
      break;
    }
    case "doorOpening":
      c.door = Math.min(1, c.t / DOOR_T);
      if (c.door === 1) next(c, "exchange");
      break;
    case "exchange":
      if (exchanged && c.t > 0.3) next(c, "doorClosing");
      break;
    case "doorClosing":
      c.door = Math.max(0, 1 - c.t / DOOR_T);
      if (c.door === 0) next(c, "leaving");
      break;
    case "leaving":
      c.speed = Math.min(CRUISE * 1.2, ACCEL * c.t);
      c.x = BUS_STOP_X - 0.5 * ACCEL * Math.min(c.t, (CRUISE * 1.2) / ACCEL) ** 2 - Math.max(0, c.t - (CRUISE * 1.2) / ACCEL) * CRUISE * 1.2;
      if (c.x < BUS_END_X) Object.assign(c, { phase: "gone", t: 0, speed: 0, door: 0, x: BUS_START_X });
      break;
  }
}

function next(c: BusCycle, phase: BusPhase) {
  c.phase = phase;
  c.t = 0;
  if (phase !== "arriving" && phase !== "leaving") c.speed = 0;
}
