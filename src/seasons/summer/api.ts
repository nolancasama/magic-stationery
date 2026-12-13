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
}

export interface SummerViews {
  /** The whole lake and its shore (creation cinematic, recreation shots). */
  lake: View;
  /** The festival ground and the three stalls. */
  stalls: View;
  /** Low view over the festival towards the lake (evening falling, lanterns lighting). */
  festival: View;
}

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
  drawLake(): Promise<{ art: Art; params: LakeParams } | null>;
  /** Installs the lake (water, shore, lakeside path, navigation). `animate` fills it (about 4 s); frame with views.lake. */
  buildLake(params: LakeParams, animate: boolean): Promise<void>;
  /**
   * Puts a character in the lake at `spot` (from spots().swim), floating and bobbing, with the child's swimming
   * ring around them when `ring` is given (null: just swimming). `false` takes them out (they stand at the nearest
   * entry point). The story walks them to the entry first.
   */
  setSwimmer(c: Character, spot: XZ | false, ring: Art | null): void;
  /** Lakeside things that show the ring as an object (on the shore by the swimmers); null clears. */
  setRingDisplay(art: Art | null): void;
  /**
   * Festival stalls (up to 3) on the festival ground south of the lake, with the child's food on the counter and
   * the sign. null removes them. `open` false shows them being set up (no food, covers on).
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
