import type { NavMap } from "../world/nav.ts";

export interface NekoWalkPoint { x: number; z: number }

/** Select the first reachable, meaningfully different destination, rejecting nav's direct-line fallback. */
export function chooseNekoWalk(nav: NavMap, from: NekoWalkPoint, radius: number,
  candidates: readonly NekoWalkPoint[]): NekoWalkPoint | null {
  for (const candidate of candidates) {
    const [x, z] = nav.nearestFree(candidate.x, candidate.z);
    if (Math.hypot(x - from.x, z - from.z) < 0.45 || nav.collides(x, z, radius)) continue;
    const path = nav.route(from.x, from.z, x, z);
    if (!path.length || Math.hypot(path[path.length - 1][0] - x, path[path.length - 1][1] - z) > 0.05) continue;
    let ax = from.x, az = from.z, safe = true;
    for (const [bx, bz] of path) {
      if (!nav.clearLine(ax, az, bx, bz, radius)) { safe = false; break; }
      ax = bx; az = bz;
    }
    if (safe) return { x, z };
  }
  return null;
}
