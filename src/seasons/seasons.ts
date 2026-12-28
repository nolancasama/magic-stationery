import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import type { Game } from "../game/game.ts";
import { busSilhouette, legacyBusFit, savedBusFit, savedChassisBusFit } from "../game/town/busFit.ts";
import { busFootprint, rectIntersectsCircle, sweptBusIntersectsCircle } from "../game/town/busBody.ts";
import { SEASONS_MONTH_KEY } from "../game/debug.ts";
import { BUS_WIDTH, DOOR_FROM_CENTRE } from "../game/town/busCycle.ts";
import { cancelTravelBoarding, passThroughDoor, takeTravelBus, travelBusReady } from "../game/town/bus.ts";
import { townDrawSpot, townView } from "../game/town/common.ts";
import { shopMenu } from "../game/toys/shopMenu.ts";
import { artFromDrawing } from "../draw/art.ts";
import { drawingBounds, type Drawing } from "../draw/drawing.ts";
import type { DrawingProblem } from "../ui/drawPanel.ts";
import type { PhraseId } from "../speech/phrases.ts";
import { TownSparkles } from "../game/town/sparkles.ts";
import { h } from "../ui/dom.ts";
import type { AskSpec } from "../ui/ask.ts";
import { BUS_SIGN as MAGIC_BUS_SIGN, FOLLOW } from "../world/areas/townLayout.ts";
import type { Character } from "../world/characters.ts";
import { DrawnBus } from "../world/town/bus.ts";
import { animate, ease, wait } from "../world/tween.ts";
import { currentMonth, isMonth, MONTHS, monthsInSeasons, monthName, SEASON_PHRASES, seasonJapanese, seasonMonthNames, seasonName, seasonOfMonth, seasonPhrase, travelMonthPhrase, type Month, type Season } from "./calendar.ts";
import { isTimeOfDay } from "./gen/timeOfDay.ts";
import { ARRIVAL, arrivalRoadRightEdge, BOUNDS, BUS_SIGN, BUS_STOP, conversationView, PANORAMA_VIEW, PANORAMA_ZONE, TOWN_VIEW, TOWN_VIEW_SUMMER, TOWN_VIEW_WINTER } from "./layout.ts";
import { allowedTravelSeasons, firstVisitMonth, isTeacherOverride, loadSeasonsSave, rememberSeasonWeather, sanitizeCalendarSettings, seasonsDefaults, WEATHER_KINDS, weatherForMonth, writeSeasonsSave, type CalendarSettings, type SeasonsSave, type Weather } from "./save.ts";
import { SeasonsTown } from "./town.ts";
import { acceptRainDrawing, acceptWindDrawing, weatherAllowed } from "./weather.ts";
import { registerGuestSpeaker } from "../ui/dialogue.ts";
import { CAST, NARRATOR_VOICE } from "../game/cast.ts";
import { StoryEngine } from "./stories/engine.ts";
import { STORIES } from "./stories/index.ts";
import { canUnloadSpringBus, inBusDoorway, springBusExitPath, springServiceBus } from "./stories/spring/busExit.ts";
import { ARRIVING_RESIDENTS, EMI, FARMER, springResidentState, springSceneryState } from "./stories/spring/life.ts";
import { automaticSpringStage, springChatStage, springStage } from "./stories/spring/progress.ts";
import type { HouseLot } from "./lots.ts";
import { FESTIVAL_KEEPERS, REN, SUMMER_STAGES, summerAvailable, summerStage, type SummerStage } from "./stories/summer/progress.ts";
import { seedSummerStage } from "./testArt.ts";
import { designYukata } from "./summer/yukataDesigner.ts";
import { PlayerSwim } from "./summer/swim.ts";
import { atLeastSummer } from "./stories/summer/progress.ts";
import { reachableSpot, restoreSpringWorld, routeReaches, walkTo } from "./stories/spring/world.ts";
import type { SceneCamera, WeatherRequest } from "./stories/types.ts";
import type { View } from "../world/areas/room.ts";
import { SeasonsTravel } from "./travel.ts";
import { SnowTracks } from "./gen/tracks.ts";
import { snowUniform } from "./gen/snowCover.ts";
import type { Seat } from "./spring/api.ts";
import { WaterfallValley, LEAF_SPOTS } from "./autumn/valley.ts";
import { LodgeInterior } from "./winter/lodge/interior.ts";
import type { SlopeKind, SlopeLevel, SubPlace } from "./winter/api.ts";
import { activeSlopeRun } from "./winter/slope/index.ts";
import { activeSnowman, rollingSnowball } from "./winter/snowman.ts";
import { winterRun } from "./stories/winter/runs.ts";
import { resortBuilt, winterAvailable } from "./stories/winter/progress.ts";
import { LODGE_DOOR } from "./winter/layout.ts";
import { ENTRANCE, EXIT_Z, walkHeight } from "./autumn/valleyLayout.ts";
import { defaultWaterfallParams } from "./autumn/waterfall.ts";
import { TRAIL_CORRIDOR, TRAIL_RETURN, TRAIL_TRIGGER_Z } from "./autumn/trail.ts";

const DESTINATION = { en: "Where do you want to go?", ja: "どこに いきたい？" };
const BUS_HINT = { en: "Take the bus to Four Seasons Town!", ja: "バスで しきの まちへ いこう！" };
const WEATHER_ICON: Record<Weather, string> = { sun: "☀️", cloud: "☁️", rain: "🌧️", snowflake: "❄️", lightning: "⚡", rainbow: "🌈", wind: "💨" };
const WEATHER_NAME: Record<Weather, string> = { sun: "Sunny", cloud: "Cloudy", rain: "Rain", snowflake: "Snow", lightning: "Lightning", rainbow: "Rainbow", wind: "Wind" };
const WEATHER_LABEL: Record<Weather, [string, string]> = {
  sun: ["☀️ Sunny", "はれ"], cloud: ["☁️ Cloudy", "くもり"], rain: ["🌧️ Rainy", "あめ"],
  snowflake: ["❄️ Snowy", "ゆき"], lightning: ["⚡ Stormy", "かみなり"], rainbow: ["🌈 Rainbow", "にじ"], wind: ["💨 Windy", "かぜ"]
};
const WEATHER_REQUEST: Record<Weather, PhraseId> = {
  sun: "iWantASunnyDay", cloud: "iWantACloudyDay", rain: "iWantRain", snowflake: "iWantSnow",
  lightning: "iWantAStorm", rainbow: "iWantARainbow", wind: "iWantAWindyDay"
};
const WEATHER_DRAW: Record<Weather, [string, string]> = {
  sun: ["Draw the sun!", "たいようを かこう！"], cloud: ["Draw a cloud!", "くもを かこう！"], rain: ["Draw the rain!", "あめを かこう！"],
  snowflake: ["Draw a snowflake!", "ゆきの けっしょうを かこう！"], lightning: ["Draw lightning!", "いなずまを かこう！"], rainbow: ["Draw a rainbow!", "にじを かこう！"], wind: ["Draw the wind!", "かぜを かこう！"]
};
const TRAVEL_SECONDS = 7.5;
/** Longest the child may take to step off the arriving bus before the walk is recovered (s; the walk takes ~1–2 s). */
const EXIT_WALK_LIMIT = 6;
/** How far from their own door a resident still counts as "at home" for the house menu (a zone, not a point). */
const HOME_ZONE = 5.5;

/** A resident inside, in a doorway, or within HOME_ZONE of their door or plot. */
export function residentAtHome(lot: HouseLot, resident: Character) {
  if (lot.phase !== "outside" && lot.phase !== "waiting") return true;
  if (!resident.root.visible) return true;
  const p = resident.position, door = lot.approach;
  return Math.hypot(p.x - door.x, p.z - door.z) <= HOME_ZONE || Math.hypot(p.x - lot.x, p.z - lot.z) <= HOME_ZONE;
}
/** Camera cues for the spring residents' bus (the story owns the camera). */
export interface SpringBusDirector {
  /** The bus starts its approach; `door` is where its doorway will stop (the story moves the child clear of it). */
  approaching?(door: THREE.Vector3, heading: number): void;
  /** The bus has stopped at the kerb, doors still shut. `door` is the doorway sill in the world. */
  stopped(door: THREE.Vector3, heading: number): void;
  /**
   * Both residents are off, waiting on the pavement beside the bus. The bus closes up and leaves once this resolves
   * (2026-12-15 second pass: they no longer set off while it is still parked, which walked them through it).
   */
  unloaded(): Promise<void>;
  /**
   * Called once while the bus drives away, as soon as its whole body is past the residents' side of the road (or
   * when it has gone): the road in front of them is clear to cross. The bus finishes leaving on its own.
   */
  cleared?(): void;
}

const ARRIVAL_BUS = { x: BUS_STOP.x - DOOR_FROM_CENTRE, z: BUS_STOP.z };
const TOWN_VIEW_ICON = `<svg aria-hidden="true" width="25" height="25" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V4h4m10 0h4v4m0 8v4h-4M7 20H3v-4m3 1 4-7 3 4 2-3 3 6"/><circle cx="16" cy="8" r="1"/></svg>`;

type Stage = "original" | "boarding" | "travel" | "arrival" | "town" | "return";
type Prompt = "destination" | "month" | "season";
type ParkedBus = { bus: DrawnBus; x: number; z: number };

/** Created only by the gated import in main. Scenes are built at the point of travel. */
export class SeasonsExpansion {
  private save: SeasonsSave;
  private stage: Stage = "original";
  private prompt: Prompt | null = null;
  private travelProgress = 0;
  private outsideOriginal = false;
  private busy = false;
  private firstHint = false;
  private doorProximity = false;
  private originalBus: ParkedBus | null = null;
  private town: SeasonsTown | null = null;
  private swim: PlayerSwim | null = null;
  private tracks: SnowTracks | null = null;
  private talkView: ReturnType<typeof conversationView> | null = null;
  private defaultDrawCalls: number | null = null;
  private readonly sparkle = new TownSparkles();
  private readonly pill = h("button", { type: "button", class: "seasons-pill", "data-test": "seasons-hud", hidden: true });
  private readonly returnPoint = new THREE.Vector3(BUS_SIGN.x, 2.3, BUS_SIGN.z);
  private readonly arrivalMotion = { phase: "idle", busX: null as number | null, door: 0 };
  private stories: StoryEngine | null = null;
  private unregisterCal: (() => void) | null = null;
  private readonly requests = new TownSparkles<string>();
  private readonly followView: View = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private readonly weatherButton = h("button", { class: "seasons-weather", "data-test": "seasons-weather-btn", hidden: true }, "Weather · てんき");
  private readonly viewLabel = h("span", {}, "Town View", h("small", { lang: "ja" }, "まちを みる"));
  private readonly viewButton = h("button", {
    type: "button", class: "seasons-view", "data-test": "seasons-town-view", hidden: true,
    "aria-pressed": "false", html: TOWN_VIEW_ICON
  }, this.viewLabel);
  private viewingTown = false;
  private freeWeather = false;
  private activity: string | null = null;
  private panorama = false;
  private sceneView: View | null = null;
  private debugCamera: View | null = null;
  private objectiveText: string | null | undefined;
  /** Waterfall Valley (2026-12-28): its own scene while the child is there; the town waits, not drawn. */
  private valley: WaterfallValley | null = null;
  private readonly valleyGuests = new Map<Character, { collide: Character["collide"]; router: Character["router"];
    x: number; z: number; heading: number; visible: boolean }>();
  /** A story or activity holds the valley camera here (the waterfall drawing, its cinematic). */
  valleyHold: View | null = null;
  /** The mountain lodge interior (2026-12-28 winter): its own scene like the valley; the town waits, not drawn. */
  private lodge: LodgeInterior | null = null;
  private trailNotice = 0;

