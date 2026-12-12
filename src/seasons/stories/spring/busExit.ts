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

/** The local +z face has the door. Only the sill-to-landing walk uses the doorway corridor. */
export function springBusExitPath(door: XZ & { y: number }, heading: number, width: number, radius: number, index: number) {
  const nx = Math.sin(heading), nz = Math.cos(heading);
  // Both door leaves fold out by at most half the door width, plus the trim.
  const landing = Math.max(0.78, width / 2 + radius + 0.11);
  const point = (out: number, side = 0): XZ => ({ x: door.x + out * nx + side * nz, z: door.z + out * nz - side * nx });
  const inside = point(-0.34);
  const clear = point(landing);
  const waiting = point(landing, (index % 2 ? 1 : -1) * (1.2 + Math.floor(index / 2)));
  return {
    inside, clear, waiting,
    heightAt(x: number, z: number) {
      const out = (x - door.x) * nx + (z - door.z) * nz;
      // Hold sill height until the trailing foot is past the side and any wheel below the door.
      return door.y * clamp01((landing - 0.06 - out) / (landing - 0.06 - 0.33));
    }
  };
}
