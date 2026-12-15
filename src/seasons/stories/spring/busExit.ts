import { artFromDrawing } from "../../../draw/art.ts";
import { busSilhouette, checkBus, DOOR_MAX_SILL, DOOR_MIN_HEIGHT, DOOR_MIN_WIDTH, type BusFit } from "../../../game/town/busFit.ts";
import { clamp01 } from "../../../world/tween.ts";
import type { XZ } from "../../spring/api.ts";

export function canUnloadSpringBus({ depth, door, wheels }: BusFit) {
  return depth >= 0.9 && door.w >= DOOR_MIN_WIDTH && door.h >= DOOR_MIN_HEIGHT && door.bottom <= DOOR_MAX_SILL &&
    wheels.x.every((x) => Math.abs(x - door.x) >= door.w / 2 + wheels.r || wheels.r * 2 < door.bottom);
}

/** Temporary art for a visit where an old paper bus has no usable door, or no bus art exists yet. */
export function springServiceBus() {
  const art = artFromDrawing({ strokes: [{ color: "#52746f", width: 9,
    points: [[0, 0], [408, 0], [408, 227], [0, 227], [0, 0]] }] });
  const shape = busSilhouette(art);
  const checked = checkBus(art, shape);
  return shape && checked.ok ? { art, shape, fit: checked.fit } : null;
}

const landingOf = (width: number, radius: number) => Math.max(0.78, width / 2 + radius + 0.11);

/**
 * True when a body at `p` stands in the strip a resident must cross from the sill to the landing (2026-12-15 §4):
 * the only place the child is ever asked to step away from when the bus arrives.
 */
export function inBusDoorway(door: XZ, heading: number, width: number, radius: number, p: XZ, bodyRadius: number) {
  const nx = Math.sin(heading), nz = Math.cos(heading);
  const out = (p.x - door.x) * nx + (p.z - door.z) * nz, side = (p.x - door.x) * nz - (p.z - door.z) * nx;
  return out > -0.4 && out < landingOf(width, radius) + radius + bodyRadius + 0.15
    && Math.abs(side) < Math.max(width / 2, radius) + bodyRadius + 0.15;
}

/**
 * The local +z face has the door. Only the sill-to-landing walk uses the doorway corridor. With `avoid` (the child),
 * the landing and waiting places slide along the bus until there is room to pass them (§4: residents go round the
 * child instead of the child being moved).
 */
export function springBusExitPath(door: XZ & { y: number }, heading: number, width: number, radius: number, index: number,
  avoid?: XZ, avoidRadius = 0.26) {
  const nx = Math.sin(heading), nz = Math.cos(heading);
  // Both door leaves fold out by at most half the door width, plus the trim.
  const landing = landingOf(width, radius);
  const point = (out: number, side = 0): XZ => ({ x: door.x + out * nx + side * nz, z: door.z + out * nz - side * nx });
  /** A side offset near `side` at which a resident at `out` keeps clear of the child. */
  const roomAt = (out: number, side: number) => {
    if (!avoid) return side;
    const need = radius + avoidRadius + 0.15;
    const ax = (avoid.x - door.x) * nx + (avoid.z - door.z) * nz, as = (avoid.x - door.x) * nz - (avoid.z - door.z) * nx;
    const gap = Math.abs(ax - out);
    if (gap >= need) return side;
    const reach = Math.sqrt(need * need - gap * gap);
    if (Math.abs(side - as) >= reach) return side;
    return side >= as ? as + reach : as - reach;
  };
  const inside = point(-0.34);
  // The doorway strip itself is kept free of the child (inBusDoorway), so the landing never moves off the door.
  const clear = point(landing);
  // The step along the pavement from the landing must not pass through the child either: wait on the other side.
  let side = (index % 2 ? 1 : -1) * (1.2 + Math.floor(index / 2));
  if (avoid) {
    const ax = (avoid.x - door.x) * nx + (avoid.z - door.z) * nz, as = (avoid.x - door.x) * nz - (avoid.z - door.z) * nx;
    const need = radius + avoidRadius + 0.15;
    if (Math.abs(ax - landing) < need && as * side > 0 && Math.abs(as) < Math.abs(side) + need) side = -side;
  }
  const waiting = point(landing, roomAt(landing, side));
  return {
    inside, clear, waiting,
    heightAt(x: number, z: number) {
      const out = (x - door.x) * nx + (z - door.z) * nz;
      // Hold sill height until the trailing foot is past the side and any wheel below the door.
      return door.y * clamp01((landing - 0.06 - out) / (landing - 0.06 - 0.33));
    }
  };
}
