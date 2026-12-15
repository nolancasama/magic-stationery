/** Derived scenery only: identical geography always produces identical worn-earth paths. */
import { FARM, LOTS_V2, MAIN_ROAD } from "../layout.ts";
import { FARM_PATHS, lotFront, type Path } from "./land.ts";
import type { RiverShape } from "./river.ts";

type Point = { x: number; z: number };
type Pair = readonly [number, number];
export interface PathInput {
  river?: Pick<RiverShape, "bank"> | null;
  /** Optional explicit bank walk, for callers that already computed the bank. */
  bank?: readonly Point[];
  bridge?: { community: Point; farm: Point } | null;
  /** Lot indices in build order, not sorted by lot number. */
  houses: readonly number[];
  grove?: Point | null;
  destinations?: readonly Point[];
}
export interface PathNav {
  route(ax: number, az: number, bx: number, bz: number): Point[];
  collides(x: number, z: number, r: number): boolean;
}
export const PATH_ROOT: Readonly<Point> = { x: -4.3, z: MAIN_ROAD.minZ + 0.1 };
const pair = (p: Point): Pair => [p.x, p.z];
const point = (p: Pair): Point => ({ x: p[0], z: p[1] });
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const mix = (a: Point, b: Point, t: number): Point => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });

function nearest(p: Point, paths: readonly Path[]): Point {
  let best: Point = PATH_ROOT, bestDistance = Infinity;
  for (const path of paths) for (let i = 1; i < path.points.length; i++) {
    const a = point(path.points[i - 1]), b = point(path.points[i]);
    const dx = b.x - a.x, dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
    const candidate = mix(a, b, t), d = distance(p, candidate);
    if (d < bestDistance) { best = candidate; bestDistance = d; }
  }
  return best;
}

function clear(a: Point, b: Point, nav: PathNav) {
  const steps = Math.max(1, Math.ceil(distance(a, b) / 0.12));
  for (let i = 0; i <= steps; i++) {
    const p = mix(a, b, i / steps);
    if (nav.collides(p.x, p.z, 0.08)) return false;
  }
  return true;
}

/** A branch must not suggest a doorway on a still-empty lot. Reserve just the doorway, not a
 * speculative route to it. Tangent arcs preserve the router's obstacle-free segments elsewhere. */
