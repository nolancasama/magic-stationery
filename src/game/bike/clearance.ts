/**
 * Keeping the bike's way clear of people (2026-12-10). The bike never rides through anyone, so
 * someone standing on its way has to step aside: these helpers find where to. Pure geometry, so
 * it is cheap enough to ask a few times a second on a Chromebook (a few hundred distance checks).
 */
export type P2 = { x: number; z: number };

/** Shortest distance from `p` to any of the points sampled along a way. */
export function distToPath(p: P2, path: readonly P2[]): number {
  let best = Infinity;
  for (const q of path) best = Math.min(best, Math.hypot(p.x - q.x, p.z - q.z));
  return best;
}

/** Points every `step` metres along a way given by `at(distance)`, from `from` to `to`. */
export function samplePath(at: (d: number) => P2, from: number, to: number, step = 0.5): P2[] {
  const out: P2[] = [];
  for (let d = from; d < to; d += step) out.push(at(d));
  out.push(at(to));
  return out;
}

export type AsideOptions = {
  /** How far a spot must be from every point of the way still to ride (m). */
  clear?: number;
  /** Which side of the way to try first: +1 is the left of travel (the +z side heading +x). */
  side?: 1 | -1;
  /** Extra places a spot may not be (the test ride's whole road strip). */
  keepOut?: (p: P2) => boolean;
  /** How far apart people stand (m). */
  apart?: number;
  /** Also try 5 and 6 m off the way. */
  far?: boolean;
};

/**
 * A spot beside the way for someone at `from` to step to: nearest first, on their own side of
 * the way unless `side` says otherwise, on walkable ground (`free`), clear of the way and of
 * `others`. Null when nothing within 4 m (6 with `far`) fits.
 */
export function asideSpot(from: P2, path: readonly P2[], free: (p: P2) => boolean, others: readonly P2[], opts: AsideOptions = {}): P2 | null {
  if (!path.length) return null;
  const clear = opts.clear ?? 1.0, apart = opts.apart ?? 0.75;
  let i = 0;
  for (let k = 1; k < path.length; k++) {
    if (Math.hypot(from.x - path[k].x, from.z - path[k].z) < Math.hypot(from.x - path[i].x, from.z - path[i].z)) i = k;
  }
  const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)];
  let tx = b.x - a.x, tz = b.z - a.z;
  const tl = Math.hypot(tx, tz);
  if (tl < 1e-6) { tx = 1; tz = 0; } else { tx /= tl; tz /= tl; }
  const nx = -tz, nz = tx;
  const base = path[i];
  const own = (from.x - base.x) * nx + (from.z - base.z) * nz;
  const first = opts.side ?? (own < 0 ? -1 : 1);
  for (const side of [first, -first]) {
    for (const d of opts.far ? [1.2, 1.6, 2.0, 2.6, 3.2, 4.0, 5.0, 6.0] : [1.2, 1.6, 2.0, 2.6, 3.2, 4.0]) {
      for (const slide of [0, 0.7, -0.7, 1.4, -1.4]) {
        const p = { x: base.x + nx * side * d + tx * slide, z: base.z + nz * side * d + tz * slide };
        if (!free(p) || opts.keepOut?.(p)) continue;
        if (distToPath(p, path) < clear) continue;
        if (others.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < apart)) continue;
        return p;
      }
    }
  }
  return null;
}
