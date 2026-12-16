/**
 * Frozen interface between the summer visuals (Claude: lake, festival scenery, lanterns, evening light, fireworks,
 * yukata on characters, summer cameras) and the summer story chain (stories/summer/**) and the yukata designer
 * (summer/yukataDesigner.ts). See DESIGN_DECISIONS "Plan review: Four Seasons summer — lake, matsuri, fireworks"
 * (2026-12-13).
 *
 * Story code calls only what is declared here (through `ctx.town.summer`). The visual side may change how things
 * look, never these signatures, without a new decision.
 */
import type { Art } from "../../draw/art.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import type { NavMap } from "../../world/nav.ts";
import type { Seat, XZ } from "../spring/api.ts";

export type { Seat, XZ };

/**
 * Saved lake shape (`save.geography.lake`): a water mask on a grid of `cell`-metre squares whose first cell's
 * corner is `origin` (x, z). `mask` is run-length encoded row by row (z rows, x columns): alternating counts of dry
 * and wet cells, starting with dry, as base-36 numbers joined by ".". The fitted mask is what is saved, so a reload
 * rebuilds exactly the same lake.
 */
export interface LakeParams { v: 1; cell: number; origin: [number, number]; cols: number; rows: number; mask: string }

/**
 * The player's yukata (`save.creations["summer-yukata"]` holds `art`; the story keeps `base` and `obi` in its data).
 * `art` is in template coordinates (YUKATA_TEMPLATE: not cropped, w and h equal the template's), painted over the
 * `base` cloth colour. The obi is a plain colour band.
 */
export interface YukataDesign { v: 1; art: Art; base: string; obi: string }

/**
 * The yukata template, front view, in canvas pixels. The designer paints only inside the robe (body and sleeves);
 * the renderer maps `body` onto the robe (front and back) and each sleeve rect onto that sleeve. The obi band is
 * drawn by the renderer in the obi colour (the designer shows it but does not paint it).
 */
export const YUKATA_TEMPLATE = {
  w: 480, h: 600,
  /** Main robe from the collar to the hem. */
  body: { x: 150, y: 60, w: 180, h: 520 },
  /** Wide hanging sleeves, left (viewer's left) then right. */
  sleeves: [{ x: 40, y: 80, w: 110, h: 190 }, { x: 330, y: 80, w: 110, h: 190 }],
  /** Obi band across the body. */
  obi: { x: 150, y: 250, w: 180, h: 64 },
  /** Collar: a V from the body's top corners to this depth (drawn as an overlapping collar line). */
  collarDepth: 150
} as const;

export interface SummerSpots {
  /** Standing at the water's edge, looking at the lake. */
  lakeShore: Seat[];
  /** Sitting on the grass by the lake (seat height 0: on the ground). */
  lakeSit: Seat[];
  /** A loop of points around the lake for strolls (in order). */
  lakeWalk: XZ[];
  /** Shallow-water spots for swimmers; `entry[i]` is the shore point a swimmer walks to before entering `swim[i]`. */
  swim: XZ[];
  entry: XZ[];
  /** One per stall (index order of setStalls): where a buyer stands, facing the counter. */
  stallFront: Seat[];
  /** One per stall: where the stallholder stands behind the counter. */
  stallKeeper: Seat[];
  /** Open festival ground between the stalls for gathering and chatting. */
  festival: Seat[];
  /** The fireworks crowd: standing on the lake's south shore and the festival ground, looking up over the lake. */
  viewing: Seat[];
  /** Where the player stands for the fireworks (front row). */
  playerViewing: Seat;
  /** Path ends from the farm side towards the festival (for walking residents in). */
  festivalEntry: XZ;
  /**
   * 2026-12-16 expansion. The east grounds' lantern gate (the lane's south end, reached along the promenade).
   */
  gate: XZ;
  /** The promenade beach: dry sand at the water's edge where swimming invites the child in (stand here, face the lake). */
  beach: Seat;
  /** Benches facing the lake (promenade and the lane's lake side): `look` is where a sitter faces; sit with `sit()`. */
  benches: Seat[];
  /** Goldfish stall: where the player stands at the tank, and where Sora (its keeper) stands. */
  goldfishFront: Seat;
  goldfishKeeper: Seat;
  /** Fireworks launch station: where the player stands at the control, and where Taka (the fireworks master) stands. */
  launchFront: Seat;
  launchKeeper: Seat;
}

export interface SummerViews {
  /** The whole lake and its shore (creation cinematic, recreation shots). */
  lake: View;
  /** The festival ground and the three stalls. */
  stalls: View;
  /** Low view over the festival towards the lake (evening falling, lanterns lighting). */
  festival: View;
  /** 2026-12-16: the east grounds from the gate, up the lane (stalls on the right, lake on the left). */
  grounds: View;
  /** Close overhead of the goldfish tank (the camera behind the goldfish game overlay). */
  goldfish: View;
  /** From the launch station over the lake at the fireworks sky (manual launches). */
  launch: View;
}

/** The goldfish game (summer/goldfish.ts `playGoldfish(g, options)`), a self-contained overlay. */
export interface GoldfishOptions {
  /** The child's goldfish drawing; every fish in the tank is this art (sizes and rhythm vary). */
  fish: Art;
  /** Best catch so far (shown as a target; 0 = none yet). */
  best: number;
  /** Fish in the tank (default 8). */
  count?: number;
}
/** `null` from playGoldfish when the child leaves before the paper breaks without catching anything new. */
export interface GoldfishResult { caught: number; broke: boolean }

