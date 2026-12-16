/**
 * The countryside's fixed composition (2026-12-12): footpaths, where decor may grow, and lot fronts.
 * Pure data and maths (no three.js) so ground, decor and tests share it.
 */
import { FARM, FESTIVAL_ZONE, HANAMI_MEADOW, LAKE_ZONE, LAND, LOTS_V2, MAIN_ROAD, PAVEMENT, PROMENADE, RESERVES, RIVER_CORRIDOR, RIVER_SPINE, RIVER_WIDTH } from "../layout.ts";
import type { Rect } from "../../world/nav.ts";

export type Path = { points: readonly (readonly [number, number])[]; width: number; strength?: number };

/** All possible river-following picnic lawns, including room for children and close camera moves. */
export const PICNIC_LAWN_RESERVE: Rect = { minX: -7.8, maxX: 7.8, minZ: -23, maxZ: -15.7 };

export function picnicLawn(x: number, z: number, margin = 0) {
  return inRect(x, z, PICNIC_LAWN_RESERVE, margin);
}

/** Door-side point a little in front of a lot (heading 0 = door faces south). */
export function lotFront(index: number, ahead = 0.9) {
  const lot = LOTS_V2[index];
  const reach = lot.d / 2 + ahead;
  return { x: lot.x + Math.sin(lot.heading) * reach, z: lot.z + Math.cos(lot.heading) * reach };
}
const front = (i: number) => { const p = lotFront(i, 1.4); return [p.x, p.z] as const; };

/** Junction just north of the road crossing in front of the bus stop. */
export const JUNCTION = [-3.2, 0.6] as const;

/** Possible future routes reserved only for initial decor placement; never painted. */
export const DECOR_PATH_RESERVE: readonly Path[] = [
  { points: [[-4.3, MAIN_ROAD.minZ + 0.1], [-3.7, 2.2], JUNCTION], width: 1.05 },
  { points: [JUNCTION, [-0.6, -1.4], [0.5, -3.3], [0.6, -6.4], [0.3, -9.6], [0.4, -12]], width: 0.9 },
  { points: [JUNCTION, [-6.8, 0.3], [-10.6, -0.6], front(1)], width: 0.85 },
  { points: [[-0.6, -1.4], [-2.2, -4.2], front(0)], width: 0.75 },
  { points: [[0.3, -9.6], [-0.9, -11.6], [-2.6, -14.4], [-4.2, -17.4], front(3)], width: 0.8 },
  { points: [[-2.6, -14.4], [-5.8, -14.9], front(2)], width: 0.75 },
  // Farm side: field lanes (the bridge adds its own link when it is built).
  { points: [[FARM.minX + 0.6, FARM.minZ + 0.65], [FARM.maxX - 2.4, FARM.minZ + 0.65]], width: 0.6 },
  { points: [[FARM.minX + 0.6, FARM.maxZ - 0.5], [FARM.maxX - 0.4, FARM.maxZ - 0.5]], width: 0.7 }
];

/** The farm exists from arrival, including its two field lanes. */
export const FARM_PATHS: readonly Path[] = DECOR_PATH_RESERVE.slice(-2);

function segmentDistance(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const dx = bx - ax, dz = bz - az;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - ax - dx * t, z - az - dz * t);
}

/** 0 off the path, 1 in its middle (soft worn edge). */
export function pathWear(x: number, z: number, paths: readonly Path[] = FARM_PATHS) {
  let wear = 0;
  for (const { points, width, strength = 1 } of paths) {
    for (let i = 0; i + 1 < points.length; i++) {
      const [ax, az] = points[i], [bx, bz] = points[i + 1];
      if (x < Math.min(ax, bx) - 2 || x > Math.max(ax, bx) + 2 || z < Math.min(az, bz) - 2 || z > Math.max(az, bz) + 2) continue;
      const d = segmentDistance(x, z, ax, az, bx, bz);
      const t = Math.max(0, Math.min(1, (d - width * 0.3) / (width * 0.5)));
      wear = Math.max(wear, (1 - t * t * (3 - 2 * t)) * Math.max(0, Math.min(1, strength)));
    }
  }
  return wear;
}

/** Everything the river could ever occupy (spine ± corridor ± half width ± bank), with a margin. */
export function riverZone(x: number, z: number, margin = 0.6) {
  const reach = RIVER_CORRIDOR.northSouth + RIVER_WIDTH.max / 2 + 0.75 + margin;
  for (let i = 0; i + 1 < RIVER_SPINE.length; i++) {
    const [ax, az] = RIVER_SPINE[i], [bx, bz] = RIVER_SPINE[i + 1];
    if (segmentDistance(x, z, ax, az, bx, bz) < reach) return true;
  }
  return false;
}

function inRect(x: number, z: number, r: Rect, m: number) {
  return x > r.minX - m && x < r.maxX + m && z > r.minZ - m && z < r.maxZ + m;
}

/** Where premade bushes, stones and flowers may grow: not on paths, roads, lots, the farm, the meadow's lawn or the river's way. */
export function freeGround(x: number, z: number, margin = 0.3) {
  if (inRect(x, z, MAIN_ROAD, margin + 0.4) || inRect(x, z, PAVEMENT, margin)) return false;
  if (inRect(x, z, FARM, margin + 0.3)) return false;
  // Summer (2026-12-13): the lake zone and the festival ground stay a clean lawn (the lake may cover any of it).
  if (inRect(x, z, LAKE_ZONE, margin) || inRect(x, z, FESTIVAL_ZONE, margin + 0.4) || inRect(x, z, PROMENADE, margin)) return false;
  if (inRect(x, z, RESERVES.valley, margin)) return false;
  if (picnicLawn(x, z, margin)) return false;
  if (riverZone(x, z, margin)) return false;
  if (pathWear(x, z, DECOR_PATH_RESERVE) > 0.05) return false;
  for (const lot of LOTS_V2) if (Math.hypot(x - lot.x, z - lot.z) < Math.hypot(lot.w, lot.d) / 2 + 0.8 + margin) return false;
  const m = HANAMI_MEADOW;
  if (x > m.minX + 1 && x < m.maxX && z > m.minZ + 1 && z < m.maxZ - 1) return false;
  return true;
}

/** Open meadows that read as reserved land: never decorated with anything taller than grass. */
export function openMeadow(x: number, z: number) {
  return inRect(x, z, RESERVES.lake, -1.5) || inRect(x, z, RESERVES.clothingStore, -0.5);
}

export function insideLand(x: number, z: number, margin = 0) { return inRect(x, z, LAND, -margin); }
