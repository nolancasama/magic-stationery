/**
 * The winter district (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter"). Frozen geography shared by
 * the resort scenery, the snow activities, the lodge door and the story. Kept free of three.js so the save module
 * and unit tests can import it.
 *
 * Seen from the town's normal camera (south, looking north) the district is on the left: the houses' west lots end
 * near x -19; the land now reaches x -64. The winter mountain stands behind the district (north-west), the lift
 * climbs its front face, the lodge and rental hut face a small plaza at its foot, the sledding hill rises in the
 * far west and the open snow field (snowmen, festival) lies by the main road.
 */
import type { Rect } from "../../world/nav.ts";

export interface XZ { x: number; z: number }
export interface Footprint { x: number; z: number; w: number; d: number; heading: number }

const box = (x: number, z: number, w: number, d: number): Rect => ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });

/** All of the district's walkable land (inside the town's BOUNDS). North of z -24 is walkable only here (to -30). */
export const DISTRICT: Rect = { minX: -64, maxX: -26, minZ: -30, maxZ: 3 };
/** The flat part of the district: the outer hills are levelled here (the sledding hill is added on top). */
export const DISTRICT_FLAT: Rect = { minX: -68, maxX: -22, minZ: -34, maxZ: 4 };

/** The permanent winter mountain (moved 2026-12-28 from x -24, z -52). Rebuilt from `creations["winter-mountain"]`. */
export const MOUNTAIN = { x: -50, z: -50, width: 44, height: 21, depth: 24 } as const;
/** The mountain's front foot (south edge of its footprint), where the lift base and the plaza are. */
export const MOUNTAIN_FOOT_Z = MOUNTAIN.z + MOUNTAIN.depth / 2;

/** Resort plaza (packed snow in winter, gravel otherwise): the hub between the lodge, rental hut and lift. */
export const PLAZA: Rect = box(-43, -15, 12, 8);
/**
 * Mountain lodge: wooden, two storeys (heading: rotation about y; 0 = door faces +z). 2026-12-28 integration: moved
 * south-west of the plaza, its door facing east over the snow field, clear of the path and the sled start.
 */
export const LODGE: Footprint = { x: -51.5, z: -5, w: 8, d: 6, heading: 1.2 };
/** Where the child stands to open the lodge door (in front of it, on the snow-field side). */
export const LODGE_DOOR: XZ & { look: XZ } = { x: -46.9, z: -3.2, look: { x: -51.5, z: -5 } };
/** Ski and sled rental hut, east side of the plaza. */
export const RENTAL: Footprint = { x: -36.5, z: -17.5, w: 4, d: 3, heading: -0.35 };
/** Lift base station (boarding platform faces south toward the plaza) and its gate where the child boards. */
// 2026-12-28 integration: the line runs mostly west, climbing to a shoulder at the mountain's foot, so it reads as a
// diagonal from the town's south-facing cameras (straight north read as a vertical tower). The top station stands on
// a modelled shoulder (resort.ts), so it never floats whatever mountain the child drew.
// heading = atan2(-dx, -dz) of the base → top direction (the platform faces away from the line).
export const LIFT_TOP = { x: -55, y: 6, z: -37.5 } as const;
export const LIFT_BASE: Footprint = { x: -37, z: -26.5, w: 4.5, d: 3.5,
  heading: Math.atan2(-(LIFT_TOP.x - -37), -(LIFT_TOP.z - -26.5)) };
export const LIFT_GATE: XZ & { look: XZ } = { x: -34.6, z: -24.4, look: { x: -37, z: -26.5 } };
/** Lift towers between base and top, as fractions of the cable length. */
export const LIFT_TOWERS = [0.22, 0.46, 0.7] as const;
/** Chair spacing along the cable (metres) and cable speed (metres/second) while running. */
export const LIFT_CHAIR_SPACING = 7;
export const LIFT_SPEED = 1.6;

/** The gentle sledding hill: a rounded mound in the far west; residents slide down its south-east face. */
export const SLED_HILL = { x: -57, z: -19, radiusX: 8, radiusZ: 9, height: 2.6 } as const;
/** The hill's top (sled start) and the run-out at its foot where the child taps to go sledding. */
export const SLED_TOP: XZ = { x: -57, z: -20 };
export const SLED_START: XZ & { look: XZ } = { x: -52.5, z: -11.5, look: { x: -57, z: -19 } };
/** The decorative sled lane (top → foot) the residents use; a sled faces down the lane. */
export const SLED_LANE: readonly XZ[] = [{ x: -57, z: -20 }, { x: -55, z: -15.5 }, { x: -52.8, z: -12.2 }];

