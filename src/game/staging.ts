/**
 * Stage clearing (2026-11-29). When a scene starts, the path its speaker walks and the place
 * the player stands are the stage: anyone else standing on it steps aside to the nearest free
 * place off it, and strollers keep off it for a while.
 */
import type { Character } from "../world/characters.ts";
import { NavMap, type Oval } from "../world/nav.ts";
import { animate } from "../world/tween.ts";
import type { Game } from "./game.ts";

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
export function inStage(p: P, path: readonly P[], r = STAGE_R): boolean {
  if (!path.length) return false;
  if (path.length === 1) return Math.hypot(p.x - path[0].x, p.z - path[0].z) < r;
  for (let i = 1; i < path.length; i++) if (segDist(p, path[i - 1], path[i]) < r) return true;
  return false;
}

/** Check that each finished walker leaves the routes for subsequent walkers open. */
export function orderedRoutesClear(routes: readonly (readonly P[])[], clearance: number): boolean {
  return routes.every((route, i) => {
    const end = route.at(-1);
    return end !== undefined && routes.slice(i + 1).every((later) => !inStage(end, later, clearance));
  });
}

const ARRIVAL_DISTANCE = 0.08;
const STALL_SECONDS = 2.5;
const distance = (a: P, b: P) => Math.hypot(a.x - b.x, a.z - b.z);

/** Use exact authored marks whenever the final leg is walkable. */
function stageRoute(nav: NavMap, from: P, to: P, radius: number): [number, number][] {
  if (nav.clearLine(from.x, from.z, to.x, to.z, radius)) return [[to.x, to.z]];
  const points = nav.route(from.x, from.z, to.x, to.z);
  const [x, z] = points.at(-1) ?? [from.x, from.z];
  if ((x !== to.x || z !== to.z) && nav.clearLine(x, z, to.x, to.z, radius)) points.push([to.x, to.z]);
  return points;
}

function walkRoute(c: Character, nav: NavMap, target: P, track?: (elapsed: number) => void) {
  const points = stageRoute(nav, c.position, target, c.radius);
  let from: P = c.position;
  let length = 0;
  for (const [x, z] of points) {
    const next = { x, z };
    length += distance(from, next);
    from = next;
  }
  const original = c.router;
  c.router = () => points;
  const walk = c.go(target.x, target.z);
  c.router = original;
  const previous = { x: c.position.x, z: c.position.z };
  let stalled = 0;
  let elapsed = 0;
  const watchdog = animate(length / c.speed + STALL_SECONDS, (_k, dt) => {
    elapsed += dt;
    track?.(elapsed);
    stalled += dt;
    if (distance(c.position, previous) >= 0.04) {
      previous.x = c.position.x;
      previous.z = c.position.z;
      stalled = 0;
    }
    if (stalled >= STALL_SECONDS) watchdog.cancel();
  });
  return Promise.race([walk, watchdog.then(() => false)]).then((finished) => {
    watchdog.cancel();
    if (!finished) c.stop();
    return distance(c.position, target) <= ARRIVAL_DISTANCE;
  });
}

/** Walk to a stage mark, retry around the cast, then try the nearest open approach. */
export async function stageWalk(
  g: Game, c: Character, target: P, approaches: readonly P[] = [], track?: (elapsed: number) => void
) {
  g.checkVisit();
  if (distance(c.position, target) <= ARRIVAL_DISTANCE) return;
  const room = g.room;
  const nav = room.nav;
  if (await walkRoute(c, nav, target, track)) return;
  g.checkVisit();

  const blockers: Oval[] = [g.player, ...Object.values(g.cast)]
    .filter((other) => other !== c && other.root.parent === room.scene)
    .map((other) => {
      const radius = other.radius + 0.05;
      return { x: other.position.x, z: other.position.z, rx: radius, rz: radius };
    });
  const replan = new NavMap(nav.bounds, nav.obstacles, Math.max(c.radius, nav.agentRadius), [...nav.ovals, ...blockers]);
  if (await walkRoute(c, replan, target, track)) return;
  g.checkVisit();

  const candidates = [...approaches];
  const { minX, maxX, minZ, maxZ } = nav.bounds;
  for (let x = minX + nav.cell / 2; x < maxX; x += nav.cell) {
    for (let z = minZ + nav.cell / 2; z < maxZ; z += nav.cell) candidates.push({ x, z });
  }
  const landing = candidates
    .filter(({ x, z }) => !replan.collides(x, z, replan.agentRadius))
    .sort((a, b) => distance(a, target) - distance(b, target))[0];
  if (!landing || await walkRoute(c, replan, landing, track)) return;
  const id = Object.entries(g.cast).find(([, character]) => character === c)?.[0] ?? "player";
  g.log(`stage:fallback:${id}`);
  c.place(landing.x, landing.z, c.root.rotation.y);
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
