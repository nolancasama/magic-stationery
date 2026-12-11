import * as THREE from "three";
import type { View } from "../world/areas/room.ts";
import { NavMap, type Rect } from "../world/nav.ts";

export const BOUNDS: Rect = { minX: -19.8, maxX: 19.8, minZ: -17.5, maxZ: 10.3 };
export const MAIN_ROAD: Rect = { minX: -66, maxX: 66, minZ: 3.65, maxZ: 7.45 };
export const HIGH_ROAD: Rect = { minX: -19.8, maxX: 19.8, minZ: -6.65, maxZ: -4.3 };
export const CROSS_ROAD: Rect = { minX: -1.35, maxX: 1.35, minZ: -17.5, maxZ: MAIN_ROAD.minZ };
export const ROADS = [MAIN_ROAD, HIGH_ROAD, CROSS_ROAD] as const;

export const PAVEMENT: Rect = { minX: -17.8, maxX: 10.8, minZ: MAIN_ROAD.maxZ, maxZ: 9.5 };
// x is the door threshold; z is the centre line of the parked bus.
export const BUS_STOP = { x: -5.45, z: 6 };
export const BUS_SHELTER = { x: -10.7, z: 9.08 };
export const BUS_SIGN = { x: -8.95, z: 8.88 };
export const ARRIVAL = { x: -4.95, z: 8.65, heading: -Math.PI / 2 };
export const CAL = { x: -7.7, z: 8.45 };

export function rect(x: number, z: number, width: number, depth: number): Rect {
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

export const HOUSE_LOTS = [
  rect(-13.1, -10.0, 4.7, 4.55), rect(-6.65, -10.0, 4.7, 4.55),
  rect(-13.1, -0.97, 4.7, 4.65), rect(-6.65, -0.97, 4.7, 4.65)
] as const;
export const FESTIVAL_SQUARE = rect(6.2, -0.35, 7.45, 6.6);
export const PARK = rect(5.6, -11.8, 7.65, 9.3);
export const TREE_SPOTS = [
  { x: 3.05, z: -8.25 }, { x: 8.18, z: -8.1 }, { x: 3.1, z: -14.2 }, { x: 5.2, z: -15.6 }
] as const;
export const STATION = rect(8.2, -14.83, 3.35, 3.45);
export const SUNNY = { x: 8.1, y: 0.44, z: -14.1 };
export const FIELDS = [rect(16.8, -9.65, 5.1, 4.7), rect(-17.75, -11.65, 2.8, 4.7)] as const;
export const ORCHARD = rect(16.75, -15.04, 5.15, 4.4);
export const GREENHOUSE = rect(-12.5, -15.29, 4.55, 2.9);
export const VENDOR = rect(16.75, -0.1, 5.15, 5.8);
export const RIVER = { minX: 10.9, maxX: 13.45, minZ: -81, maxZ: 48 };
export const BRIDGES = [MAIN_ROAD, HIGH_ROAD].map((road) => ({
  minX: RIVER.minX - 0.45, maxX: RIVER.maxX + 0.45, minZ: road.minZ, maxZ: road.maxZ
}));
export const TERRAIN: Rect = { minX: -145, maxX: 145, minZ: -147, maxZ: 48 };

export const RIDGES = [
  { z: -92, profile: [[-105, 3.1], [-69, 7], [-42, 3], [-16, 8.2], [5, 5], [30, 13.2], [48, 5.4], [68, 7.8], [103, 1]] },
  { z: -72, profile: [[-82, 2.2], [-57, 4.4], [-37, 9], [-16, 4], [0, 5.8], [17, 1.6], [37, 6.5], [55, 2.8], [81, 1]] },
  { z: -57, profile: [[-69, 1], [-45, 3.8], [-28, 2.4], [-12, 5.8], [2, 2.4], [14, 5.5], [27, 3.5], [44, 7.2], [70, 1]] }
] as const;

const RIVER_OBSTACLES: Rect[] = [
  { ...RIVER, maxZ: HIGH_ROAD.minZ },
  { ...RIVER, minZ: HIGH_ROAD.maxZ, maxZ: MAIN_ROAD.minZ },
  { ...RIVER, minZ: MAIN_ROAD.maxZ }
];
export const FIXED_OBSTACLES = [
  ...RIVER_OBSTACLES, ...FIELDS, ORCHARD, GREENHOUSE, VENDOR,
  rect(BUS_SHELTER.x, BUS_SHELTER.z + 0.47, 2.85, 0.63)
];

export function seasonsNav(): NavMap {
  return new NavMap(BOUNDS, FIXED_OBSTACLES, 0.28);
}

export const WIDE_VIEW: View = {
  pos: new THREE.Vector3(3, 10.5, 35),
  look: new THREE.Vector3(-0.8, 3.3, -10)
};

export const TOWN_VIEW: View = {
  pos: new THREE.Vector3(8, 8, 63),
  look: new THREE.Vector3(0, 9, -14)
};

/** One permanent story landform, in front of the legacy distant ridges. */
export const WINTER_MOUNTAIN = { x: 0, z: -35, width: 38, height: 18, depth: 22 };
export const MOUNTAIN_VIEW: View = {
  pos: new THREE.Vector3(3, 12, 35),
  look: new THREE.Vector3(0, 8, -29)
};

/** Keep the opening composition for central streets, and pan in the outer districts. */
export function wideViewFor(x: number): View {
  const shift = x - THREE.MathUtils.clamp(x, -9, 9);
  if (!shift) return WIDE_VIEW;
  return {
    pos: WIDE_VIEW.pos.clone().setX(WIDE_VIEW.pos.x + shift),
    look: WIDE_VIEW.look.clone().setX(WIDE_VIEW.look.x + shift)
  };
}

/** Keep the same direction as the wide shot while moving in close enough to read Cal's display. */
export function conversationView(x: number, z: number): View {
  return {
    pos: new THREE.Vector3(x + 0.65, 2.55, z + 4.9),
    look: new THREE.Vector3(x + 0.15, 1.15, z)
  };
}

/** Screen height above the distant ground edge, using the same perspective as the game. */
export function skyFraction(aspect = 1366 / 768): number {
  const camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 200);
  camera.position.copy(WIDE_VIEW.pos);
  camera.lookAt(WIDE_VIEW.look);
  camera.updateMatrixWorld();
  const xPerZ = (WIDE_VIEW.look.x - WIDE_VIEW.pos.x) / (WIDE_VIEW.look.z - WIDE_VIEW.pos.z);
  const x = WIDE_VIEW.pos.x + xPerZ * (TERRAIN.minZ - WIDE_VIEW.pos.z);
  const horizon = new THREE.Vector3(x, 0, TERRAIN.minZ).project(camera);
  return (1 - horizon.y) / 2;
}
