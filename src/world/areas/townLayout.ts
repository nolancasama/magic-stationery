/**
 * The town's layout: a small neighbourhood, not a hub. One source for every
 * position the scene, the walking map, the cameras and the townsfolk use.
 *
 *   north   zoo (behind its fence)          school + gym behind the schoolyard
 *           zoo forecourt ── lane ── school gate
 *           little park        │           schoolyard (track, sports-day flags)
 *           houses · STORE · ··│·· café · SUPERMARKET · houses   (shop row)
 *   south   ═══════════ main street (crosswalk at the lane) ═══════════
 *           bus stop, low houses beyond the far pavement (outside the walkable area)
 *
 * Every building faces south, towards the camera, so each sign reads.
 * +z is south (towards the camera); heading 0 faces +z.
 */
import type { SpotId } from "../../game/postgame.ts";
import { NavMap, type Oval, type Rect } from "../nav.ts";

export type PlaceId = "store" | "school" | "zoo" | "market" | "gym" | "toys" | "graphics" | "books" | "pets";
export interface P2 {
  x: number;
  z: number;
}

/** Where the player may walk. The far pavement is the southern edge. */
export const BOUNDS: Rect = { minX: -26.6, maxX: 19.6, minZ: -13.5, maxZ: 11.5 };
/** The original neighbourhood's edges (2026-11-28); the shop row was extended past them on 2026-12-02. */
export const OLD_EDGE = { west: -17, east: 17 };

// ---------------------------------------------------------------- streets
export const STREET = { minX: -60, maxX: 60, minZ: 6.2, maxZ: 9.0, z: 7.6 };
export const PAVEMENT = { north: { minZ: 4.7, maxZ: 6.2 }, south: { minZ: 9.0, maxZ: 10.0 } };
/** The lane from the main street north to the zoo and the school. */
export const LANE = { minX: -3.2, maxX: -0.8, x: -2, minZ: -11.2, maxZ: 6.2 };
export const ZOO_FORECOURT: Rect = { minX: -14, maxX: -3.2, minZ: -8.8, maxZ: -5.4 };
export const PARK: Rect = { minX: -17, maxX: -3.2, minZ: -5.4, maxZ: 0.6 };
export const PARK_PATH: Rect = { minX: -15.4, maxX: -3.2, minZ: -2.7, maxZ: -1.7 };
export const SCHOOLYARD: Rect = { minX: -0.6, maxX: 17, minZ: -8.6, maxZ: -0.5 };
/** The school gate: the gap in the campus fence on the lane. */
export const SCHOOL_GATE = { x: -0.7, minZ: -6.4, maxZ: -3.2 };
export const TRACK = { x: 7.4, z: -4.6, rx: 5.4, rz: 2.5 };

// ---------------------------------------------------------------- places
export interface PlaceLayout {
  at: P2;
  /** Footprint (walls), centred on `at`. */
  w: number;
  d: number;
  /** Where the player walks to before going in (on the path in front). */
  door: P2;
}

/** The Bookstore occupies the former house footprint. Its door is west of the parked bicycle. */
export const BOOKSTORE = {
  at: { x: 1.3, z: 2.7 }, w: 3.0, d: 2.8, door: { x: 0.6, z: 5.0 },
  label: { x: 1.3, y: 3.8, z: 2.7 }, hotHeight: 3.45
};

/**
 * The Pet Shop (2026-12-14; built from the start since 2026-12-15, open only once Mrs. Neko's cat is home,
 * `petShopOpen`) stands on the combined footprint of the bakery and Mrs. Neko's house (x -20.0 .. -12.8),
 * which are never shown. Gable roof
 * along x, the south slope faces the street (cats walk on it): eaves at `roof.eave`, ridge `roof.rise`
 * higher at z = at.z, overhang `roof.overhang` on every side. The street door is under the sign.
 */
export const PET_SHOP = {
  at: { x: -16.4, z: 2.7 }, w: 7.0, d: 3.0, door: { x: -16.4, z: 5.0 },
  roof: { eave: 2.5, rise: 1.0, overhang: 0.25 },
  label: { x: -16.4, y: 4.3, z: 2.7 }, hotHeight: 3.6
};

