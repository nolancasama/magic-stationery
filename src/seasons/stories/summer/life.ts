import type { CanvasTexture } from "three";
import type { Art } from "../../../draw/art.ts";
import { canvasTexture } from "../../../draw/artTexture.ts";
import { load } from "../../../game/save.ts";
import { displayOrder } from "../../../game/shopDecor.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { printCanvas, PRODUCT_COLOURS } from "../../../objects/products.ts";
import { h } from "../../../ui/dom.ts";
import type { Character } from "../../../world/characters.ts";
import { BENCH_SEAT_Y } from "../../../world/town/seats.ts";
import { animate, animSpeed, ease } from "../../../world/tween.ts";
import { LAKE_ZONE } from "../../layout.ts";
import type { Seat, StallItem, SummerSpots, XZ, YukataDesign } from "../../summer/api.ts";
import { moveTo, reachableSpot, routeReaches, sit, walkTo } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { summerStalls } from "./food.ts";
import { SummerMeals } from "./meals.ts";
import { atLeastSummer, EMI, FESTIVAL_KEEPERS, HARU, KEEPERS, REN, SORA, TAKA, summerAvailable, summerBorrowedResident,
  summerPresentation, summerStage, type SummerStage } from "./progress.ts";
import { GOLDFISH_KEY, summerCount } from "./stations.ts";
import { swimPoints, swimTarget } from "./swimmers.ts";

const CLOTH = ["#a34e6a", "#327b72", "#784d91", "#a86636", "#455ca5"];
const LAKE_REQUEST = { x: LAKE_ZONE.minX + 0.6, z: LAKE_ZONE.maxZ + 0.25 };
type Shopper = { person: Character; stall: number; seat: Seat; bench: boolean; phase: "buy" | "seat" | "eat" | "bite"; time: number; bites: number };
type Swimmer = { spot: XZ; next: number };

export function savedYukata(ctx: StoryContext): YukataDesign | null {
  const art = ctx.save.creations["summer-yukata"];
  const { yukataBase, yukataObi } = ctx.progress.data ?? {};
  return art ? { v: 1, art, base: typeof yukataBase === "string" ? yukataBase : "#3f5fa8",
    obi: typeof yukataObi === "string" ? yukataObi : "#e0a33a" } : null;
}

export class SummerLife {
  private stage?: SummerStage;
  private spots?: SummerSpots;
  private cast: string[] = [];
  private dressed = new Set<Character>();
  private printed = new Set<Character>();
  private prints: { map: CanvasTexture; color: string }[] = [];
  private readonly swimmers = new Map<Character, Swimmer>();
  private swimPoints: XZ[] = [];
  private ring?: Art;
  private fish?: Art;
  private yukata?: Art;
  private items: StallItem[] = [];
  private shoppers: Shopper[] = [];
  private customers: Character[] = [];
  private elapsed = 0;
  private nextShopper = 0;
  private stroll = 0;
  private freePlayNight = false;
  private changingLight = false;
  private dayNight?: HTMLButtonElement;
  private walkingIntoLake = false;
  private opening = false;
  private shown = false;
  private lakeOffered = false;
  private checkpoint: string | null = null;
  readonly launches = new Set<Promise<void>>();
  readonly meals: SummerMeals;

  constructor(private readonly ctx: StoryContext) {
    this.meals = new SummerMeals(ctx, () => this.locations.benches);
  }

  get people() { return this.cast.map(this.ctx.resident); }
  get locations() { return this.spots ??= this.ctx.town.summer.spots(); }
  get isFestival() { return this.stage === "matsuri" || this.stage === "complete"; }
  get night() { return !!this.stage && summerPresentation(this.stage, this.freePlayNight).evening; }
  get canOfferLake() {
    const lake = this.ctx.save.geography.lake;
    return this.isFestival && !this.night && !this.lakeOffered && !!lake && lake.cols < 40;
  }

