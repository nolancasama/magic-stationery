/**
 * Frozen interface between the spring visuals (Claude: layout, river, bridge, grove, farm, picnic scenery)
 * and the spring story chain (stories/spring/**). See DESIGN_DECISIONS "Plan review: Four Seasons spring redesign".
 *
 * Story code calls only what is declared here (through `ctx.town.spring`). The visual side may change how
 * things look, never these signatures, without a new decision.
 */
import type { Art } from "../../draw/art.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import type { Object3D } from "three";
import type { PicnicSetup } from "./picnic.ts";

export interface XZ { x: number; z: number }
/** A place to stand or sit, facing `look`. */
export interface Seat extends XZ { look: XZ }

/**
 * Saved river shape (`save.geography.river`): lateral offsets (metres) along the fixed spine.
 * v1 (2026-12-12): 48 smoothed offsets, seeded widths. v2 (2026-12-13, drawn on the land): RIVER_STATIONS_V2
 * offsets and the child's own widths (metres) per station.
 */
export type RiverParams = { v: 1; offsets: number[] } | { v: 2; offsets: number[]; widths: number[] };
/**
 * Saved bridge (`save.geography.bridge`).
 * v1 (2026-12-12): side-view drawing at the fixed site, deck rise in metres (0 flat … 0.45 arched).
 * v2 (2026-12-13): top-down drawing at the crossing the child chose: `s` is the arc length along the river centre.
 * v3: exact ink, same frame/site as v2, tested by the player before `verified` becomes true.
 */
export type BridgeParams = { v: 1; rise: number } | { v: 2; s: number } | { v: 3; s: number; verified: boolean; arc?: true; angle?: number };
export interface Problem { en: string; ja: string }

export interface SpringSpots {
  /** Open grass beside the picnic where children can run and play (valid once the grove exists). */
  picnicPlay: XZ[];
  /** Farmer's first position, community side, a short walk from the bus stop. */
  farmerStart: Seat;
  /** Middle of the strawberry beds (farm side). */
  farmField: Seat;
  /** Where the farmer stands to pick, one per bed row. */
  harvest: Seat[];
  /** Where new residents stand after stepping off the bus and looking around. */
  arrivals: Seat[];
  /** Riverbank spots where residents gather before the sakura (hanami meadow edge). */
  riverbank: Seat[];
  /** Picnic sitting places around the blankets (valid once the grove exists). */
  picnic: Seat[];
  /** The picnic blanket's centre and turn (blanket-local x along the bank, z away from the water). */
  picnicBlanket: { x: number; z: number; angle: number };
  /** Shelter from rain under the grove's thickest trees. */
  shelter: Seat[];
  /** The sakura grove's trees (canopy scale 1 ≈ GROVE_CANOPY_RADIUS), for keeping cameras out of the crowns. */
  groveTrees: readonly (XZ & { scale: number })[];
  /** Bridge ends (null before the river exists). */
  bridge: { community: XZ; farm: XZ } | null;
}

export interface SpringViews {
  /** Wide view used for the river creation cinematic. */
  river: View;
  /** Side-on view of the bridge site. */
  bridge: View;
  /** The hanami meadow. */
  grove: View;
  /** The postcard: sakura foreground, picnic, river, bridge, houses, countryside. */
  postcard: View;
  farm: View;
  /** The bus-stop panorama (whole town). */
  panorama: View;
}

/**
 * The spring finale's camera, one continuous move (2026-12-13). `orbit(0)` is the close picnic view, `orbit(1)` the
 * end of a slow pivot around the group; `pull(0) === orbit(1)` and `pull(1)` is the final town panorama.
 */
export interface FinaleViews {
  orbit(t: number): View;
  pull(t: number): View;
}

/** One picnic dish: the child's art, or a fallback kind when the art is missing. */
export interface PicnicItem { art: Art | null; label: string }

/**
 * The river creation cinematic (2026-12-14 fs10), from the river actually built: `rush` low over the water looking
 * upstream as the front arrives; `admire` over the shoulders of Haru and the child standing at `haru`/`player` on
 * the community bank, the river and the farm in front of them.
 */
export type RiverFillPhase = "idle" | "carving" | "filling" | "settling";

export interface RiverShots {
  rush: View; admire: View; haru: Seat; player: Seat;
  /** River arc length abreast of Haru and the child (2026-12-15: the front reaches them during the admire shot). */
  at: number;
  /**
   * Arc length under the rush camera, upstream of `at` (2026-12-15 second pass): shot 1 holds until the front
   * reaches the camera, then the same front comes past the two in shot 2.
   */
  rushAt: number;
  /**
   * Arc length of the rush camera's own position projected onto the river (2026-12-15 third pass): the lens stands
   * 1.5 m downstream of `rushAt`, so the water "reaches the camera" here, not at `rushAt`.
   */
  rushLens: number;
  /** A point upstream of the two on their bank's river: where they look as the water comes. */
  upstream: XZ;
}

