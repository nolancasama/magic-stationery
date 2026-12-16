import { FARM, LOTS_V2, RESERVES } from "../layout.ts";
import { picnicLawn, riverZone, type Path } from "./land.ts";
import { BANK, type RiverShape } from "./river.ts";

export type Plant = { x: number; z: number; height: number; grove: number; kind: "tree" | "shrub" | "evergreen" };
export type PlantOverride = { status: "kept" | "moved"; x: number; z: number } | { status: "dropped" };
export const GROVE_CANOPY_RADIUS = 1.9;
export const CROSSING_CLEAR = 3.4;
export const CANOPY_TOLERANCE = 0.15;
export const decorCanopyRadius = (p: Plant) => p.height * (p.kind === "evergreen" ? 0.28 : 0.39);
export const decorTrunkClearance = (p: Plant) => p.height * 0.039;

// The fixed composition already reserves the picnic lawn and valley before a grove exists.
export const PLANTS: readonly Plant[] = ([
  { x: -23.2, z: -21.2, height: 2.9, grove: 0, kind: "tree" },
  { x: -20.6, z: -22.6, height: 2.3, grove: 0, kind: "evergreen" },
  { x: -21.8, z: -19.8, height: 0.6, grove: 0, kind: "shrub" },
  { x: -24.6, z: -8.8, height: 2.6, grove: 1, kind: "tree" },
  { x: -24, z: -6.2, height: 0.55, grove: 1, kind: "shrub" },
  { x: -9.4, z: -23.4, height: 2.7, grove: 2, kind: "evergreen" },
  { x: -1.9, z: -23.3, height: 2.4, grove: 2, kind: "tree" },
  { x: -3.1, z: -27.5, height: 3.1, grove: 3, kind: "evergreen" },
  { x: -5.6, z: -29.6, height: 2.8, grove: 3, kind: "tree" },
  { x: 11.6, z: -27.6, height: 2.9, grove: 3, kind: "tree" },
  { x: 14, z: -30.2, height: 3.2, grove: 3, kind: "evergreen" },
  { x: 13.2, z: -19.6, height: 2.5, grove: 1, kind: "evergreen" },
  { x: 22.6, z: -26.2, height: 2.8, grove: 1, kind: "tree" },
  { x: 25.4, z: -27.3, height: 2.2, grove: 2, kind: "evergreen" },
  { x: 21.2, z: -25.4, height: 0.62, grove: 2, kind: "shrub" },
  { x: -8.3, z: 2.3, height: 2.6, grove: 0, kind: "tree" },
  { x: -15.4, z: 11.8, height: 1.95, grove: 3, kind: "tree" },
  { x: -16.6, z: 12.5, height: 0.63, grove: 3, kind: "shrub" },
  { x: 9, z: 12, height: 2.3, grove: 1, kind: "tree" },
  { x: 15.5, z: 11.6, height: 0.6, grove: 1, kind: "shrub" },
  // 2026-12-16 summer expansion: the east grounds are framed behind the stalls and beyond the lake's north-east
  // shore; nothing stands between the lane and the fireworks sky over the lake.
  { x: 54.6, z: -6.2, height: 2.8, grove: 0, kind: "tree" },
  { x: 56.9, z: -9.9, height: 3.1, grove: 1, kind: "evergreen" },
  { x: 54.3, z: -12.9, height: 2.4, grove: 2, kind: "tree" },
  { x: 57.1, z: -16.1, height: 3, grove: 3, kind: "tree" },
  { x: 54.7, z: -20.6, height: 2.9, grove: 0, kind: "evergreen" },
  { x: 56.4, z: -23.6, height: 3.2, grove: 1, kind: "tree" },
  { x: 58.4, z: -4.2, height: 0.62, grove: 2, kind: "shrub" },
  { x: 52.6, z: -23.9, height: 0.6, grove: 3, kind: "shrub" },
  { x: 40.4, z: -26.7, height: 2.6, grove: 2, kind: "tree" },
  { x: 44.3, z: -25.9, height: 2.7, grove: 3, kind: "evergreen" },
  { x: 34.6, z: -26.9, height: 0.6, grove: 0, kind: "shrub" },
] satisfies Plant[]).filter(({ x, z, height }) => {
  const reach = height * 0.45, valley = RESERVES.valley;
  return !picnicLawn(x, z, reach) && !(x > valley.minX - reach && x < valley.maxX + reach &&
    z > valley.minZ - reach && z < valley.maxZ + reach);
});