  state() {
    return { ...this.meals.state(), night: this.night, changingLight: this.changingLight, checkpoint: this.checkpoint,
      manualLaunches: summerCount(this.ctx, "manualLaunches"), goldfishBest: summerCount(this.ctx, "goldfishBest"),
      lakeOffered: this.lakeOffered, seated: this.ctx.g.player.seated };
  }

  private face(point: XZ, look: XZ = this.ctx.town.summer.fireworkSky): Seat {
    return { x: point.x, z: point.z, look };
  }

  private place(person: Character, point: Seat, seated = false) {
    const { nav } = this.ctx.town;
    const player = this.ctx.g.player;
    const from = nav.collides(player.position.x, player.position.z, person.radius) ? this.locations.beach : player.position;
    const spot = reachableSpot(nav, point, from, person.radius) ?? reachableSpot(nav, from, from, person.radius);
    if (!spot) return;
    const seat = { ...point, ...spot };
    person.holdPosition = true;
    if (seated) sit(person, seat);
    else moveTo(person, seat);
  }

  private dress(person: Character, design: YukataDesign | null) {
    const world = this.ctx.town.summer;
    if (design) {
      world.setYukata(person, design);
      this.dressed.add(person);
    } else if (this.dressed.delete(person)) world.setYukata(person, null);
  }

  private updateOutfits(night: boolean) {
    const design = savedYukata(this.ctx);
    this.cast.forEach((id, index) => {
      const person = this.ctx.resident(id);
      this.dress(person, design && id !== SORA && id !== TAKA && ((id === EMI && this.stage !== "complete") || night)
        ? this.variant(id, index, design) : null);
    });
    this.dress(this.ctx.g.player, night ? design : null);
  }

  private variant(id: string, index: number, design: YukataDesign) {
    if (id === EMI) return design;
    const color = CLOTH[index % CLOTH.length];
    return { ...design, base: color === design.base ? CLOTH[(index + 1) % CLOTH.length] : color };
  }

  private shirts() {
    const original = load(this.ctx.g.storage);
    const designs = displayOrder(original.graphics.designs.tshirt, original.graphics.shown.tshirt);
    this.prints = designs.map((design) => ({ map: canvasTexture(printCanvas("tshirt", design, 256)),
      color: design.color ?? PRODUCT_COLOURS.tshirt }));
  }

  private printCast() {
    if (!this.prints.length) return;
    this.cast.forEach((id, index) => {
      const person = this.ctx.resident(id);
      if (id === TAKA || this.printed.has(person)) return;
      const print = this.prints[index % this.prints.length];
      person.setShirt(print.color, print.map);
      this.printed.add(person);
    });
  }

  private leaveWater(person?: Character) {
    const { ctx } = this;
    const { nav, summer } = ctx.town;
    for (const swimmer of this.swimmers.keys()) {
      if (person && person !== swimmer) continue;
      summer.setSwimmer(swimmer, false, null);
      this.swimmers.delete(swimmer);
      if (nav.collides(swimmer.position.x, swimmer.position.z, swimmer.radius)) {
        this.place(swimmer, this.locations.beach);
      }
    }
  }

  private occupiedWater(person: Character) {
    const points: XZ[] = [];
    for (const [other, { spot }] of this.swimmers) {
      if (other !== person) points.push(other.position, spot);
    }
    return points;
  }

  private enterWater(person: Character, index: number) {
    const entry = this.locations.swim[index] ?? this.locations.beach;
    const nearest = [...this.swimPoints].sort((a, b) =>
      Math.hypot(a.x - entry.x, a.z - entry.z) - Math.hypot(b.x - entry.x, b.z - entry.z));
    const spot = swimTarget(nearest, this.occupiedWater(person));
    if (!spot) return;
    person.standUp();
    person.holdPosition = true;
    this.ctx.town.summer.setSwimmer(person, spot, this.ring ?? null);
    this.swimmers.set(person, { spot, next: 6 + Math.random() * 6 });
  }

  private keeperSpot(id: string, spots = this.locations): Seat | undefined {
    if (id === SORA) return spots.goldfishKeeper;
    if (id === TAKA) return spots.launchKeeper;
    return spots.stallKeeper[KEEPERS.findIndex((keeper) => keeper === id)];
  }