export const PLACES: Record<PlaceId, PlaceLayout> = {
  store: { at: { x: -9, z: 2.6 }, w: 4.2, d: 3.2, door: { x: -8.1, z: 5.0 } },
  market: { at: { x: 6.6, z: 2.4 }, w: 5.0, d: 3.4, door: { x: 8.4, z: 5.0 } },
  school: { at: { x: 5.2, z: -10.6 }, w: 9.4, d: 3.2, door: { x: 5.2, z: -8.2 } },
  gym: { at: { x: 13.2, z: -10.3 }, w: 4.7, d: 4.1, door: { x: 13.2, z: -7.4 } },
  // The gate at the right end of the zoo fence, by the lane (2026-12-04: matches the playable zoo's front-right gate).
  zoo: { at: { x: -5.8, z: -9.2 }, w: 4.0, d: 0.8, door: { x: -5.8, z: -8.2 } },
  /** The west end of the shop row, past the bakery and the house beside the store (2026-12-02). */
  toys: { at: { x: -22.9, z: 2.6 }, w: 4.8, d: 3.4, door: { x: -21.9, z: 5.0 } },
  /** The east end of the shop row, in place of the last house (2026-12-02). */
  graphics: { at: { x: 16.0, z: 2.6 }, w: 4.4, d: 3.4, door: { x: 17.0, z: 5.0 } },
  books: BOOKSTORE,
  pets: PET_SHOP
};

/** The graphics shop's own signboard (world metres): the child's sign is made at this aspect. */
export const GRAPHICS_SIGN = { w: 3.4, h: 0.96 };
export const GRAPHICS_SIGN_ASPECT = GRAPHICS_SIGN.w / GRAPHICS_SIGN.h;

/**
 * Where the shops' products and toys show in town (2026-12-02): the poster on the community
 * noticeboard between the house and the supermarket, the banner on the gym's front wall left of
 * its door, the balloon tied beside the graphics shop, the kite over the toy meadow.
 */
/**
 * 2026-12-02: moved from the shop row (3.3, 4.05) to the verge beside the south pavement, just west
 * of the bus-stop recess (screen-left of the bench in the follow view). It stands on the grass edge,
 * outside the pedestrian strip. Its board faces south (`ry` 0): the follow camera always looks from the
 * south, so facing the street would show the child only its back, never their poster.
 */
export const NOTICEBOARD = { x: 1.15, z: 10.3, w: 0.9, ry: 0 };
export const GYM_BANNER = { x: 11.7, top: 1.98, scale: 0.75 };
export const TOWN_BALLOON = { x: 18.55, z: 4.35 };

/** The little bakery between the toy store and the house beside the stationery store (scenery). */
export const BAKERY = { x: -18.6, z: 2.7, w: 2.8, d: 3.0 };

/**
 * The toy meadow behind the toy store: a fenced lawn for flying kites (the kite order's outdoor
 * play, `game/toys/kite.ts`). Reached from the park path, through a gap in its east fence.
 */
export const TOY_MEADOW: Rect = { minX: -25.6, maxX: -17.6, minZ: -4.9, maxZ: 0.6 };
export const MEADOW_GATE = { x: TOY_MEADOW.maxX, minZ: -2.9, maxZ: -1.5 };
/** The park path continues west to the meadow gate. */
export const MEADOW_PATH: Rect = { minX: TOY_MEADOW.maxX - 0.2, maxX: -15.4, minZ: -2.7, maxZ: -1.7 };
/**
 * The kite cutaway: player and customer stand in the meadow, the camera low behind them looking up
 * at the sky over the zoo's trees. The kite flies in the vertical plane z = KITE.plane.z;
 * x and y stay inside `KITE.plane` (world metres).
 */