export interface SpringWorld {
  readonly riverBuilt: boolean;
  readonly bridgeBuilt: boolean;
  readonly groveBuilt: boolean;
  /**
   * Landscape creation mode (2026-12-13): the camera rises over the real town and the child paints the river on
   * the dry land, previews it and accepts. Resolves with the drawing and its fitted shape (v2), or null when
   * cancelled. Does not build anything; the land is unchanged on cancel.
   */
  drawRiver(): Promise<{ art: Art; params: RiverParams } | null>;
  /**
   * Installs the river and blocks navigation. `animate` plays carving, the rushing fill (with its sound) and the
   * settling, about 11 s; the front reaches `riverShots().rushAt` (the low camera) and then `at` (the two on the
   * bank) on fixed beats (`riverFillKeys`).
   */
  buildRiver(art: Art, params: RiverParams, animate: boolean): Promise<void>;
  /** Arc length of the advancing water front while the river fills, else null. */
  readonly riverFront: number | null;
  /**
   * Where an animated river build is (2026-12-15 third pass): "carving" the dry trench (no water yet), "filling"
   * (`riverFront` is set), "settling" (the water has reached the end), "idle" otherwise. Waiters must treat
   * "carving" as not started, never as finished.
   */
  readonly riverFillPhase: RiverFillPhase;
  /** Cameras and standing places for the river cinematic; null before buildRiver has been called. */
  riverShots(): RiverShots | null;
  /**
   * Landscape creation mode for the bridge: the child walks (or taps) along the bank in a top-down view, picks a
   * valid crossing and draws the bridge over the river from above. Returns unverified v3 art and its site,
   * or null when cancelled. A repair seeds the existing art at the same site. Builds nothing. Needs the river.
   */
  designBridge(repair?: { art: Art; fall: XZ }): Promise<{ art: Art; params: BridgeParams } | null>;
  /**
   * Builds the bridge and opens navigation across it. `params` null means a legacy save with art only (side view,
   * fixed site). Needs the river.
   */
  buildBridge(art: Art, params: BridgeParams | null, animate: boolean): Promise<void>;
  /** Read-only semantic test state, also exposed by the spring debug state. */
  readonly bridgeTest: { readonly phase: "idle" | "testing" | "fell" | "floating" | "repair" | "crossed" | "verified";
    readonly fall: XZ | null; readonly kind: "gap" | "short" | null };
  startBridgeTest(haru: Character): void;
  /** Locks are owned by the calling story scene. */
  floatFromBridge(): Promise<void>;
  verifyBridge(): readonly XZ[];
  /**
   * The walkable crossing of a verified bridge, community end first (2026-12-14 fs10): the supported v3 route,
   * or the two ends of a v1/v2 bridge. Null before the bridge exists or while a v3 bridge is unverified.
   */
  bridgeRoute(): readonly XZ[] | null;
  /** One sakura drawing becomes the riverside grove. `animate` grows it (about 3 s). */
  plantGrove(art: Art, animate: boolean): Promise<void>;
  /**
   * Strawberry beds. growth: 0 bare soil, 0–0.35 leaves appear, 0.35–0.6 white flowers, 0.6–1 berries grow
   * (the child's art). `picked` 0–1 moves berries from the plants into the baskets.
   */
  setStrawberries(art: Art | null, growth: number, picked: number): void;
  /** Irrigation from the river to the strawberry beds: 0 dry channels, 1 water reaches every bed. */
  setIrrigation(t: number): void;
  /**
   * A small basket holding `count` of the child's strawberries (0 hides it). `holder` is the character carrying it
   * (it follows their hands), or "picnic" for the blanket.
   */
  setBasket(holder: Character | "picnic" | null, count: number, art: Art | null): void;
  /** Blankets and dishes in the hanami meadow; null clears. Up to 8 items are shown. */
  setPicnic(items: PicnicItem[] | null): void;
  /** The picnic being laid out (2026-12-15 §2): unfold, dishes shown, last dish lowering; null = laid in full. */
  setPicnicSetup(setup: PicnicSetup | null): void;
  /** Props for the setup: the folded blanket, or a carried copy of dish `index` (null before the picnic exists). */
  picnicProp(kind: "blanket" | number): Object3D | null;
  /** Moves a carried object from wherever it is to a blanket-local spot on the cloth over `seconds`. */
  lowerOntoBlanket(obj: Object3D | "basket", local: readonly [number, number], seconds: number): Promise<void>;
  /** The finale camera path around the picnic (valid once the grove exists). */
  finaleViews(): FinaleViews;
  /** Land-for-sale signs on the empty house lots. */
  setSigns(visible: boolean): void;
  spots(): SpringSpots;
  readonly views: SpringViews;
}
