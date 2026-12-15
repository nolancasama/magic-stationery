/**
 * What every level room (the shop, the classroom, ...) offers the game
 * controller: a diorama scene with a walkable floor, display slots the child
 * restores by drawing, a door on the right wall, and a restoration level.
 */
import * as THREE from "three";
import type { Made } from "../../objects/made.ts";
import type { WordId } from "../../recognition/vocab.ts";
import type { NavMap, Rect } from "../nav.ts";
import { Parts, type Col } from "../parts.ts";

/** Shared right-wall doorway: wall and trim stop at the frame's outside edges. */
export const INDOOR_DOOR_FRAME = {
  x: 4.6, depth: 0.28, back: 0.9, front: 2.5, openingBack: 1.02,
  openingFront: 2.4, lintelBottom: 2.46, top: 2.58
} as const;

export function indoorDoorFrame(zOffset = 0) {
  const f = INDOOR_DOOR_FRAME;
  return { ...f, back: f.back + zOffset, front: f.front + zOffset,
    openingBack: f.openingBack + zOffset, openingFront: f.openingFront + zOffset };
}

export function addIndoorDoorWall(p: Parts, color: Col, trim: { color: Col; x: number; depth: number; height: number }, zOffset = 0) {
  const f = indoorDoorFrame(zOffset);
  // Full-height wall piers meet the jamb edges; the header starts above the lintel.
  p.box(0.2, 3.5, f.back + 3, color, { p: [f.x, 1.75, (f.back - 3) / 2] });
  p.box(0.2, 3.5, 3 - f.front, color, { p: [f.x, 1.75, (3 + f.front) / 2] });
  p.box(0.2, 3.5 - f.top, f.front - f.back, color, { p: [f.x, (3.5 + f.top) / 2, (f.front + f.back) / 2] });
  p.box(trim.depth, trim.height, f.back + 3, trim.color, { p: [trim.x, trim.height / 2, (f.back - 3) / 2] });
}

/** A real casing, proud of both wall faces and their interior skirting/wainscot. */
export function addIndoorDoorFrame(p: Parts, color: Col, zOffset = 0) {
  const f = indoorDoorFrame(zOffset);
  p.box(f.depth, f.lintelBottom, f.openingBack - f.back, color, { p: [f.x, f.lintelBottom / 2, (f.back + f.openingBack) / 2] });
  p.box(f.depth, f.lintelBottom, f.front - f.openingFront, color, { p: [f.x, f.lintelBottom / 2, (f.front + f.openingFront) / 2] });
  p.box(f.depth, f.top - f.lintelBottom, f.front - f.back, color, { p: [f.x, (f.top + f.lintelBottom) / 2, (f.front + f.back) / 2] });
}

export interface Anchor {
  p: THREE.Vector3;
  r: THREE.Euler;
  /** Display scale (small things are shown a little bigger so they read from the camera). */
  s?: number;
}

export interface View {
  pos: THREE.Vector3;
  look: THREE.Vector3;
}

/** Something the child clicks to work on (a display slot, a clock number, a letter card). */
export interface Spot {
  id: string;
  hotspot: THREE.Mesh;
  /** Where the objective star floats. */
  marker: THREE.Vector3;
  /** Where the player stands to draw for it. */
  stand: { x: number; z: number };
  view: View;
}

/** A display the child restores by drawing one thing; the magic fills its other anchors. */
export interface Slot extends Spot {
  word: WordId;
  anchors: Anchor[];
  ghosts: THREE.Object3D[];
  items: Made[];
}

/** A spot that is not a slot: where the player faces when standing there. */
export interface WriteSpot extends Spot {
  face: THREE.Vector3;
}

/** People come in through a door in the right (+x) wall, or with `outsideZ` through a gate in the front (+z) fence. */
export interface Door {
  x: number;
  z: number;
  outsideX: number;
  outsideZ?: number;
  /** Clear width of a front gate, for picking its full opening. */
  width?: number;
}

/** Where a character gets back onto the nav map after crossing the threshold. */
export function doorInside(door: Door, depth = 0.7): { x: number; z: number } {
  return door.outsideZ === undefined ? { x: door.x - depth, z: door.z } : { x: door.x, z: door.z - depth };
}

/** Where a visitor waits outside. */
export function doorOutside(door: Door): { x: number; z: number } {
  return { x: door.outsideX, z: door.outsideZ ?? door.z };
}

/** Facing of someone coming in. */
export function doorHeading(door: Door): number {
  return door.outsideZ === undefined ? -Math.PI / 2 : Math.PI;
}

/** Pick the opening even while the leaf is swung or slid out of the way. */
export function createDoorHotspot() {
  return new THREE.Mesh(
    new THREE.BoxGeometry(0.24, 2.5, 1.4),
    new THREE.MeshBasicMaterial({ visible: false })
  );
}

/** Place the shared hotspot in the door's wall, above the door's nav point. */
export function positionDoorHotspot(hotspot: THREE.Mesh, door: Door): THREE.Vector3 {
  const front = door.outsideZ !== undefined;
  hotspot.position.set(door.x + (front ? 0 : 0.35), 1.25, door.z + (front ? 0.35 : 0));
  hotspot.rotation.y = front ? Math.PI / 2 : 0;
  hotspot.scale.z = front && door.width !== undefined ? door.width / 1.4 : 1;
  hotspot.updateMatrixWorld(true);
  return hotspot.position.clone().setY(2.6);
}

export interface RoomArea {
  readonly scene: THREE.Scene;
  readonly nav: NavMap;
  readonly slots: Record<string, Slot>;
  /** Other clickable spots (writing places in the classroom). */
  readonly spots: Record<string, WriteSpot>;
  readonly floor: THREE.Mesh;
  /** Walls and furniture (for camera line-of-sight checks). */
  readonly solids: THREE.Object3D[];
  readonly bounds: Rect;
  readonly door: Door;
  readonly views: { overview: View; door: View } & Record<string, View>;
  readonly follow?: { up: number; back: number; lookUp: number; lookAhead: number; look: Rect };
  /** Where the room's host (Ms. Penny, Ms. Mori) stands. */
  readonly hostSpot: { x: number; z: number; facing: number };
  /** Places people wander to when the room is alive: x, z, slot they look at. */
  readonly ambientSpots: [number, number, string | null][];
  /** Everything the child can click (slot hotspots and more). */
  readonly pickables: THREE.Object3D[];
  /** 0..1 restoration of the room's own decor. */
  setLevel(level: number): void;
  update(t: number): void;
  /** Open or close the door (0 = shut, 1 = open). */
  setDoor(open: number): void;
}
