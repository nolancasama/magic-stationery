import * as THREE from "three";
import { audio } from "../audio/audio.ts";
import type { Game } from "../game/game.ts";
import { SEASONS_MONTH_KEY } from "../game/debug.ts";
import { DOOR_FROM_CENTRE } from "../game/town/busCycle.ts";
import { townView } from "../game/town/common.ts";
import { TownSparkles } from "../game/town/sparkles.ts";
import { h } from "../ui/dom.ts";
import type { AskSpec } from "../ui/ask.ts";
import { BUS_SIGN as MAGIC_BUS_SIGN } from "../world/areas/townLayout.ts";
import type { DrawnBus } from "../world/town/bus.ts";
import { animate, ease, wait } from "../world/tween.ts";
import { CalendarRobot } from "./cal.ts";
import { currentMonth, isMonth, MONTHS, MONTH_PHRASES, monthName, monthPhrase, SEASON_PHRASES, seasonJapanese, seasonMonthNames, seasonName, seasonOfMonth, seasonPhrase, type Month } from "./calendar.ts";
import { ARRIVAL, BUS_SIGN, BUS_STOP, CAL, SUNNY, WIDE_VIEW, conversationView, skyFraction, wideViewFor } from "./layout.ts";
import { completeMission, loadSeasonsSave, resetSeasonsSave, seasonsDefaults, writeSeasonsSave, type MissionId, type SeasonsSave, type Weather } from "./save.ts";
import { SeasonsTown } from "./town.ts";
import { SeasonsTravel } from "./travel.ts";

const DESTINATION = { en: "Where do you want to go?", ja: "どこに いきたい？" };
const BUS_HINT = { en: "Take the bus to Four Seasons Town!", ja: "バスで しきの まちへ いこう！" };
const WEATHER_ICON: Record<Weather, string> = { sun: "☀️", cloud: "☁️", rain: "🌧️", snowflake: "❄️", lightning: "⚡", rainbow: "🌈" };
const WEATHER_NAME: Record<Weather, string> = { sun: "Sunny", cloud: "Cloudy", rain: "Rain", snowflake: "Snow", lightning: "Lightning", rainbow: "Rainbow" };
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

  constructor(private readonly g: Game) {
    this.save = loadSeasonsSave(g.storage ?? undefined, this.suggestedMonth());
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
    `));
  }

  get active() { return this.outsideOriginal; }
  get inputLocked() { return this.busy; }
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
  completeMission(id: MissionId) {
    if (completeMission(this.save, id)) this.persist();
    if (this.town) this.updateObjective();
  }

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
  updateOriginalBus(bus: DrawnBus, x: number, z: number, dt: number) {
    this.originalBus = { bus, x, z };
    if (this.busy) return;
    if (!this.save.firstJourneyDone && !this.g.scripting) this.park(this.originalBus);
    if (!this.g.seasonsBusReady) {
      this.sparkle.hideAll();
      return;
    }
    const door = bus.doorWorld();
    const parked = !this.save.firstJourneyDone;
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
    if (!this.originalBus || !this.g.seasonsBusReady || this.busy) return false;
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
    this.park(at);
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
    player.collide = null;
    player.driveCollide = () => false;
    player.place(door.x, player.position.z, Math.PI);
    player.tuckArms = true;
    const updateHeight = g.engine.onUpdate(() => {
      player.position.y = door.y * THREE.MathUtils.clamp((kerb - player.position.z) / 0.48, 0, 1);
    });
    try {
      await player.walkTo(door.x, door.z - 0.43);
    } finally {
      updateHeight();
      player.tuckArms = false;
      player.collide = collide;
      player.driveCollide = driveCollide;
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
    if (!at || !this.g.seasonsBusReady || this.busy) return;
    const { g } = this;
    this.setBusy(true);
    this.stage = "boarding";
    const x = at.x + DOOR_FROM_CENTRE;
    g.townView = townView({ x, z: at.z + 1 }, { up: 3.1, back: 6.2, dx: 1.4, lookUp: 0.95 });
    try {
      if (!this.save.firstJourneyDone) {
        await g.say("sato", DESTINATION.en, DESTINATION.ja);
        this.prompt = "destination";
        await g.ask({ kind: "command", options: ["wantFourSeasonsTown"], question: { who: "sato", ...DESTINATION }, briefRetry: true });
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
        if (this.save.firstJourneyDone) at.bus.root.visible = false;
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
    try { return await this.g.ask({ ...spec, question: { who: "narrator", en, ja } }); }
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
      this.applyMonth(month);
      if (initial) this.completeMission("cal");
      else this.persist();
      await g.say("narrator", `That's right! Let's make ${season}!`, `せいかい！ ${seasonJapanese(season)}を つくろう！`);
      await g.say("narrator", "Go see Sunny at the weather station!", "てんきの ステーションで サニーに あおう！");
    } finally {
      delete g.ui.dataset.seasonsCal;
      this.updateObjective();
    }
  }

  private updateObjective() {
    if (this.save.missions.includes("cal")) this.g.objective("Meet Sunny!", "サニーに あおう！");
    else this.g.objective("Talk to Cal!", "カルと はなそう！");
  }

  update(dt: number) {
    if (!this.town) return;
    const { g } = this;
    g.player.update(dt);
    const view = this.talkView ?? wideViewFor(g.player.position.x);
    g.focus(view);
    if (!this.busy || this.stage === "arrival") {
      const target = this.save.missions.includes("cal") ? SUNNY : CAL;
      this.showStar(this.town.scene, target.x, target.z, 2.7, dt);
    } else this.sparkle.hideAll();
    if (!this.busy && view === WIDE_VIEW && g.engine.camPos.distanceToSquared(view.pos) < 0.01) {
      this.defaultDrawCalls = g.engine.stats().calls;
    }
  }

  hits(x: number, y: number): boolean {
    if (!this.active) return this.hitsOriginalBus(x, y);
    if (!this.canWalk || !this.town || !this.cal) return false;
    return !!this.g.engine.pick(x, y, [this.cal.root, this.town.sunny, this.town.busStop, ...(this.star ? [this.star] : [])]);
  }

  click(x: number, y: number) {
    const { g, town, cal } = this;
    if (!town || !cal || !g.canWalk) return;
    if (g.engine.pick(x, y, [town.busStop])) {
      void this.returnToOriginal();
      return;
    }
    const sunnyIsNext = this.save.missions.includes("cal");
    const star = this.star;
    if (g.engine.pick(x, y, [cal.root, ...(!sunnyIsNext && star ? [star] : [])])) {
      this.setBusy(true);
      void this.approachCal();
      return;
    }
    if (g.engine.pick(x, y, [town.sunny, ...(sunnyIsNext && star ? [star] : [])])) {
      g.hud.say("Make the weather! Coming soon.", "てんきを つくろう！ もうすぐ できるよ。");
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
      skyFraction: DEFAULT_SKY_FRACTION
    };
  }
}