type Point = { x: number; z: number };
type Sakura = Point & { scale: number };
function pathConflict(x: number, z: number, radius: number, paths: readonly Path[]) {
  return paths.some(({ points, width }) => points.some(([ax, az], i) => {
    if (i + 1 >= points.length) return false;
    const [bx, bz] = points[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    return Math.hypot(x - ax - dx * t, z - az - dz * t) < width * 0.8 + radius;
  }));
}
export const sakuraCanopyRadius = (tree: Sakura, aspect = 1) =>
  Math.min(GROVE_CANOPY_RADIUS, 3.4 * aspect / 2) * tree.scale;

/** Resolve the fixed scenery against the planted grove. No mutation or random state. */
export function vegetationOccupancy(shape: RiverShape, sakura: readonly Sakura[], options: {
  aspect?: number; crossings?: readonly Point[] | null; paths?: readonly Path[]; plants?: readonly Plant[];
} = {}): PlantOverride[] {
  const plants = options.plants ?? PLANTS;
  const overlapsSakura = (p: Plant, x: number, z: number) => sakura.some((tree) => {
    const r = sakuraCanopyRadius(tree, options.aspect);
    return Math.hypot(x - tree.x, z - tree.z) < Math.max(r + decorCanopyRadius(p) - CANOPY_TOLERANCE, r + decorTrunkClearance(p));
  });
  const geographic = (p: Plant, x: number, z: number) => {
    const r = decorCanopyRadius(p);
    if (picnicLawn(x, z, r)) return false;
    const inside = (rect: { minX: number; maxX: number; minZ: number; maxZ: number }, margin: number) =>
      x > rect.minX - margin && x < rect.maxX + margin && z > rect.minZ - margin && z < rect.maxZ + margin;
    if (inside(FARM, r) || inside(RESERVES.valley, r)) return false;
    if (LOTS_V2.some((lot) => {
      const dx = x - lot.x, dz = z - lot.z, c = Math.cos(lot.heading), s = Math.sin(lot.heading);
      return Math.abs(dx * c - dz * s) < lot.w / 2 + r + 0.65 && Math.abs(dx * s + dz * c) < lot.d / 2 + r + 0.65;
    })) return false;
    const near = shape.nearest(x, z, 18);
    if (near && Math.abs(near.d) < near.point.width / 2 + BANK + r) return false;
    if (riverZone(x, z, r)) return false;
    if (options.crossings?.some((c) => Math.hypot(x - c.x, z - c.z) < CROSSING_CLEAR + r)) return false;
    if (options.paths && pathConflict(x, z, r, options.paths)) return false;
    return true;
  };
  const result: PlantOverride[] = [];
  for (const [index, plant] of plants.entries()) {
    // Existing neighbours are reserved too, so moving an early plant cannot displace a later one.
    const free = (x: number, z: number) => geographic(plant, x, z) && !overlapsSakura(plant, x, z) &&
      plants.every((other, i) => {
        if (i === index) return true;
        const previous = result[i];
        if (previous?.status === "dropped") return true;
        const pos = previous ?? other;
        return Math.hypot(x - pos.x, z - pos.z) >= decorCanopyRadius(plant) + decorCanopyRadius(other) - CANOPY_TOLERANCE;
      });
    // Preserve existing plant clusters unless their own location conflicts with the new geography or sakura.
    if (geographic(plant, plant.x, plant.z) && !overlapsSakura(plant, plant.x, plant.z)) {
      result.push({ status: "kept", x: plant.x, z: plant.z });
      continue;
    }
    let found: Point | undefined;
    for (let distance = 0.25; distance <= 2.5 && !found; distance += 0.25) {
      for (let step = 0; step < 32; step++) {
        const angle = step * Math.PI * 2 / 32 + index * 0.37;
        const x = plant.x + Math.cos(angle) * distance, z = plant.z + Math.sin(angle) * distance;
        if (free(x, z)) { found = { x, z }; break; }
      }
    }
    result.push(found ? { status: "moved", ...found } : { status: "dropped" });
  }
  return result;
}
