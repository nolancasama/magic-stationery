import { NavMap } from "../../world/nav.ts";
import { VALLEY_BOUNDS, walkable } from "./valleyLayout.ts";

/**
 * The valley's walkable map: the shared grid A* and smoothing (NavMap) over the valley's shaped land (`walkable`:
 * the winding floor, knolls and crossings, never the water, the walls or solid things) instead of rectangles.
 */
export class ValleyNav extends NavMap {
  constructor() {
    super(VALLEY_BOUNDS, [], 0.28);
  }

  override collides(x: number, z: number, radius: number): boolean {
    return !walkable(x, z, radius);
  }
}