  private placeKeepers() {
    for (const id of FESTIVAL_KEEPERS) {
      const spot = this.keeperSpot(id);
      if (!spot) continue;
      const keeper = this.ctx.resident(id);
      if (Math.hypot(keeper.position.x - spot.x, keeper.position.z - spot.z) < 0.14) {
        keeper.holdPosition = true;
        keeper.faceTo(spot.look.x, spot.look.z);
      } else this.place(keeper, spot);
    }
  }

  private festivalSpot(id: string, index: number) {
    const spots = this.locations;
    if (id === REN) return this.face(spots.festival[0] ?? spots.gate, spots.gate);
    return spots.festival[index % spots.festival.length] ?? this.face(spots.gate);
  }

  private layout(stage: SummerStage, walkIntoWater = false) {
    const { ctx, locations: spots } = this;
    const { lakeside, evening } = summerPresentation(stage, this.freePlayNight);
    const atLake = lakeside && ctx.town.summer.lakeBuilt;
    const swimmers: readonly string[] = atLake && stage !== "fireworks"
      ? (stage === "complete" ? (this.canOfferLake ? [EMI] : [REN, EMI]) : this.shown ? [REN] : [REN, KEEPERS[1]]) : [];
    this.cast.forEach((id, index) => {
      const person = ctx.resident(id);
      const swim = swimmers.indexOf(id);
      if (swim >= 0) {
        if (!this.walkingIntoLake && !this.swimmers.has(person)) {
          const entry = this.face(spots.entry[swim] ?? spots.beach);
          if (walkIntoWater) {
            this.place(person, spots.lakeSit[swim] ?? spots.beach);
            void this.walk(person, entry, false).then((arrived) => {
              if (arrived && stage === this.stage && !this.night && spots === this.spots) this.enterWater(person, swim);
            });
          } else {
            this.place(person, entry);
            this.enterWater(person, swim);
          }
        }
        return;
      }
      this.leaveWater(person);
      if (this.shown && this.keeperSpot(id)) return;
      if (evening || (this.shown && id === HARU && stage === "stalls")) {
        this.place(person, id === HARU && stage === "stalls" ? this.face(spots.gate, spots.stallFront[0]) : this.festivalSpot(id, index));
      } else if (atLake) {
        const seat = spots.lakeSit[index % spots.lakeSit.length];
        const seated = index >= 2 && id !== HARU && !!seat;
        const shore = stage === "festival" && id === HARU ? spots.beach : spots.lakeShore[index % spots.lakeShore.length];
        this.place(person, seated ? seat : shore ?? spots.beach, seated);
      } else {
        this.place(person, this.face({ x: LAKE_REQUEST.x - index * 1.15, z: LAKE_REQUEST.z + (index % 2) * 1.1 }));
      }
    });
    if (this.shown) this.placeKeepers();
  }

