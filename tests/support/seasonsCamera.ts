import { FOLLOW } from "../../src/world/areas/townLayout.ts";

/** Check that a follow goal has caught up with the player's new position. */
export function followsPlayer(goal: { x: number; z: number }, player: { x: number; z: number }) {
  return Math.hypot(goal.x - player.x, goal.z - (player.z - FOLLOW.lookAhead)) < 0.01;
}
