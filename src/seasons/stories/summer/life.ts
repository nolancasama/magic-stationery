import type { CanvasTexture } from "three";
import type { Art } from "../../../draw/art.ts";
import { canvasTexture } from "../../../draw/artTexture.ts";
import { load } from "../../../game/save.ts";
import { displayOrder } from "../../../game/shopDecor.ts";
import { printCanvas, PRODUCT_COLOURS } from "../../../objects/products.ts";
import type { Character } from "../../../world/characters.ts";
import { animate, animSpeed } from "../../../world/tween.ts";
import { LAKE_ZONE } from "../../layout.ts";
import type { Seat, StallItem, SummerSpots, XZ, YukataDesign } from "../../summer/api.ts";
import { moveTo, reachableSpot, routeReaches, sit, walkTo } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { summerStalls } from "./food.ts";
import { atLeastSummer, EMI, HARU, KEEPERS, REN, summerAvailable, summerBorrowedResident,
  summerPresentation, summerStage, type SummerStage } from "./progress.ts";

const CLOTH = ["#a34e6a", "#327b72", "#784d91", "#a86636", "#455ca5"];
const LAKE_REQUEST = { x: LAKE_ZONE.minX + 0.6, z: LAKE_ZONE.maxZ + 0.25 };
type Shopper = { person: Character; stall: number; seat: Seat; phase: "buy" | "eat"; time: number };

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
  private swimmers = new Map<Character, XZ>();
  private ring?: Art;
  private yukata?: Art;
  private items: StallItem[] = [];
  private shoppers: Shopper[] = [];
  private elapsed = 0;
  private nextShopper = 0;
  private stroll = 0;
  private playerFood = 0;
  private walkingIntoLake = false;
  private opening = false;

  constructor(private readonly ctx: StoryContext) {}

  get people() { return this.cast.map(this.ctx.resident); }
  get locations() { return this.spots ??= this.ctx.town.summer.spots(); }
  get isFestival() { return this.stage === "matsuri" || this.stage === "complete"; }

  private face(point: XZ, look: XZ = this.ctx.town.summer.fireworkSky): Seat {
    return { x: point.x, z: point.z, look };
  }

  private place(person: Character, point: Seat, seated = false) {
    const { nav } = this.ctx.town;
    const from = this.ctx.g.player.position;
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
      this.dress(person, design && ((id === EMI && this.stage !== "complete") || night) ? this.variant(id, index, design) : null);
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
    this.people.forEach((person, index) => {
      if (this.printed.has(person)) return;
      const print = this.prints[index % this.prints.length];
      person.setShirt(print.color, print.map);
      this.printed.add(person);
    });
  }

  private leaveWater() {
    const { ctx } = this;
    const { nav, summer } = ctx.town;
    for (const [person, water] of this.swimmers) {
      summer.setSwimmer(person, false, null);
      if (nav.collides(person.position.x, person.position.z, person.radius)) {
        const entry = this.locations.entry[this.locations.swim.indexOf(water)];
        if (entry) this.place(person, this.face(entry));
      }
    }
    this.swimmers.clear();
  }

  private setSwimmers(entries: [Character, XZ][]) {
    this.leaveWater();
    this.swimmers = new Map(entries);
    this.applySwimmers();
  }

  private applySwimmers() {
    for (const [person, spot] of this.swimmers) this.ctx.town.summer.setSwimmer(person, spot, this.ring ?? null);
  }

  private layout(stage: SummerStage, entering: boolean) {
    const { ctx, locations: spots } = this;
    const { lakeside, evening, open } = summerPresentation(stage);
    const old = this.stage;
    const oldNight = old && summerPresentation(old).evening;
    const atLake = lakeside && ctx.town.summer.lakeBuilt;
    const festivalGround = evening || stage === "complete";
    if (entering || stage === "arrival") {
      this.cast.forEach((id, index) => {
        const person = ctx.resident(id);
        person.root.visible = true;
        this.place(person, this.face({ x: LAKE_REQUEST.x - index * 1.15, z: LAKE_REQUEST.z + (index % 2) * 1.1 }));
      });
    }
    if (festivalGround && (entering || !oldNight || stage === "complete") && !this.opening) {
      this.leaveWater();
      this.cast.forEach((id, index) => {
        const keeper = KEEPERS.findIndex((value) => value === id);
        this.place(ctx.resident(id), keeper >= 0 ? spots.stallKeeper[keeper] : spots.festival[index % spots.festival.length]);
      });
    } else if (atLake && stage !== "complete") {
      const ren = ctx.resident(REN), mio = ctx.resident(KEEPERS[1]);
      const swimRen = stage !== "fireworks";
      if (entering || old === "lake" || old === "arrival" || stage === "swim") {
        this.cast.forEach((id, index) => {
          if (this.walkingIntoLake && (id === REN || id === KEEPERS[1])) return;
          const person = ctx.resident(id);
          const seat = spots.lakeSit[index % spots.lakeSit.length];
          const seated = index >= 2 && id !== KEEPERS[1] && !!seat;
          this.place(person, seated ? seat : spots.lakeShore[index % spots.lakeShore.length] ?? this.face(LAKE_REQUEST), seated);
        });
        if (!this.walkingIntoLake) {
          const entries: [Character, XZ][] = [];
          if (swimRen && spots.swim[0]) entries.push([ren, spots.swim[0]]);
          if (spots.swim[1]) entries.push([mio, spots.swim[1]]);
          this.setSwimmers(entries);
        }
      }
      if (!swimRen && this.swimmers.delete(ren)) {
        ctx.town.summer.setSwimmer(ren, false, null);
        this.place(ren, spots.lakeShore[0] ?? this.face(LAKE_REQUEST));
      }
    }
    if (stage === "complete" && open && ctx.town.summer.lakeBuilt) {
      const swimmers: [Character, XZ][] = [];
      [REN, EMI].forEach((id, index) => { if (spots.swim[index]) swimmers.push([ctx.resident(id), spots.swim[index]]); });
      this.setSwimmers(swimmers);
    }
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
    const ring = ctx.save.creations["summer-ring"];
    if (entering || this.ring !== ring) {
      this.ring = ring;
      ctx.town.summer.setRingDisplay(ring ?? null);
      this.applySwimmers();
    }
    const world = ctx.town.summer;
    const oldCast = this.cast;
    if (changed) {
      this.cast = [REN, EMI, HARU, "house-lot-3", "house-lot-4"].filter((id) => summerBorrowedResident(ctx.season, ctx.save, id));
      if (stage === "lake" || stage === "swim") this.cast.push(KEEPERS[1]);
      if (atLeastSummer(stage, "festival")) this.cast.push(...KEEPERS);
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
    const presentation = summerPresentation(stage);
    const { open, evening } = presentation;
    const wardrobeChanged = !this.stage || summerPresentation(this.stage).evening !== evening
      || (changed && (this.stage === "complete" || stage === "complete"));
    const stalls = presentation.stalls && (stage !== "festival" || ctx.progress.data?.festivalSetUp === true);
    const items = stalls ? summerStalls(ctx.save) : [];
    if (changed || items.length !== this.items.length || items.some((item, i) => item.art !== this.items[i]?.art || item.label !== this.items[i]?.label)) {
      this.items = items;
      if (!this.opening) {
        world.setStalls(stalls ? items : null, open);
        world.setLanterns(stalls);
      }
    }
    if (changed) {
      if (!this.opening) world.setEvening(Number(evening));
      this.spots = world.spots();
      this.layout(stage, entering);
      const newcomers = this.cast.filter((id) => !oldCast.includes(id));
      if (!entering && stage === "festival") newcomers.forEach((id, index) => {
        this.place(ctx.resident(id), this.locations.lakeShore[index + 3] ?? this.face(this.locations.festivalEntry));
      });
      this.stage = stage;
    }
    if (!this.opening && (wardrobeChanged || this.yukata !== ctx.save.creations["summer-yukata"])) {
      this.yukata = ctx.save.creations["summer-yukata"];
      this.updateOutfits(evening);
    }
  }

  async startSwimming() {
    this.spots = this.ctx.town.summer.spots();
    const spots = this.locations;
    const swimmers: [Character, XZ][] = [];
    this.walkingIntoLake = true;
    try {
      await Promise.all([REN, KEEPERS[1]].map(async (id, index) => {
        const person = this.ctx.resident(id);
        const entry = spots.entry[index], water = spots.swim[index];
        if (!entry || !water) return;
        if (id === KEEPERS[1]) {
          // The new summer resident arrives on the shore when the lake opens.
          this.place(person, spots.lakeShore[index] ?? this.face(entry));
        }
        if (await this.walk(person, this.face(entry))) swimmers.push([person, water]);
      }));
      this.setSwimmers(swimmers);
      this.ctx.setStage("swim");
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
    return person.root.visible && !this.swimmers.has(person) && !this.ctx.town.nav.collides(person.position.x, person.position.z, person.radius);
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
          if (design) {
            const target = { x: exit.x - 2.8, z: exit.z - 1 + index * 0.38 };
            const offscreen = reachableSpot(ctx.town.nav, target, person.position, person.radius, undefined,
              (point) => this.offscreen(person, point));
            if (!this.offscreen(person, person.position) && offscreen) await this.walk(person, this.face(offscreen));
            const id = this.cast[index];
            this.dress(person, id ? this.variant(id, index, design) : design);
          }
          if (person === ctx.g.player) {
            await this.walk(person, spots.playerViewing);
            return;
          }
          const keeper = KEEPERS.findIndex((id) => id === this.cast[index]);
          await this.walk(person, keeper >= 0 ? spots.stallKeeper[keeper] : spots.festival[index % spots.festival.length]);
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
    const people = [...this.people, ctx.g.player];
    await Promise.all(people.map((person, i) => {
      const spot = person === ctx.g.player ? spots.playerViewing : spots.viewing[i % spots.viewing.length];
      if (place && !ctx.town.nav.collides(spot.x, spot.z, person.radius)) { moveTo(person, spot); return true; }
      return this.walk(person, spot);
    }));
    return people;
  }

  async buy(index: number) {
    const item = this.items[index], keeper = this.ctx.resident(KEEPERS[index]);
    await this.ctx.say(`guest:${KEEPERS[index]}`, "Here you are!", "はい、どうぞ！");
    keeper.emote("give");
    this.ctx.town.summer.carryFood(this.ctx.g.player, item);
    this.playerFood = 8;
  }

  private stopShopping() {
    for (const { person } of this.shoppers) {
      person.stop();
      this.ctx.town.summer.carryFood(person, null);
    }
    this.shoppers.length = 0;
    if (this.playerFood > 0) this.ctx.town.summer.carryFood(this.ctx.g.player, null);
    this.playerFood = 0;
  }

  update(dt: number) {
    if (!this.stage || this.ctx.busy) return;
    this.elapsed += dt * animSpeed();
    if (this.elapsed < 0.27) return;
    const step = this.elapsed;
    this.elapsed = 0;
    const { ctx, locations: spots } = this;
    const world = ctx.town.summer;
    if (this.playerFood > 0 && (this.playerFood -= step) <= 0) world.carryFood(ctx.g.player, null);
    if (!this.isFestival) {
      this.stroll += step;
      if (atLeastSummer(this.stage, "swim") && this.stroll >= 9 && spots.lakeWalk.length) {
        this.stroll = 0;
        const person = ctx.resident(this.stage === "festival" || this.stage === "stalls" ? KEEPERS[0] : HARU);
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
        trip.phase = "eat";
        trip.time = 3.3;
        void this.walk(person, seat, false).then((arrived) => {
          if (arrived && this.shoppers.includes(trip)) sit(person, this.face(person.position, seat.look));
        });
        return true;
      }
      world.carryFood(person, null);
      person.emote("nod");
      return false;
    });
    this.stroll += step;
    if (this.shoppers.length >= 4 || this.stroll < 3.5) return;
    this.stroll = 0;
    const customers = this.cast.filter((id) => id !== REN && !KEEPERS.some((keeper) => keeper === id)).map(ctx.resident);
    const person = customers.find((candidate) => !this.swimmers.has(candidate) && !this.shoppers.some((trip) => trip.person === candidate));
    if (!person) return;
    const index = this.nextShopper++;
    const stall = index % this.items.length;
    const seat = spots.festival[index % spots.festival.length];
    this.shoppers.push({ person, stall, seat, phase: "buy", time: 0.9 });
    void this.walk(person, spots.stallFront[stall], false);
  }

  dispose() {
    this.stopShopping();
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
    this.cast = [];
    this.stage = undefined;
  }
}
