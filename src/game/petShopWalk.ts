import { NavMap, type Rect } from "../world/nav.ts";
import type { PetShopPlot } from "../world/areas/petShop.ts";
import { type PetId, type PetsSave } from "./pets.ts";

export interface PetFloorPoint { x: number; z: number }

/** Pets fit through the enclosure gates; the player's wider nav remains unchanged. */
export function buildPetExitRoute(
  id: PetId, plots: Record<PetId, PetShopPlot>, roomNav: NavMap, door: PetFloorPoint
): { points: PetFloorPoint[]; nav: NavMap } {
  const plot = plots[id];
  const own = plot.footprint;
  const nav = new NavMap(roomNav.bounds, roomNav.obstacles.filter((r) =>
    r !== plot.doorSweep && (r.minX !== own.minX || r.maxX !== own.maxX || r.minZ !== own.minZ || r.maxZ !== own.maxZ)
  ), 0.12, roomNav.ovals);
  const points: PetFloorPoint[] = [{ ...plot.inside }];
  const stops = [plot.outside, { x: 0, z: 0.15 }, { x: door.x - 1.85, z: door.z }, door];
  for (const target of stops) {
    const from = points[points.length - 1];
    for (const [x, z] of nav.route(from.x, from.z, target.x, target.z)) points.push({ x, z });
  }
  return { points, nav };
}

/** A route is complete only at the room doorway, never at an intermediate floor stop. */
export function petReachedDoor(position: PetFloorPoint, door: PetFloorPoint): boolean {
  return Math.hypot(position.x - door.x, position.z - door.z) <= 0.08;
}

/** Route around the child/NPCs to the gate's outside lip, then cross only the open doorway. */
export function buildPetReturnRoute(id: PetId, plots: Record<PetId, PetShopPlot>, roomNav: NavMap,
  from: PetFloorPoint, people: Rect[]): { points: [number, number][]; nav: NavMap } {
  const plot = plots[id];
  const obstacles = roomNav.obstacles.filter((r) => r !== plot.doorSweep);
  const actors = people.map((r) => ({ x: (r.minX + r.maxX) / 2, z: (r.minZ + r.maxZ) / 2,
    rx: (r.maxX - r.minX) / 2, rz: (r.maxZ - r.minZ) / 2 }));
  const approach = new NavMap(roomNav.bounds, obstacles, 0.18, roomNav.ovals.concat(actors));
  const gate = { x: plot.inside.x, z: plot.hinge.z + 0.22 };
  const points = approach.route(from.x, from.z, gate.x, gate.z);
  const own = plot.footprint;
  const nav = new NavMap(roomNav.bounds, obstacles.filter((r) => r !== own), 0.18, roomNav.ovals);
  let x = from.x, z = from.z;
  for (const point of points) {
    if (!approach.clearLine(x, z, point[0], point[1], 0.18)) return { points: [], nav };
    [x, z] = point;
  }
  points.push([plot.inside.x, plot.inside.z]);
  return { points, nav };
}

/** Called on reaching the door, or when leaving while a release is in progress. */
export function finishPetRelease(pets: PetsSave, id: PetId, pending: Set<PetId>): boolean {
  if (!pets[id].art || pets[id].released) return false;
  pets[id].released = true;
  pending.add(id);
  return true;
}

/** One live card per animal; replacing art disposes the old card before installing its successor. */
export class PetCards<T> {
  private readonly cards = new Map<PetId, T>();

  constructor(private readonly dispose: (card: T) => void) {}

  get(id: PetId): T | undefined { return this.cards.get(id); }

  set(id: PetId, card: T): void {
    if (this.cards.get(id) === card) return;
    this.delete(id);
    this.cards.set(id, card);
  }

  delete(id: PetId): void {
    const card = this.cards.get(id);
    if (card === undefined) return;
    this.cards.delete(id);
    this.dispose(card);
  }

  forEach(visit: (card: T, id: PetId) => void): void { this.cards.forEach(visit); }

  clear(): void {
    this.cards.forEach(this.dispose);
    this.cards.clear();
  }
}