  constructor(private readonly g: Game) {
    this.save = loadSeasonsSave(g.storage ?? undefined, this.suggestedMonth());
    if (!this.save.visited) this.save.month = firstVisitMonth(this.save.month, this.save.teacher);
    this.save.weather = weatherForMonth(this.save, this.save.month);
    this.pill.addEventListener("click", () => {
      if (this.g.canInteractInSeasons && !this.g.draw.isOpen) void this.runActivity("calendar", () => this.calendarTravel());
    });
    this.weatherButton.addEventListener("click", () => { void this.runActivity("weather", () => this.chooseWeather()); });
    this.viewButton.addEventListener("click", () => this.toggleTownView());
    g.ui.append(this.pill, this.weatherButton, this.viewButton, h("style", {}, `
      body.ms-scenic #ui > :not(.scenic-keep), body.ms-scenic .dbg { opacity: 0 !important; pointer-events: none !important;
        transition: opacity 0.6s; }
      .seasons-pill { position: absolute; top: 66px; left: 16px; border-radius: 18px; padding: 6px 13px;
        min-height: 44px; border: none; cursor: pointer; background: var(--panel); color: var(--ink); box-shadow: var(--shadow); font-weight: 800; }
      .seasons-pill:focus-visible { outline: 3px solid var(--ink); outline-offset: 3px; }
      .seasons-weather { position: absolute; top: 116px; left: 16px; padding: 6px 13px; border-radius: 18px; }
      .seasons-view { position: absolute; top: 76px; right: 14px; min-height: 44px; min-width: 132px;
        display: flex; gap: 8px; align-items: center; justify-content: center; padding: 5px 12px; border: none;
        border-radius: 16px; background: var(--panel); color: var(--ink); box-shadow: var(--shadow);
        font-size: 14px; font-weight: 800; line-height: 1.15; }
      .seasons-view[hidden] { display: none; }
      .seasons-view small { display: block; color: var(--ink-soft); font-size: 12px; margin-top: 2px; }
      #ui .toast { z-index: 30; }
    `));
  }

  get active() { return this.outsideOriginal; }
  get inputLocked() { return this.busy; }
  /** True while one of this expansion's own prompts is open: its practice must not reach `ms.save.v1`. */
  asking = false;
  private async ask(spec: AskSpec) {
    this.asking = true;
    try { return await this.g.ask(spec); }
    finally { this.asking = false; }
  }
  get area() { return this.stage === "travel" || (this.stage === "return" && !this.town) ? "seasonsTravel" : "seasons"; }
  get canInteract() { return this.stage === "town" && !this.busy; }
  get rollingSnowball() { return this.active && rollingSnowball(); }
  get canWalk() { return (this.canInteract || this.rollingSnowball) && !this.viewingTown && !this.lodgeMealActive; }
  get month() { return this.save.month; }
  get calendarSettings(): CalendarSettings {
    return { ...this.save.teacher, allowedSeasons: [...this.save.teacher.allowedSeasons] };
  }

  debugConfigureCalendar(settings: CalendarSettings) {
    const teacher = sanitizeCalendarSettings(settings);
    this.save.teacher = isTeacherOverride(teacher) || !settings.allowedSeasons.length
      ? teacher : { ...teacher, override: true };
    this.persist();
  }

  private suggestedMonth(): Month {
    try {
      const month = Number(this.g.storage?.getItem(SEASONS_MONTH_KEY));
      if (isMonth(month)) return month;
    } catch { /* storage is optional */ }
    return currentMonth();
  }

  debugSetMonth(value: number) {
    if (this.busy || !isMonth(value)) return;
    try { this.g.storage?.setItem(SEASONS_MONTH_KEY, String(value)); } catch { /* this visit can continue */ }
    this.switchMonth(value);
  }

  debugReset() {
    if (this.busy) return;
    const rebuild = !!this.town;
    const teacher = this.save.teacher;
    this.save = seasonsDefaults(this.suggestedMonth());
    this.save.teacher = teacher;
    this.save.month = firstVisitMonth(this.save.month, teacher);
    this.save.weather = weatherForMonth(this.save, this.save.month, this.freeWeather);
    this.persist();
    this.firstHint = false;
    this.doorProximity = false;
    if (rebuild) {
      this.setBusy(true);
      void this.enterSecondTown(null, false, undefined, true).finally(() => this.setBusy(false));
    }
  }

  debugFreeWeather(on: boolean) { this.freeWeather = on; }
  /** Lighting preset for stories and the debug panel (2026-12-11): morning, day, goldenHour, night. */
  debugSetTimeOfDay(time: string) { if (isTimeOfDay(time)) this.town?.weather.setTimeOfDay(time); }

  /** Ground snow belongs to its season (2026-12-11): kept in the per-season save bucket. */
  private keepSeasonSnow(season: Season) {
    if (!this.town) return;
    const slot = this.save.seasonal[season] ?? {};
    this.save.seasonal[season] = { ...slot, data: { ...slot.data, snow: this.town.weather.seasonalSnowCoverage } };
  }
  get freeWeatherOn() { return this.freeWeather; }

  /** Debug screenshot camera; null returns control to the normal camera. */
  debugView(pos: [number, number, number] | null, look?: [number, number, number]) {
    if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
    this.debugCamera = pos && look ? { pos: new THREE.Vector3(...pos), look: new THREE.Vector3(...look) } : null;
  }

  private persist() {
    if (this.save.visited) rememberSeasonWeather(this.save);
    if (!writeSeasonsSave(this.save, this.g.storage ?? undefined)) {
      this.g.hud.say("Four Seasons Town couldn't save. You can keep playing!", "ほぞん できなかったよ。あそびは つづけられるよ！");
    }
  }

  private switchMonth(month: Month, onArrival?: () => void) {
    if (month !== this.save.month) this.swim?.disable();
    if (month !== this.save.month) this.persist();
    const nextSeason = seasonOfMonth(month);
    if (nextSeason !== seasonOfMonth(this.save.month) || !weatherAllowed(this.save.weather, nextSeason, this.freeWeather)) {
      this.save.weather = weatherForMonth(this.save, month, this.freeWeather);
    }
    this.applyMonth(month);
    this.town?.syncDrawings(this.save);
    this.town?.weather.setWeather(this.save.weather, this.save.weatherDrawings);
    onArrival?.();
    this.stories?.sync();
    this.persist();
  }

  private applyMonth(month: Month) {
    if (month !== this.save.month) this.tracks?.clear();
    const previous = seasonOfMonth(this.save.month);
    const season = seasonOfMonth(month);
    const changing = month !== this.save.month && previous !== season;
    if (changing) this.keepSeasonSnow(previous);
    this.save.month = month;
    this.town?.setSeason(season);
    this.syncTrail();
    const stored = Number(this.save.seasonal[season]?.data?.snow ?? 0);
    this.town?.weather.restoreSnowCoverage(Number.isFinite(stored) ? stored : 0, !changing);
    const weather = this.save.weather;
    const date = `${month} ${monthName(month)} · ${seasonName(season)}`;
    this.pill.textContent = `${date} · ${WEATHER_ICON[weather]}`;
    this.pill.setAttribute("aria-label", `Calendar: ${date} · ${WEATHER_NAME[weather]}`);
    this.weatherButton.disabled = this.busy || !this.availableWeather().length;
  }

  private setBusy(on: boolean) {
    this.busy = on;
    this.pill.disabled = on;
    this.viewButton.disabled = on;
    this.weatherButton.disabled = on || !this.availableWeather().length;
    this.g.setSeasonsBusy(on);
    if (on) {
      this.sparkle.hideAll();
      this.requests.hideAll();
      // Exploration objectives ("Talk to Haru!") never stay up over a drawing, a cinematic or a game; the frame
      // loop restores the current one when the activity ends (the cache is reset below).
      this.objectiveText = undefined;
      this.g.objective(null);
    }
    else {
      this.prompt = null;
      this.talkView = null;
      this.objectiveText = undefined;
      this.g.dialogue.hide();
      this.g.engine.setLensShift(0);
    }
  }

  /** Called from the original bus module only after its passenger/visit state is settled. */
  clearOriginalBusHint() {
    this.sparkle.hideAll();
    this.doorProximity = false;
  }

  /** The town replacement publishes its already-posed bus before disposing the old model. */
  replaceOriginalBus(old: DrawnBus | null, next: DrawnBus): void {
    const parked = this.originalBus?.bus === old ? this.originalBus : null;
    this.originalBus = {
      bus: next,
      x: parked?.x ?? next.root.position.x + next.fit.door.x - DOOR_FROM_CENTRE,
      z: parked?.z ?? next.root.position.z
    };
    this.clearOriginalBusHint();
  }

  updateOriginalBus(bus: DrawnBus, x: number, z: number, dt: number) {
    if (this.busy) return;
    this.originalBus = { bus, x, z };
    if (!this.g.seasonsBusReady) {
      this.sparkle.hideAll();
      return;
    }
    const door = bus.doorWorld();
    const parked = travelBusReady();
    const anchor = parked ? bus.root.position : MAGIC_BUS_SIGN;
    this.showStar(this.g.town.scene, anchor.x, anchor.z, parked ? bus.fit.height + 0.62 : 2.45, dt);
    const distance = this.g.player.position.distanceTo(door);
    if (!this.firstHint && distance < 6 && parked) {
      this.firstHint = true;
      this.g.hud.say(BUS_HINT.en, BUS_HINT.ja, 3500);
    }
    // The latch lets a blocked approach be retried by walking away and back.
    const nearDoor = Math.hypot(this.g.player.position.x - door.x, this.g.player.position.z - door.z) < 0.95;
    if (parked && nearDoor && !this.doorProximity) void this.rideFromOriginal();
    this.doorProximity = nearDoor;
  }

  private showStar(scene: THREE.Scene, x: number, z: number, y: number, dt: number) {
    if (this.sparkle.group.parent !== scene) scene.add(this.sparkle.group);
    this.sparkle.update(dt, [{ id: "bus", x, z, height: y - 0.35 }], { x, z });
    this.star?.scale.multiplyScalar(scene === this.g.town.scene ? 2.5 : 1.9);
  }

  private get star() {
    const star = this.sparkle.group.getObjectByName("sparkle-bus");
    return star?.visible ? star : null;
  }

  hitsOriginalBus(x: number, y: number): boolean {
    if (!this.originalBus || !travelBusReady() || !this.g.seasonsBusReady || this.busy) return false;
    const { bus } = this.originalBus;
    const targets = this.star && this.sparkle.group.parent === this.g.town.scene ? [this.star] : [];
    if (bus.root.visible) targets.push(bus.root);
    if (this.save.firstJourneyDone) {
      const stop = this.g.town.scene.getObjectByName("busStop");
      if (stop) targets.push(stop);
    }
    return !!this.g.engine.pick(x, y, targets);
  }

  clickOriginalBus(x: number, y: number): boolean {
    if (!this.hitsOriginalBus(x, y)) return false;
    void this.rideFromOriginal();
    return true;
  }

  private park(at: ParkedBus) {
    at.bus.root.visible = true;
    at.bus.pose(at.x, at.z, 1, 0);
  }

  /** Reloaded debug visits can use their saved bus before the original town has spawned it. */
  private savedTravelBus() {
    const { art, chassis } = this.g.save.postgame.bus;
    if (!art) return null;
    const shape = busSilhouette(art);
    if (!shape) return null;
    const result = chassis ? savedChassisBusFit(art, shape) : savedBusFit(art, shape);
    return new DrawnBus(art, shape, result.fit ?? legacyBusFit(art, shape), !result.ok, chassis);
  }

