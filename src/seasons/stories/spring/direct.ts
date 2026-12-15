import { Vector3 } from "three";
import type { Character } from "../../../world/characters.ts";
import type { NavMap } from "../../../world/nav.ts";
import type { View } from "../../../world/areas/room.ts";
import { animate, wait } from "../../../world/tween.ts";
import type { Seat, XZ } from "../../spring/api.ts";
import { moveTo, routeReaches, walkTo } from "./world.ts";

/**
 * Directed story movement (2026-12-13, DESIGN_DECISIONS "Plan review: spring arrival cinematic and post-housing
 * progression fix"). Scripted events show the movement that means something (a resident stepping off the bus, the
 * last steps to a place) and cut over ordinary travel. Every walk here is bounded, and people are only ever
 * placed at the moment of a camera cut, never inside a shot.
 */

/**
 * A walk that cannot hold a story: past `seconds` the walker stops where they are (no teleport in view).
 * Resolves true when the spot was reached.
 */
export async function walkWithin(person: Character, spot: XZ, seconds: number): Promise<boolean> {
  let late = false;
  // The tween calls back with t = 1 only when the time really runs out (a cancel resolves without it).
  const timer = animate(seconds, (t) => {
    if (t < 1 || late) return;
    late = true;
    person.stop();
  });
  try { return await walkTo(person, spot) && !late; }
  finally { timer.cancel(); }
}

/**
 * A straight, bounded step with no route planning: for waypoints of a verified crossing, which are in clear line of
 * each other on the supported ink. The walker's own collision still stops them at a real gap. Resolves true when
 * they stopped within `tolerance` of the spot in time (exact positions are never required).
 */
export async function stepWithin(person: Character, spot: XZ, seconds: number,
  tolerance = Math.max(0.35, person.radius + 0.05)): Promise<boolean> {
  let late = false;
  const timer = animate(seconds, (t) => {
    if (t < 1 || late) return;
    late = true;
    person.stop();
  });
  try { await person.walkTo(spot.x, spot.z); }
  finally { timer.cancel(); }
  return !late && Math.hypot(person.position.x - spot.x, person.position.z - spot.z) <= tolerance;
}

/** The same bound for the child's own walks: their speed and hold state are left as they are. */
export async function goWithin(person: Character, spot: XZ, seconds: number): Promise<boolean> {
  let late = false;
  const timer = animate(seconds, (t) => {
    if (t < 1 || late) return;
    late = true;
    person.stop();
  });
  try { return await person.go(spot.x, spot.z) && !late; }
  finally { timer.cancel(); }
}

/**
 * Where a walker starts so that the last few metres to `spot` are on screen: `distance` along `from` (a unit
 * direction), turned a little either way if that ground is taken, blocked or cut off from the spot.
 */
export function leadIn(nav: NavMap, spot: XZ, from: XZ, radius: number, taken: XZ[] = [], distance = 2.6): XZ {
  const base = Math.atan2(from.x, from.z);
  for (const d of [distance, distance * 0.75, distance * 0.5]) {
    for (const turn of [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) {
      const a = base + turn;
      const p = { x: spot.x + Math.sin(a) * d, z: spot.z + Math.cos(a) * d };
      if (taken.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < radius * 2 + 0.35)) continue;
      if (!nav.collides(p.x, p.z, radius) && routeReaches(nav, p, spot, radius)) return p;
    }
  }
  return { x: spot.x, z: spot.z };
}

/**
 * Places people at their lead-ins (call only at a camera cut) and walks them in, each a little behind the one
 * before so they do not move as one. Resolves when all have arrived or stopped.
 */
export function directedArrival(nav: NavMap, people: Character[], seats: Seat[], from: XZ, seconds = 4.5, lead = 2.4) {
  const taken: XZ[] = [...seats];
  const starts = people.map((person, index) => {
    const seat = seats[index];
    if (!seat) return null;
    const start = leadIn(nav, seat, from, person.radius, taken.filter((p) => p !== seat), lead + index * 0.45);
    taken.push(start);
    person.root.visible = true;
    moveTo(person, { ...seat, x: start.x, z: start.z });
    person.faceTo(seat.x, seat.z);
    return start;
  });
  return Promise.all(people.map(async (person, index) => {
    const seat = seats[index];
    if (!seat || !starts[index]) return true;
    await wait(0.15 + index * 0.35); // timed-mechanic: staggered first step
    return walkWithin(person, seat, seconds);
  }));
}

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/**
 * The riverside from the north looking south (unlike the follow camera): the residents in front, the river on
 * the left, the meadow, road and bus stop behind them, where the bus leaves.
 */
