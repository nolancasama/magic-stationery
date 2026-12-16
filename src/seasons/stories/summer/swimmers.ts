import type { LakeParams, SummerWorld, XZ } from "../../summer/api.ts";

const SPACING = 1.4;

export function swimPoints(world: SummerWorld, lake: LakeParams | undefined, spots: readonly XZ[]) {
  const points = spots.filter((p) => world.lakeDepth(p.x, p.z) > 0.5);
  if (!lake) return points;
  const { origin: [x, z], cols, rows, cell } = lake;
  for (let dz = 1.5; dz < rows * cell; dz += 1.5) {
    for (let dx = 1.5; dx < cols * cell; dx += 1.5) {
      const p = { x: x + dx, z: z + dz };
      if (world.lakeDepth(p.x, p.z) > 0.5) points.push(p);
    }
  }
  return points;
}

/** A locally reachable point in deep water with room along the entire glide. */
export function swimTarget(points: readonly XZ[], occupied: readonly XZ[], start = 0,
  glide?: { from: XZ; depth: SummerWorld["lakeDepth"] }) {
  for (let i = 0; i < points.length; i++) {
    const p = points[(start + i) % points.length];
    const from = glide?.from ?? p;
    const dx = p.x - from.x, dz = p.z - from.z;
    const length = Math.hypot(dx, dz);
    if (glide && (length < 0.9 || length > 3.6)) continue;
    if (occupied.some((other) => {
      const t = length ? Math.max(0, Math.min(1, ((other.x - from.x) * dx + (other.z - from.z) * dz) / length ** 2)) : 0;
      return Math.hypot(other.x - from.x - t * dx, other.z - from.z - t * dz) < SPACING;
    })) continue;
    if (glide) {
      let deep = true;
      const steps = Math.ceil(length / 0.35);
      for (let step = 1; step < steps; step++) {
        if (glide.depth(from.x + dx * step / steps, from.z + dz * step / steps) <= 0.5) { deep = false; break; }
      }
      if (!deep) continue;
    }
    return p;
  }
}