  /**
   * Emi and Ren's bus. With a `director` (2026-12-13 three-shot arrival) the story cuts the camera when the bus
   * stops (doors still shut) and again once both are off; the bus only closes up and leaves after that second cut,
   * so it pulls away in the background of the next shot. Without one, the residents walk on to `arrivals`.
   */
  async unloadSpringResidents(residents: Character[], arrivals: Seat[], director?: SpringBusDirector) {
    const town = this.town;
    if (!town) return;
    const cached = this.originalBus?.bus;
    const drawn = this.g.save.postgame.bus;
    const borrowed = cached?.art === drawn.art && cached?.chassis === (drawn.chassis ?? null) ? cached : undefined;
    let bus = borrowed ?? this.savedTravelBus();
    if (!bus || !canUnloadSpringBus(bus.fit)) {
      if (bus && bus !== borrowed) bus.dispose();
      const service = springServiceBus();
      if (!service) return;
      bus = new DrawnBus(service.art, service.shape, service.fit, false);
    }
    const at = { bus, ...ARRIVAL_BUS };
    const body = busFootprint(bus.fit, at.x, at.z);
    const approach = 36, departure = 32;
    const { player } = this.g;
    const { x: px, z: pz } = player.position;
    const hold = residents.map((person) => person.holdPosition);
    for (const resident of residents) {
      resident.stop();
      resident.drive.set(0, 0);
      resident.root.visible = false;
      resident.holdPosition = true;
    }
    try {
      // The child is moved only when the bus itself would hit them or they stand in its doorway (2026-12-15 §4:
      // a step aside for the shot's composition, and a 1.4 m "near the door" rule, moved the child every time).
      bus.pose(at.x, at.z, 0, 0);
      bus.root.updateMatrixWorld(true);
      const parkedDoor = bus.root.localToWorld(new THREE.Vector3(bus.fit.door.x, bus.fit.door.bottom, BUS_WIDTH / 2));
      if (sweptBusIntersectsCircle(body, approach, 0, px, pz, player.radius) ||
          sweptBusIntersectsCircle(body, -departure, 0, px, pz, player.radius) ||
          inBusDoorway(parkedDoor, bus.root.rotation.y, bus.fit.door.w, residents[0]?.radius ?? 0.26, player.position, player.radius)) {
        await player.go(px, pz < at.z ? body.minZ - 1.15 : body.maxZ + 1.7);
      }
      town.scene.add(bus.root);
      if (director) {
        // Shot 1 (wide): drive in from the right and stop; the doors open in the next, closer shot.
        bus.pose(at.x, at.z, 0, 0);
        bus.root.updateMatrixWorld(true);
        director.approaching?.(bus.root.localToWorld(new THREE.Vector3(bus.fit.door.x, bus.fit.door.bottom, BUS_WIDTH / 2)),
          bus.root.rotation.y);
        let last = at.x + approach;
        bus.pose(last, at.z, 0, 0);
        bus.root.visible = true;
        await animate(4, (t) => {
          const x = at.x + approach * (1 - ease.out(t));
          bus.pose(x, at.z, 0, last - x);
          last = x;
        });
        const stopped = bus.root.localToWorld(new THREE.Vector3(bus.fit.door.x, bus.fit.door.bottom, BUS_WIDTH / 2));
        director.stopped(stopped, bus.root.rotation.y);
        await wait(0.45); // timed-mechanic: a beat on the shut doors after the cut
        await animate(0.68, (t) => bus.pose(at.x, at.z, ease.inOut(t), 0));
      } else await this.recall(at, approach, 4);
      const door = bus.root.localToWorld(new THREE.Vector3(bus.fit.door.x, bus.fit.door.bottom, BUS_WIDTH / 2));
      const heading = bus.root.rotation.y;
      for (const [index, resident] of residents.entries()) {
        // Their landing and waiting places step round wherever the child is standing (§4).
        const path = springBusExitPath(door, heading, bus.fit.door.w, resident.radius, index, player.position, player.radius);
        resident.place(path.inside.x, path.inside.z, heading);
        resident.position.y = door.y;
        resident.speed = 1.45;
        resident.tuckArms = true;
        // As with Mr. Sato's wait at the door, prevent pedestrian steering only for the straight crossing.
        const drive = resident.driveCollide;
        resident.driveCollide = () => false;
        const stopHeight = this.g.engine.onUpdate(() => {
          resident.position.y = path.heightAt(resident.position.x, resident.position.z);
        });
        resident.root.visible = true;
        try { await resident.walkTo(path.clear.x, path.clear.z); }
        finally {
          stopHeight();
          resident.tuckArms = false;
          resident.driveCollide = drive;
        }
        // Wait on the pavement so the onward route only crosses the road once the bus has left.
        const obstacle = resident.obstacleCollide;
        resident.obstacleCollide = (x, z, r) => rectIntersectsCircle(body, x, z, r) || (obstacle?.(x, z, r) ?? false);
        try { await resident.walkTo(path.waiting.x, path.waiting.z); }
        finally { resident.obstacleCollide = obstacle; }
        resident.faceTo(resident.position.x + Math.sin(heading) * 3, resident.position.z + Math.cos(heading) * 3);
      }
      // The residents now belong to the story (it may place them at its cut); the bus leaves after the cut.
      if (director) {
        for (const [index, resident] of residents.entries()) {
          resident.holdPosition = hold[index];
          resident.position.y = 0;
        }
        await director.unloaded();
      }
      await animate(0.68, (t) => bus.pose(at.x, at.z, 1 - ease.inOut(t), 0));
      // It drives off towards -x: the road is clear for them once its rear is past the westmost waiting resident.
      const crossX = Math.min(...residents.map((person) => person.position.x - person.radius)) - 0.6;
      let cleared = !director?.cleared;
      const clear = () => { if (!cleared) { cleared = true; director?.cleared?.(); } };
      let last = at.x;
      try {
        await animate(3.5, (t) => {
          const x = at.x - departure * t * t;
          bus.pose(x, at.z, 0, last - x);
          last = x;
          if (body.maxX + (x - at.x) < crossX) clear();
        });
      } finally { clear(); }
    } finally {
      bus.root.visible = false;
      bus.root.removeFromParent();
      if (bus !== borrowed) bus.dispose();
      if (!director) {
        for (const [index, resident] of residents.entries()) {
          resident.holdPosition = hold[index];
          resident.position.y = 0;
        }
      }
    }
    if (director) return;
    await Promise.all(residents.map(async (resident, index) => {
      const spot = arrivals[index];
      if (spot) await walkTo(resident, spot);
    }));
  }

  private async recall(at: ParkedBus, distance = 11, duration = 1.7) {
    const { bus } = at;
    if (at === this.originalBus && travelBusReady()) return;
    let last = at.x + distance;
    bus.pose(last, at.z, 0, 0);
    bus.root.visible = true;
    await animate(duration, (t) => {
      const x = at.x + distance * (1 - ease.out(t));
      bus.pose(x, at.z, 0, last - x);
      last = x;
    });
    await animate(0.68, (t) => bus.pose(at.x, at.z, ease.inOut(t), 0));
  }

  private async board(at: ParkedBus): Promise<boolean> {
    const { g } = this;
    const { bus } = at;
    if (at !== this.originalBus) this.park(at);
    const door = bus.doorWorld();
    const player = g.player;
    const kerb = door.z + 0.57;
    if (!await player.go(door.x, kerb) || Math.hypot(player.position.x - door.x, player.position.z - kerb) > 0.28) {
      g.hud.say("Come around to the bus door!", "バスの ドアの ほうへ きてね！");
      return false;
    }
    // The fitted doorway is a straight step across the kerb and onto the floor sill.
    const collide = player.collide;
    const driveCollide = player.driveCollide;
    const original = at === this.originalBus;
    if (original && !takeTravelBus()) return false;
    const restoreDoor = at === this.originalBus ? passThroughDoor(player) : () => {};
    if (at !== this.originalBus) player.collide = null;
    player.driveCollide = () => false;
    player.place(door.x, player.position.z, Math.PI);
    player.tuckArms = true;
    const updateHeight = g.engine.onUpdate(() => {
      player.position.y = door.y * THREE.MathUtils.clamp((kerb - player.position.z) / 0.48, 0, 1);
    });
    try {
      await player.walkTo(door.x, door.z - 0.43);
    } finally {
      restoreDoor();
      updateHeight();
      player.tuckArms = false;
      player.collide = collide;
      player.driveCollide = driveCollide;
      if (original && player.position.z > door.z - 0.25) cancelTravelBoarding();
    }
    if (player.position.z > door.z - 0.25) return false;
    player.root.visible = false;
    await animate(0.8, (t) => bus.pose(at.x, at.z, 1 - ease.inOut(t), 0));
    audio.whoosh(0.6);
    let last = at.x;
    await animate(1.2, (t) => {
      const x = at.x - 5.4 * t * t;
      bus.pose(x, at.z, 0, last - x);
      last = x;
    });
    return true;
  }

  private async rideFromOriginal() {
    const at = this.originalBus;
    if (!at || !travelBusReady() || !this.g.seasonsBusReady || this.busy) return;
    const { g } = this;
    this.setBusy(true);
    this.stage = "boarding";
    const x = at.x + DOOR_FROM_CENTRE;
    g.townView = townView({ x, z: at.z + 1 }, { up: 3.1, back: 6.2, dx: 1.4, lookUp: 0.95 });
    try {
      if (!this.save.firstJourneyDone) {
        await g.say("sato", DESTINATION.en, DESTINATION.ja);
        this.prompt = "destination";
        await this.ask({ kind: "command", options: ["wantFourSeasonsTown"], question: { who: "sato", ...DESTINATION }, briefRetry: true });
        this.prompt = null;
      } else await this.recall(at);
      if (!await this.board(at)) return;
      const journey = await this.travel(at.bus, false);
      await this.enterSecondTown(at.bus, true, journey);
    } finally {
      g.townView = null;
      g.player.root.visible = true;
      if (!this.active) {
        this.stage = "original";
      }
      this.setBusy(false);
    }
  }

  private async travel(bus: DrawnBus, returning: boolean) {
    const { g } = this;
    const journey = new SeasonsTravel(bus);
    await g.fadeTo(() => {
      if (!returning) g.suspendTownForSeasons();
      this.outsideOriginal = true;
      this.stage = returning ? "return" : "travel";
      this.travelProgress = 0;
      this.disposeTown();
      g.engine.setScene(journey.scene);
      g.engine.setLensShift(0);
      g.focus(journey.update(0), true);
    });
    await animate(TRAVEL_SECONDS, (t) => {
      this.travelProgress = t;
      g.focus(journey.update(t), true);
    });
    return journey;
  }

  async debugGo(): Promise<boolean> {
    if (this.g.area !== "town" || this.g.scripting || this.busy) return false;
    this.setBusy(true);
    try { await this.enterSecondTown(null, false); }
    finally { this.setBusy(false); }
    return true;
  }