/** Open snow field by the main road: snowmen are rolled and stand here; the snow festival is held here. */
export const SNOW_FIELD: Rect = { minX: -46, maxX: -28, minZ: -7, maxZ: 2.2 };
/** Saved snowmen are kept at least this far apart and inside SNOW_FIELD (2–3 balls, radius ≤ 0.9). */
export const SNOWMAN_SPACING = 2.4;
export const MAX_SNOWMEN = 6;

/** Snow festival: the child's sculpture stands centre-back, the residents' pieces around it, lanterns on the path. */
export const SCULPTURE_SPOT: XZ & { heading: number } = { x: -37, z: -5.2, heading: 0 };
export const KAMAKURA_SPOT: XZ & { heading: number } = { x: -43, z: -4.6, heading: 0.5 };
export const RESIDENT_SCULPTURES: readonly (XZ & { heading: number; kind: "rabbit" | "bear" | "daruma" })[] = [
  { x: -32.4, z: -5.6, heading: -0.4, kind: "rabbit" },
  { x: -40.8, z: -1.2, heading: 0.2, kind: "bear" },
  { x: -30.2, z: -1.4, heading: -0.2, kind: "daruma" }
];
/** Snow lantern (yukidōrō) spots along the countryside path and around the field; the child lights each with a tap. */
export const LANTERN_SPOTS: readonly XZ[] = [
  { x: -29.6, z: -8.4 }, { x: -32.6, z: -8.7 }, { x: -35.6, z: -8.6 }, { x: -38.6, z: -8.2 },
  { x: -45.2, z: -6.2 }, { x: -45.6, z: -2.2 }, { x: -27.6, z: -4.4 }, { x: -27.4, z: -0.6 }
];

/**
 * The countryside path (polyline, ~2 m wide) from the houses' west lots to the plaza, then on to the sledding hill.
 * It joins the existing land at lot 2 (x -18.6, z -6.2).
 */
export const DISTRICT_PATH: readonly XZ[] = [
  { x: -21.2, z: -6.9 }, { x: -25, z: -8 }, { x: -29, z: -9.4 }, { x: -33.5, z: -10.2 }, { x: -38, z: -11.6 },
  { x: -43, z: -13.2 }, { x: -47.6, z: -12.6 }, { x: -51.4, z: -11.2 }
];
/** Branch from the main road's verge up to the snow field and the plaza. */
export const ROAD_PATH: readonly XZ[] = [{ x: -37, z: 3.4 }, { x: -37.5, z: -1 }, { x: -39.5, z: -6.5 }, { x: -41.5, z: -11.2 }];

/** Pine stands (instanced in the resort scenery) — kept clear of every footprint and path above. */
export const PINE_BELTS: readonly Rect[] = [
  { minX: -64, maxX: -58, minZ: -30, maxZ: -24 },
  { minX: -33, maxX: -29, minZ: -30, maxZ: -27 },
  { minX: -64, maxX: -61, minZ: -10, maxZ: 2 },
  { minX: -31, maxX: -26.5, minZ: -24, maxZ: -16 }
];

/** Town cameras for the district. Same pitch family as the town follow camera. */
export const RESORT_VIEW = { pos: [-38, 13, 12] as const, look: [-46, 5, -26] as const };
export const MOUNTAIN_RISE_VIEW = { pos: [-34, 9, 14] as const, look: [-50, 11, -48] as const };
export const FIELD_VIEW = { pos: [-37, 7.5, 9.5] as const, look: [-37, 1, -4] as const };
export const SLED_VIEW = { pos: [-41, 6.5, -15] as const, look: [-56, 1.4, -17] as const };
export const LIFT_VIEW = { pos: [-29, 9, -10] as const, look: [-47, 6, -34] as const };
/** Winter Town View: every lot, the farm and the whole west district with the mountain's peak. */
export const TOWN_VIEW_WINTER = { pos: [-18, 50, 48] as const, look: [-18, 4, -22] as const };

/** Every footprint the resort places, for nav obstacles and clearance tests. */
export const RESORT_FOOTPRINTS: readonly Footprint[] = [LODGE, RENTAL, LIFT_BASE];
