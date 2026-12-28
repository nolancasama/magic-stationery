/**
 * Autumn's world in town and in the valley (2026-12-28): where each resident waits at each stage, the crops at
 * the farm, Momo's clothes stall, the scarves everyone wears after Emi's request, and who comes along into
 * Waterfall Valley. The story (index.ts) owns the conversations; this keeps people and props in step with the save.
 */
import type { Object3D } from "three";
import type { Character } from "../../../world/characters.ts";
import { AutumnCrops } from "../../autumn/harvest.ts";
import { ClothesStall, STALL_FRONT, STALL_KEEPER, type ScarfDesign, wearScarf } from "../../autumn/clothes.ts";
import { VALLEY_SPOTS } from "../../autumn/valleyLayout.ts";
import { TRAIL_RETURN } from "../../autumn/trail.ts";
import { FARM } from "../../layout.ts";
import { SceneAssets } from "../../scenery.ts";
import type { Seat, XZ } from "../../spring/api.ts";
import { moveTo, reachableSpot } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { atLeastAutumn, autumnAvailable, autumnBorrowedResident, autumnStage, delivered, EMI, HARU, HARVEST_ORDERS,
  MOMO, PRODUCE, produceKey, REN, type AutumnStage, type Produce } from "./progress.ts";

/** Ren waits beside the trail mouth on the lake's north shore (the sign is just west of it). */
export const TRAIL_MOUTH: Seat = { x: 30.6, z: -25.0, look: { x: 32.2, z: -30 } };
const look = (x: number, z: number, at: XZ): Seat => ({ x, z, look: at });
const FARM_SOUTH = FARM.maxZ + 1.25;
/** Harvest customers stand on the path south of the farm, looking at the beds. */
export const HARVEST_SPOTS: Record<string, Seat> = {
  [EMI]: look(FARM.minX + 2.2, FARM_SOUTH, { x: FARM.minX + 2.2, z: -12 }),
  [REN]: look(FARM.minX + 4.6, FARM_SOUTH + 0.2, { x: FARM.minX + 4.6, z: -12 }),
  [HARU]: look(FARM.minX + 7, FARM_SOUTH, { x: FARM.minX + 7, z: -12 })
};
const LAKESIDE: Seat = look(24.4, -8.1, { x: 30, z: -16 });
const FARMYARD: Seat = look(FARM.minX + 5.2, FARM_SOUTH + 0.4, { x: FARM.minX + 5.2, z: -12 });
const BY_THE_STALL: Seat = look(STALL_FRONT.x - 1.1, STALL_FRONT.z + 0.2, STALL_KEEPER);