  private async enterSecondTown(bus: DrawnBus | null, byBus: boolean, journey?: SeasonsTravel, reset = false) {
    const { g } = this;
    const poseArrival = (x: number, door: number) => {
      bus?.pose(x, ARRIVAL_BUS.z, door, this.arrivalMotion.busX === null ? 0 : this.arrivalMotion.busX - x);
      this.arrivalMotion.busX = x;
      this.arrivalMotion.door = door;
    };
    Object.assign(this.arrivalMotion, { phase: "fade", busX: null, door: 0 });
    if (!this.save.visited) {
      const startingMonth = firstVisitMonth(this.save.month, this.save.teacher);
      if (startingMonth !== this.save.month) this.switchMonth(startingMonth);
    }
    await g.fadeTo(async () => {
      if (reset) this.disposeTown(false);
      journey?.dispose();
      if (!this.active) g.suspendTownForSeasons();
      this.outsideOriginal = true;
      this.stage = "arrival";
      this.defaultDrawCalls = null;
      const town = this.town = new SeasonsTown(g);
      this.tracks = new SnowTracks(town.scene);
      town.scene.add(g.player.root);
      g.player.root.visible = !bus;
      g.player.place(ARRIVAL.x, ARRIVAL.z, ARRIVAL.heading);
      g.player.collide = (x, z, r) => town.nav.collides(x, z, r);
      g.player.router = (ax, az, x, z) => town.nav.route(ax, az, x, z);
      this.swim = new PlayerSwim(g.player, town.summer, () => town.nav);
      g.player.speed = 3.3;
      g.engine.setScene(town.scene);
      // Every arrival opens on the bus-stop panorama in normal control (also covers a town that was never disposed).
      this.setTownView(false);
      this.atBusStop = true;
      g.focus(PANORAMA_VIEW, true);
      g.hud.setVisible(true);
      g.hud.townBtn.title = "Return by bus";
      g.hud.townBtn.setAttribute("aria-label", "Return by bus");
      g.hud.showMap(false);
      g.hud.showPen(false);
      g.hud.setPlace("Four Seasons Town", "しきの まち", 0, 0);
      this.pill.hidden = false;
      this.weatherButton.hidden = false;
      this.viewButton.hidden = false;
      this.unregisterCal = registerGuestSpeaker("cal", { name: "Calendar", look: CAST.taro.look, voice: NARRATOR_VOICE, portrait: "📅" });
      this.applyMonth(this.save.month);
      town.syncDrawings(this.save);
      await restoreSpringWorld(town.spring, this.save);
      town.weather.setWeather(this.save.weather, this.save.weatherDrawings, { immediate: true });
      this.stories = new StoryEngine(STORIES, {
        g, town, save: () => this.save, season: () => seasonOfMonth(this.save.month), weather: () => this.save.weather,
        say: (who, en, ja) => g.say(who, en, ja), ask: (spec) => this.ask(spec), persist: () => this.persist(),
        requestWeather: (kind, request) => this.requestWeather(kind, request),
        cinematic: (views, hold, action) => this.cinematic(views, hold, action),
        scene: (action) => this.scene(action),
        setWeather: (kind) => this.setScriptedWeather(kind)
      });
      if (bus) {
        town.scene.add(bus.root);
        const body = busFootprint(bus.fit, ARRIVAL_BUS.x, ARRIVAL_BUS.z);
        const right = arrivalRoadRightEdge(Math.max(1366 / 768, g.engine.camera.aspect), g.engine.camera.fov);
        poseArrival(right + (ARRIVAL_BUS.x - body.minX) + 1.5, 0);
        bus.root.visible = true;
      }
      this.save.visited = true;
      if (byBus) this.save.firstJourneyDone = true;
      this.persist();
      this.updateObjective();
    });
    if (bus) {
      this.arrivalMotion.phase = "approach";
      const start = this.arrivalMotion.busX!;
      await animate(3.8, (t) => poseArrival(ARRIVAL_BUS.x + (start - ARRIVAL_BUS.x) * (1 - ease.out(t)), 0));
      this.arrivalMotion.phase = "opening";
      await animate(0.68, (t) => poseArrival(ARRIVAL_BUS.x, ease.inOut(t)));
      this.arrivalMotion.phase = "exiting";
      const { player } = g;
      const door = bus.root.localToWorld(new THREE.Vector3(bus.fit.door.x, bus.fit.door.bottom, BUS_WIDTH / 2));
      const heading = bus.root.rotation.y;
      const path = springBusExitPath(door, heading, bus.fit.door.w, player.radius, 0);
      const speed = player.speed, drive = player.driveCollide;
      player.stop();
      player.drive.set(0, 0);
      player.place(path.inside.x, path.inside.z, heading);
      player.position.y = door.y;
      player.speed = 1.5;
      player.tuckArms = true;
      player.driveCollide = () => false;
      const stopHeight = g.engine.onUpdate(() => {
        player.position.y = path.heightAt(player.position.x, player.position.z);
      });
      player.root.visible = true;
      try {
        // Bounded: the step walk is ~1–2 s. If it never arrives (blocked or lost), stop and stand the child at the
        // clear spot outside the door rather than holding the arrival's input lock for ever.
        const walked = await Promise.race([player.walkTo(path.clear.x, path.clear.z).then(() => true), wait(EXIT_WALK_LIMIT).then(() => false)]);
        if (!walked || Math.hypot(player.position.x - path.clear.x, player.position.z - path.clear.z) > 0.5) {
          player.stop();
          const safe = this.town && !this.town.nav.collides(path.clear.x, path.clear.z, player.radius)
            ? path.clear : { x: ARRIVAL.x, z: ARRIVAL.z };
          player.place(safe.x, safe.z, heading);
          console.warn("seasons: bus exit walk recovered", { walked, to: safe });
        }
      }
      finally {
        stopHeight();
        player.position.y = 0;
        player.speed = speed;
        player.tuckArms = false;
        player.driveCollide = drive;
      }
      // Off the step, the child turns (at their normal turn rate) to face up the screen toward the town; the walk
      // out left them facing along the exit path. Nothing later in the arrival sets the heading again.
      player.faceHeading(ARRIVAL.heading);
      this.arrivalMotion.phase = "closing";
      await animate(0.68, (t) => poseArrival(ARRIVAL_BUS.x, 1 - ease.inOut(t)));
      this.arrivalMotion.phase = "departure";
      await animate(1.4, (t) => {
        const x = ARRIVAL_BUS.x - 9 * t * t;
        poseArrival(x, 0);
      });
      bus.root.visible = false;
      bus.root.removeFromParent();
    } else await wait(1.5); // No-bus debug visit keeps the opening panorama pause.
    this.arrivalMotion.phase = "complete";
    this.stage = "town";
    if (seasonOfMonth(this.save.month) === "spring") {
      const stage = springStage(this.save.stories.spring);
      if (stage === "arrival" || stage === "arrivals") {
        this.talkView = null;
        this.activity = "spring";
        try {
          if (stage === "arrivals") await this.stories?.run(FARMER, "spring");
          else await this.stories?.run(FARMER);
        }
        finally { this.activity = null; }
      }
      await this.continueSpring();
    }
    await this.continueSummer();
  }

  async returnToOriginal() {
    if (!this.g.canInteractInSeasons) return;
    if (this.valley) { await this.runActivity("valley-exit", () => this.leaveValley()); return; }
    if (this.lodge) { await this.runActivity("lodge-exit", () => this.leaveLodge()); return; }
    const { g } = this;
    this.setBusy(true);
    const at = this.originalBus;
    let journey: SeasonsTravel | undefined;
    try {
      if (at && this.town) {
        const bus = at.bus;
        this.town.scene.add(bus.root);
        this.stage = "boarding";
        this.talkView = townView({ x: BUS_STOP.x + 1.6, z: BUS_STOP.z + 0.4 }, { back: 8.2, up: 4.6, dx: 1.4 });
        const arriving = { bus, ...ARRIVAL_BUS };
        await this.recall(arriving);
        if (!await this.board(arriving)) {
          bus.root.visible = false;
          bus.root.removeFromParent();
          this.stage = "town";
          return;
        }
        journey = await this.travel(bus, true);
        this.talkView = null;
      }
      await g.fadeTo(() => {
        journey?.dispose();
        this.disposeTown();
        this.outsideOriginal = false;
        this.stage = "original";
        g.enterTown(null);
        if (at) g.player.place(at.x + DOOR_FROM_CENTRE, at.z + 1.75, 0);
        g.player.root.visible = true;
        g.hud.townBtn.title = "Town";
        g.hud.townBtn.setAttribute("aria-label", "Town");
        g.hud.setVisible(true);
        // Walking right back to the door must be deliberate after a debug visit.
        this.doorProximity = true;
      });
    } finally {
      this.setBusy(false);
    }
  }

  private disposeTown(saveWeather = true) {
    if (!this.town) return;
    const { g } = this;
    this.disposeValley();
    this.disposeLodge();
    this.swim?.disable();
    this.swim = null;
    if (saveWeather) {
      this.keepSeasonSnow(seasonOfMonth(this.save.month));
      this.persist();
    }
    this.tracks?.dispose();
    this.tracks = null;
    this.setTownView(false);
    g.hud.setVisible(false);
    this.pill.hidden = true;
    this.weatherButton.hidden = true;
    this.viewButton.hidden = true;
    this.objectiveText = undefined;
    this.requests.group.removeFromParent();
    this.requests.hideAll();
    this.stories?.dispose();
    this.stories = null;
    this.unregisterCal?.();
    this.unregisterCal = null;
    g.objective(null);
    g.player.root.removeFromParent();
    this.sparkle.group.removeFromParent();
    this.town.dispose();
    this.town = null;
  }

  private async calQuestion(prompt: "month" | "season", en: string, ja: string, spec: Pick<AskSpec, "options" | "kind" | "speechOnlyOptions">) {
    await this.g.say("guest:cal", en, ja);
    this.prompt = prompt;
    try { return await this.ask({ ...spec, briefRetry: true, question: { who: "guest:cal", en, ja } }); }
    finally { this.prompt = null; }
  }

  private async calendarTravel() {
    const { g } = this;
    let month: Month;
    {
      const seasons = allowedTravelSeasons(this.save);
      const allowed = monthsInSeasons(seasons);
      const answer = await this.calQuestion("month", "What month do you want to go to?", "なんがつに いきたい？", {
        kind: "choice",
        options: allowed.map(travelMonthPhrase),
        speechOnlyOptions: MONTHS.filter((value) => !allowed.includes(value)).map(travelMonthPhrase)
      });
      const target = MONTHS.find((value) => travelMonthPhrase(value) === answer);
      if (!target) return;
      if (!seasons.includes(seasonOfMonth(target))) {
        if (isTeacherOverride(this.save.teacher)) {
          await g.say("guest:cal", "That season is closed today.", "きょうは その きせつには いけないよ。");
        } else {
          const unfinished = seasons[seasons.length - 1];
          await g.say("guest:cal", `Let's finish ${unfinished} first!`, `さきに ${seasonJapanese(unfinished)}の おはなしを おわらせよう！`);
        }
        return;
      }
      month = target;
    }
    const season = seasonOfMonth(month);
    const said = await this.calQuestion("season", "What season is it?", "いまは どの きせつ？", { kind: "choice", options: SEASON_PHRASES });
    if (said !== seasonPhrase(season)) {
      await g.say("guest:cal", `${seasonName(season)} is ${seasonMonthNames(season)}. Try again!`, `${month}がつは ${seasonJapanese(season)}だよ。もういちど！`);
      await this.calQuestion("season", "What season is it?", "いまは どの きせつ？", { kind: "command", options: [seasonPhrase(season)] });
    }
    await g.say("guest:cal", `That's right! Let's go to ${monthName(month)}!`, `せいかい！ ${month}がつへ いこう！`);
    await this.changeMonth(month, true);
    this.updateObjective();
  }

