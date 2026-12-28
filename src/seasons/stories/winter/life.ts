import type { Character } from "../../../world/characters.ts";
import { wearScarf } from "../../autumn/clothes.ts";
import { savedScarfLook } from "../../town.ts";
import { KAMAKURA_SPOT, LIFT_GATE, LODGE_DOOR, SLED_START, type XZ } from "../../winter/layout.ts";
import { LodgeMeals, seatResident } from "../../winter/lodge/meals.ts";
import { SNOWBALL_PILE } from "../../winter/world.ts";
import { moveTo } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { EMI, HARU, KAI, REN, YUKI, atLeastWinter, winterAvailable, winterMarker, winterStage, winterStart,
  type WinterStage } from "./progress.ts";

export const PLAZA_KAI = { x: -43, z: -15 };
const FIELD_KAI = { x: -40, z: -6 };
const GUESTS = [KAI, EMI, REN, HARU];

export class WinterLife {
  private stage?: WinterStage;
  private readonly scarfed = new Set<Character>();
  private readonly diners: (() => void)[] = [];
  meals?: LodgeMeals;

  constructor(private readonly ctx: StoryContext) {}

  sync() {
    const { ctx } = this;
    if (!winterAvailable(ctx.season, ctx.save)) {
      if (this.stage) this.release();
      return;
    }
    const stage = winterStart(ctx.save);
    if (ctx.progress.stage !== stage) ctx.setStage(stage);
    if (this.stage === stage || this.meals) return;
    this.stage = stage;
    this.refreshScenery();
    const { resort } = ctx.town.winter;
    if (stage === "complete") {
      resort.setLiftRiders([ctx.resident(KAI).look, ctx.resident(HARU).look]);
      resort.setSledders([EMI, REN].map(id => ({ id, look: ctx.resident(id).look })));
    }
    if (stage === "finale") this.evening(1);
    this.layout(stage);
    const scarf = savedScarfLook(ctx.save);
    if (scarf) {
      const ids = atLeastWinter(stage, "ski") ? [...GUESTS, YUKI] : GUESTS;
      for (const person of [ctx.g.player, ...ids.map(id => ctx.resident(id))]) {
        if (this.scarfed.has(person)) continue;
        wearScarf(person, scarf);
        this.scarfed.add(person);
      }
    }
  }

  refreshScenery() {
    const { town, save, season } = this.ctx;
    town.winter.sync(save, season, savedScarfLook(save));
    town.rebuildNav();
  }

  evening(t: number) {
    const { town } = this.ctx;
    town.winter.setEvening(t);
    town.weather.setTimeOfDay(t >= 1 ? "night" : "day");
    town.timeLapse(t > 0 && t < 1 ? 0.62 + t * 0.26 : null);
  }

  private place(id: string, at: XZ, look: XZ) {
    const person = this.ctx.resident(id);
    const [x, z] = this.ctx.town.nav.nearestFree(at.x, at.z);
    moveTo(person, { x, z, look });
    person.root.visible = true;
    person.holdPosition = true;
  }

  private layout(stage: WinterStage) {
    const field = atLeastWinter(stage, "festival");
    const kai = field ? FIELD_KAI : stage === "ski" ? { x: -33.5, z: -23 } : PLAZA_KAI;
    this.place(KAI, kai, field ? KAMAKURA_SPOT : { x: kai.x, z: kai.z + 2 });
    const sled = stage === "sled";
    this.place(EMI, sled ? { x: -50, z: -11.7 } : { x: -39, z: -12 }, SLED_START);
    this.place(REN, sled ? { x: -49, z: -13 } : { x: -40.6, z: -12.4 }, SLED_START);
    this.place(HARU, { x: -44.5, z: -13 }, PLAZA_KAI);
    if (atLeastWinter(stage, "ski")) this.place(YUKI, { x: -46.2, z: -4.6 }, LODGE_DOOR);
    if (stage === "finale") this.gather();
  }

  gather() {
    const centre = { x: KAMAKURA_SPOT.x + 1.5, z: KAMAKURA_SPOT.z + 3 };
    const look = { x: centre.x, z: centre.z + 2 };
    [...GUESTS, YUKI].forEach((id, i) => this.place(id, { x: centre.x + (i - 2) * 1.1, z: centre.z }, look));
    const player = this.ctx.g.player;
    const [x, z] = this.ctx.town.nav.nearestFree(look.x, look.z);
    moveTo(player, { x, z, look: centre });
  }

  enterLodge() {
    const { ctx } = this;
    const seasons = ctx.g.seasons!;
    const lodge = seasons.lodgeWorld!;
    const guests = winterAvailable(ctx.season, ctx.save) ? GUESTS : [];
    seasons.bringToValley([
      { person: ctx.resident(YUKI), at: { ...lodge.keeper, look: lodge.counterFront } },
      ...guests.map((id, i) => ({ person: ctx.resident(id), at: lodge.seats[i] }))
    ]);
    guests.forEach((id, i) => this.diners.push(seatResident(ctx.resident(id), lodge.seats[i])));
    this.meals = new LodgeMeals(ctx, lodge, YUKI, () => {
      if (ctx.season === "winter" && winterStage(ctx.progress) === "lodge") {
        (ctx.progress.data ??= {}).lodgeVisited = true;
        ctx.persist();
      }
    });
  }

  leaveLodge() {
    this.meals?.dispose();
    this.meals = undefined;
    this.diners.splice(0).forEach(stop => stop());
  }

  update() {
    const { ctx } = this;
    const data = ctx.progress.data;
    if (!data || typeof data.debugPlacement !== "string" || ctx.busy || !ctx.g.canInteractInSeasons) return;
    if (ctx.g.storage?.getItem("ms.debug.sandbox") !== "1" || new URLSearchParams(window.location.search).get("debug") !== "1") return;
    const id = data.debugPlacement;
    delete data.debugPlacement;
    ctx.persist();
    const stage = winterStage(ctx.progress);
    if (stage === "finale") return this.gather();
    const marker = winterMarker(ctx.progress, false);
    const at = stage === "ski" ? LIFT_GATE : stage === "lodge" ? LODGE_DOOR : stage === "sled" ? SLED_START
      : id === "winter-snowman" ? SNOWBALL_PILE : marker ? ctx.resident(marker).position : FIELD_KAI;
    const player = ctx.g.player;
    const [x, z] = ctx.town.nav.nearestFree(at.x + 1, at.z + 1.6);
    moveTo(player, { x, z, look: at });
  }

  private release() {
    const { ctx } = this;
    for (const person of this.scarfed) wearScarf(person, null);
    this.scarfed.clear();
    for (const id of [...GUESTS, YUKI]) ctx.resident(id).holdPosition = false;
    const { winter } = ctx.town;
    winter.resort.setLiftRiders([]);
    winter.resort.setSledders([]);
    if (winter.evening) this.evening(0);
    this.stage = undefined;
  }

  dispose() {
    this.leaveLodge();
    if (this.stage) this.release();
  }
}
