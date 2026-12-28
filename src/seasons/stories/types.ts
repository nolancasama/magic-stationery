import type { Object3D } from "three";
import type { Game } from "../../game/game.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import type { Voice } from "../../speech/tts.ts";
import type { AskSpec } from "../../ui/ask.ts";
import type { Speaker } from "../../ui/dialogue.ts";
import type { View } from "../../world/areas/room.ts";
import type { Character, Look } from "../../world/characters.ts";
import type { Season } from "../calendar.ts";
import type { SeasonsSave, Weather } from "../save.ts";
import type { SeasonsTown } from "../town.ts";

export interface StoryProgress {
  stage: string;
  done: boolean;
  data?: Record<string, unknown>;
}

export interface ResidentDef {
  id: string;
  name: string;
  look: Look;
  voice: Voice;
  home: { x: number; z: number; heading?: number };
  seasons?: readonly Season[];
  /** False when a story owns this resident's sitting/walking routine. */
  stroll?: boolean;
  /** The story is reached by clicking its scenery and owns the resident's movement. */
  interactFromScenery?: boolean;
  /** A short objective shown while this resident has a waiting request. */
  request?: { en: string; ja: string };
}

export interface WeatherRequest {
  who?: Speaker;
  en: string;
  ja?: string;
  /** The story will apply the chosen weather once its creation shot is framed. */
  deferChange?: boolean;
  /**
   * What the player says back (2026-12-13). A resident's wish ("I want a sunny day.") belongs to the resident; the
   * player answers it, e.g. "letsMakeItSunny". Default: the weather's own request phrase (the player's own wish).
   */
  answer?: PhraseId;
}

/** A free camera inside a story's input lock (finale, seasonal time-lapse). */
export interface SceneCamera {
  /** Places the camera. `snap` for per-frame paths; otherwise the shared camera smoothing eases to it. */
  set(view: View, snap?: boolean): void;
  /**
   * Scenic mode: fade out the HUD, objective pill, story markers, dialogue and debug panel. Elements with the
   * class `scenic-keep` (e.g. the summer question) stay. Ends with the scene.
   */
  clean(on: boolean): void;
}

/** A fresh context is bound to one story; shared world values remain live getters. */
export interface StoryContext {
  readonly g: Game;
  readonly town: SeasonsTown;
  readonly save: SeasonsSave;
  readonly season: Season;
  readonly weather: Weather;
  readonly progress: StoryProgress;
  /** Activity or conversation in progress; scenery may animate, idle routines should wait. */
  readonly busy: boolean;
  resident(id: string): Character;
  say(speaker: Speaker, en: string, ja?: string): Promise<void>;
  ask(spec: AskSpec): Promise<PhraseId>;
  setStage(stage: string, data?: Record<string, unknown>): void;
  complete(): void;
  persist(): void;
  requestWeather(kind: Weather, request: WeatherRequest): Promise<boolean>;
  cinematic(views: View[], hold: number, action?: () => Promise<void>): Promise<void>;
  /**
   * Like `cinematic`, but the story moves the camera itself (continuous paths). The camera returns to the resting
   * view and input is released when `action` settles.
   */
  scene(action: (camera: SceneCamera) => Promise<void>): Promise<void>;
  /** Scripted weather for a story beat (no drawing; uses the child's saved drawing when there is one). */
  setWeather(kind: Weather): void;
}

export interface Story {
  id: string;
  residents: readonly ResidentDef[];
  available(ctx: StoryContext): boolean;
  residentActive?(ctx: StoryContext, residentId: string): boolean;
  marker(ctx: StoryContext): string | null;
  extraMarkers?(ctx: StoryContext): string[];
  request?(ctx: StoryContext): { en: string; ja: string };
  /** An objective while no resident has a star yet (someone is still on the way); null when there is none. */
  hint?(ctx: StoryContext): { en: string; ja: string } | null;
  /** Optional read-only semantic details for the debug harness. */
  activityState?(ctx: StoryContext): Record<string, unknown> | undefined;
  run(ctx: StoryContext, residentId: string): Promise<void>;
  update?(ctx: StoryContext, dt: number): void;
  sync?(ctx: StoryContext): void;
  dispose?(ctx: StoryContext): void;
  /** Waterfall Valley (2026-12-28): may the child walk up the trail now? */
  valleyOpen?(ctx: StoryContext): boolean;
  /** The valley scene was just built: bring residents in (`g.seasons.bringToValley`). */
  enterValley?(ctx: StoryContext): void;
  /** The child has walked in: a resident to talk to at once (first visits), or null. */
  valleyArrival?(ctx: StoryContext): string | null;
  /** The valley is about to be disposed (residents return to the town on their own). */
  leaveValley?(ctx: StoryContext): void;
  /** Per frame while the child is in the valley (the town's `update` does not run there). */
  valleyUpdate?(ctx: StoryContext, dt: number): void;
  /** The lodge interior was just built (winter, 2026-12-28): bring residents in (`g.seasons.bringToValley`). */
  enterLodge?(ctx: StoryContext): void;
  leaveLodge?(ctx: StoryContext): void;
  lodgeUpdate?(ctx: StoryContext, dt: number): void;
  /** A resident to talk to at once on entering the lodge, or null. */
  lodgeArrival?(ctx: StoryContext): string | null;
  /** Tappable story scenery in the town (autumn crops, 2026-12-28). */
  sceneryTargets?(ctx: StoryContext): Object3D[];
  /** A tap on one of `sceneryTargets` (inside the shared activity lock). */
  clickScenery?(ctx: StoryContext, object: Object3D): Promise<void>;
}

export interface StoryMarker {
  storyId: string;
  residentId: string;
  character: Character;
  name: string;
  request?: { en: string; ja: string };
}

export interface StoryEngineOptions {
  g: Game;
  town: SeasonsTown;
  save(): SeasonsSave;
  season(): Season;
  weather(): Weather;
  say(speaker: Speaker, en: string, ja?: string): Promise<void>;
  ask(spec: AskSpec): Promise<PhraseId>;
  persist(): void;
  requestWeather(kind: Weather, request: WeatherRequest): Promise<boolean>;
  cinematic(views: View[], hold: number, action?: () => Promise<void>): Promise<void>;
  scene(action: (camera: SceneCamera) => Promise<void>): Promise<void>;
  setWeather(kind: Weather): void;
}

export interface ResidentInstance {
  def: ResidentDef;
  character: Character;
  story: Story;
  nextStroll: number;
  active: boolean;
  root: Object3D;
}
