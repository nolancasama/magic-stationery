/**
 * Stage clearing (2026-11-29). When a scene starts, the path its speaker walks and the place
 * the player stands are the stage: anyone else standing on it steps aside to the nearest free
 * place off it, and strollers keep off it for a while. Pure geometry, unit-tested.
 */
export interface P {
  x: number;
  z: number;
}

/** How close to the stage path someone may stand (m): two people side by side plus room. */
export const STAGE_R = 1.1;
/** How long strollers keep off a stage after it is set (ms). */
export const STAGE_MS = 25000;

/** Distance from p to the segment a-b. */
export function segDist(p: P, a: P, b: P): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len2));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
}

/** Whether p is within r of the stage path (a polyline; a single point is a disc). */
export function inStage(p: P, path: P[], r = STAGE_R): boolean {
  if (!path.length) return false;
  if (path.length === 1) return Math.hypot(p.x - path[0].x, p.z - path[0].z) < r;
  for (let i = 1; i < path.length; i++) if (segDist(p, path[i - 1], path[i]) < r) return true;
  return false;
}

/**
 * The nearest free place off the stage, searched on rings around `from` (closest ring first,
 * and on each ring the direction pointing most away from the stage first). Null if none.
 */
export function pickAside(from: P, path: P[], free: (p: P) => boolean, r = STAGE_R): P | null {
  const centre = path.reduce((s, p) => ({ x: s.x + p.x / path.length, z: s.z + p.z / path.length }), { x: 0, z: 0 });
  const away = Math.atan2(from.x - centre.x, from.z - centre.z);
  for (const dist of [0.8, 1.2, 1.7, 2.3, 3.0, 3.8]) {
    const ring: P[] = [];
    for (let i = 0; i < 16; i++) {
      // 0, +1, -1, +2, -2 ... steps from the "away" direction.
      const step = i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2);
      const a = away + (step * Math.PI) / 8;
      ring.push({ x: from.x + Math.sin(a) * dist, z: from.z + Math.cos(a) * dist });
    }
    const hit = ring.find((p) => !inStage(p, path, r + 0.15) && free(p));
    if (hit) return hit;
  }
  return null;
}