  private updateObjective() {
    const p = this.g.player.position;
    const requests = this.visibleRequests();
    let nearest = requests[0];
    let distance = Infinity;
    for (const request of requests) {
      const d = request.character.position.distanceToSquared(p);
      if (d < distance) { nearest = request; distance = d; }
    }
    const hint = nearest ? null : this.stories?.hint() ?? null;
    const en = nearest ? nearest.request?.en ?? `Talk to ${nearest.name}!` : hint?.en ?? null;
    if (en === this.objectiveText) return;
    this.objectiveText = en;
    this.g.objective(en, nearest ? nearest.request?.ja ?? `${nearest.name}と はなそう！` : hint?.ja ?? "");
  }

  private follow(): View {
    const p = this.g.player.position;
    const x = THREE.MathUtils.clamp(p.x, BOUNDS.minX, BOUNDS.maxX);
    const z = THREE.MathUtils.clamp(p.z - FOLLOW.lookAhead, BOUNDS.minZ, BOUNDS.maxZ);
    this.followView.pos.set(x, FOLLOW.up, z + FOLLOW.back);
    this.followView.look.set(x, FOLLOW.lookUp, z);
    return this.followView;
  }

  /** Bus-stop panorama (2026-12-12): automatic south of the road, with hysteresis so the edge never flickers. */
  private atBusStop = true;
  private restingView(): View {
    if (this.valley) return this.valleyHold ?? this.valley.follow(this.g.player.position, this.followView);
    if (this.lodge) return this.valleyHold ?? this.lodge.follow(this.g.player.position, this.followView);
    if (this.viewingTown) {
      const season = seasonOfMonth(this.save.month);
      return season === "summer" ? TOWN_VIEW_SUMMER : season === "winter" ? TOWN_VIEW_WINTER : TOWN_VIEW;
    }
    const z = this.g.player.position.z;
    if (this.atBusStop ? z < PANORAMA_ZONE.leave : z > PANORAMA_ZONE.enter) this.atBusStop = !this.atBusStop;
    return this.atBusStop ? PANORAMA_VIEW : this.follow();
  }

  private toggleTownView() {
    if (!this.g.canInteractInSeasons) return;
    this.setTownView(!this.viewingTown);
    this.g.player.stop();
    this.g.player.drive.set(0, 0);
  }

  /**
   * Town View belongs to one visit (2026-12-15 re-entry freeze): it survives conversations and month changes inside
   * the visit, but leaving town turns it off, so every arrival starts with the child under normal control.
   */
  private setTownView(on: boolean) {
    this.viewingTown = on;
    this.viewButton.setAttribute("aria-pressed", String(on));
    this.viewLabel.replaceChildren(on ? "Return to Player" : "Town View", h("small", { lang: "ja" }, on ? "もどる" : "まちを みる"));
  }

  /** All story wide shots share one input lock and return to the chosen view. */
  async cinematic(views: View[], hold = 1.5, action?: () => Promise<void>) {
    if (!this.town || this.panorama || !views.length) return;
    const wasBusy = this.busy;
    this.setBusy(true);
    this.g.player.stop();
    this.talkView = null;
    this.g.dialogue.hide();
    this.g.engine.setLensShift(0);
    this.panorama = true;
    try {
      for (const view of views) {
        this.g.focus(view);
        await wait(1.3); // timed-mechanic: allow the shared camera smoothing to reach the view
        if (action && view === views[0]) await action();
        await wait(Math.max(0, hold));
      }
      this.g.focus(this.restingView());
      await wait(1.3); // timed-mechanic: smooth return before releasing player input
    } finally {
      this.panorama = false;
      if (!wasBusy) this.setBusy(false);
    }
  }

  /** A story-driven camera inside the shared input lock (finale, time-lapse; 2026-12-13). */
  async scene(action: (camera: SceneCamera) => Promise<void>) {
    if (!this.town || this.panorama) return;
    const wasBusy = this.busy;
    this.setBusy(true);
    this.g.player.stop();
    this.talkView = null;
    this.g.engine.setLensShift(0);
    this.panorama = true;
    const body = document.body.classList;
    try {
      await action({
        set: (view, snap) => {
          this.sceneView = view;
          this.g.focus(view, snap);
        },
        clean: (on) => {
          if (on) {
            this.g.dialogue.hide();
            this.g.engine.setLensShift(0);
          }
          body.toggle("ms-scenic", on);
        }
      });
      body.remove("ms-scenic");
      this.g.focus(this.restingView());
      await wait(1.3); // timed-mechanic: smooth return before releasing player input
    } finally {
      this.sceneView = null;
      body.remove("ms-scenic");
      this.panorama = false;
      if (!wasBusy) this.setBusy(false);
    }
  }

  update(dt: number) {
    if (!this.town) return;
    if (this.valley) { this.updateValley(dt, this.valley); return; }
    if (this.lodge) { this.updateLodge(dt, this.lodge); return; }
    if (this.cutawayActive) return;
    const { g, town } = this;
    const progress = this.save.stories.summer;
    const art = this.save.creations["summer-ring"];
    const allowed = seasonOfMonth(this.save.month) === "summer" && town.summer.lakeBuilt && !!art &&
      (atLeastSummer(summerStage(progress), "festival") || progress?.data?.ringMade === true);
    this.swim?.update(dt, allowed, art);
    if (this.swim?.enabled && progress && !progress.data?.swimHint) {
      (progress.data ??= {}).swimHint = true;
      this.persist();
      g.hud.say("Walk into the lake to swim!", "みずうみに はいって およごう！");
    }
    g.player.update(dt);
    town.update(dt, g.player.position);
    this.stories?.update(dt, this.busy);
    this.tracks?.update(dt, seasonOfMonth(this.save.month) === "winter" ? snowUniform.value : 0, town.weather.snowfall, g.player.position,
      [g.player, ...(this.stories?.activeCharacters() ?? [])], this.originalBus?.bus ?? null);
    town.updateShadows([g.player, ...(this.stories?.activeCharacters() ?? [])], this.originalBus?.bus ?? null);
    if (!this.panorama && !g.draw.isOpen) g.focus(this.debugCamera ?? town.cameraHold ?? this.talkView ?? this.restingView());
    if (!this.busy) {
      if (this.requests.group.parent !== town.scene) town.scene.add(this.requests.group);
      const requests = this.visibleRequests().map((request) => ({
        id: request.residentId, x: request.character.position.x, z: request.character.position.z, height: 2.35
      }));
      this.requests.update(dt, requests, g.player.position);
      this.updateObjective();
      this.checkTrail();
      const view = this.follow();
      if (g.engine.camPos.distanceToSquared(view.pos) < 0.01) this.defaultDrawCalls = g.engine.stats().calls;
    } else this.requests.hideAll();
  }

  private requestAt(x: number, y: number) {
    return this.requests.pick(x, y, (p) => this.g.engine.toScreen(p), this.g.engine.camera.up);
  }

  private interactiveLots() {
    if (!this.town) return [];
    const spring = seasonOfMonth(this.save.month) === "spring";
    const stage = springStage(this.save.stories.spring);
    const request = this.stories?.markerRequests().find((entry) => entry.storyId === "spring");
    return this.town.lots.slots.filter((lot) => !!lot.home ||
      (spring && (stage === "complete" || (stage === "houses" && request?.residentId === lot.storyId))));
  }

  hits(x: number, y: number): boolean {
    if (!this.active) return this.hitsOriginalBus(x, y);
    if (!this.g.canInteractInSeasons || !this.town) return false;
    if (this.valley) return !!this.requestAt(x, y) || !!this.g.engine.pick(x, y, [...this.valleyRoots(), ...this.valley.leafSprites.filter((s) => s.visible)]);
    if (this.lodge) return !!this.requestAt(x, y) || !!this.g.engine.pick(x, y, this.valleyRoots());
    return !!this.requestAt(x, y) || !!this.g.engine.pick(x, y,
      [this.town.busStop, ...this.interactiveLots().map((lot) => lot.target), ...(this.stories?.roots() ?? []),
        ...(resortBuilt(this.save.stories.winter) ? this.stories?.sceneryTargets() ?? [] : [])]);
  }

  click(x: number, y: number) {
    const { g, town } = this;
    if (town && this.rollingSnowball && g.canWalk) {
      const ground = g.engine.pick(x, y, [town.ground]);
      if (ground) void g.player.go(ground.point.x, ground.point.z);
      return;
    }
    if (!town || !g.canInteractInSeasons) return;
    if (this.valley) { this.clickValley(x, y, this.valley); return; }
    if (this.lodge) { this.clickLodge(x, y, this.lodge); return; }
    if (g.engine.pick(x, y, [town.busStop])) { void this.returnToOriginal(); return; }
    const star = this.requestAt(x, y);
    const picked = star ? null : g.engine.pick(x, y, [...this.interactiveLots().map((lot) => lot.target), ...(this.stories?.roots() ?? [])]);
    const lot = picked ? town.lots.hit(picked.object) : null;
    const id = star ?? lot?.storyId ?? (picked ? this.stories?.hit(picked.object) : null);
    if (id && this.stories) {
      const request = this.stories.markerRequests().find((request) => request.residentId === id);
      const springHouse = request?.storyId === "spring" && springStage(this.save.stories.spring) === "houses";
      // "Change my house" belongs to a resident at their own home (2026-12-15, DESIGN_DECISIONS "Plan review: Pet
      // Shop visibility and spring refinements" §7): a tap on a resident elsewhere (river, picnic, farm) is a chat.
      const homeLot = !lot && !request ? town.lots.slots.find((slot) => slot.storyId === id && !!slot.home) : undefined;
      const away = !!homeLot && !residentAtHome(homeLot, this.stories.resident(id));
      const springChat = away && seasonOfMonth(this.save.month) === "spring" && springChatStage(this.save.stories.spring);
      const greetOnly = away && !springChat;
      const storyId = lot ? lot.storyId : springHouse ? undefined : request?.storyId ??
        (springChat || (id === EMI && seasonOfMonth(this.save.month) === "spring" && springStage(this.save.stories.spring) === "complete")
          ? "spring" : undefined);
      this.requests.pulse(id);
      void this.runActivity(id, async () => {
        const resident = this.stories!.resident(id);
        if (!lot) resident.stop();
        const p = lot?.approach ?? resident.position;
        const from = g.player.position;
        if (Math.hypot(from.x - p.x, from.z - p.z) > 2) {
          const target = { x: p.x + 1.1, z: p.z + 0.8 };
          const approach = request?.storyId === "spring" || request?.storyId === "summer" || request?.storyId === "autumn" || request?.storyId === "winter" ? reachableSpot(town.nav, target, from, g.player.radius,
            undefined, (spot) => Math.hypot(p.x - spot.x, p.z - spot.z) >= 0.85
              && Math.hypot(p.x - spot.x, p.z - spot.z) <= 2) : target;
          if (!approach || !await g.player.go(approach.x, approach.z)) {
            // A tapped request always leads to the talk (2026-12-13, DESIGN_DECISIONS §14). The approach is
            // locked (busy), so a failure here is genuine: the player started in a blocked cell, or the resident
            // had moved to a spot the search could not reach from the player. Recover to a spot reachable from
            // the resident's side, then snap beside them as a last resort.
            const near = reachableSpot(town.nav, target, p, g.player.radius, undefined,
              (spot) => Math.hypot(p.x - spot.x, p.z - spot.z) >= 0.85 && Math.hypot(p.x - spot.x, p.z - spot.z) <= 2) ?? target;
            const walked = Math.hypot(g.player.position.x - near.x, g.player.position.z - near.z) <= 0.5
              || (routeReaches(town.nav, g.player.position, near, g.player.radius) && await g.player.go(near.x, near.z));
            if (!walked || Math.hypot(g.player.position.x - p.x, g.player.position.z - p.z) > 2.4) {
              g.player.stop();
              g.player.place(near.x, near.z);
            }
          }
        }
        g.player.faceTo(p.x, p.z);
        resident.faceTo(g.player.position.x, g.player.position.z);
        this.talkView = lot ? townView(lot, { up: 4.5, back: 8.7, lookUp: 1.65 }) : conversationView(p.x + 0.4, p.z);
        if (greetOnly) {
          resident.emote("wave", 1.2);
          await g.say(`guest:${id}`, "Hello!", "こんにちは！");
        } else await this.stories!.run(id, storyId);
      });
      return;
    }
    if (!this.canWalk) return;
    const scenery = this.stories ? g.engine.pick(x, y, this.stories.sceneryTargets()) : null;
    if (scenery && this.stories) {
      const stories = this.stories;
      void this.runActivity("scenery", async () => {
        await stories.clickScenery(scenery.object);
        if (this.lodge) await this.greetLodge();
      });
      return;
    }
    const ground = g.engine.pick(x, y, [town.ground]);
    if (this.swim?.enabled) {
      const ray = g.engine.raycaster.ray;
      const distance = (-0.05 - ray.origin.y) / ray.direction.y;
      const wx = ray.origin.x + ray.direction.x * distance, wz = ray.origin.z + ray.direction.z * distance;
      if (distance > 0 && town.summer.lakeDepth(wx, wz) > 0 && (!ground || distance < ground.distance)) {
        void g.player.go(wx, wz);
        return;
      }
    }
    if (ground) void g.player.go(ground.point.x, ground.point.z);
  }