export function savedScarf(ctx: StoryContext): ScarfDesign | null {
  const art = ctx.save.creations["autumn-scarf"];
  const colour = ctx.progress.data?.scarfColour;
  return art ? { colour: typeof colour === "string" && /^#[0-9a-f]{6}$/i.test(colour) ? colour : "#c0392b", art } : null;
}

/** The current harvest order (null when all are delivered). */
export function currentOrder(ctx: StoryContext) {
  return HARVEST_ORDERS[delivered(ctx.progress).length] ?? null;
}

/** How many of the current order are in the child's basket. */
export function pickedCount(ctx: StoryContext) {
  const n = Number(ctx.progress.data?.picked ?? 0);
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

export class AutumnLife {
  private stage?: AutumnStage;
  private readonly assets = new SceneAssets();
  private crops?: AutumnCrops;
  private stall?: ClothesStall;
  private cast: string[] = [];
  private scarf?: ScarfDesign | null;
  private readonly scarfed = new Set<Character>();
  private readonly produceArt = new Map<Produce, unknown>();
  private checkpointTried = false;

  constructor(private readonly ctx: StoryContext) {}

  get world() { return this.crops; }
  get people() { return this.cast.map(this.ctx.resident); }

  sync() {
    const { ctx } = this;
    if (!autumnAvailable(ctx.season, ctx.save)) {
      if (this.stage) this.dispose();
      return;
    }
    if (ctx.progress.stage === "start") ctx.progress.stage = "arrival";
    const stage = autumnStage(ctx.progress);
    const changed = this.stage !== stage;
    this.stage = stage;
    this.syncProps(stage);
    if (changed) {
      this.cast = [REN, EMI, HARU, "house-lot-3", "house-lot-4"].filter((id) => autumnBorrowedResident(ctx.season, ctx.save, id));
      if (atLeastAutumn(stage, "clothes")) this.cast.push(MOMO);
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
      if (!ctx.g.seasons?.inValley) this.layout(stage);
    }
    this.syncScarves(stage);
  }

  private syncProps(stage: AutumnStage) {
    const { ctx } = this;
    const town = ctx.town;
    if (atLeastAutumn(stage, "harvest")) {
      if (!this.crops) {
        this.crops = new AutumnCrops(this.assets);
        town.root.add(this.crops.root);
        town.spring.setFarmPlantsVisible(false);
      }
      const order = currentOrder(ctx);
      for (const produce of PRODUCE) {
        const art = ctx.save.creations[produceKey(produce)] ?? null;
        if (this.produceArt.get(produce) !== art) {
          this.produceArt.set(produce, art);
          this.crops.setArt(produce, art);
        }
        const picked = order?.produce === produce && ctx.progress.data?.orderTaken === produce ? pickedCount(ctx) : 0;
        if (this.crops.pickedCount(produce) !== picked) this.crops.setPicked(produce, picked);
      }
    }
    if (atLeastAutumn(stage, "clothes") && !this.stall) {
      this.stall = new ClothesStall(this.assets);
      town.root.add(this.stall.root);
      town.storyObstacles = this.stall.obstacles();
      town.rebuildNav();
    }
    const scarf = savedScarf(ctx);
    if (this.stall && (scarf?.art !== this.scarf?.art || scarf?.colour !== this.scarf?.colour)) this.stall.setDesign(scarf);
  }

  private syncScarves(stage: AutumnStage) {
    const design = atLeastAutumn(stage, "finale") ? savedScarf(this.ctx) : null;
    if (design?.art === this.scarf?.art && design?.colour === this.scarf?.colour && this.scarfed.size) return;
    this.scarf = design;
    for (const person of this.scarfed) wearScarf(person, null);
    this.scarfed.clear();
    if (!design) return;
    // Everyone wears one, each in their own cloth colour; the child's own is the drawn design.
    const people = [...this.people, this.ctx.g.player];
    people.forEach((person, i) => {
      wearScarf(person, person === this.ctx.g.player || i === 1 ? design : { colour: ["#2e86c1", "#e67e22", "#27ae60", "#8e44ad", "#c0392b"][i % 5], art: design.art });
      this.scarfed.add(person);
    });
  }

  /** Put the cast where the stage wants them (in town). */
  layout(stage: AutumnStage) {
    const spots = this.spots(stage);
    for (const id of this.cast) {
      const spot = spots[id];
      if (spot) this.place(this.ctx.resident(id), spot);
    }
  }

  private spots(stage: AutumnStage): Record<string, Seat> {
    switch (stage) {
      case "arrival": return { [REN]: TRAIL_MOUTH, [EMI]: LAKESIDE, [HARU]: FARMYARD };
      case "trail": case "waterfall": return { [REN]: TRAIL_MOUTH, [EMI]: LAKESIDE, [HARU]: FARMYARD };
      case "harvest": return HARVEST_SPOTS;
      case "clothes": return { [EMI]: look(STALL_FRONT.x, STALL_FRONT.z, STALL_KEEPER), [MOMO]: STALL_KEEPER as Seat, [REN]: LAKESIDE, [HARU]: FARMYARD };
      case "finale": return { [REN]: TRAIL_MOUTH, [EMI]: look(TRAIL_MOUTH.x - 1.4, TRAIL_MOUTH.z + 0.6, TRAIL_MOUTH.look), [HARU]: look(TRAIL_MOUTH.x - 2.8, TRAIL_MOUTH.z + 0.9, TRAIL_MOUTH.look), [MOMO]: STALL_KEEPER as Seat };
      case "complete": return { [REN]: LAKESIDE, [EMI]: BY_THE_STALL, [HARU]: FARMYARD, [MOMO]: STALL_KEEPER as Seat };
    }
  }

  private place(person: Character, spot: Seat) {
    const nav = this.ctx.town.nav;
    const safe = nav.collides(spot.x, spot.z, person.radius) ? reachableSpot(nav, spot, TRAIL_RETURN, person.radius) ?? spot : spot;
    moveTo(person, { ...spot, ...safe });
    person.holdPosition = true;
  }

  ready(id: string) {
    const person = this.ctx.resident(id);
    return person.root.visible && !person.moving;
  }

  // ───────────── the valley ─────────────

  /** Residents who come along into the valley at this stage, and where they stand. */
  valleyCast(): { id: string; at: Seat }[] {
    const stage = this.stage ?? "arrival";
    if (stage === "trail") return [{ id: REN, at: { x: -0.6, z: 32.6, look: { x: 0.6, z: 36 } } }];
    if (stage === "waterfall") return [{ id: REN, at: VALLEY_SPOTS.guide }];
    if (stage === "finale") {
      return this.cast.map((id, i) => ({ id, at: VALLEY_SPOTS.gathering[i % VALLEY_SPOTS.gathering.length] }));
    }
    if (stage === "complete") {
      const spots = [VALLEY_SPOTS.mapleView, VALLEY_SPOTS.rockView, VALLEY_SPOTS.pavilion, VALLEY_SPOTS.gathering[1]];
      return this.cast.filter((id) => id !== MOMO).slice(0, 4).map((id, i) => ({ id, at: spots[i] }));
    }
    return [];
  }

  enterValley() {
    const seasons = this.ctx.g.seasons;
    if (!seasons) return;
    seasons.bringToValley(this.valleyCast().map(({ id, at }) => ({ person: this.ctx.resident(id), at: { x: at.x, z: at.z, look: at.look } })));
  }

  // ───────────── harvest ─────────────

  sceneryTargets(): Object3D[] {
    const order = currentOrder(this.ctx);
    if (this.stage !== "harvest" || !order || this.ctx.progress.data?.orderTaken !== order.produce || !this.crops) return [];
    if (pickedCount(this.ctx) >= order.count) return [];
    return this.crops.pickables(order.produce);
  }

  // ───────────── debug checkpoints ─────────────

  /** Checkpoints that start in the valley walk the child up the trail once the town is ready. */
  update() {
    const { ctx } = this;
    const id = ctx.progress.data?.debugPlacement;
    if (typeof id !== "string" || this.checkpointTried || ctx.busy || !ctx.g.canInteractInSeasons) return;
    if (ctx.g.storage?.getItem("ms.debug.sandbox") !== "1" || new URLSearchParams(window.location.search).get("debug") !== "1") return;
    this.checkpointTried = true;
    const data = ctx.progress.data!;
    delete data.debugPlacement;
    ctx.persist();
    if (id === "autumn-harvest") { moveTo(ctx.g.player, look(FARM.minX + 3.4, FARM.maxZ + 2.2, { x: FARM.minX + 3.4, z: -12 })); return; }
    if (id === "autumn-arrival") { moveTo(ctx.g.player, look(TRAIL_MOUTH.x - 1.6, TRAIL_MOUTH.z + 2.4, TRAIL_MOUTH)); return; }
    ctx.g.seasons?.storyEnterValley();
  }

  dispose() {
    const { ctx } = this;
    for (const person of this.scarfed) wearScarf(person, null);
    this.scarfed.clear();
    this.scarf = undefined;
    this.crops?.dispose();
    this.crops = undefined;
    this.produceArt.clear();
    if (this.stall) {
      this.stall.root.removeFromParent();
      this.stall = undefined;
      ctx.town.storyObstacles = [];
      ctx.town.rebuildNav();
    }
    ctx.town.spring.setFarmPlantsVisible(true);
    this.assets.dispose();
    for (const id of this.cast) ctx.resident(id).holdPosition = false;
    this.cast = [];
    this.stage = undefined;
  }
}
