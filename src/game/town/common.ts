/** Small helpers shared by the postgame town activities (2026-12-04). */
import * as THREE from "three";
import type { Spot, View } from "../../world/areas/room.ts";
import type { Game } from "../game.ts";

/** A camera that frames a town point from the street side (the follow camera's direction). */
export function townView(at: { x: number; z: number }, opts: { back?: number; up?: number; lookUp?: number; dx?: number } = {}): View {
  const { back = 6.2, up = 4.6, lookUp = 0.9, dx = 0 } = opts;
  return { pos: new THREE.Vector3(at.x + dx, up, at.z + back), look: new THREE.Vector3(at.x, lookUp, at.z) };
}

/** A drawing spot for Game.drawFree / drawFor in town (the draw panel covers the view). */
export function townDrawSpot(id: string, at: { x: number; z: number }, view = townView(at)): Spot {
  return {
    id,
    hotspot: new THREE.Mesh(),
    marker: new THREE.Vector3(at.x, 1.4, at.z),
    stand: { x: at.x, z: at.z + 0.8 },
    view
  };
}

/** Save now; a failure is told gently, play goes on. */
export function saveTown(g: Game) {
  if (!g.persist()) g.hud.say("We couldn't save. You can keep playing!", "ほぞん できなかったよ。 あそびは つづけられるよ！");
}