  sync() {
    const { ctx } = this;
    if (!summerAvailable(ctx.season, ctx.save)) {
      if (this.stage) this.dispose();
      return;
    }
    if (ctx.progress.stage === "start") ctx.progress.stage = "arrival";
    const stage = summerStage(ctx.progress);
    const entering = !this.stage;
    const changed = this.stage !== stage;
    const world = ctx.town.summer;
    const ring = ctx.save.creations["summer-ring"];
    if (entering || this.ring !== ring) {
      this.ring = ring;
      world.setRingDisplay(ring ?? null);
      for (const [person, { spot }] of this.swimmers) world.setSwimmer(person, spot, ring ?? null);
    }
    const fish = ctx.save.creations[GOLDFISH_KEY];
    if (this.fish !== fish) {
      this.fish = fish;
      world.setGoldfish(fish ?? null);
    }
    const wasNight = this.night;
    if (changed) {
      this.cast = [REN, EMI, HARU, "house-lot-3", "house-lot-4"].filter((id) => summerBorrowedResident(ctx.season, ctx.save, id));
      this.customers = this.cast.filter((id) => id !== REN).map(ctx.resident);
      if (atLeastSummer(stage, "festival")) this.cast.push(...FESTIVAL_KEEPERS);
      else if (stage === "lake" || stage === "swim") this.cast.push(KEEPERS[1]);
      for (const id of this.cast) {
        const person = ctx.resident(id);
        person.root.visible = true;
        const lot = ctx.town.lots.slots.find((entry) => entry.storyId === id);
        if (lot?.home) {
          lot.phase = "outside";
          lot.home.residentDoor = false;
          person.tuckArms = false;
        }
      }
      if (entering) this.shirts();
      this.printCast();
      this.stopShopping();
    }
    if (changed) this.freePlayNight = false;
    const { open, evening, stalls } = summerPresentation(stage, this.freePlayNight);
    const show = stalls && (stage !== "festival" || ctx.progress.data?.festivalSetUp === true);
    const stallsChanged = show !== this.shown;
    this.shown = show;
    const items = show ? summerStalls(ctx.save) : [];
    if (changed || items.length !== this.items.length || items.some((item, i) => item.art !== this.items[i]?.art || item.label !== this.items[i]?.label)) {
      this.items = items;
      if (!this.opening) {
        world.setStalls(show ? items : null, open);
        world.setLanterns(show);
      }
    }
    this.stage = stage;
    if ((changed || stallsChanged) && !this.opening) {
      if (changed) world.setEvening(Number(evening));
      this.spots = world.spots();
      this.swimPoints = swimPoints(world, ctx.save.geography.lake, this.locations.swim);
      this.layout(stage, !entering && stage === "complete");
    }
    if (show) {
      for (const id of FESTIVAL_KEEPERS) ctx.resident(id).holdPosition = true;
    }
    if (!this.opening && (changed || wasNight !== evening || this.yukata !== ctx.save.creations["summer-yukata"])) {
      this.yukata = ctx.save.creations["summer-yukata"];
      this.updateOutfits(evening);
    }
    if (stage === "complete") this.showDayNight();
    else this.removeDayNight();
  }

  async startSwimming() {
    const { ctx } = this;
    const world = ctx.town.summer;
    this.spots = world.spots();
    const spots = this.locations;
    this.swimPoints = swimPoints(world, ctx.save.geography.lake, spots.swim);
    this.walkingIntoLake = true;
    try {
      await Promise.all([REN, KEEPERS[1]].map(async (id, index) => {
        const person = ctx.resident(id);
        const entry = spots.entry[index];
        if (!entry) return;
        if (id === KEEPERS[1]) {
          this.place(person, spots.lakeShore[index] ?? this.face(entry));
        }
        if (await this.walk(person, this.face(entry))) this.enterWater(person, index);
      }));
      ctx.setStage("swim");
    } finally { this.walkingIntoLake = false; }
  }

  private offscreen(person: Character, point: XZ) {
    const p = this.ctx.g.engine.toScreen(person.position.clone().set(point.x, 0.85, point.z));
    return !p || p.x < -35 || p.x > window.innerWidth + 35 || p.y < -35 || p.y > window.innerHeight + 35;
  }

  async walk(person: Character, spot: Seat, snap = true) {
    const { nav } = this.ctx.town;
    const speed = person.speed;
    try {
      if (routeReaches(nav, person.position, spot, person.radius)) {
        const arrived = await walkTo(person, spot);
        if (arrived || !snap) return arrived;
      }
      const near = reachableSpot(nav, spot, person.position, person.radius);
      if (near && await walkTo(person, { ...spot, ...near })) return true;
      if (snap && !nav.collides(spot.x, spot.z, person.radius) && this.offscreen(person, person.position) && this.offscreen(person, spot)) {
        moveTo(person, spot);
        return true;
      }
      return false;
    } finally { person.speed = speed; }
  }

  ready(id: string) {
    const person = this.ctx.resident(id);
    return person.root.visible && !person.moving && !this.swimmers.has(person)
      && !this.ctx.town.nav.collides(person.position.x, person.position.z, person.radius);
  }