/** The fireworks launch panel (summer/launchPanel.ts `openLaunchPanel(g, options)`), a self-contained overlay. */
export interface LaunchPanelOptions {
  /** The child's firework drawings (1–3), shown as selectable cards. */
  designs: readonly Art[];
  /** The first visit: a big "3, 2, 1!" before the first launch (spoken through `speak`). */
  countdown: boolean;
  /** Optional voice for countdown / reaction lines; never awaited by the panel. */
  speak?(en: string, ja: string): void;
  /** Fires one design (index into designs). The panel calls it only when ready (cooldown and live limit). */
  launch(index: number): void;
  /** Bursts still alive (the panel waits while live() >= maxLive). */
  live(): number;
  /** Default 4. */
  maxLive?: number;
  /** Seconds between launches (default 1). */
  cooldown?: number;
}
export interface LaunchPanelResult { launches: number }

/**
 * The fireworks finale's camera, one continuous move. `crowd(0)` is a close view of residents looking up, `crowd(1)`
 * tilts up to the sky over the lake; `pull(0) === crowd(1)` and `pull(1)` is the night panorama (lake, festival,
 * fireworks, town behind).
 */
export interface FireworkViews {
  crowd(t: number): View;
  pull(t: number): View;
}

/** One stall's offering: the child's food art, or a generated fallback when `art` is null. */
export interface StallItem { art: Art | null; label: string }

export interface FireworkOptions {
  /** Ground launch point (default: the far shore of the lake, varied by `index`). */
  at?: XZ;
  /** 0…1 picks a launch point and height variation from a fixed set (for shows); default 0. */
  index?: number;
  /** Burst size multiplier (default 1 ≈ 9 m across). */
  scale?: number;
}

export interface SummerWorld {
  readonly lakeBuilt: boolean;
  /**
   * Landscape creation mode over the farm and the lake zone (north-east and east of the farm): the child paints the
   * lake, previews the fitted shape and accepts. Resolves with the drawing (world-space strokes as art) and the
   * fitted params, or null when cancelled. Builds nothing.
   */
  drawLake(initial?: LakeParams | null): Promise<{ art: Art; params: LakeParams } | null>;
  /**
   * 2026-12-16. Swimming depth (m) below the lake surface at a point: 0 on land and at the waterline, rising to
   * SWIM_DEPTH about 1 m out. A character's feet go to -depth (the body sinks; swimming once depth > ~0.45).
   */
  lakeDepth(x: number, z: number): number;
  /** The town nav with the lake walkable (river, farm, stalls still block); null without a lake. Rebuilt with the nav. */
  swimNav(): NavMap | null;
  /**
   * The child's ring around any character in the water (the player): flat on the surface at the waist, bobbing,
   * following them; null removes it. Ripples and splashes for every character in the water come from the scenery.
   */
  setRingOn(c: Character, ring: Art | null): void;
  /** Installs the lake (water, shore, lakeside path, navigation). `animate` fills it (about 4 s); frame with views.lake. */
  buildLake(params: LakeParams, animate: boolean): Promise<void>;
  /**
   * Puts a character in the lake at `spot` (from spots().swim), floating and bobbing, with the child's swimming
   * ring around them when `ring` is given (null: just swimming). `false` takes them out (they stand at the nearest
   * entry point). The story walks them to the entry first. Calling it again with another spot while swimming glides
   * the swimmer there (swim speed, turning to face the way), instead of jumping (2026-12-16).
   */
  setSwimmer(c: Character, spot: XZ | false, ring: Art | null): void;
  /** Lakeside things that show the ring as an object (on the shore by the swimmers); null clears. */
  setRingDisplay(art: Art | null): void;
  /**
   * Festival stalls (up to 3 food stalls) along the east grounds' lane (2026-12-16; was south of the lake), with the
   * child's food on the counter and the sign; the goldfish stall and the launch station stand with them. null removes
   * them all. `open` false shows them being set up (no food, covers on).
   */
  setStalls(items: StallItem[] | null, open: boolean): void;
  /** Lantern strings around the festival ground (0 none, 1 hung). They glow with the evening. */
  setLanterns(visible: boolean): void;
  /**
   * Evening light: 0 normal summer day, 0.5 golden late afternoon, 1 night. Drives sky, sun, fog, the lantern glow,
   * windows. Applies at once; the story animates it. Leaving summer resets it to 0.
   */
  setEvening(t: number): void;
  /** A character holds a food item from a stall (its art, or the fallback) in their hand; null empties it. */
  carryFood(c: Character, item: StallItem | null): void;
  /** 2026-12-16: the food visibly travels from `from`'s hand to `to`'s (about 0.6 s), then `to` carries it. */
  handFood(from: Character, to: Character, item: StallItem): Promise<void>;
  /** Bites taken out of the food `c` carries (0 whole … 3 gone, which also empties the hand), with crumbs. */
  biteFood(c: Character, bites: number): void;
  /** The child's goldfish swimming in the 3D stall tank (a few copies); null shows plain red fish. */
  setGoldfish(art: Art | null): void;
  /** The launch station's lever/button press animation (about 0.4 s). */
  pressLauncher(): void;
  /** Dresses a character in the yukata (design null: back to their normal clothes). */
  setYukata(c: Character, design: YukataDesign | null): void;
  /**
   * Launches one firework from the child's drawing: rocket trail, flash, burst into the drawing's shape and
   * colours, sparkle, fall and fade, with sound. Resolves when the burst has faded (about 4 s).
   */
  launchFirework(art: Art, options?: FireworkOptions): Promise<void>;
  /** The night sky point the fireworks burst around (for cameras and looks). */
  readonly fireworkSky: { x: number; y: number; z: number };
  fireworkViews(): FireworkViews;
  spots(): SummerSpots;
  readonly views: SummerViews;
}
