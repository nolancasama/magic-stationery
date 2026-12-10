/** Floor geometry shared by town walking and the bus's pedestrian stop. */
import type { Rect } from "../../world/nav.ts";
import type { BusFit } from "./busFit.ts";
import { BUS_WIDTH, busRootX, canPass, type BusCycle } from "./busCycle.ts";

export const BUS_BODY_MARGIN = 0.06;

/** Match DrawnBus.pose: the south face stays fixed as the fitted depth changes. */
export function busFootprint(fit: Pick<BusFit, "width" | "depth" | "door">, x: number, z: number, out: Rect = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 }): Rect {
  const rootX = busRootX(x, fit.door.x);
  out.minX = rootX - fit.width / 2 - BUS_BODY_MARGIN;
  out.maxX = rootX + fit.width / 2 + BUS_BODY_MARGIN;
  out.minZ = z + BUS_WIDTH / 2 - fit.depth - BUS_BODY_MARGIN;
  out.maxZ = z + BUS_WIDTH / 2 + BUS_BODY_MARGIN;
  return out;
}

/** Inclusive contact keeps the bus from advancing into a touching pedestrian. */
export function rectIntersectsCircle(rect: Rect, x: number, z: number, radius: number): boolean {
  const dx = x - Math.max(rect.minX, Math.min(x, rect.maxX));
  const dz = z - Math.max(rect.minZ, Math.min(z, rect.maxZ));
  return dx * dx + dz * dz <= radius * radius;
}

/** Sweep the entire body through the frame's signed movement, plus braking clearance.
 * No temporary rectangle is needed in the per-character loop. */
export function sweptBusIntersectsCircle(rect: Rect, signedStep: number, lookAhead: number, x: number, z: number, radius: number): boolean {
  const reach = signedStep + Math.sign(signedStep) * Math.max(0, lookAhead);
  const minX = rect.minX + Math.min(0, reach);
  const maxX = rect.maxX + Math.max(0, reach);
  const dx = x - Math.max(minX, Math.min(x, maxX));
  const dz = z - Math.max(rect.minZ, Math.min(z, rect.maxZ));
  return dx * dx + dz * dz <= radius * radius;
}

/** For an explicitly authorized doorway crossing only; the whole person must fit. */
export function doorPassage(cycle: BusCycle, doorWorldX: number, doorWidth: number, x: number, radius: number): boolean {
  return canPass(cycle) && doorWidth > 0 && Math.abs(x - doorWorldX) + radius <= doorWidth / 2;
}