  async offerLake() {
    const { ctx } = this;
    const saved = ctx.save.geography.lake;
    if (!saved || !this.canOfferLake) return;
    this.lakeOffered = true;
    await ctx.say(`guest:${REN}`, "Let's make the lake bigger!", "みずうみを おおきく しよう！");
    const accept = await shopMenu(ctx.g.ui, ["Let's make the lake bigger!", "みずうみを おおきく しよう！"], [
      { value: true, test: "summer-lake-bigger-yes", label: ["Yes", "はい"] },
      { value: false, test: "summer-lake-bigger-no", label: ["Not now", "またね"] }
    ], { cancel: false });
    if (!accept) return;
    const world = ctx.town.summer;
    const result = await world.drawLake(saved);
    if (!result) return;
    this.leaveWater();
    await ctx.cinematic([world.views.lake], 0.75, async () => {
      await world.buildLake(result.params, true);
      ctx.save.geography.lake = result.params;
      ctx.save.creations["summer-lake"] = result.art;
      ctx.persist();
      ctx.g.markDrawingSaved();
      this.spots = world.spots();
      this.swimPoints = swimPoints(world, result.params, this.locations.swim);
      if (this.stage) this.layout(this.stage, true);
    });
  }

  private showDayNight() {
    if (this.dayNight || !this.ctx.g.ui) return;
    this.dayNight = h("button", { type: "button", class: "seasons-view", "data-test": "summer-daynight",
      style: { top: "126px" }, onclick: () => { void this.toggleDayNight(); } });
    this.ctx.g.ui.append(this.dayNight);
    this.labelDayNight();
  }

  private labelDayNight() {
    this.dayNight?.setAttribute("aria-pressed", String(this.night));
    this.dayNight?.replaceChildren(h("span", {}, this.night ? "☀️ Day" : "🌙 Night",
      h("small", { lang: "ja" }, this.night ? "ひる" : "よる")));
  }

  private removeDayNight() {
    this.dayNight?.remove();
    this.dayNight = undefined;
  }

  async toggleDayNight() {
    const { ctx } = this;
    if (this.stage !== "complete" || this.changingLight || ctx.busy || !ctx.g.canInteractInSeasons) return;
    this.changingLight = true;
    const button = this.dayNight;
    if (button) button.disabled = true;
    try {
      await ctx.scene(async () => {
        const night = !this.freePlayNight, world = ctx.town.summer;
        this.stopShopping();
        world.setLanterns(true);
        await animate(3, (t) => world.setEvening(ease.inOut(night ? t : 1 - t)));
        this.freePlayNight = night;
        this.layout("complete", !night);
        this.updateOutfits(night);
        this.labelDayNight();
      });
    } finally {
      this.changingLight = false;
      if (button) button.disabled = false;
    }
  }

  async openFestival() {
    const { ctx, locations: spots } = this;
    const world = ctx.town.summer;
    this.leaveWater();
    this.opening = true;
    try {
      ctx.setStage("evening");
      await ctx.scene(async (camera) => {
        camera.set(world.views.festival, true);
        world.setEvening(0);
        const design = savedYukata(ctx);
        const exit = spots.festivalEntry;
        const change = Promise.all([...this.people, ctx.g.player].map(async (person, index) => {
          const id = this.cast[index];
          const station = this.keeperSpot(id);
          if (station) {
            if (design && id !== SORA && id !== TAKA) this.dress(person, this.variant(id, index, design));
            return;
          }
          if (design) {
            const target = { x: exit.x - 2.8, z: exit.z - 1 + index * 0.38 };
            const offscreen = reachableSpot(ctx.town.nav, target, person.position, person.radius, undefined,
              (point) => this.offscreen(person, point));
            if (!this.offscreen(person, person.position) && offscreen) await this.walk(person, this.face(offscreen));
            this.dress(person, id ? this.variant(id, index, design) : design);
          }
          if (person === ctx.g.player) {
            await this.walk(person, spots.playerViewing);
            return;
          }
          await this.walk(person, this.festivalSpot(id, index));
        }));
        await animate(6, (t) => world.setEvening(t / 2));
        world.setStalls(this.items, true);
        await Promise.all([animate(6, (t) => world.setEvening(0.5 + t / 2)), change]);
      });
    } finally { this.opening = false; }
    ctx.setStage("matsuri");
  }