export function riversideView(seats: XZ[], trees: readonly (XZ & { scale: number })[] = []): View {
  const c = centre(seats);
  // 2026-12-15: with a crossing built, the sakura avenue lines both banks north of the seats and a crown could fill
  // the shot. Swing the camera round the seats (then lift it) until the sightline to their heads clears every crown.
  const base = Math.atan2(-1.5, -9.5), dist = Math.hypot(1.5, 9.5);
  let first: View | null = null;
  for (const height of [4.2, 6.2]) {
    for (const swing of [0, 0.3, -0.3, 0.6, -0.6, 0.9, -0.9]) {
      const a = base + swing, px = c.x + Math.sin(a) * dist, pz = c.z + Math.cos(a) * dist;
      // Past the seats, along the sightline (swing 0: the original composition).
      const look = swing === 0 ? v(c.x + 0.4, 0.6, c.z + 5) : v(c.x - Math.sin(a) * 5, 0.6, c.z - Math.cos(a) * 5);
      const view = { pos: v(px, height, pz), look };
      first ??= view;
      if (!trees.some((tree) => crownBlocks(tree, px, height, pz, c))) return view;
    }
  }
  return first!;
}

/** Whether a sakura crown (≈3.4 m tall billboard, 1.9 m radius at scale 1) lies on the camera→heads sightline. */
function crownBlocks(tree: XZ & { scale: number }, px: number, py: number, pz: number, c: XZ) {
  const dx = c.x - px, dz = c.z - pz, len2 = dx * dx + dz * dz;
  const t = ((tree.x - px) * dx + (tree.z - pz) * dz) / len2;
  if (t <= 0 || t >= 0.95) return false;
  const off = Math.hypot(px + dx * t - tree.x, pz + dz * t - tree.z);
  const sightY = py + (1.1 - py) * t;
  return off < 1.9 * tree.scale + 0.35 && sightY < 3.6 * tree.scale;
}

/** Close on the bus doorway from the pavement side, both waiting places beside it in frame. */
export function doorwayWatch(door: XZ, heading: number): XZ {
  // Where the child stands to watch: on the pavement, beyond Emi's waiting place, away from the camera side.
  const nx = Math.sin(heading), nz = Math.cos(heading);
  return { x: door.x + nx * 2.0 - nz * 3.3, z: door.z + nz * 2.0 + nx * 3.3 };
}

export function doorwayView(door: XZ & { y: number }, heading: number): View {
  const nx = Math.sin(heading), nz = Math.cos(heading);
  const sx = nz, sz = -nx; // along the bus
  return {
    pos: v(door.x + nx * 5.6 + sx * 1.4, door.y + 1.55, door.z + nz * 5.6 + sz * 1.4),
    look: v(door.x + nx * 0.9, door.y + 0.75, door.z + nz * 0.9)
  };
}

/** Both residential plots from the south-west (clear of the meadow tree): signs, residents, the river beyond. */
export function plotsView(places: XZ[]): View {
  const c = centre(places);
  return { pos: v(c.x - 4.5, 7.5, c.z + 10), look: v(c.x, 0.6, c.z - 1) };
}

export function centre(points: XZ[]): XZ {
  const n = Math.max(1, points.length);
  return { x: points.reduce((s, p) => s + p.x, 0) / n, z: points.reduce((s, p) => s + p.z, 0) / n };
}

/**
 * The child must be able to walk to the story's next person. If not (walled in, or on ground the story cut off),
 * move the child to the nearest connected ground: call only while the camera is away from them.
 */
export function keepPlayerInReach(nav: NavMap, player: Character, target: XZ, findSpot: (from: XZ) => XZ | null) {
  const p = player.position;
  if (!nav.collides(p.x, p.z, player.radius) && routeReaches(nav, p, target, player.radius)) return false;
  const spot = findSpot(p);
  if (!spot) return false;
  player.stop();
  player.place(spot.x, spot.z);
  return true;
}