  private async changeMonth(month: Month, showPanorama: boolean, onArrival?: () => void) {
    const before = seasonOfMonth(this.save.month);
    const after = seasonOfMonth(month);
    this.switchMonth(month, onArrival);
    if (!showPanorama || !this.town) return;
    this.g.dialogue.hide();
    this.talkView = null;
    await this.cinematic([
      { pos: new THREE.Vector3(-14, 15, 31), look: new THREE.Vector3(-6, 3, -14) },
      { pos: new THREE.Vector3(0, 21, 40), look: new THREE.Vector3(0, 4, -24) },
      { pos: new THREE.Vector3(14, 15, 31), look: new THREE.Vector3(7, 3, -14) }
    ], 1.5);
    if (before !== after) this.g.hud.say(`Welcome to ${seasonName(after)}!`, `${seasonJapanese(after)}に なったよ！`, 2600);
  }

  async arriveInAugust(onArrival: () => void) {
    await this.changeMonth(8, false, onArrival);
  }

  private async continueSpring() {
    if (seasonOfMonth(this.save.month) !== "spring" || !automaticSpringStage(springStage(this.save.stories.spring))) return;
    this.activity = "spring";
    this.g.objective(null);
    try { await this.stories?.run(FARMER, "spring"); }
    finally { this.activity = null; }
  }

  private async continueSummer() {
    if (!summerAvailable(seasonOfMonth(this.save.month), this.save) || summerStage(this.save.stories.summer) !== "evening") return;
    this.activity = REN;
    this.g.objective(null);
    try { await this.stories?.run(REN, "summer"); }
    finally { this.activity = null; }
  }

  private async runActivity(id: string, run: () => Promise<void>) {
    if (this.busy || !this.town) return;
    this.setBusy(true);
    this.g.player.stop();
    this.activity = id;
    try {
      await run();
      await this.continueSpring();
      await this.continueSummer();
    }
    finally {
      this.activity = null;
      this.setBusy(false);
      this.updateObjective();
    }
  }

  private problemAt(drawing: Drawing, en: string, ja: string): DrawingProblem {
    const b = drawingBounds(drawing);
    return { en, ja, at: [b.minX + b.w / 2, b.minY + b.h / 2] };
  }

  /** A resident's request creates art once; later requests can reuse it. */
  async requestWeather(kind: Weather, request: WeatherRequest): Promise<boolean> {
    const town = this.town;
    if (!town) return false;
    const season = seasonOfMonth(this.save.month);
    if (!weatherAllowed(kind, season, this.freeWeather)) {
      await this.g.say(request.who ?? "narrator", "It's too warm for snow! Try it in winter.", "ゆきは ふゆに ふるよ。ふゆに やってみよう！");
      return false;
    }
    if (request.answer) await this.speakWeather(kind, request);
    let redraw = !this.save.weatherDrawings[kind];
    if (!redraw) {
      const choice = await shopMenu(this.g.ui, [request.en, request.ja ?? ""], [
        { value: "reuse", test: "seasons-weather-reuse", label: ["Use my drawing", "じぶんの えを つかう"] },
        { value: "redraw", test: "seasons-weather-redraw", label: ["Draw it again", "もういちど かく"] }
      ], { cancel: ["Not now", "またね"] });
      if (!choice) return false;
      redraw = choice === "redraw";
    }
    if (redraw) {
      const [en, ja] = WEATHER_DRAW[kind];
      const { x, z } = this.g.player.position;
      const spot = townDrawSpot(`seasons-weather-${kind}`, { x, z }, this.sceneView ?? this.talkView ?? this.follow());
      const out = kind === "rain" || kind === "wind"
        ? await this.g.drawFree(spot, {
          title: `Weather · <span class="word">${en}</span>`, ja, say: en,
          validate: (drawing) => (kind === "rain" ? acceptRainDrawing : acceptWindDrawing)(artFromDrawing(drawing)) ? null
            : this.problemAt(drawing, kind === "rain" ? "Draw lots of raindrops!" : "Draw a few long, curving wind lines!",
              kind === "rain" ? "あめの つぶを たくさん かこう！" : "ながく まがる かぜの せんを かこう！")
        })
        : await this.g.drawFor(kind, spot, { strict: true, allowCancel: true });
      if (!out) return false;
      this.save.weatherDrawings[kind] = artFromDrawing(out.drawing);
      this.persist();
      this.g.markDrawingSaved();
    }
    if (!request.answer) await this.speakWeather(kind, request);
    return true;
  }

  private async speakWeather(kind: Weather, request?: WeatherRequest) {
    const [label, ja] = WEATHER_LABEL[kind];
    // The finale already says this exact line immediately before its request.
    if (!request?.deferChange) await this.g.say(request?.who ?? "narrator", request?.en ?? "What weather do you want?", request?.ja ?? "どんな てんきに したい？");
    await this.ask({
      kind: "command", options: [request?.answer ?? WEATHER_REQUEST[kind]], briefRetry: true,
      speechOnlyOptions: request?.answer === "letsMakeItSunny" ? ["sunnyOkay"] : undefined,
      question: { who: request?.who ?? "narrator", en: request?.en ?? "What weather do you want?", ja: request?.ja ?? "どんな てんきに したい？" }
    });
    if (request?.deferChange) return;
    this.save.weather = kind;
    this.town?.weather.setWeather(kind, this.save.weatherDrawings);
    this.applyMonth(this.save.month);
    this.persist();
    this.g.hud.say(label, ja);
  }

  /** A story beat changes the weather; the child's later choice stands. */
  setScriptedWeather(kind: Weather) {
    this.save.weather = kind;
    this.town?.weather.setWeather(kind, this.save.weatherDrawings);
    this.applyMonth(this.save.month);
    this.persist();
  }

  private availableWeather() {
    const season = seasonOfMonth(this.save.month);
    return WEATHER_KINDS.filter((kind) => (kind === "rain" || this.save.weatherDrawings[kind])
      && weatherAllowed(kind, season, this.freeWeather));
  }

  private async chooseWeather() {
    const kind = await shopMenu(this.g.ui, ["What weather do you want?", "どんな てんきに したい？"],
      this.availableWeather().map((value) => ({ value, test: `seasons-weather-${value}`, label: WEATHER_LABEL[value] })),
      { cancel: ["Not now", "またね"] });
    if (!kind) return;
    if (this.save.weatherDrawings[kind]) await this.speakWeather(kind);
    else await this.requestWeather(kind, { en: "What weather do you want?", ja: "どんな てんきに したい？" });
  }

  async debugDesignYukata() {
    if (new URLSearchParams(window.location.search).get("debug") !== "1") return null;
    return designYukata(this.g);
  }

  debugSetStoryStage(id: string, stage: string, data?: Record<string, unknown>) {
    if (this.busy) return;
    if (id === "summer") {
      if (!this.stories || !SUMMER_STAGES.includes(stage as SummerStage)) return;
      const entry = seedSummerStage(this.save, stage as SummerStage);
      this.switchMonth(8, () => this.stories?.debugSetStage(id, stage, { ...entry, ...data }));
      this.updateObjective();
      return;
    }
    this.stories?.debugSetStage(id, stage, data);
    this.updateObjective();
    if (id === "spring" && automaticSpringStage(springStage(this.save.stories.spring))) {
      void this.runActivity("spring", async () => {});
    }
  }

  // ───────────── Mountain lodge (2026-12-28 winter) ─────────────

  get inLodge() { return !!this.lodge; }
  get lodgeWorld() { return this.lodge; }
  lodgeMealActive = false;

  followWinterPlayer() {
    this.setTownView(false);
    this.talkView = null;
    this.g.dialogue.hide();
    this.g.engine.setLensShift(0);
    this.g.focus(this.follow(), true);
  }

  debugEnterLodge() {
    if (new URLSearchParams(window.location.search).get("debug") !== "1" || !resortBuilt(this.save.stories.winter)) return;
    return this.runActivity("lodge", () => this.enterLodge(false));
  }

  debugSlopeRun(kind: SlopeKind, level: SlopeLevel) {
    if (new URLSearchParams(window.location.search).get("debug") !== "1" || !this.canInteract || !this.stories ||
      this.lodge || this.valley || !resortBuilt(this.save.stories.winter) || activeSlopeRun()) return false;
    const stories = this.stories;
    void this.runActivity("winter-slope", async () => {
      await winterRun(this.g, this.save, id => stories.resident(id), kind, level);
    });
    return !!activeSlopeRun();
  }

  debugWinterEvening(t: number) {
    if (new URLSearchParams(window.location.search).get("debug") !== "1" || !this.town || !Number.isFinite(t)) return;
    const evening = THREE.MathUtils.clamp(t, 0, 1);
    this.town.winter.setEvening(evening);
    this.lodge?.setEvening(evening);
    this.town.weather.setTimeOfDay(evening === 1 ? "night" : evening > 0 ? "goldenHour" : "day");
  }

  /** Build the lodge interior and walk the child in through its door (the town stays, unseen). Open all year. */
  async enterLodge(greet = true) {
    const { g, town } = this;
    if (!town || this.lodge || this.valley) return;
    await g.fadeTo(() => {
      const lodge = this.lodge = new LodgeInterior();
      lodge.setEvening(this.town?.winter.evening ?? 0);
      this.swim?.disable();
      this.setTownView(false);
      this.talkView = null;
      lodge.scene.add(g.player.root);
      g.player.place(lodge.entrance.x, lodge.entrance.z + 1, lodge.entrance.heading);
      g.player.position.y = 0;
      g.player.collide = (x, z, r) => lodge.nav.collides(x, z, r);
      g.player.router = (ax, az, x, z) => lodge.nav.route(ax, az, x, z);
      g.engine.setScene(lodge.scene);
      this.requests.group.removeFromParent();
      lodge.scene.add(this.requests.group);
      this.pill.hidden = true;
      this.weatherButton.hidden = true;
      this.viewButton.hidden = true;
      g.hud.townBtn.title = "Go outside";
      g.hud.townBtn.setAttribute("aria-label", "Go outside");
      g.hud.setPlace("Mountain Lodge", "やまの ロッジ", 0, 0);
      this.stories?.enterLodge();
      g.focus(lodge.follow(g.player.position, this.followView), true);
    });
    await g.player.go(this.lodge!.entrance.x, this.lodge!.entrance.z);
    if (greet) await this.greetLodge();
  }

