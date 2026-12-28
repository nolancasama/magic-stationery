/**
 * Frozen interfaces between the winter slices (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter").
 * Slices implement these; the winter story and `seasons.ts` consume them. Change only with the controller.
 *
 *   winter/slope/     playSlopeRun — the ski and sled cutaway runs (own scene, built on entry, disposed on exit)
 *   winter/snowman.ts  SnowmanDesign, rolling, stacking, decorating and the saved snowmen in the town
 *   winter/crafts.ts   snow sculpture from a drawing, snow lanterns, kamakura, the residents' snow figures
 *   winter/lodge/      LodgeInterior (a SubPlace) and the lodge menu
 *   winter/resort.ts   WinterResort: the district's buildings, lift, sledders and props in the town
 */
import type * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import type { View } from "../../world/areas/room.ts";
import type { Look } from "../../world/characters.ts";
import type { NavMap, Rect } from "../../world/nav.ts";
// NavMap is used as a type by SubPlace and WinterTownHost.
import type { Season } from "../calendar.ts";
import type { XZ } from "./layout.ts";

/** The child's autumn scarf (colour + drawn pattern), when there is one. */
export interface ScarfLook { colour: string; art: Art | null }

// ───────────── Slope runs (skiing and sledding) ─────────────

export type SlopeKind = "ski" | "sled";
export type SlopeLevel = "easy" | "normal" | "hard";

export interface SlopeCompanion { id: string; name: string; look: Look }

export interface SlopeRunOptions {
  kind: SlopeKind;
  /** Ski course difficulty. Sled runs ignore it (one short, gentle course). */
  level: SlopeLevel;
  /** The child's winter mountain drawing: the backdrop peak and the course's steep sections. null → placeholder. */
  mountain: Art | null;
  /** Drawn skis or sled (top view), textured onto the gear. null → plain painted gear. */
  gear: Art | null;
  /** The drawn lift chair (its back panel) for the chairlift ride. null → plain chair. */
  liftChair: Art | null;
  /** Worn by the player and companions when present. */
  scarf: ScarfLook | null;
  /** The player's look (`g.player.look`); the run builds its own figures and never moves `g.player`. */
  player: Look;
  /** Ski: who rides the lift beside the child and skis down behind (Kai). Sled: up to 2 racers. */
  companions: SlopeCompanion[];
  /** Ski only: ride the chairlift to the top before the run. */
  lift: boolean;
  /** Spoken lines at the start (e.g. Kai: "Are you ready?"), awaited before the countdown; optional. */
  beforeStart?: () => Promise<void>;
}

export interface SlopeRunResult {
  /** False when the child pressed Exit (or the run was abandoned); nothing is lost either way. */
  finished: boolean;
  /** Seconds from the start gate to the finish line. */
  time: number;
  gates: number;
  gatesTotal: number;
  falls: number;
  /** Sled races: 1 = first. */
  place?: number;
}

/** Read-only semantic state of the active run for the debug harness (`__ms.state().seasons.slope`). */
export interface SlopeRunState {
  kind: SlopeKind;
  level: SlopeLevel;
  phase: "lift" | "ready" | "countdown" | "running" | "fallen" | "finished";
  /** Distance down the course, 0…1. */
  progress: number;
  /** Lateral position in metres from the course centre line, and current steering input −1…1. */
  lateral: number;
  steer: number;
  speed: number;
  gates: number;
  gatesTotal: number;
  falls: number;
  /** Lift ride progress 0…1 (1 once at the top or when there is no lift). */
  lift: number;
  racers?: { id: string; progress: number }[];
}

// ───────────── Snowmen ─────────────

export const SNOWMAN_EYES = ["coal", "buttons", "sleepy", "none"] as const;
export const SNOWMAN_NOSES = ["carrot", "coal", "none"] as const;
export const SNOWMAN_MOUTHS = ["smile", "open", "pebbles", "none"] as const;
export const SNOWMAN_HATS = ["bucket", "knit", "top", "none"] as const;
export const SNOWMAN_ARMS = ["sticks", "mittens", "none"] as const;
/** "autumn" = the child's autumn scarf; a #rrggbb colour = a plain scarf; "none". */
export type SnowmanScarf = "autumn" | "none" | `#${string}`;