  /**
   * Everyone to the viewing spots on the shore. `place` (behind the finale's fade) puts them there at once,
   * instead of a long walk that would hold the fireworks back; a spot inside an obstacle falls back to the walk.
   */
  async gatherForFireworks(place = false) {
    this.stopShopping();
    const { ctx, locations: spots } = this;
    this.leaveWater();
    const people = [...this.cast.filter((id) => !this.keeperSpot(id)).map(ctx.resident), ctx.g.player];
    await Promise.all(people.map((person, i) => {
      const spot = person === ctx.g.player ? spots.playerViewing : spots.viewing[i % spots.viewing.length];
      if (place && !ctx.town.nav.collides(spot.x, spot.z, person.radius)) { moveTo(person, spot); return true; }
      return this.walk(person, spot);
    }));
    return people;
  }

  async buy(index: number) {
    const item = this.items[index];
    if (item) await this.meals.order(KEEPERS[index], item);
  }

  private stopShopping() {
    for (const { person } of this.shoppers) {
      person.stop();
      this.ctx.town.summer.carryFood(person, null);
    }
    this.shoppers.length = 0;
  }

  private applyCheckpoint() {
    const { ctx, locations: spots } = this;
    const data = ctx.progress.data;
    const id = data?.debugPlacement;
    if (!data || typeof id !== "string" || ctx.g.storage?.getItem("ms.debug.sandbox") !== "1"
      || new URLSearchParams(window.location.search).get("debug") !== "1") return;
    const { player } = ctx.g;
    let point: Seat | undefined;
    switch (id) {
      case "summer-player-swim": point = spots.swim[0] && this.face(spots.swim[0]); break;
      case "summer-grounds": case "summer-matsuri": point = this.face(spots.gate, spots.stallFront[0]); break;
      case "summer-goldfish-draw": case "summer-goldfish-play": point = spots.goldfishFront; break;
      case "summer-food-order": case "summer-food-carry": point = spots.stallFront[0]; break;
      case "summer-food-eat": point = spots.benches[0]; break;
      case "summer-launch": point = spots.launchFront; break;
      case "summer-finale": point = spots.playerViewing; break;
    }
    if (!point) return;
    moveTo(player, point);
    if (id === "summer-food-eat") this.meals.seatAt(point);
    if ((id === "summer-food-carry" || id === "summer-food-eat") && this.items[0]) {
      ctx.town.summer.carryFood(player, this.items[0]);
      this.meals.hold(this.items[0]);
    }
    this.checkpoint = id;
    delete data.debugPlacement;
    ctx.persist();
  }

  private updateSwimmers(step: number) {
    const world = this.ctx.town.summer;
    let gliding = false;
    for (const [person, swimmer] of this.swimmers) {
      swimmer.next -= step;
      if (Math.hypot(person.position.x - swimmer.spot.x, person.position.z - swimmer.spot.z) > 0.08) gliding = true;
    }
    // One glide at a time keeps other swimmers on the positions checked along its path.
    if (gliding) return;
    for (const [person, swimmer] of this.swimmers) {
      if (swimmer.next > 0) continue;
      swimmer.next = 6 + Math.random() * 6;
      const spot = swimTarget(this.swimPoints, this.occupiedWater(person), Math.floor(Math.random() * this.swimPoints.length),
        { from: person.position, depth: (x, z) => world.lakeDepth(x, z) });
      if (spot) {
        swimmer.spot = spot;
        world.setSwimmer(person, spot, this.ring ?? null);
        return;
      }
    }
  }