  private async greetLodge() {
    const greet = this.stories?.lodgeArrival();
    if (greet) await this.stories?.run(greet.residentId, greet.storyId);
  }

  /** Back out through the door to the plaza; the interior is disposed. */
  async leaveLodge() {
    const { g, town } = this;
    if (!town || !this.lodge) return;
    await g.fadeTo(() => {
      this.disposeLodge();
      town.scene.add(g.player.root);
      g.player.place(LODGE_DOOR.x, LODGE_DOOR.z, Math.atan2(LODGE_DOOR.x - LODGE_DOOR.look.x, LODGE_DOOR.z - LODGE_DOOR.look.z));
      g.player.position.y = 0;
      g.player.collide = (x, z, r) => town.nav.collides(x, z, r);
      g.player.router = (ax, az, x, z) => town.nav.route(ax, az, x, z);
      g.engine.setScene(town.scene);
      this.requests.group.removeFromParent();
      town.scene.add(this.requests.group);
      this.pill.hidden = false;
      this.weatherButton.hidden = false;
      this.viewButton.hidden = false;
      g.hud.townBtn.title = "Return by bus";
      g.hud.townBtn.setAttribute("aria-label", "Return by bus");
      g.hud.setPlace("Four Seasons Town", "しきの まち", 0, 0);
      this.stories?.leaveLodge();
      g.focus(this.follow(), true);
    });
  }

  private disposeLodge() {
    const lodge = this.lodge;
    if (!lodge) return;
    this.lodgeMealActive = false;
    this.releaseValleyGuests();
    this.valleyHold = null;
    this.g.player.root.removeFromParent();
    this.requests.group.removeFromParent();
    this.lodge = null;
    lodge.dispose();
  }

  /** A story or tap at the lodge door takes the child inside. */
  storyEnterLodge(): boolean {
    if (!this.town || this.lodge || this.valley || this.busy || !this.g.canInteractInSeasons) return false;
    void this.runActivity("lodge", () => this.enterLodge());
    return true;
  }

  private updateLodge(dt: number, lodge: LodgeInterior) {
    const { g } = this;
    g.player.update(dt);
    lodge.update(dt, g.player.position);
    for (const person of this.valleyGuests.keys()) person.update(dt);
    this.stories?.lodgeUpdate(dt, this.busy);
    if (!this.panorama && !g.draw.isOpen) g.focus(this.debugCamera ?? this.valleyHold ?? this.talkView ?? lodge.follow(g.player.position, this.followView));
    if (!this.busy) {
      const requests = this.visibleRequests().map((request) => ({
        id: request.residentId, x: request.character.position.x, z: request.character.position.z,
        height: request.character.position.y + 2.35
      }));
      this.requests.update(dt, requests, g.player.position);
      this.updateObjective();
      if (this.canWalk && lodge.isExit(g.player.position.x, g.player.position.z)) {
        void this.runActivity("lodge-exit", () => this.leaveLodge());
      }
    } else this.requests.hideAll();
  }

  private clickLodge(x: number, y: number, lodge: LodgeInterior) {
    if (this.lodgeMealActive) return;
    const { g } = this;
    const star = this.requestAt(x, y);
    const picked = star ? null : g.engine.pick(x, y, this.valleyRoots());
    const id = star ?? (picked ? this.stories?.hit(picked.object) : null);
    if (id && this.stories) {
      const request = this.stories.markerRequests().find((entry) => entry.residentId === id);
      this.requests.pulse(id);
      void this.runActivity(id, async () => {
        const resident = this.stories!.resident(id);
        resident.stop();
        const p = resident.position, from = g.player.position;
        if (Math.hypot(from.x - p.x, from.z - p.z) > 2.2) {
          const target = id === this.lodgeKeeper ? lodge.counterFront : { x: p.x + 0.9, z: p.z + 0.9 };
          const [tx, tz] = lodge.nav.nearestFree(target.x, target.z);
          if (!await g.player.go(tx, tz) || Math.hypot(g.player.position.x - p.x, g.player.position.z - p.z) > 2.8) {
            g.player.stop();
            g.player.place(tx, tz);
          }
        }
        g.player.faceTo(p.x, p.z);
        if (!resident.seated) resident.faceTo(g.player.position.x, g.player.position.z);
        this.talkView = id === this.lodgeKeeper ? lodge.views.counter
          : { pos: new THREE.Vector3(p.x + 0.65, 2.55, p.z + 4.2), look: new THREE.Vector3(p.x + 0.15, 1.05, p.z) };
        await this.stories!.run(id, request?.storyId);
      });
      return;
    }
    if (!this.canWalk) return;
    const floor = g.engine.pick(x, y, [lodge.scene]);
    if (floor) {
      const [tx, tz] = lodge.nav.nearestFree(floor.point.x, floor.point.z);
      void g.player.go(tx, tz);
    }
  }

  /** The lodge keeper's resident id (the winter story registers Yuki). */
  lodgeKeeper = "winter-yuki";

  /**
   * A cutaway activity (the ski and sled runs, 2026-12-28) owns the screen: the town's update, camera and input wait.
   */
  cutawayActive = false;

  // ───────────── Waterfall Valley (2026-12-28) ─────────────

  get inValley() { return !!this.valley; }
  get valleyWorld() { return this.valley; }
  /** The season's saved story progress and save (read by the autumn story's valley flows). */
  get seasonsSave() { return this.save; }

  /** Requests whose resident is in the scene being shown (town stars never float over the valley). */
  private visibleRequests() {
    const all = this.stories?.markerRequests() ?? [];
    const scene = this.valley?.scene ?? this.lodge?.scene ?? this.town?.scene;
    const winter = winterAvailable(seasonOfMonth(this.save.month), this.save) && !this.save.stories.winter?.done;
    return all.filter(request => request.character.root.parent === scene && (!winter || request.storyId === "winter"));
  }

  private valleyRoots() {
    const scene = this.valley?.scene ?? this.lodge?.scene;
    return (this.stories?.roots() ?? []).filter((root) => root.parent === scene);
  }

  /** Walking up the trail from the lake's north shore opens the valley; in other seasons it waits for autumn. */
  private checkTrail() {
    if (!this.town || !this.canWalk || this.busy) return;
    const p = this.g.player.position;
    if (p.z > TRAIL_TRIGGER_Z || p.x < TRAIL_CORRIDOR.minX || p.x > TRAIL_CORRIDOR.maxX) return;
    const open = this.stories?.valleyOpen() ?? false;
    if (open) { void this.runActivity("valley", () => this.enterValley()); return; }
    this.g.player.stop();
    void this.g.player.go(TRAIL_RETURN.x, TRAIL_RETURN.z + 1.2);
    if (performance.now() - this.trailNotice > 6000) {
      this.trailNotice = performance.now();
      const autumn = seasonOfMonth(this.save.month) === "autumn";
      if (autumn) this.g.hud.say("Let's go up the mountain trail later!", "あとで やまの みちを のぼろう！", 3200);
      else this.g.hud.say("The mountain valley is beautiful in autumn. Let's come back in autumn!", "やまの たには あきが きれいだよ。あきに また こよう！", 3800);
    }
  }

  /** Build the valley and walk the child in at its south entrance (the town stays, unseen). */
  async enterValley() {
    const { g, town } = this;
    if (!town || this.valley) return;
    await g.fadeTo(() => {
      const valley = this.valley = new WaterfallValley();
      valley.setWaterfall(this.save.geography.waterfall ?? null, true);
      const found = this.save.stories.autumn?.data?.leaves;
      valley.setLeaves(Array.isArray(found) ? found.filter((n): n is number => typeof n === "number") : []);
      this.swim?.disable();
      this.setTownView(false);
      this.talkView = null;
      valley.scene.add(g.player.root);
      g.player.place(ENTRANCE.x, EXIT_Z - 0.6, ENTRANCE.heading);
      g.player.position.y = walkHeight(ENTRANCE.x, EXIT_Z - 0.6);
      g.player.collide = (x, z, r) => valley.nav.collides(x, z, r);
      g.player.router = (ax, az, x, z) => valley.nav.route(ax, az, x, z);
      g.engine.setScene(valley.scene);
      this.requests.group.removeFromParent();
      valley.scene.add(this.requests.group);
      this.pill.hidden = true;
      this.weatherButton.hidden = true;
      this.viewButton.hidden = true;
      g.hud.townBtn.title = "Back to the lake";
      g.hud.townBtn.setAttribute("aria-label", "Back to the lake");
      g.hud.setPlace("Waterfall Valley", "たきの たに", 0, 0);
      this.stories?.enterValley();
      g.focus(valley.follow(g.player.position, this.followView), true);
    });
    await g.player.go(ENTRANCE.x, ENTRANCE.z);
    const greet = this.stories?.valleyArrival();
    if (greet) await this.stories?.run(greet.residentId, greet.storyId);
  }

  /** Return down the trail to the lake's north shore; the valley is disposed. */
  async leaveValley() {
    const { g, town } = this;
    if (!town || !this.valley) return;
    await g.fadeTo(() => {
      this.disposeValley();
      town.scene.add(g.player.root);
      g.player.place(TRAIL_RETURN.x, TRAIL_RETURN.z, TRAIL_RETURN.heading);
      g.player.position.y = 0;
      g.player.collide = (x, z, r) => town.nav.collides(x, z, r);
      g.player.router = (ax, az, x, z) => town.nav.route(ax, az, x, z);
      g.engine.setScene(town.scene);
      this.requests.group.removeFromParent();
      town.scene.add(this.requests.group);
      this.pill.hidden = false;
      this.weatherButton.hidden = false;
      this.viewButton.hidden = false;
      g.hud.townBtn.title = "Return by bus";
      g.hud.townBtn.setAttribute("aria-label", "Return by bus");
      g.hud.setPlace("Four Seasons Town", "しきの まち", 0, 0);
      this.syncTrail();
      g.focus(this.follow(), true);
    });
    await g.player.go(TRAIL_RETURN.x, TRAIL_RETURN.z + 2.6);
  }

  private disposeValley() {
    const valley = this.valley;
    if (!valley) return;
    this.stories?.leaveValley();
    this.releaseValleyGuests();
    this.valleyHold = null;
    this.g.player.root.removeFromParent();
    this.requests.group.removeFromParent();
    this.valley = null;
    valley.dispose();
  }

  /** Bring residents into the valley at the given spots (they return to the town when the child leaves). */
  bringToValley(people: readonly { person: Character; at: { x: number; z: number; look?: { x: number; z: number } } }[]) {
    // 2026-12-28: also the lodge interior (any SubPlace shown instead of the town).
    const valley: Pick<SubPlace, "scene" | "nav" | "heightAt"> | null = this.valley ?? this.lodge;
    if (!valley) return;
    for (const { person, at } of people) {
      if (!this.valleyGuests.has(person)) {
        this.valleyGuests.set(person, { collide: person.collide, router: person.router, x: person.position.x, z: person.position.z,
          heading: person.heading, visible: person.root.visible });
      }
      person.stop();
      person.standUp();
      valley.scene.add(person.root);
      person.root.visible = true;
      person.collide = (x, z, r) => valley.nav.collides(x, z, r);
      person.router = (ax, az, bx, bz) => valley.nav.route(ax, az, bx, bz);
      const look = at.look ?? { x: 0, z: -24 };
      person.place(at.x, at.z, Math.atan2(look.x - at.x, look.z - at.z));
      person.position.y = valley.heightAt(at.x, at.z);
      person.holdPosition = true;
    }
  }

