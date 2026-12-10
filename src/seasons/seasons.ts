import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import type { Game } from "../game/game.ts";
import { SEASONS_MONTH_KEY } from "../game/debug.ts";
import { DOOR_FROM_CENTRE } from "../game/town/busCycle.ts";
import { cancelTravelBoarding, passThroughDoor, takeTravelBus, travelBusReady } from "../game/town/bus.ts";
import { townDrawSpot, townView } from "../game/town/common.ts";
import { shopMenu } from "../game/toys/shopMenu.ts";
import { artFromDrawing, type Art } from "../draw/art.ts";
import { drawingBounds, type Drawing } from "../draw/drawing.ts";
import type { DrawingProblem } from "../ui/drawPanel.ts";
import type { PhraseId } from "../speech/phrases.ts";
import { TownSparkles } from "../game/town/sparkles.ts";
import { h } from "../ui/dom.ts";
import type { AskSpec } from "../ui/ask.ts";
import { BUS_SIGN as MAGIC_BUS_SIGN } from "../world/areas/townLayout.ts";
import type { DrawnBus } from "../world/town/bus.ts";
import { animate, ease, wait } from "../world/tween.ts";
import { CalendarRobot } from "./cal.ts";
import { currentMonth, isMonth, MONTHS, MONTH_PHRASES, monthName, monthPhrase, SEASON_PHRASES, seasonJapanese, seasonMonthNames, seasonName, seasonOfMonth, seasonPhrase, type Month } from "./calendar.ts";
import { ARRIVAL, BUS_SIGN, BUS_STOP, CAL, SUNNY, WIDE_VIEW, conversationView, skyFraction, wideViewFor } from "./layout.ts";
import { completeMission, FIRST_SEASON_MISSIONS, loadSeasonsSave, resetSeasonsSave, seasonsDefaults, WEATHER_KINDS, writeSeasonsSave, type HouseDesign, type MissionId, type SeasonsSave, type Weather } from "./save.ts";
import { SeasonsTown, type Creator } from "./town.ts";
import { HouseDesigner } from "./ui/houseDesigner.ts";
import { bareWinterTree, treeColourFits, treePrompt } from "./tree.ts";
import { acceptRainDrawing, defaultWeather, weatherAllowed } from "./weather.ts";
import { snowUniform } from "./gen/snowCover.ts";
import type { Season } from "./calendar.ts";
import type { View } from "../world/areas/room.ts";
import { SeasonsTravel } from "./travel.ts";