export const KITE = {
  player: { x: -21.4, z: -1.3 },
  customer: { x: -22.6, z: -1.0 },
  hand: { x: -21.25, y: 1.0, z: -1.45 },
  plane: { z: -4.2, minX: -25.4, maxX: -17.4, minY: 1.4, maxY: 7.6 },
  view: { pos: { x: -21.4, y: 1.35, z: 1.9 }, look: { x: -21.4, y: 4.3, z: -4.2 } }
};
/** After the order a finished kite flies over the meadow (town decoration). */
export const MEADOW_KITE = { x: -21.0, y: 6.2, z: -3.2 };

/** Neighbours' houses along the shop row (x, z, width, depth, wall, roof). */
export const HOUSES: [number, number, number, number, string, string][] = [
  [-14.6, 2.7, 3.6, 3.0, "#f3ead8", "#5c6b8a"],
  [11.6, 2.7, 3.2, 3.0, "#eef2e6", "#4f6d5e"]
  // The house at x 15.4 became the graphics shop (2026-12-02).
];
/** Low houses beyond the far pavement: scenery outside the walkable area. */
export const FAR_HOUSES: [number, number, number, number, string, string][] = [
  [-14.5, 12.2, 4.0, 3.0, "#efe6d6", "#56657f"],
  [-8.8, 12.4, 3.6, 3.0, "#f7efe4", "#9a5c48"],
  [-2.6, 12.2, 3.4, 2.8, "#eaf0ea", "#4f6d5e"],
  [9.6, 12.3, 3.8, 3.0, "#f3eadf", "#5c6b8a"],
  [15.0, 12.2, 3.4, 2.8, "#f6e9ef", "#7a5a6a"],
  // Across from the western extension.
  [-20.4, 12.3, 3.8, 3.0, "#f3eadf", "#7a5a6a"],
  [-25.6, 12.2, 3.4, 2.8, "#eef2e6", "#5c6b8a"],
  [20.6, 12.2, 3.6, 3.0, "#efe6d6", "#9a5c48"]
];
/** Only this waiting pocket extends the walkable south pavement. */
export const BUS_RECESS: Rect = { minX: 2, maxX: 6.4, minZ: 10, maxZ: 11.5 };
export const BUS_STOP: P2 = { x: 3.6, z: 10.95 };
export const BUS_SIGN: P2 = { x: 5.9, z: 10.5 };
export const BUS_SIGN_RADIUS = 0.12;
/** Uninterrupted pedestrian strips; furniture stays outside these. */
export const SOUTH_PAVEMENT_ROUTE: Rect = { minX: BOUNDS.minX, maxX: BOUNDS.maxX, minZ: 9, maxZ: 10 };
export const SHOP_PAVEMENT_ROUTE: Rect = { minX: BOUNDS.minX, maxX: BOUNDS.maxX, minZ: 4.95, maxZ: 5.85 };
export const SHRINE: P2 = { x: LANE.x, z: -12.6 };
export const TORII_POSTS: P2[] = [-0.75, 0.75].map((dx) => ({ x: SHRINE.x + dx, z: SHRINE.z + 0.6 }));
export const TORII_APPROACH: Rect = { minX: LANE.x - 0.45, maxX: LANE.x + 0.45, minZ: -12.4, maxZ: -10.8 };

// ---------------------------------------------------------------- street things
/**
 * Utility poles along the shop-row pavement, each with a street lamp. None in front of the bakery
 * (2026-12-04: the poles at -19.9 and -16.4 hid its front and the toy store's).
 */