  private releaseValleyGuests() {
    const town = this.town;
    for (const [person, was] of this.valleyGuests) {
      person.stop();
      person.standUp();
      person.collide = was.collide;
      person.router = was.router;
      person.place(was.x, was.z, was.heading);
      person.position.y = 0;
      person.root.visible = was.visible;
      person.holdPosition = false;
      if (town) town.scene.add(person.root); else person.root.removeFromParent();
    }
    this.valleyGuests.clear();
    this.stories?.sync();
  }

  get valleyPeople(): Character[] { return [...this.valleyGuests.keys()]; }

  /** The valley's camera hold for landscape drawing on the cliff (released with null). */
  valleyHost() {
    const g = this.g;
    return { g, holdCamera: (view: View | null, snap?: boolean) => { this.valleyHold = view; if (view) g.focus(view, snap); } };
  }

  /** A story sends the child up the trail (debug placement, finale invitations); false while something runs. */
  storyEnterValley(): boolean {
    if (!this.town || this.valley || this.busy || !this.g.canInteractInSeasons) return false;
    void this.runActivity("valley", () => this.enterValley());
    return true;
  }

  /** Autumn arrives after the summer finale's question (a short lapse, then October). */
  async arriveInMonth(month: Month, onArrival: () => void) {
    await this.changeMonth(month, false, onArrival);
  }

  /** The creek beside the trail carries water once the waterfall exists. */
  private syncTrail() {
    if (!this.town) return;
    const flowing = !!this.save.geography.waterfall && seasonOfMonth(this.save.month) !== "winter";
    this.town.trail.setCreek(flowing, null);
  }

  private updateValley(dt: number, valley: WaterfallValley) {
    const { g } = this;
    g.player.update(dt);
    g.player.position.y = valley.heightAt(g.player.position.x, g.player.position.z);
    valley.update(dt, g.player.position);
    for (const person of this.valleyGuests.keys()) {
      person.update(dt);
      if (!person.seated) person.position.y = valley.heightAt(person.position.x, person.position.z);
    }
    this.stories?.valleyUpdate(dt, this.busy);
    if (!this.panorama && !g.draw.isOpen) g.focus(this.debugCamera ?? this.valleyHold ?? this.talkView ?? valley.follow(g.player.position, this.followView));
    if (!this.busy) {
      const requests = this.visibleRequests().map((request) => ({
        id: request.residentId, x: request.character.position.x, z: request.character.position.z,
        height: request.character.position.y + 2.35
      }));
      this.requests.update(dt, requests, g.player.position);
      this.updateObjective();
      if (this.canWalk) {
        if (g.player.position.z > EXIT_Z) { void this.runActivity("valley-exit", () => this.leaveValley()); return; }
        const p = g.player.position;
        for (const sprite of valley.leafSprites) {
          if (!sprite.visible) continue;
          const spot = LEAF_SPOTS[sprite.userData.leaf as number];
          if (Math.hypot(p.x - spot.x, p.z - spot.z) < 1.05) this.collectLeaf(sprite.userData.leaf as number);
        }
      }
    } else this.requests.hideAll();
  }

  private collectLeaf(index: number) {
    const valley = this.valley;
    if (!valley) return;
    valley.hideLeaf(index);
    const progress = this.save.stories.autumn ??= { stage: "arrival", done: false };
    const data = progress.data ??= {};
    const found = Array.isArray(data.leaves) ? data.leaves.filter((n): n is number => typeof n === "number") : [];
    if (!found.includes(index)) found.push(index);
    data.leaves = found;
    this.persist();
    audio.sparkle(6, 880);
    const n = found.length, total = LEAF_SPOTS.length;
    if (n >= total) this.g.hud.say(`You found all ${total} beautiful leaves!`, `きれいな はっぱを ぜんぶ みつけたね！`, 3600);
    else this.g.hud.say(`A beautiful leaf! ${n} / ${total}`, `きれいな はっぱ！ ${n} / ${total}`, 2600);
  }

  private clickValley(x: number, y: number, valley: WaterfallValley) {
    const { g } = this;
    const star = this.requestAt(x, y);
    const leaf = star ? null : g.engine.pick(x, y, valley.leafSprites.filter((s) => s.visible));
    if (leaf) {
      const index = leaf.object.userData.leaf as number;
      const spot = LEAF_SPOTS[index];
      void g.player.go(spot.x, spot.z + 0.6);
      return;
    }
    const picked = star ? null : g.engine.pick(x, y, this.valleyRoots());
    const id = star ?? (picked ? this.stories?.hit(picked.object) : null);
    if (id && this.stories) {
      this.requests.pulse(id);
      void this.runActivity(id, async () => {
        const resident = this.stories!.resident(id);
        resident.stop();
        const p = resident.position, from = g.player.position;
        if (Math.hypot(from.x - p.x, from.z - p.z) > 2) {
          const [tx, tz] = valley.nav.nearestFree(p.x + 1.1, p.z + 0.9);
          if (!await g.player.go(tx, tz) || Math.hypot(g.player.position.x - p.x, g.player.position.z - p.z) > 2.6) {
            g.player.stop();
            g.player.place(tx, tz);
          }
        }
        g.player.faceTo(p.x, p.z);
        resident.faceTo(g.player.position.x, g.player.position.z);
        const y0 = valley.heightAt(p.x, p.z);
        this.talkView = { pos: new THREE.Vector3(p.x + 0.65, y0 + 2.55, p.z + 4.9), look: new THREE.Vector3(p.x + 0.15, y0 + 1.15, p.z) };
        await this.stories!.run(id, "autumn");
      });
      return;
    }
    if (!this.canWalk) return;
    const ground = g.engine.pick(x, y, [valley.ground]);
    if (ground) void g.player.go(ground.point.x, ground.point.z);
  }

  async debugEnterValley(): Promise<boolean> {
    if (new URLSearchParams(window.location.search).get("debug") !== "1" || !this.town || this.busy) return false;
    await this.runActivity("valley", () => this.enterValley());
    return true;
  }

  /** Debug/evidence: give the valley the fixture waterfall (or none), saved like a drawn one. */
  debugSetWaterfall(on: boolean, flowing = true) {
    if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
    if (on) this.save.geography.waterfall = defaultWaterfallParams();
    else delete this.save.geography.waterfall;
    this.persist();
    this.valley?.setWaterfall(this.save.geography.waterfall ?? null, flowing);
    this.syncTrail();
  }

  /** Debug/evidence: restoration progress for posed frames. */
  debugSetFlow(flow: { fall: number; strength: number; basin: number; stream: number }) {
    if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
    this.valley?.setFlow(flow);
  }

  async debugLeaveValley(): Promise<boolean> {
    if (!this.valley || this.busy) return false;
    await this.runActivity("valley-exit", () => this.leaveValley());
    return true;
  }

  state() {
    const project = (point: THREE.Vector3) => {
      const p = this.g.engine.toScreen(point);
      return p && p.x >= 0 && p.x < window.innerWidth && p.y >= 0 && p.y < window.innerHeight ? p : null;
    };
    const star = this.star;
    const springWorld = this.town?.spring;
    const springProgress = this.save.stories.spring;
    const spring = springStage(springProgress);
    const springData = springProgress?.data;
    return {
      stage: this.stage, prompt: this.prompt, travelProgress: this.travelProgress,
      arrivalMotion: { ...this.arrivalMotion },
      star: star && !this.active && this.g.seasonsBusReady ? project(star.position) : null,
      stop: this.town && this.canInteract ? project(this.returnPoint) : null,
      month: this.save.month, visited: this.save.visited, firstJourneyDone: this.save.firstJourneyDone,
      defaultDrawCalls: this.defaultDrawCalls,
      camera: this.panorama ? "cinematic" as const : this.g.draw.isOpen ? "drawing" as const
        : this.talkView ? "conversation" as const : this.viewingTown ? "townView" as const
          : this.atBusStop ? "busStop" as const : "follow" as const,
      teacher: this.calendarSettings,
      allowedMonths: monthsInSeasons(allowedTravelSeasons(this.save)),
      season: seasonOfMonth(this.save.month), weather: this.save.weather, activity: this.activity,
      freeWeather: this.freeWeather, panorama: this.panorama,
      stories: (this.stories?.state() ?? []).map((story) => {
        const resident = story.marker ? this.stories?.resident(story.marker) : null;
        return { ...story, star: resident ? project(resident.position.clone().setY(2.7)) : null };
      }),
      spring: springWorld ? {
        stage: spring, data: springData && structuredClone(springData),
        river: springWorld.riverBuilt, bridge: springWorld.bridgeBuilt, grove: springWorld.groveBuilt,
        riverbank: springWorld.spots().riverbank.map(({ x, z }) => ({ x, z })),
        ...springSceneryState(springWorld),
        residents: Object.fromEntries([FARMER, ...ARRIVING_RESIDENTS].flatMap((id) => {
          const resident = this.stories?.resident(id);
          if (!resident) return [];
          const { x, z } = resident.position;
          return [[id, { x, z, visible: resident.root.visible && resident.root.parent !== null,
            ...springResidentState(springWorld, id) }]];
        }))
      } : null,
      summer: this.town ? {
        stage: summerStage(this.save.stories.summer),
        swim: { enabled: this.swim?.enabled ?? false, swimming: this.swim?.swimming ?? false, depth: this.swim?.depth ?? 0 },
        residents: Object.fromEntries([...ARRIVING_RESIDENTS, FARMER, "house-lot-3", "house-lot-4", ...FESTIVAL_KEEPERS].flatMap((id) => {
          const resident = this.stories?.resident(id);
          if (!resident) return [];
          const { x, z } = resident.position;
          return [[id, { x, z, visible: resident.root.visible && resident.root.parent !== null }]];
        }))
      } : null,
      town: this.town?.state() ?? null,
      place: this.valley ? "valley" as const : this.lodge ? "lodge" as const : "town" as const,
      slope: activeSlopeRun(),
      lodge: this.lodge?.state() ?? null,
      winter: this.town?.winter.state() ?? null,
      snowman: activeSnowman(),
      valley: this.valley ? { ...this.valley.state(), player: { x: this.g.player.position.x, z: this.g.player.position.z, y: this.g.player.position.y },
        guests: [...this.valleyGuests.keys()].map((c) => c.root.name.replace("seasons-resident-", "")) } : null,
      trail: this.town ? { creek: this.town.trail.creekFlowing, open: this.stories?.valleyOpen() ?? false } : null,
      player: { x: this.g.player.position.x, z: this.g.player.position.z },
      houseTargets: this.town?.lots.slots.map((lot) => this.canWalk ? project(lot.pickPoint()) : null) ?? [],
      houseDesigner: this.town?.lots.designer.state() ?? null,
      weatherState: this.town?.weather.state() ?? null,
      tracks: this.tracks?.state() ?? { count: 0, byKind: { foot: 0, paw: 0, tyre: 0, ski: 0, runner: 0 }, recent: [] },
      saved: {
        mountains: this.save.mountains.map((art) => !!art),
        houses: this.save.houses.map((house) => !!house),
        trees: this.save.trees.map((tree) => Object.keys(tree)),
        weatherDrawings: Object.keys(this.save.weatherDrawings)
      }
    };
  }
}