const DESTINATION = { en: "Where do you want to go?", ja: "どこに いきたい？" };
const BUS_HINT = { en: "Take the bus to Four Seasons Town!", ja: "バスで しきの まちへ いこう！" };
const WEATHER_ICON: Record<Weather, string> = { sun: "☀️", cloud: "☁️", rain: "🌧️", snowflake: "❄️", lightning: "⚡", rainbow: "🌈" };
const WEATHER_NAME: Record<Weather, string> = { sun: "Sunny", cloud: "Cloudy", rain: "Rain", snowflake: "Snow", lightning: "Lightning", rainbow: "Rainbow" };
const WEATHER_LABEL: Record<Weather, [string, string]> = {
  sun: ["☀️ Sunny", "はれ"], cloud: ["☁️ Cloudy", "くもり"], rain: ["🌧️ Rainy", "あめ"],
  snowflake: ["❄️ Snowy", "ゆき"], lightning: ["⚡ Stormy", "かみなり"], rainbow: ["🌈 Rainbow", "にじ"]
};
const WEATHER_ANSWER: Record<Weather, PhraseId> = {
  sun: "itsSunny", cloud: "itsCloudy", rain: "itsRainy", snowflake: "itsSnowy", lightning: "itsStormy", rainbow: "iSeeARainbow"
};
const WEATHER_DRAW: Record<Weather, [string, string]> = {
  sun: ["Draw the sun!", "たいようを かこう！"], cloud: ["Draw a cloud!", "くもを かこう！"], rain: ["Draw the rain!", "あめを かこう！"],
  snowflake: ["Draw a snowflake!", "ゆきの けっしょうを かこう！"], lightning: ["Draw lightning!", "いなずまを かこう！"], rainbow: ["Draw a rainbow!", "にじを かこう！"]
};
const TREE_HINT: Record<Exclude<Season, "winter">, [string, string]> = {
  spring: ["Spring trees have pink or white flowers. Try again!", "はるの きは ピンクや しろの はなが さくよ。もういちど！"],
  summer: ["Summer trees are green. Try again!", "なつの きは みどりだよ。もういちど！"],
  autumn: ["Autumn leaves are red, orange and yellow. Try again!", "あきの はっぱは あか、オレンジ、きいろだよ。もういちど！"]
};
const MISSION_GOAL: Record<Exclude<MissionId, "cal">, [string, string]> = {
  weather: ["Meet Sunny!", "サニーに あおう！"],
  mountain: ["Draw a mountain!", "やまを かこう！"],
  house: ["Build a house!", "いえを たてよう！"],
  tree: ["Draw a tree!", "きを かこう！"]
};
const TRAVEL_SECONDS = 7.5;
const DEFAULT_SKY_FRACTION = skyFraction();
const ARRIVAL_BUS = { x: BUS_STOP.x - DOOR_FROM_CENTRE, z: BUS_STOP.z };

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
  private cal: CalendarRobot | null = null;
  private talkView: ReturnType<typeof conversationView> | null = null;
  private defaultDrawCalls: number | null = null;
  private readonly sparkle = new TownSparkles();
  private readonly pill = h("div", { class: "seasons-pill passthrough", "data-test": "seasons-hud", hidden: true });
  private readonly returnPoint = new THREE.Vector3(BUS_SIGN.x, 1.46, BUS_SIGN.z + 0.053);
  private readonly houseDesigner: HouseDesigner;
  private freeWeather = false;
  private activity: string | null = null;
  private panorama = false;

  constructor(private readonly g: Game) {
    this.save = loadSeasonsSave(g.storage ?? undefined, this.suggestedMonth());
    this.houseDesigner = new HouseDesigner(g);
    g.ui.append(this.pill, h("style", {}, `
      .seasons-pill { position: absolute; top: 66px; left: 16px; border-radius: 18px; padding: 6px 13px;
        background: var(--panel); color: var(--ink); box-shadow: var(--shadow); font-weight: 800; }
      #ui[data-seasons-cal] .dialogue .who::before { content: 'Cal the Calendar Robot'; }
      #ui[data-seasons-cal] .dialogue .portrait svg, #ui[data-seasons-cal] .ask .mini svg { display: none; }
      #ui[data-seasons-cal] .dialogue .portrait, #ui[data-seasons-cal] .ask .mini {
        display: grid; place-items: center; background: #d3f3eb; }
      #ui[data-seasons-cal] .dialogue .portrait::before, #ui[data-seasons-cal] .ask .mini::before { content: '🤖'; }
      #ui[data-seasons-cal] .dialogue .portrait::before { font-size: 52px; }
      #ui[data-seasons-cal] .ask .say-card { font-size: clamp(15px, 2vw, 21px); padding: 5px 9px; }
      #ui[data-seasons-cal] .ask .say-card .listen { width: 32px; height: 32px; }
      #ui[data-seasons-sunny] .dialogue .who::before { content: 'Sunny the Weather Robot'; }
      #ui[data-seasons-sunny] .dialogue .portrait svg, #ui[data-seasons-sunny] .ask .mini svg { display: none; }
      #ui[data-seasons-sunny] .dialogue .portrait, #ui[data-seasons-sunny] .ask .mini {
        display: grid; place-items: center; background: #fff1c9; }
      #ui[data-seasons-sunny] .dialogue .portrait::before, #ui[data-seasons-sunny] .ask .mini::before { content: '☀️'; }
      #ui[data-seasons-sunny] .dialogue .portrait::before { font-size: 52px; }
      /* The bus hint must stay above the town's place labels (review 2026-12-09). */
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
  get canWalk() { return this.stage === "town" && !this.busy; }
  get month() { return this.save.month; }
  get calendarUnlocked() { return this.save.calendarUnlocked; }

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
    this.applyMonth(value);
    this.persist();
  }

  debugUnlockCalendar() {
    if (this.busy) return;
    this.save.calendarUnlocked = true;
    this.persist();
  }

  debugReset() {
    if (this.busy) return;
    resetSeasonsSave(this.g.storage ?? undefined);
    this.save = seasonsDefaults(this.suggestedMonth());
    this.firstHint = false;
    this.doorProximity = false;
    this.applyMonth(this.save.month);
    if (this.town) this.updateObjective();
  }

  /** Sun, mountain, building and tree activities call this once their own art is saved. */
  completeMission(id: MissionId): boolean {
    const wasUnlocked = this.save.calendarUnlocked;
    if (completeMission(this.save, id)) this.persist();
    if (this.town) this.updateObjective();
    return !wasUnlocked && this.save.calendarUnlocked;
  }

  debugFreeWeather(on: boolean) { this.freeWeather = on; }
  get freeWeatherOn() { return this.freeWeather; }

  private persist() {
    if (!writeSeasonsSave(this.save, this.g.storage ?? undefined)) {
      this.g.hud.say("Four Seasons Town couldn't save. You can keep playing!", "ほぞん できなかったよ。あそびは つづけられるよ！");
    }
  }

  private applyMonth(month: Month) {
    this.save.month = month;
    const season = seasonOfMonth(month);
    this.town?.setSeason(season);
    this.cal?.setMonth(month);
    const weather = this.save.weather;
    const date = `${month} ${monthName(month)} · ${seasonName(season)}`;
    this.pill.textContent = `${date} · ${WEATHER_ICON[weather]}`;
    this.pill.setAttribute("aria-label", `${date} · ${WEATHER_NAME[weather]}`);
  }

  private setBusy(on: boolean) {
    this.busy = on;
    this.g.setSeasonsBusy(on);
    if (on) this.sparkle.hideAll();
    else {
      this.prompt = null;
      this.talkView = null;
      this.g.dialogue.hide();
      this.g.engine.setLensShift(0);
    }
  }

  /** Called from the original bus module only after its passenger/visit state is settled. */
  clearOriginalBusHint() {
    this.sparkle.hideAll();
    this.doorProximity = false;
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

  private async recall(at: ParkedBus) {
    const { bus } = at;
    if (at === this.originalBus && travelBusReady()) return;
    bus.root.visible = true;
    let last = at.x + 11;
    await animate(1.7, (t) => {
      const x = at.x + 11 * (1 - ease.out(t));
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

  private async enterSecondTown(bus: DrawnBus | null, byBus: boolean, journey?: SeasonsTravel) {
    const { g } = this;
    await g.fadeTo(() => {
      journey?.dispose();
      if (!this.active) g.suspendTownForSeasons();
      this.outsideOriginal = true;
      this.stage = "arrival";
      this.defaultDrawCalls = null;
      const town = this.town = new SeasonsTown();
      this.cal = new CalendarRobot(this.save.month);
      town.scene.add(this.cal.root, g.player.root);
      g.player.root.visible = true;
      g.player.place(ARRIVAL.x, ARRIVAL.z, ARRIVAL.heading);
      g.player.collide = (x, z, r) => town.nav.collides(x, z, r);
      g.player.router = (ax, az, x, z) => town.nav.route(ax, az, x, z);
      g.player.speed = 3.3;
      g.engine.setScene(town.scene);
      g.focus(WIDE_VIEW, true);
      g.hud.setVisible(true);
      g.hud.townBtn.title = "Return by bus";
      g.hud.townBtn.setAttribute("aria-label", "Return by bus");
      g.hud.showMap(false);
      g.hud.showPen(false);
      g.hud.setPlace("Four Seasons Town", "しきの まち", 0, 0);
      this.pill.hidden = false;
      this.applyMonth(this.save.month);
      town.syncDrawings(this.save);
      town.weather.setWeather(this.save.weather, this.save.weatherDrawings, { immediate: true });
      if (bus) {
        town.scene.add(bus.root);
        this.park({ bus, ...ARRIVAL_BUS });
      }
      this.save.visited = true;
      if (byBus) this.save.firstJourneyDone = true;
      this.persist();
      this.updateObjective();
    });
    // Give the arrival view time to open around Cal and the child's bus.
    await wait(1.5);
    if (bus) {
      await animate(0.68, (t) => bus.pose(ARRIVAL_BUS.x, ARRIVAL_BUS.z, 1 - t, 0));
      let last = ARRIVAL_BUS.x;
      await animate(1.4, (t) => {
        const x = ARRIVAL_BUS.x - 9 * t * t;
        bus.pose(x, ARRIVAL_BUS.z, 0, last - x);
        last = x;
      });
      bus.root.visible = false;
      bus.root.removeFromParent();
    }
    this.stage = "town";
    if (!this.save.missions.includes("cal")) await this.talkToCal();
  }

  async returnToOriginal() {
    if (!this.canWalk || !this.g.canWalk) return;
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

  private disposeTown() {
    if (!this.town) return;
    const { g } = this;
    g.hud.setVisible(false);
    this.pill.hidden = true;
    g.objective(null);
    g.player.root.removeFromParent();
    this.sparkle.group.removeFromParent();
    this.cal?.dispose();
    this.town.dispose();
    this.cal = null;
    this.town = null;
  }

  private async calQuestion(prompt: "month" | "season", en: string, ja: string, spec: Pick<AskSpec, "options" | "kind">) {
    await this.g.say("narrator", en, ja);
    this.prompt = prompt;
    try { return await this.ask({ ...spec, question: { who: "narrator", en, ja } }); }
    finally { this.prompt = null; }
  }

  private async talkToCal() {
    const { g } = this;
    const initial = !this.save.missions.includes("cal");
    this.talkView = conversationView(CAL.x + 0.65, CAL.z);
    g.player.faceTo(CAL.x, CAL.z);
    g.ui.dataset.seasonsCal = "";
    try {
      if (!initial && !this.save.calendarUnlocked) {
        await g.say("narrator", "Help Sunny and finish this season before we change months!", "サニーを たすけて、この きせつを おわらせよう！");
        return;
      }
      if (initial) await g.say("narrator", "Hello! Welcome to Four Seasons Town!", "こんにちは！ しきの まちへ ようこそ！");
      const answer = await this.calQuestion("month", "What month is it?", "いまは なんがつ？", initial
        ? { kind: "command", options: [monthPhrase(this.save.month)] }
        : { kind: "choice", options: MONTH_PHRASES });
      const month = MONTHS.find((m) => monthPhrase(m) === answer) ?? this.save.month;
      const season = seasonOfMonth(month);
      this.cal?.setMonth(month);
      for (;;) {
        const said = await this.calQuestion("season", "What season is it?", "いまは どの きせつ？", { kind: "choice", options: SEASON_PHRASES });
        if (said === seasonPhrase(season)) break;
        await g.say("narrator", `${seasonName(season)} is ${seasonMonthNames(season)}. Try again!`, `${month}がつは ${seasonJapanese(season)}だよ。もういちど！`);
      }
      if (initial) {
        this.applyMonth(month);
        this.completeMission("cal");
        await g.say("narrator", `That's right! Let's make ${season}!`, `せいかい！ ${seasonJapanese(season)}を つくろう！`);
        await g.say("narrator", "Go see Sunny at the weather station!", "てんきの ステーションで サニーに あおう！");
      } else {
        await g.say("narrator", `That's right! Let's go to ${monthName(month)}!`, `せいかい！ ${month}がつへ いこう！`);
        await this.changeMonth(month);
      }
    } finally {
      delete g.ui.dataset.seasonsCal;
      this.updateObjective();
    }
  }

  /** The one mission whose star is bright: the first unfinished one, in the order Cal gives them. */
  private nextMission(): MissionId | "calendar" | null {
    const next = FIRST_SEASON_MISSIONS.find((id) => !this.save.missions.includes(id));
    if (next) return next;
    return this.save.calendarUnlocked ? "calendar" : null;
  }

  private updateObjective() {
    const next = this.nextMission();
    if (next === "cal") this.g.objective("Talk to Cal!", "カルと はなそう！");
    else if (next === "calendar") this.g.objective("Talk to Cal to change the month!", "カルと はなして、つきを かえよう！");
    else if (next === "tree") this.g.objective(treePrompt(seasonOfMonth(this.save.month)), "きせつの きを かこう！");
    else if (next) this.g.objective(...MISSION_GOAL[next]);
    else this.g.objective(null);
  }

  /** Where the bright star goes: the next mission's robot, sign or lot. */
  private starTarget(): { x: number; y: number; z: number } | null {
    const town = this.town;
    if (!town) return null;
    const next = this.nextMission();
    if (next === "cal" || next === "calendar") return { x: CAL.x, y: 2.7, z: CAL.z };
    if (next === "weather") return { x: SUNNY.x, y: 2.7, z: SUNNY.z };
    const creator = next && this.creatorFor(next);
    if (!creator) return null;
    if (creator.kind === "mountain") {
      const p = creator.sign.getWorldPosition(new THREE.Vector3());
      return { x: p.x, y: p.y + 2.4, z: p.z };
    }
    const p = creator.sign.getWorldPosition(new THREE.Vector3());
    return { x: p.x, y: creator.kind === "house" ? 3.1 : 3.4, z: p.z - (creator.kind === "house" ? 1.4 : 0.6) };
  }

  private creatorFor(kind: "mountain" | "house" | "tree"): Creator | null {
    return this.town?.openCreators().find((creator) => creator.kind === kind) ?? null;
  }

  update(dt: number) {
    if (!this.town) return;
    const { g } = this;
    g.player.update(dt);
    this.town.update(dt, g.player.position);
    const view = this.talkView ?? wideViewFor(g.player.position.x);
    if (!this.panorama) g.focus(view);
    const target = this.starTarget();
    if (target && (!this.busy || this.stage === "arrival")) this.showStar(this.town.scene, target.x, target.z, target.y, dt);
    else this.sparkle.hideAll();
    if (!this.busy && view === WIDE_VIEW && g.engine.camPos.distanceToSquared(view.pos) < 0.01) {
      this.defaultDrawCalls = g.engine.stats().calls;
    }
  }

  hits(x: number, y: number): boolean {
    if (!this.active) return this.hitsOriginalBus(x, y);
    if (!this.canWalk || !this.town || !this.cal) return false;
    return !!this.g.engine.pick(x, y, [this.cal.root, this.town.sunny, this.town.busStop,
      ...this.town.openCreators().map((creator) => creator.outline), ...(this.star ? [this.star] : [])]);
  }

  click(x: number, y: number) {
    const { g, town, cal } = this;
    if (!town || !cal || !g.canWalk) return;
    if (g.engine.pick(x, y, [town.busStop])) {
      void this.returnToOriginal();
      return;
    }
    const next = this.nextMission();
    const star = this.star;
    const starFor = (kinds: (MissionId | "calendar" | null)[]) => star && kinds.includes(next) ? [star] : [];
    if (g.engine.pick(x, y, [cal.root, ...starFor(["cal", "calendar"])])) {
      this.setBusy(true);
      void this.approachCal();
      return;
    }
    if (g.engine.pick(x, y, [town.sunny, ...starFor(["weather"])])) {
      void this.runActivity("weather", () => this.weatherTalk());
      return;
    }
    for (const creator of town.openCreators()) {
      const own = next === creator.kind && this.creatorFor(creator.kind) === creator ? starFor([creator.kind]) : [];
      if (!g.engine.pick(x, y, [creator.outline, ...own])) continue;
      void this.runActivity(`${creator.kind}-${creator.index}`, () => this.create(creator));
      return;
    }
    const ground = g.engine.pick(x, y, [town.ground]);
    if (ground) void g.player.go(ground.point.x, ground.point.z);
  }

  private async approachCal() {
    const { player } = this.g;
    try {
      if (Math.hypot(player.position.x - CAL.x, player.position.z - CAL.z) > 2.4) {
        await player.go(CAL.x + 1.35, CAL.z + 0.35);
      }
      await this.talkToCal();
    } finally {
      this.setBusy(false);
    }
  }

  /** Switch the whole town to another month; a new season gets a slow panoramic look round. */
  private async changeMonth(month: Month) {
    const town = this.town;
    const before = seasonOfMonth(this.save.month);
    const after = seasonOfMonth(month);
    const apply = () => {
      if (after !== before) this.save.weather = defaultWeather(after);
      this.applyMonth(month);
      town?.syncDrawings(this.save);
      town?.weather.setWeather(this.save.weather, this.save.weatherDrawings);
      this.persist();
    };
    if (!town || after === before) return apply();
    this.g.dialogue.hide();
    const views: View[] = [
      { pos: new THREE.Vector3(-14, 15, 31), look: new THREE.Vector3(-6, 3, -14) },
      { pos: new THREE.Vector3(0, 21, 40), look: new THREE.Vector3(0, 4, -24) },
      { pos: new THREE.Vector3(14, 15, 31), look: new THREE.Vector3(7, 3, -14) }
    ];
    this.panorama = true;
    try {
      this.g.focus(views[0]);
      await wait(1.6);
      this.g.focus(views[1]);
      await wait(1.3);
      apply();
      this.g.hud.say(`Welcome to ${seasonName(after)}!`, `${seasonJapanese(after)}に なったよ！`, 2600);
      await wait(1.6);
      this.g.focus(views[2]);
      await wait(1.8);
    } finally {
      this.panorama = false;
    }
  }

  /** One player activity at a time; the walking HUD and star come back when it ends. */
  private async runActivity(id: string, run: () => Promise<void>) {
    if (this.busy) return;
    this.setBusy(true);
    this.activity = id;
    try {
      await run();
    } finally {
      this.activity = null;
      delete this.g.ui.dataset.seasonsSunny;
      this.setBusy(false);
      this.updateObjective();
    }
  }

  /** After an activity finishes the first season, Cal says the calendar is open. */
  private async finishMission(id: MissionId) {
    if (!this.completeMission(id)) return;
    const { g } = this;
    this.talkView = conversationView(CAL.x + 0.65, CAL.z);
    g.ui.dataset.seasonsCal = "";
    try {
      await g.say("narrator", "Wow! You made this season beautiful!", "すごい！ この きせつが きれいに なったね！");
      await g.say("narrator", "Now you can visit any month. Talk to me!", "これで どの つきにも いけるよ。はなしかけてね！");
    } finally {
      delete g.ui.dataset.seasonsCal;
    }
  }

  private problemAt(drawing: Drawing, en: string, ja: string): DrawingProblem {
    const b = drawingBounds(drawing);
    return { en, ja, at: [b.minX + b.w / 2, b.minY + b.h / 2] };
  }

  private async weatherTalk() {
    const { g } = this;
    const town = this.town!;
    const season = seasonOfMonth(this.save.month);
    const near = { x: SUNNY.x + 1.15, z: SUNNY.z + 1.5 };
    if (Math.hypot(g.player.position.x - near.x, g.player.position.z - near.z) > 1) await g.player.go(near.x, near.z);
    g.player.faceTo(SUNNY.x, SUNNY.z);
    this.talkView = conversationView(SUNNY.x + 0.2, SUNNY.z);
    g.ui.dataset.seasonsSunny = "";
    if (!this.save.missions.includes("weather")) {
      await g.say("narrator", "Hi! I'm Sunny the Weather Robot!", "やあ！ ぼくは てんきロボットの サニーだよ！");
      await g.say("narrator", "Draw the weather, and I'll make it real!", "てんきを かいてね。ほんとうの てんきに するよ！");
    }
    const kind = await shopMenu(g.ui, ["What weather do you want?", "どんな てんきに する？"],
      WEATHER_KINDS.map((value) => ({ value, test: `seasons-weather-${value}`, label: WEATHER_LABEL[value] })),
      { cancel: ["Not now", "またね"] });
    if (!kind) return;
    if (!weatherAllowed(kind, season, this.freeWeather)) {
      await g.say("narrator", `It's ${seasonName(season).toLowerCase()}. It's too warm for snow! Try it in winter.`, "ゆきは ふゆに ふるよ。ふゆに やってみよう！");
      return;
    }
    const [en, ja] = WEATHER_DRAW[kind];
    const spot = townDrawSpot(`seasons-weather-${kind}`, SUNNY, conversationView(SUNNY.x + 0.2, SUNNY.z));
    const out = kind === "rain"
      ? await g.drawFree(spot, {
        title: `Rain · <span class="word">${en}</span>`, ja, say: en,
        validate: (drawing) => acceptRainDrawing(artFromDrawing(drawing)) ? null
          : this.problemAt(drawing, "Draw lots of raindrops!", "あめの つぶを たくさん かこう！")
      })
      : await g.drawFor(kind, spot, { strict: true, allowCancel: true });
    if (!out) return;
    this.save.weatherDrawings[kind] = artFromDrawing(out.drawing);
    this.save.weather = kind;
    this.applyMonth(this.save.month);
    // A wide view while the weather changes, then back to Sunny for the question.
    this.talkView = null;
    town.weather.setWeather(kind, this.save.weatherDrawings);
    this.persist();
    g.markDrawingSaved();
    await wait(3);
    this.talkView = conversationView(SUNNY.x + 0.2, SUNNY.z);
    await g.say("narrator", "How's the weather?", "どんな てんき？");
    await this.ask({ kind: "command", options: [WEATHER_ANSWER[kind]], question: { who: "narrator", en: "How's the weather?", ja: "どんな てんき？" }, briefRetry: true });
    await g.say("narrator", "That's right! Thank you!", "そうだね！ ありがとう！");
    delete g.ui.dataset.seasonsSunny;
    await this.finishMission("weather");
  }

  private async create(creator: Creator) {
    const { g } = this;
    if (creator.kind !== "mountain") {
      const { x, z } = creator.stand;
      if (Math.hypot(g.player.position.x - x, g.player.position.z - z) > 1.2) await g.player.go(x, z);
    }
    if (creator.kind === "mountain") await this.drawMountain(creator.index);
    else if (creator.kind === "house") await this.buildHouse(creator.index);
    else await this.drawTree(creator.index);
  }

  private async drawMountain(index: number) {
    const { g } = this;
    const spot = townDrawSpot(`seasons-mountain-${index}`, { x: [-13, 0, 9][index], z: -6.4 }, WIDE_VIEW);
    const out = await g.drawFor("mountain", spot, { strict: true, allowCancel: true });
    if (!out) return;
    this.save.mountains[index] = artFromDrawing(out.drawing);
    this.town?.syncDrawings(this.save);
    this.persist();
    g.markDrawingSaved();
    g.hud.say("What a big mountain!", "おおきな やまだね！");
    await wait(1.5);
    await this.finishMission("mountain");
  }

  private async buildHouse(index: number) {
    const { g } = this;
    const lot = this.creatorFor("house") && this.town?.openCreators().find((c) => c.kind === "house" && c.index === index);
    if (!lot) return;
    const { x, z } = lot.stand;
    const view = townView({ x, z: z - 1.6 }, { up: 3.4, back: 7.2, lookUp: 1.1 });
    const result = await this.houseDesigner.run(townDrawSpot(`seasons-house-${index}`, { x, z }, view), seasonOfMonth(this.save.month), snowUniform.value);
    if (!result) return;
    const parts: HouseDesign["parts"] = {};
    for (const key of ["walls", "roof", "door", "windows"] as const) {
      const art: Art | null = result.parts[key];
      if (art) parts[key] = art;
    }
    const { w, h, d } = result.model.size;
    this.save.houses[index] = { parts, params: { width: w, height: h, depth: d } };
    this.town?.syncDrawings(this.save, { index, model: result.model });
    this.persist();
    this.talkView = view;
    g.hud.say("Your house is ready! Walk to the door!", "いえが できたよ！ ドアまで あるいてみよう！", 3200);
    await wait(2);
    await this.finishMission("house");
  }

  private async drawTree(index: number) {
    const { g } = this;
    const season = seasonOfMonth(this.save.month);
    const spot = this.town!.openCreators().find((c) => c.kind === "tree" && c.index === index)!.stand;
    const at = townDrawSpot(`seasons-tree-${index}`, { x: spot.x, z: spot.z - 1.25 });
    const title = treePrompt(season);
    for (;;) {
      const out = season === "winter"
        ? await g.drawFree(at, {
          title: `Tree · <span class="word">${title}</span>`, ja: "はっぱの ない ふゆの きを かこう！", say: title,
          validate: (drawing) => bareWinterTree(artFromDrawing(drawing)) ? null
            : this.problemAt(drawing, "Draw a tree with bare branches!", "はっぱの ない えだを かこう！")
        })
        : await g.drawFor("tree", at, { strict: true, allowCancel: true });
      if (!out) return;
      const art = artFromDrawing(out.drawing);
      if (season !== "winter" && !treeColourFits(art, season)) {
        await g.say("narrator", ...TREE_HINT[season]);
        continue;
      }
      this.save.trees[index][season] = art;
      break;
    }
    this.town?.syncDrawings(this.save);
    this.persist();
    g.markDrawingSaved();
    g.hud.say(`A beautiful ${season} tree!`, `きれいな ${seasonJapanese(season)}の き！`);
    await wait(1.5);
    await this.finishMission("tree");
  }

  /** Make a fresh state snapshot for debug stats and the browser harness. */
  state() {
    const project = (point: THREE.Vector3) => {
      const p = this.g.engine.toScreen(point);
      return p && p.x >= 0 && p.x < window.innerWidth && p.y >= 0 && p.y < window.innerHeight ? p : null;
    };
    const star = this.star;
    const starHere = this.active ? this.canWalk : this.g.seasonsBusReady;
    return {
      stage: this.stage, prompt: this.prompt, travelProgress: this.travelProgress,
      star: star && starHere ? project(star.position) : null,
      stop: this.town && this.canWalk ? project(this.returnPoint) : null,
      month: this.save.month, visited: this.save.visited, firstJourneyDone: this.save.firstJourneyDone,
      calendarUnlocked: this.save.calendarUnlocked, missions: [...this.save.missions],
      defaultDrawCalls: this.defaultDrawCalls, camera: this.talkView ? "conversation" : "wide",
      skyFraction: DEFAULT_SKY_FRACTION,
      season: seasonOfMonth(this.save.month), weather: this.save.weather, activity: this.activity,
      freeWeather: this.freeWeather, panorama: this.panorama,
      house: this.houseDesigner.state(),
      town: this.town?.state() ?? null,
      weatherState: this.town?.weather.state() ?? null,
      saved: {
        mountains: this.save.mountains.map((art) => !!art),
        houses: this.save.houses.map((house) => !!house),
        trees: this.save.trees.map((tree) => Object.keys(tree)),
        weatherDrawings: Object.keys(this.save.weatherDrawings)
      }
    };
  }
}
