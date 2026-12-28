import * as THREE from "three";
import type { View } from "../world/areas/room.ts";
import { NavMap, type Rect } from "../world/nav.ts";
import { northEdgeBlocks } from "./autumn/trail.ts";
import * as W from "./winter/layout.ts";

/**
 * Walkable land (2026-12-12: the countryside; was the grid town x ±19.8, z -17.5…). Summer (2026-12-13) widened it
 * east to x 36 for the lake and festival; the summer expansion (2026-12-16) to x 59 for the larger lake and the east
 * festival grounds. `LAND` (which the river and bridge fitting use) keeps x ≤ 26.
 */
export const BOUNDS: Rect = { minX: W.DISTRICT.minX, maxX: 59, minZ: -34, maxZ: 10.3 };
/**
 * 2026-12-28 autumn: the walkable land reaches north of the old edge (z -24) only along the lake's north shore and
 * up the mountain trail into Waterfall Valley (`autumn/trail.ts`); everything else north of -24 is blocked.
 */
export const NORTH_EDGE_BLOCKS: Rect[] = [
  // 2026-12-28 winter: the west district reaches z -30 (the lift base); the old west edge keeps z -24.
  { minX: BOUNDS.minX, maxX: W.DISTRICT.maxX, minZ: BOUNDS.minZ, maxZ: W.DISTRICT.minZ },
  ...northEdgeBlocks(W.DISTRICT.maxX, BOUNDS.maxX, BOUNDS.minZ)
];
export const MAIN_ROAD: Rect = { minX: -66, maxX: 66, minZ: 3.65, maxZ: 7.45 };
export const HIGH_ROAD: Rect = { minX: -19.8, maxX: 19.8, minZ: -6.65, maxZ: -4.3 };
export const CROSS_ROAD: Rect = { minX: -1.35, maxX: 1.35, minZ: -17.5, maxZ: MAIN_ROAD.minZ };
export const ROADS = [MAIN_ROAD, HIGH_ROAD, CROSS_ROAD] as const;

export const PAVEMENT: Rect = { minX: -17.8, maxX: 10.8, minZ: MAIN_ROAD.maxZ, maxZ: 9.5 };
// x is the door threshold; z is the centre line of the parked bus.
export const BUS_STOP = { x: -5.45, z: 6 };
export const BUS_SHELTER = { x: -10.7, z: 9.08 };
/** Moved 1 m right (2026-12-14) into the space Cal the robot left, clear of the shelter in the arrival shot. */
export const BUS_SIGN = { x: -7.95, z: 8.88 };
/**
 * Where the child stands after leaving the arrival bus. Heading π faces north (-Z, characters face +Z at 0): up the
 * screen toward the town. It was -π/2 (west, the left of the screen) until 2026-12-15.
 */
export const ARRIVAL = { x: -4.95, z: 8.65, heading: Math.PI };

export function rect(x: number, z: number, width: number, depth: number): Rect {
  return { minX: x - width / 2, maxX: x + width / 2, minZ: z - depth / 2, maxZ: z + depth / 2 };
}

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
  rect(BUS_SHELTER.x, BUS_SHELTER.z + 0.47, 2.85, 0.63), ...NORTH_EDGE_BLOCKS
];

export function seasonsNav(): NavMap {
  return new NavMap(BOUNDS, FIXED_OBSTACLES, 0.28);
}

export const WIDE_VIEW: View = {
  pos: new THREE.Vector3(3, 10.5, 35),
  look: new THREE.Vector3(-0.8, 3.3, -10)
};

/**
 * High oblique overview (2026-12-12): every lot, the farm, the bus stop, the land's north edge and the winter
 * mountain's peak inside 92% of the frame at 16:9 and 4:3 (searched; see DESIGN_DECISIONS).
 */
export const TOWN_VIEW: View = {
  // 2026-12-15 stabilization §2: no yaw (camera and target share x), so the road and lots run level across the frame.
  pos: new THREE.Vector3(1, 30, 42),
  look: new THREE.Vector3(1, 8, -6)
};