export interface SnowmanDesign {
  v: 1;
  /** Ball radii from the bottom up (2 or 3 balls, each 0.22…0.9 m, never larger than the ball below). */
  balls: number[];
  x: number;
  z: number;
  heading: number;
  eyes: typeof SNOWMAN_EYES[number];
  nose: typeof SNOWMAN_NOSES[number];
  mouth: typeof SNOWMAN_MOUTHS[number];
  hat: typeof SNOWMAN_HATS[number];
  /** #rrggbb */
  hatColour: string;
  arms: typeof SNOWMAN_ARMS[number];
  scarf: SnowmanScarf;
}

/** What the snowman activity needs from the town. */
export interface WinterTownHost {
  g: Game;
  /** Parent for the activity's meshes (the town root). */
  root: THREE.Group;
  /** The town's walking nav (balls are obstacles while they exist). */
  nav(): NavMap;
  /** Snow may be rolled only inside this field. */
  field: Rect;
  /** Called every frame while the activity is running; returns an unsubscribe. */
  onFrame(cb: (dt: number) => void): () => void;
  /** Hold the camera at a view (null releases it back to the follow camera). */
  holdCamera(view: View | null, snap?: boolean): void;
  scarf(): ScarfLook | null;
  /** Existing snowmen, so a new one is placed clear of them (SNOWMAN_SPACING). */
  existing(): readonly SnowmanDesign[];
}

// ───────────── Lodge interior ─────────────

/** A walkable place that replaces the town on screen (Waterfall Valley and the lodge implement this). */
export interface SubPlace {
  readonly scene: THREE.Scene;
  /** A NavMap (or subclass, like ValleyNav) over the place's floor. */
  readonly nav: NavMap;
  heightAt(x: number, z: number): number;
  /** Where the child appears on entering and walks to. */
  readonly entrance: XZ & { heading: number };
  /** True when the child has walked out (back through the door). */
  isExit(x: number, z: number): boolean;
  follow(player: THREE.Vector3, out: View): View;
  update(dt: number, player: THREE.Vector3): void;
  state(): Record<string, unknown>;
  dispose(): void;
}

export const LODGE_FOODS = ["hotChocolate", "soup", "curryRice", "stew", "sweetPotato"] as const;
export type LodgeFood = typeof LODGE_FOODS[number];

export interface LodgeSeat { x: number; z: number; heading: number; table: XZ; y: number }

// ───────────── Resort scenery in the town ─────────────

/** The resort's pieces, in the order the construction cinematic raises them. */
export const RESORT_PARTS = ["lodge", "rental", "liftBase", "liftTop", "liftLine", "signs", "fences", "benches"] as const;
export type ResortPart = typeof RESORT_PARTS[number];

export interface ResortTargets {
  /** Tap to enter the lodge. */
  lodgeDoor: THREE.Object3D;
  /** Tap to ride the lift (go skiing). */
  liftGate: THREE.Object3D;
  /** Tap to go sledding. */
  sledStart: THREE.Object3D;
}

export interface ResortSledder { id: string; look: Look }

/** Constructor arguments for `WinterResort` (winter/resort.ts). */
export interface ResortHost {
  root: THREE.Group;
  /** Ground height in the town (outer hills + the sledding hill); props stand on it. */
  groundAt(x: number, z: number): number;
}

export interface WinterResortApi {
  readonly root: THREE.Group;
  readonly targets: ResortTargets;
  setSeason(season: Season, snow: number): void;
  /** Which parts exist. Parts not listed are hidden (before the construction cinematic). */
  setBuilt(parts: readonly ResortPart[]): void;
  /** Construction beat for one part: 0 → hidden/below ground, 1 → standing (ease inside). */
  reveal(part: ResortPart, t: number): void;
  setLiftChair(art: Art | null): void;
  /** The chairs move along the cable (winter, resort built); stopped otherwise. */
  setLiftRunning(on: boolean): void;
  /** Residents riding chairs now and then (looks only; purely decorative). */
  setLiftRiders(looks: readonly Look[]): void;
  /** Residents sliding down the sledding hill and walking back up (winter only; decorative). */
  setSledders(people: readonly ResortSledder[]): void;
  /** 0 day … 1 evening: warm windows and lamp glow. */
  setEvening(t: number): void;
  update(dt: number): void;
  obstacles(): Rect[];
  state(): Record<string, unknown>;
  dispose(): void;
}