function vacantDoorNav(input: PathInput, nav: PathNav): PathNav {
  const doors = LOTS_V2.flatMap((_, i) => input.houses.includes(i) ? [] : [lotFront(i, 1.4)]);
  const radius = 1.65;
  const guarded: PathNav = {
    collides: (x, z, r) => nav.collides(x, z, r) || doors.some((p) => Math.hypot(x - p.x, z - p.z) < 1.55),
    route: (ax, az, bx, bz) => {
      let points = [{ x: ax, z: az }, ...nav.route(ax, az, bx, bz)];
      for (const door of doors) {
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1];
          let b = points[i];
          const dx = b.x - a.x, dz = b.z - a.z;
          const t = Math.max(0, Math.min(1, ((door.x - a.x) * dx + (door.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
          if (distance(mix(a, b, t), door) >= 1.55) continue;
          let end = i;
          while (end + 1 < points.length && distance(b, door) < radius) b = points[++end];
          if (distance(a, door) < radius || distance(b, door) < radius) return [];
          const aa = Math.atan2(a.z - door.z, a.x - door.x), ba = Math.atan2(b.z - door.z, b.x - door.x);
          const at = Math.acos(radius / distance(a, door)), bt = Math.acos(radius / distance(b, door));
          const alternatives: Point[][] = [];
          for (const direction of [-1, 1]) {
            const start = aa + direction * at, finish = ba - direction * bt;
            const tau = Math.PI * 2;
            const sweep = direction > 0 ? ((finish - start) % tau + tau) % tau : -(((start - finish) % tau + tau) % tau);
            const steps = Math.max(1, Math.ceil(Math.abs(sweep) / 0.18));
            const arc = Array.from({ length: steps + 1 }, (_, k) => {
              const angle = start + sweep * k / steps;
              return { x: door.x + Math.cos(angle) * radius, z: door.z + Math.sin(angle) * radius };
            });
            const candidate = [a, ...arc, b];
            const currentReserve: PathNav = { ...nav, collides: (x, z, r) => nav.collides(x, z, r) || Math.hypot(x - door.x, z - door.z) < 1.55 };
            if (candidate.every((p, k) => !k || clear(candidate[k - 1], p, currentReserve))) alternatives.push(candidate);
          }
          alternatives.sort((first, second) => {
            const length = (line: Point[]) => line.reduce((sum, p, k) => sum + (k ? distance(line[k - 1], p) : 0), 0);
            return length(first) - length(second);
          });
          if (!alternatives.length) return [];
          const detour = alternatives[0];
          points = [...points.slice(0, i - 1), ...detour, ...points.slice(end + 1)];
          i += detour.length - 2;
        }
      }
      return points.slice(1);
    }
  };
  return guarded;
}

function routed(a: Point, b: Point, width: number, nav: PathNav): Path | null {
  if (distance(a, b) < 0.01) return null;
  const route = nav.route(a.x, a.z, b.x, b.z);
  if (!route.length) return null;
  const raw = [a, ...route].filter((p, i, all) => !i || distance(p, all[i - 1]) > 0.001);
  // A failed router may end short of its target. Never invent a straight shortcut through an obstacle.
  if (distance(raw[raw.length - 1], b) > 0.3) return null;
  let smooth = raw;
  for (let pass = 0; pass < 2; pass++) {
    const next = [smooth[0]];
    for (let i = 1; i < smooth.length; i++) {
      next.push(mix(smooth[i - 1], smooth[i], 0.25), mix(smooth[i - 1], smooth[i], 0.75));
    }
    next.push(smooth[smooth.length - 1]);
    // Corner cutting can enter water or a house. Retain the original safe route in that case.
    if (next.some((p, i) => i > 0 && !clear(next[i - 1], p, nav))) break;
    smooth = next;
  }
  // Remove almost-collinear samples, only when the replacement segment is also safe.
  const simple: Point[] = [smooth[0]];
  for (let i = 1; i + 1 < smooth.length; i++) {
    const a = simple[simple.length - 1], b = smooth[i + 1], p = smooth[i];
    const length = distance(a, b);
    const deviation = Math.abs((p.x - a.x) * (b.z - a.z) - (p.z - a.z) * (b.x - a.x)) / (length || 1);
    if (deviation > 0.035 || !clear(a, b, nav)) simple.push(p);
  }
  simple.push(smooth[smooth.length - 1]);
  return { points: simple.map(pair), width };
}

/** First three metres of an approach retain the wider, welcoming bridge landing. */
function landing(path: Path): Path {
  const points: Pair[] = [path.points[0]];
  let left = 3;
  for (let i = 1; i < path.points.length && left > 0; i++) {
    const a = point(path.points[i - 1]), b = point(path.points[i]), length = distance(a, b);
    points.push(pair(mix(a, b, length ? Math.min(1, left / length) : 1)));
    left -= length;
  }
  return { points, width: 1.3 };
}

export function planPaths(input: PathInput, nav: PathNav): Path[] {
  nav = vacantDoorNav(input, nav);
  const network: Path[] = [], farm: Path[] = FARM_PATHS.map((p) => ({ ...p }));
  const bank = input.bank ?? input.river?.bank(-22.4, -3.6, 1.55, 1.2) ?? [];
  if (bank.length > 1) network.push({ points: bank.map(pair), width: 0.7 });
  let rooted = false;
  const root = () => {
    if (rooted) return;
    if (network.length) {
      const trunk = routed(PATH_ROOT, nearest(PATH_ROOT, network), 1.05, nav);
      if (trunk) network.push(trunk);
    }
    rooted = true;
  };
  const add = (destination: Point, width: number, widen = false) => {
    root();
    const branch = routed(destination, nearest(destination, network), width, nav);
    if (branch) { network.push(branch); if (widen) network.push(landing(branch)); }
  };
  if (input.bridge) {
    add(input.bridge.community, 0.85, true);
    // The bridge is the connection over water; earth never paints over its deck. On the far bank the
    // approach goes to the farm gate, rather than choosing a geometrically closer point across water.
    const gate = { x: FARM.minX + 0.6, z: FARM.maxZ - 0.5 };
    const approach = routed(input.bridge.farm, gate, 0.8, nav);
    if (approach) network.push(approach, landing(approach));
  }
  for (const i of input.houses) add(lotFront(i, 1.4), 0.8);
  if (input.grove) add(input.grove, 0.75);
  for (const destination of input.destinations ?? []) add(destination, 0.75);
  return [...farm, ...network];
}