/**
 * Summer Town View (2026-12-16 expansion): an untilted overview widened east so the lake, the promenade and the east
 * festival grounds (x ≤ 57) join every lot, the farm, the bus stop and the land's north edge inside 92% of the frame
 * at 16:9 and 4:3, filling as much of it as a ~37° pitch allows (searched; the winter mountain is not part of summer).
 */
export const TOWN_VIEW_SUMMER: View = {
  pos: new THREE.Vector3(20, 64, 60),
  look: new THREE.Vector3(20, 0, -24)
};

/**
 * One permanent story landform, in front of the legacy distant ridges. 2026-12-28 winter: moved from x -24, z -52 to
 * stand behind the west district, with the ski resort at its foot (`winter/layout.ts`).
 */
export const WINTER_MOUNTAIN = W.MOUNTAIN;
export const MOUNTAIN_VIEW: View = {
  pos: new THREE.Vector3(...W.MOUNTAIN_RISE_VIEW.pos),
  look: new THREE.Vector3(...W.MOUNTAIN_RISE_VIEW.look)
};
/** Winter Town View (2026-12-28): the lots, the farm and the whole west district with the mountain. */
export const TOWN_VIEW_WINTER: View = {
  pos: new THREE.Vector3(...W.TOWN_VIEW_WINTER.pos),
  look: new THREE.Vector3(...W.TOWN_VIEW_WINTER.look)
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

/** Keep the same direction as the wide shot for resident conversations. */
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

/* ───────────── Spring redesign geography (2026-12-12, frozen; DESIGN_DECISIONS "Plan review: Four Seasons
   spring redesign"). The legacy grid constants above are removed by the visual pass; new code uses these. ───── */

/** Walkable land: north of the road up to the hills, plus the bus-stop pavement. */
export const LAND: Rect = { minX: -26, maxX: 26, minZ: -24, maxZ: 10.3 };
/** River spine, source (north, beyond the bounds) to mouth (east, beyond the bounds). Offsets are applied along it. */
export const RIVER_SPINE: readonly (readonly [number, number])[] = [
  [4, -70], [4.1, -34], [4.4, -24], [5, -17], [5.5, -11], [6, -6.2], [7.6, -2.6], [11, -0.9], [16, -0.5],
  [22, -0.8], [30, -0.5], [70, -0.6]
];
/**
 * Where the river springs from the valley floor, at the foot of the northern hill (2026-12-15). The channel is
 * carved only south of this (no trench into the hill); boulders hide the head and the water starts here.
 */
export const RIVER_SOURCE_Z = -47;
export const RIVER_OFFSETS = 48;
/** Stations of a v2 (landscape-drawn) river: twice as many, so more of the drawing survives (2026-12-13). */
export const RIVER_STATIONS_V2 = 96;
/** Largest lateral offset the drawing may give, by position: wide on the north-south leg, narrow near the road. */
export const RIVER_CORRIDOR = { northSouth: 2.1, east: 0.85 } as const;
export const RIVER_WIDTH = { min: 2.2, max: 3.0 } as const;
/** Bridge crossing: the spine point nearest this, on the north-south leg (seen side-on from the follow camera). */
export const BRIDGE_AT = { x: 5.4, z: -12 } as const;
/** Farm pocket (north-east of the river). */
export const FARM = rect(15, -12.5, 9, 7.5);
/** Hanami meadow on the west bank, north of the bridge; the grove follows the river's actual bank. */
export const HANAMI_MEADOW = rect(-0.2, -16.8, 7.6, 9.4);
export const FARMER_START = { x: 1.6, z: -4.2 } as const;

/**
 * Organic house lots: centre, size and heading (rotation about y; 0 = door faces south, the camera).
 * 2026-12-14: moved 4–4.6 m west, each by its own amount, so the houses form a neighbourhood apart from the
 * riverside park and the grove has open grass around it. Saved houses follow their lot index, so they move too.
 */
export const LOTS_V2 = [
  { x: -11.4, z: -5.4, w: 4.7, d: 4.6, heading: 0.32 },  // west of the meadow's approach, off the grove's south-west
  { x: -18.6, z: -6.2, w: 4.7, d: 4.6, heading: 0.18 },  // west hillside, clear of the clothing-store reserve
  { x: -15.2, z: -13.8, w: 4.7, d: 4.6, heading: -0.75 }, // north-west meadow
  { x: -11.2, z: -21.2, w: 4.7, d: 4.6, heading: 0.12 }  // west foothills, clear of the north lawn frame
] as const;
/** Axis-aligned lot bounds for legacy rect consumers; saved houses still follow their lot index. */
export const HOUSE_LOTS: readonly Rect[] = LOTS_V2.map((lot) => rect(lot.x, lot.z, lot.w, lot.d));

/**
 * Summer (2026-12-13, DESIGN_DECISIONS "Plan review: Four Seasons summer"; expanded 2026-12-16 "Plan review: summer
 * expansion"): the child paints the lake inside LAKE_ZONE, north-east and east of the farm (x 35 → 43; lakes saved
 * before keep their own grid origin and size). The lakeside PROMENADE runs south of the lake, north of the river's
 * east reach; the matsuri stands on FESTIVAL_ZONE, the east grounds beyond the lake.
 */
export const LAKE_ZONE: Rect = { minX: 20.5, maxX: 43, minZ: -24, maxZ: -9.6 };
export const PROMENADE: Rect = { minX: 20.2, maxX: 44, minZ: -8.6, maxZ: -4.2 };
export const FESTIVAL_ZONE: Rect = { minX: 44, maxX: 57, minZ: -22, maxZ: -3.5 };

/** Reserves: plain countryside now, used by later seasons. Nothing is drawn for them. */
export const RESERVES = {
  /** Superseded by LAKE_ZONE (2026-12-13); the north-west meadow stays open grass. */
  lake: rect(-19.5, -16, 11, 12),
  clothingStore: rect(-20.5, 0.2, 6, 4.5),
  /** Beyond the north edge where the river comes from: autumn valley and waterfall. */
  valley: rect(4.5, -38, 22, 18),
  /** The winter mountain (2026-12-28: behind the west district; was the north-west skyline at x -26). */
  mountain: W.MOUNTAIN
} as const;

/** Bus-stop panorama: on when the player is south of `enter`, off north of `leave` (hysteresis). */
export const PANORAMA_ZONE = { enter: 4.3, leave: 3.2 } as const;
// Keep the shelter and farm in frame at 1024x768, and the grove and far lot below the hills.
/** 2026-12-15 stabilization §2: camera and target share x (no yaw), so the road runs level across the frame. */
export const PANORAMA_VIEW: View = { pos: new THREE.Vector3(-0.75, 18.5, 29), look: new THREE.Vector3(-0.75, 0, -6) };

/** Right frustum edge across the bus's road envelope, including its roof (not just ground contact). */
export function arrivalRoadRightEdge(aspect = 1366 / 768, fov = 38) {
  const camera = new THREE.PerspectiveCamera(fov, aspect, 0.1, 200);
  camera.position.copy(PANORAMA_VIEW.pos);
  camera.lookAt(PANORAMA_VIEW.look);
  camera.updateMatrixWorld();
  const matrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  let edge = -Infinity;
  for (const y of [0, 3.5]) for (const z of [MAIN_ROAD.minZ, MAIN_ROAD.maxZ]) {
    const a = new THREE.Vector4(0, y, z, 1).applyMatrix4(matrix);
    const b = new THREE.Vector4(1, y, z, 1).applyMatrix4(matrix);
    edge = Math.max(edge, (a.w - a.x) / (b.x - a.x - b.w + a.w));
  }
  return edge;
}
