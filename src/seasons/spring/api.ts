/**
 * Frozen interface between the spring visuals (Claude: layout, river, bridge, grove, farm, picnic scenery)
 * and the spring story chain (stories/spring/**). See DESIGN_DECISIONS "Plan review: Four Seasons spring redesign".
 *
 * Story code calls only what is declared here (through `ctx.town.spring`). The visual side may change how
 * things look, never these signatures, without a new decision.
 */
import type { Art } from "../../draw/art.ts";
import type { View } from "../../world/areas/room.ts";

export interface XZ { x: number; z: number }
/** A place to stand or sit, facing `look`. */
export interface Seat extends XZ { look: XZ }

/** Saved river shape (`save.geography.river`): lateral offsets (metres) along the fixed spine. */
export interface RiverParams { v: 1; offsets: number[] }
/** Saved bridge fit (`save.geography.bridge`): deck rise in metres (0 flat … 0.45 arched). */
export interface BridgeParams { v: 1; rise: number }
export interface Problem { en: string; ja: string }

export interface SpringSpots {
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
  /** Shelter from rain under the grove's thickest trees. */
  shelter: Seat[];
  /** Benches in the grove for after-story life. */
  benches: Seat[];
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

/** One picnic dish: the child's art, or a fallback kind when the art is missing. */
export interface PicnicItem { art: Art | null; label: string }

export interface SpringWorld {
  readonly riverBuilt: boolean;
  readonly bridgeBuilt: boolean;
  readonly groveBuilt: boolean;
  /**
   * Opens the overhead river drawing panel (map of the land, entry/exit, corridor). Resolves with the drawing
   * and its fitted shape, or null when cancelled. Does not build anything.
   */
  drawRiver(): Promise<{ art: Art; params: RiverParams } | null>;
  /** Installs the river and blocks navigation. `animate` plays carving and filling (about 4 s); frame it with views.river. */
  buildRiver(art: Art, params: RiverParams, animate: boolean): Promise<void>;
  /** Null when a bridge drawing is fine, otherwise what to fix. */
  checkBridge(art: Art): Problem | null;
  /** Builds the bridge across the river at the fixed site and opens navigation across it. Needs the river. */
  buildBridge(art: Art, animate: boolean): Promise<BridgeParams>;
  /** One sakura drawing becomes the riverside grove. `animate` grows it (about 3 s). */
  plantGrove(art: Art, animate: boolean): Promise<void>;
  /**
   * Strawberry beds. growth: 0 bare soil, 0–0.35 leaves appear, 0.35–0.6 white flowers, 0.6–1 berries grow
   * (the child's art). `picked` 0–1 moves berries from the plants into the baskets.
   */
  setStrawberries(art: Art | null, growth: number, picked: number): void;
  /** Blankets and dishes in the hanami meadow; null clears. Up to 8 items are shown. */
  setPicnic(items: PicnicItem[] | null): void;
  /** Land-for-sale signs on the empty house lots. */
  setSigns(visible: boolean): void;
  spots(): SpringSpots;
  readonly views: SpringViews;
}