export const POLES: number[] = [-24.7, -13.4, -4.9, 3.5, 13.6, 18.9];
export const POLE_Z = 6.0;
export const VENDING: P2[] = [{ x: -6.3, z: 4.3 }, { x: -5.5, z: 4.3 }];
export const BIKES: [number, number, number][] = [[-4.35, 4.65, Math.PI / 2], [2.5, 4.65, Math.PI / 2], [12.8, 4.65, Math.PI / 2]];
export const BENCHES: [number, number, number][] = [[-12.6, -0.6, Math.PI], [-6.8, -3.6, 0], [2.4, -1.2, Math.PI], [12.0, -1.2, Math.PI]];
/** +z is south: the rear store bench's path is south of it. */
export const BENCH_TARGETS: P2[] = [{ x: -12.6, z: -2.2 }, { x: -6.8, z: -2.2 }, { x: 2.4, z: -3 }, { x: 12, z: -3 }];
export function benchFacing(r: number): P2 { return { x: Math.sin(r), z: Math.cos(r) }; }
/** Flower beds: x, z, width, depth, district. */
export const BEDS: [number, number, number, number, "shops" | "campus" | "zoo" | "park"][] = [
  [-11.4, 4.45, 1.2, 0.4, "shops"],
  [4.2, 4.4, 1.0, 0.4, "shops"],
  [-9.0, -3.8, 2.2, 1.0, "park"],
  [-13.4, -6.0, 1.4, 0.6, "zoo"],
  [-4.6, -6.0, 1.4, 0.6, "zoo"],
  [1.8, -8.2, 1.6, 0.5, "campus"]
];

export const BED_SPOTS = ["bed0", "bed1", "bed2", "bed3", "bed4", "bed5"] as const;

/** The exact layout entries rendered with each spot's own restoration uniform. */
export const SPOT_GEOMETRY = {
  bed0: BEDS[0], bed1: BEDS[1], bed2: BEDS[2], bed3: BEDS[3], bed4: BEDS[4], bed5: BEDS[5],
  busStop: { bench: BUS_STOP, sign: BUS_SIGN },
  catHouse: HOUSES[0],
  bike: BIKES[0],
  bookstore: BOOKSTORE
} satisfies Record<SpotId, unknown>;

export const SANDBOX: P2 = { x: -14.6, z: -4.0 };
export const SLIDE: P2 = { x: -12.0, z: -4.4 };
export const BARS: P2 = { x: 16.0, z: -2.0 };
export const GOAL: P2 = { x: 15.8, z: -5.4 };
export const SCHOOL_WINDOW = { x: 3.4, y: 1.25 };
export const WINDOW_ONLOOKER: P2 = { x: 9.25, z: -8.0 };

/** Top faces in metres. Adjacent layers have at least a centimetre of depth separation. */
export const GROUND_TOP = {
  grass: 0, meadow: 0.012, road: 0.024, roadPaint: 0.036,
  path: 0.04, track: 0.052, pavement: 0.064, goalMat: 0.076,
  plaza: 0.088, plazaBorder: 0.1, kerb: 0.1
} as const;

export interface GroundPatch extends Rect {
  name: string;
  top: number;
  thickness: number;
  color: string;
  district: "street" | "campus" | "zoo";
}