  update(dt: number) {
    if (!this.stage) return;
    this.elapsed += dt * animSpeed();
    if (this.elapsed < 0.27) return;
    const step = this.elapsed;
    this.elapsed = 0;
    const { ctx, locations: spots } = this;
    this.meals.updateSeat();
    if (this.dayNight) this.dayNight.disabled = this.changingLight || !ctx.g.canInteractInSeasons;
    if (ctx.busy || this.changingLight) return;
    if (ctx.progress.data?.debugPlacement && ctx.g.canInteractInSeasons) this.applyCheckpoint();
    const world = ctx.town.summer;
    this.updateSwimmers(step);
    if (!this.isFestival) {
      this.stroll += step;
      if (this.stage === "swim" && this.stroll >= 9 && spots.lakeWalk.length) {
        this.stroll = 0;
        const person = ctx.resident(HARU);
        if (!person.moving) {
          const target = spots.lakeWalk[this.nextShopper++ % spots.lakeWalk.length];
          void this.walk(person, this.face(target), false);
        }
      }
      return;
    }
    this.shoppers = this.shoppers.filter((trip) => {
      const { person, seat, stall } = trip;
      if (person.moving) return true;
      if ((trip.time -= step) > 0) return true;
      if (trip.phase === "buy") {
        const front = spots.stallFront[stall];
        if (Math.hypot(person.position.x - front.x, person.position.z - front.z) > 0.8) return false;
        ctx.resident(KEEPERS[stall]).emote("give");
        world.carryFood(person, this.items[stall]);
        trip.phase = "seat";
        void this.walk(person, seat, false);
        return true;
      }
      if (trip.phase === "seat") {
        if (Math.hypot(person.position.x - seat.x, person.position.z - seat.z) < 0.45) {
          const occupied = ctx.g.player.seated && Math.hypot(ctx.g.player.position.x - seat.x, ctx.g.player.position.z - seat.z) < 0.65;
          if (!occupied) sit(person, seat, trip.bench ? BENCH_SEAT_Y : 0);
        }
        trip.phase = "eat";
      } else if (trip.phase === "bite") {
        world.biteFood(person, ++trip.bites);
        if (trip.bites === 3) return false;
        trip.phase = "eat";
        trip.time = 0.55;
        return true;
      }
      person.emote("eat", 0.9);
      trip.phase = "bite";
      trip.time = 0.45;
      return true;
    });
    this.stroll += step;
    if (this.shoppers.length >= 4 || this.stroll < 3.5) return;
    this.stroll = 0;
    const person = this.customers.find((candidate) =>
      !candidate.moving && !this.swimmers.has(candidate) && !this.shoppers.some((trip) => trip.person === candidate));
    if (!person) return;
    const index = this.nextShopper++;
    const stall = index % this.items.length;
    if (!this.items[stall] || this.items[stall].label === "?") return;
    const bench = this.night ? spots.benches[index % spots.benches.length] : spots.benches[index % Math.min(3, spots.benches.length)];
    const seat = bench && !this.shoppers.some((trip) => trip.seat === bench) ? bench : spots.festival[index % spots.festival.length];
    if (!seat) return;
    this.shoppers.push({ person, stall, seat, bench: seat === bench, phase: "buy", time: 0.9, bites: 0 });
    void this.walk(person, spots.stallFront[stall], false);
  }

  dispose() {
    this.stopShopping();
    this.meals.dispose();
    this.removeDayNight();
    if (!this.stage) return;
    const { ctx } = this;
    this.leaveWater();
    for (const person of this.people) {
      person.holdPosition = false;
      person.lookTarget = null;
    }
    for (const person of this.dressed) this.dress(person, null);
    for (const person of this.printed) person.setShirt(null, null);
    this.printed.clear();
    this.prints.forEach(({ map }) => map.dispose());
    this.prints = [];
    ctx.town.summer.setRingDisplay(null);
    ctx.town.summer.setStalls(null, false);
    ctx.town.summer.setLanterns(false);
    ctx.town.summer.setEvening(0);
    if (this.fish) ctx.town.summer.setGoldfish(null);
    this.fish = undefined;
    this.lakeOffered = false;
    this.checkpoint = null;
    this.freePlayNight = false;
    this.shown = false;
    this.spots = undefined;
    this.items = [];
    this.cast = [];
    this.stage = undefined;
  }
}
