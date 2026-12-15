import { NavMap } from "../world/nav.ts";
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
  const stops = [plot.outside, { x: 0, z: 0.15 }, { x: 1.65, z: -0.65 }, { x: 2.4, z: 1.65 }, door];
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