/** Every rectangular ground face rendered by TownArea; also checked for coplanar overlap. */
export const TOWN_GROUND_PATCHES: readonly GroundPatch[] = (() => {
  const patches: GroundPatch[] = [];
  const add = (name: string, bounds: Rect, top: number, color: string, district: GroundPatch["district"] = "street", thickness = 0.04) =>
    patches.push({ name, ...bounds, top, color, district, thickness });
  const centered = (x: number, z: number, w: number, d: number): Rect =>
    ({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
  add("base grass", centered(0, -4, 110, 90), GROUND_TOP.grass, "#86c06c", "street", 0.4);
  add("main street", STREET, GROUND_TOP.road, "#9aa1a8");
  for (const side of ["north", "south"] as const) add(`${side} pavement`, { minX: -60, maxX: 60, ...PAVEMENT[side] }, GROUND_TOP.pavement, "#e3dccd");
  add("bus waiting recess", BUS_RECESS, GROUND_TOP.pavement, "#e3dccd");
  for (const z of [STREET.minZ, STREET.maxZ]) add(`kerb ${z}`, centered(0, z, 120, 0.14), GROUND_TOP.kerb, "#c9c2b4", "street", 0.1);
  // End the centre line before the crossing instead of stacking two paint boxes.
  for (let x = -40; x < 40; x += 2.4) {
    const line = centered(x, STREET.z, 1.3, 0.12);
    if (line.minX < LANE.minX) add(`centre line west ${x}`, { ...line, maxX: Math.min(line.maxX, LANE.minX) }, GROUND_TOP.roadPaint, "#f2f2ee", "street", 0.012);
    if (line.maxX > LANE.maxX) add(`centre line east ${x}`, { ...line, minX: Math.max(line.minX, LANE.maxX) }, GROUND_TOP.roadPaint, "#f2f2ee", "street", 0.012);
  }
  for (let z = STREET.minZ + 0.35; z < STREET.maxZ - 0.2; z += 0.6) add(`crosswalk ${z}`, centered(LANE.x, z, 2.4, 0.34), GROUND_TOP.roadPaint, "#ffffff", "street", 0.012);
  add("north lane", { minX: LANE.minX, maxX: LANE.maxX, minZ: -13.4, maxZ: PAVEMENT.north.minZ }, GROUND_TOP.path, "#e8dcc6");
  add("zoo forecourt", ZOO_FORECOURT, GROUND_TOP.plaza, "#e8d9bd", "zoo");
  for (const z of [ZOO_FORECOURT.minZ + 0.15, ZOO_FORECOURT.maxZ - 0.15]) add(`forecourt border ${z}`, centered((ZOO_FORECOURT.minX + ZOO_FORECOURT.maxX) / 2, z, ZOO_FORECOURT.maxX - ZOO_FORECOURT.minX, 0.3), GROUND_TOP.plazaBorder, "#cdb48c", "zoo", 0.012);
  add("park path", PARK_PATH, GROUND_TOP.path, "#e8dcc6");
  for (const id of ["store", "market", "toys", "graphics"] as const) add(`${id} entrance`, centered(PLACES[id].door.x, 4.45, 1.4, 0.5), GROUND_TOP.pavement, "#d8cfbd");
  // The Bookstore apron stops at the pavement instead of sharing its top face.
  add("bookstore entrance", { minX: BOOKSTORE.door.x - 0.55, maxX: BOOKSTORE.door.x + 0.55, minZ: 4.13, maxZ: PAVEMENT.north.minZ }, GROUND_TOP.pavement, "#d8cfbd");
  add("toy meadow", TOY_MEADOW, GROUND_TOP.meadow, "#a6d88a");
  add("meadow path", MEADOW_PATH, GROUND_TOP.path, "#e8dcc6");
  add("schoolyard", SCHOOLYARD, GROUND_TOP.path, "#e4cfa3", "campus");
  add("school frontage", { minX: SCHOOLYARD.minX, maxX: SCHOOLYARD.maxX, minZ: -11.9, maxZ: SCHOOLYARD.minZ }, GROUND_TOP.path, "#e8dcc6", "campus");
  add("goal mat", centered(GOAL.x - 0.02, GOAL.z, 2.05, 2.65), GROUND_TOP.goalMat, "#8fb568", "campus", 0.02);
  return patches;
})();

/**
 * The visible town ground's top at (x, z): the highest flat patch there (patches stack, the
 * highest is the one drawn on top). Things resting on the ground stand on this, not on y 0
 * (2026-12-19: the schoolyard is 4 cm and the goal mat 7.6 cm above the base grass).
 */
export function groundTopAt(x: number, z: number): number {
  let top = 0;
  for (const p of TOWN_GROUND_PATCHES) if (x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && p.top > top) top = p.top;
  return top;
}

/** Trees: x, z, size, kind. */
export const TREES: [number, number, number, "round" | "sakura" | "pine"][] = [
  // Park.
  [-16.0, -0.6, 1.0, "round"], [-16.2, -3.0, 1.1, "round"], [-6.0, -0.4, 0.9, "sakura"],
  [-4.4, -4.0, 0.9, "round"], [-16.2, -4.8, 0.9, "pine"],
  // Zoo forecourt and fence.
  [-15.4, -7.4, 1.0, "round"], [-11.4, -8.3, 0.8, "pine"],
  // Campus edges (out of the schoolyard's middle).
  [0.0, -14.5, 0.85, "sakura"], [0.4, -1.4, 0.8, "sakura"], [17.6, -7.1, 0.8, "sakura"], [16.6, -0.9, 0.8, "round"],
  // The lane's top.
  [-4.5, -12.5, 0.65, "round"]
];
/** Trees behind the zoo fence and the school (scenery, not walkable). */
export const BACK_TREES: [number, number, number, "round" | "sakura" | "pine"][] = [
  [2.2, -14.0, 1.2, "round"], [10.0, -14.8, 1.4, "round"],
  [17.0, -12.4, 1.3, "pine"], [19.4, -4.0, 1.3, "round"],
  // West of the old edge (moved out of the extension on 2026-12-02: they stood at x -19.2/-19.4 and 19.0).
  [-28.4, -2.0, 1.3, "round"], [-28.6, 4.8, 1.1, "round"], [21.8, 3.4, 1.1, "pine"],
  // Behind the toy meadow, in front of the zoo fence.
  [-24.8, -6.6, 1.2, "round"], [-21.6, -7.2, 1.3, "pine"], [-18.6, -6.4, 1.1, "round"], [-27.2, -8.4, 1.3, "round"]
];

// ---------------------------------------------------------------- walking map
const rect = (cx: number, cz: number, w: number, d: number, pad = 0): Rect =>
  ({ minX: cx - w / 2 - pad, maxX: cx + w / 2 + pad, minZ: cz - d / 2 - pad, maxZ: cz + d / 2 + pad });

export function shrineFootprint(): Rect { return rect(SHRINE.x, SHRINE.z - 0.4, 1.1, 0.9); }
/** AABB of the entire rotated bicycle (wheel rims, basket and handlebars included).
 * Parking headings are quarter-turns, so this fits exactly within NavMap's rectangle model. */
export function bikeFootprint(x: number, z: number, r: number): Rect {
  const c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  return rect(x, z, 0.4 * c + 1.46 * s, 0.4 * s + 1.46 * c);
}

/** Shared dimensions for large scenery, also used directly by navigation. */
export function sceneryFootprints(): { name: string; rect: Rect }[] {
  return [
    ...VENDING.map((v, i) => ({ name: `vending ${i}`, rect: rect(v.x, v.z, 0.75, 0.6) })),
    ...BEDS.map(([x, z, w, d], i) => ({ name: `bed ${i}`, rect: rect(x, z, w, d) })),
    { name: "sandbox", rect: rect(SANDBOX.x, SANDBOX.z, 1.8, 1.8) },
    { name: "slide", rect: rect(SLIDE.x, SLIDE.z, 0.7, 2.2) },
    { name: "bars", rect: rect(BARS.x, BARS.z, 1.8, 0.3) },
    { name: "goal", rect: { minX: GOAL.x - 0.1, maxX: GOAL.x + 0.65, minZ: GOAL.z - 1.1, maxZ: GOAL.z + 1.1 } },
    { name: "bus stop", rect: rect(BUS_STOP.x, BUS_STOP.z, 1.6, 0.5) },
    { name: "noticeboard", rect: rect(NOTICEBOARD.x, NOTICEBOARD.z, NOTICEBOARD.w, 0.2) }
  ];
}

/** Obstacles: buildings, fences, hedges and furniture. Paths stay wide (≥ 2 m). */
export function obstacles(bikeParked = true): { rects: Rect[]; ovals: Oval[] } {
  const rects: Rect[] = [];
  for (const id of ["store", "market", "school", "gym", "toys", "graphics", "books"] as const) {
    const p = PLACES[id];
    rects.push(rect(p.at.x, p.at.z, p.w, p.d, 0.1));
  }
  for (const h of HOUSES) {
    // Mrs. Neko's house is never built: the Pet Shop stands there from the start (2026-12-15).
    if (h === SPOT_GEOMETRY.catHouse) continue;
    const [x, z, w, d] = h;
    rects.push(rect(x, z, w, d, 0.1));
  }
  rects.push(rect(PET_SHOP.at.x, PET_SHOP.at.z, PET_SHOP.w, PET_SHOP.d, 0.1));
  // The toy meadow's fence (west, north, and east either side of the gate), and the trees beyond it.
  const m = TOY_MEADOW;
  rects.push({ minX: BOUNDS.minX, maxX: m.minX, minZ: BOUNDS.minZ, maxZ: 0.6 });
  rects.push({ minX: BOUNDS.minX, maxX: OLD_EDGE.west - 0.4, minZ: BOUNDS.minZ, maxZ: m.minZ });
  rects.push({ minX: m.maxX - 0.1, maxX: m.maxX + 0.1, minZ: m.minZ, maxZ: MEADOW_GATE.minZ });
  rects.push({ minX: m.maxX - 0.1, maxX: m.maxX + 0.1, minZ: MEADOW_GATE.maxZ, maxZ: 0.6 });
  // East of the schoolyard's old edge: trees, not walkable.
  rects.push({ minX: OLD_EDGE.east, maxX: BOUNDS.maxX, minZ: BOUNDS.minZ, maxZ: 1.2 });
  // The zoo behind its fence (the gate is the way in).
  rects.push({ minX: BOUNDS.minX, maxX: -3.35, minZ: BOUNDS.minZ, maxZ: -9.0 });
  // Behind the school and the gym.
  rects.push({ minX: SCHOOLYARD.minX, maxX: BOUNDS.maxX, minZ: BOUNDS.minZ, maxZ: -11.9 });
  // Campus fence on the lane, either side of the gate.
  rects.push({ minX: -0.75, maxX: -0.45, minZ: -11.9, maxZ: SCHOOL_GATE.minZ });
  rects.push({ minX: -0.75, maxX: -0.45, minZ: SCHOOL_GATE.maxZ, maxZ: 0.7 });
  // Hedge between the schoolyard and the backs of the shop row.
  rects.push({ minX: -0.6, maxX: BOUNDS.maxX, minZ: -0.5, maxZ: 1.2 });
  // Park hedge behind the shop row (with gaps either side of the store).
  rects.push({ minX: BOUNDS.minX, maxX: -16.6, minZ: 0.6, maxZ: 1.2 });
  rects.push(...sceneryFootprints().map((s) => s.rect));
  for (const bike of BIKES) if (bikeParked || bike !== SPOT_GEOMETRY.bike) rects.push(bikeFootprint(...bike));
  for (const [x, z, r] of BENCHES) rects.push(Math.abs(Math.sin(r)) > 0.5 ? rect(x, z, 0.5, 1.6) : rect(x, z, 1.6, 0.5));
  // Retain the original southern limit everywhere except the waiting recess.
  rects.push({ minX: BOUNDS.minX, maxX: BUS_RECESS.minX, minZ: BUS_RECESS.minZ, maxZ: BOUNDS.maxZ });
  rects.push({ minX: BUS_RECESS.maxX, maxX: BOUNDS.maxX, minZ: BUS_RECESS.minZ, maxZ: BOUNDS.maxZ });
  rects.push(shrineFootprint());
  for (const post of TORII_POSTS) rects.push(rect(post.x, post.z, 0.18, 0.18));
  // The zoo gate's posts stand out of the fence.
  for (const sx of [-1, 1]) rects.push(rect(PLACES.zoo.at.x + sx * 1.6, PLACES.zoo.at.z, 0.7, 0.7));
  const ovals: Oval[] = [];
  ovals.push({ ...BUS_SIGN, rx: BUS_SIGN_RADIUS, rz: BUS_SIGN_RADIUS });
  ovals.push({ ...TOWN_BALLOON, rx: 0.12, rz: 0.12 });
  for (const [x, z, s] of TREES) ovals.push({ x, z, rx: 0.25 * s, rz: 0.25 * s });
  for (const x of POLES) ovals.push({ x, z: POLE_Z, rx: 0.14, rz: 0.14 });
  for (const [a, b] of BUNTING) for (const e of [a, b]) ovals.push({ x: e.x, z: e.z, rx: 0.1, rz: 0.1 });
  return { rects, ovals };
}

export function townNav(bikeParked = true): NavMap {
  const { rects, ovals } = obstacles(bikeParked);
  return new NavMap(BOUNDS, rects, 0.3, ovals);
}

// ---------------------------------------------------------------- cameras
/** Follow camera: above and behind the player, looking north; clamped so the edge of the world stays out of view. */
export const FOLLOW = {
  up: 13.6,
  back: 13.6,
  lookUp: 0.8,
  lookAhead: 2.2,
  look: { minX: -18.2, maxX: 11.8, minZ: -9.0, maxZ: 5.4 }
};
/** The map: the whole town from high above (every place visible and clickable). */
export const MAP_VIEW = { pos: { x: -3.5, y: 44, z: 19.5 }, look: { x: -3.5, y: 0, z: -3.4 } };

/** First arrival (and the title's backdrop): at the bottom of the lane, facing up it. */
export const SPAWN = { x: -2.0, z: 5.4, heading: Math.PI };

// ---------------------------------------------------------------- townsfolk
/** Restored owners stay beside their own entrance, clear of the door approach. */
export const OWNER_STATIONS: Record<PlaceId, P2> = {
  store: { x: -9.8, z: 5.35 },
  school: { x: 3.5, z: -7.5 },
  zoo: { x: -8.2, z: -7.3 },
  market: { x: 6.4, z: 5.35 },
  gym: { x: 14.8, z: -6.8 },
  toys: { x: -23.9, z: 5.35 },
  graphics: { x: 14.9, z: 5.35 },
  books: { x: 2.1, z: 5.45 },
  // Neko lives inside; this remains a clear street approach for shared place consumers.
  pets: { x: -18.0, z: 5.35 }
};

/** Where people stroll, by district. Each list is a loop of free spots. */
export const STROLL: Record<"shops" | "campus" | "zoo" | "market" | "gym", P2[]> = {
  shops: [{ x: -6.6, z: 5.5 }, { x: -12.6, z: 5.6 }, { x: -9.4, z: -2.2 }, { x: BUS_STOP.x - 1.6, z: 9.4 }, { x: 1.2, z: 5.4 }, { x: -19.0, z: 5.6 }],
  campus: [{ x: 3.0, z: -3.0 }, { x: 7.4, z: -6.9 }, { x: 11.8, z: -4.4 }, { x: 14.0, z: -2.8 }, { x: 6.2, z: -2.0 }],
  zoo: [{ x: -11.8, z: -7.0 }, { x: -6.4, z: -6.8 }, { x: -9.0, z: -6.0 }],
  market: [{ x: 5.0, z: 5.4 }, { x: 10.4, z: 5.6 }, { x: 7.2, z: 5.5 }],
  gym: [{ x: 12.4, z: -6.4 }, { x: 9.6, z: -6.6 }, { x: 14.6, z: -6.2 }]
};

/** Strings of sports-day flags across the schoolyard (from, to; y on the poles). */
export const BUNTING: [P2, P2][] = [
  [{ x: 0.4, z: -2.0 }, { x: 15.6, z: -2.0 }],
  [{ x: 0.4, z: -7.6 }, { x: 10.4, z: -7.6 }]
];
export const BUNTING_Y = 3.4;

// ---------------------------------------------------------------- the gym's outdoor cutaways
/**
 * Soccer and baseball are outdoor sports: the gym cuts to the schoolyard for them
 * (2026-11-29, `game/cutaway.ts`). Staged places and fixed cameras; the soccer ball goes into
 * the schoolyard GOAL, the baseball through the school's lower right middle window (x 8.6).
 */
export const CUTAWAY = {
  soccer: {
    ken: { x: 12.2, z: -6.0 },
    player: { x: 13.8, z: -5.1 },
    view: { pos: { x: 10.1, y: 2.3, z: -0.9 }, look: { x: 14.0, y: 0.9, z: -6.2 } }
  },
  baseball: {
    pitcher: { x: 8.6, z: -6.3 },
    batter: { x: 8.25, z: -3.3 },
    /** Home plate, in front of the batter (cutaway-only prop). */
    plate: { x: 8.55, z: -3.05 },
    view: { pos: { x: 13.0, y: 2.1, z: -1.4 }, look: { x: 8.3, y: 1.4, z: -6.6 } }
  }
};
