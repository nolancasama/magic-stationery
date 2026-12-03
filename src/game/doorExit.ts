export type DoorExitState = "ready" | "open" | "dismissed";

export const DOOR_CLICK_DISTANCE = 1.2;
const APPROACH_DISTANCE = 0.9;
const RESET_DISTANCE = 1.6;

export const TOWN_DOOR_APPROACH = DOOR_CLICK_DISTANCE;
export const TOWN_DOOR_RESET = RESET_DISTANCE;

export function canUseDoorShortcut(blocked: {
  dialogue: boolean;
  speech: boolean;
  drawing: boolean;
  modal: boolean;
  wardrobe: boolean;
  map: boolean;
  scripting: boolean;
  afterTalk: boolean;
  taroTalk: boolean;
  transition: boolean;
  focus: boolean;
}): boolean {
  return !Object.values(blocked).some(Boolean);
}

/** Require movement within 60 degrees of the door, or a stationary player. */
export function movingTowardDoor(dx: number, dz: number, toX: number, toZ: number): boolean {
  const lengths = Math.hypot(dx, dz) * Math.hypot(toX, toZ);
  return lengths === 0 || dx * toX + dz * toZ >= lengths * 0.5;
}

/** A dismissal survives temporary input locks and clears only after walking away. */
export function updateDoorExit(
  state: DoorExitState,
  distance: number,
  enabled: boolean,
  action: "approach" | "click" | "dismiss" = "approach"
): DoorExitState {
  if (distance > RESET_DISTANCE) return "ready";
  if (state === "dismissed") return state;
  if (!enabled) return "ready";
  if (action === "dismiss") return "dismissed";
  const threshold = action === "click" ? DOOR_CLICK_DISTANCE : APPROACH_DISTANCE;
  return distance <= threshold ? "open" : state;
}
