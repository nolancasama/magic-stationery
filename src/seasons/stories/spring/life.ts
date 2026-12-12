import type { Object3D } from "three";
import type { Art } from "../../../draw/art.ts";
import type { Character } from "../../../world/characters.ts";
import type { Seat, SpringWorld } from "../../spring/api.ts";
import { HanamiScenery } from "../hanami/scenery.ts";
import { picnicWeather } from "../hanami/flow.ts";
import { HOUSE_STORY_IDS } from "../ids.ts";
import type { StoryContext } from "../types.ts";
import { SPRING_STAGES, springStage, type SpringStage } from "./progress.ts";
import { foodForSpring, fraction, moveTo, sit, walkTo } from "./world.ts";

export const FARMER = "spring-farmer";
export const [EMI, REN] = HOUSE_STORY_IDS;
export const ARRIVING_RESIDENTS = [EMI, REN] as const;
const atLeast = (stage: SpringStage, checkpoint: SpringStage) =>
  SPRING_STAGES.indexOf(stage) >= SPRING_STAGES.indexOf(checkpoint);
const lives = new WeakMap<SpringWorld, SpringLife>();

export function springSceneryState(world: SpringWorld) {
  return lives.get(world)?.state() ?? {
    signs: false, picnic: 0, strawberries: { art: false, growth: 0, picked: 0 }
  };
}

export class SpringLife {
  readonly farmer: Character;
  readonly residents: Character[];
  readonly people: Character[];
  private props?: HanamiScenery;
  private readonly umbrellas: Object3D[] = [];
  private stage?: SpringStage;
  private inSpring = false;
  private picnicCount = 0;
  private strawberries = { art: false, growth: 0, picked: 0 };
  private hasSigns = false;
  private weatherDry?: boolean;
  private strollTime = 0;
  private stroll = 0;
  private walking = false;
  private generation = 0;

  constructor(private readonly ctx: StoryContext) {
    this.farmer = ctx.resident(FARMER);
    this.residents = ARRIVING_RESIDENTS.map(ctx.resident);
    this.people = [...this.residents, this.farmer];
    lives.set(ctx.town.spring, this);
  }

  sync() {
    const { ctx } = this;
    const world = ctx.town.spring;
    const stage = springStage(ctx.progress);
    const inSpring = ctx.season === "spring";
    const firstInSpring = inSpring && !this.inSpring;
    const changed = stage !== this.stage || inSpring !== this.inSpring;
    this.inSpring = inSpring;

    const signs = atLeast(stage, "houses");
    if (this.hasSigns !== signs || this.stage === undefined) {
      world.setSigns(signs);
      this.hasSigns = signs;
    }
    const picnic = inSpring && atLeast(stage, "picnic");
    if (picnic !== (this.picnicCount > 0)) {
      const items = picnic ? foodForSpring(ctx.save, ctx.g.storage ?? undefined).picnic : null;
      world.setPicnic(items);
      this.picnicCount = items?.length ?? 0;
    }
    if (changed) {
      const art = inSpring ? ctx.save.creations["spring-strawberry"] ?? null : null;
      this.setStrawberries(art, art ? fraction(ctx.progress.data?.growth) || 0.2 : 0,
        art ? fraction(ctx.progress.data?.picked) : 0);
    }

    if (!inSpring && changed) {
      this.generation++;
      this.walking = false;
      this.weatherDry = undefined;
      this.cover(false);
      // Return the two residents to house life when another season takes over.
      this.residents.forEach((person, index) => {
        const home = ctx.town.lots.slots[index].home;
        person.stop();
        person.standUp();
        person.setBase("idle");
        if (home) person.place(home.idle.x, home.idle.z);
      });
    }
    if (firstInSpring || (changed && stage === "arrival" && inSpring)) this.restorePositions(stage);
    if (inSpring && changed && stage === "complete") {
      this.strollTime = 0;
      this.weatherDry = undefined;
    }
    this.stage = stage;
  }

  setStrawberries(art: Art | null, growth: number, picked: number) {
    this.ctx.town.spring.setStrawberries(art, growth, picked);
    this.strawberries = { art: !!art, growth, picked };
  }

  state() {
    return { signs: this.hasSigns, picnic: this.picnicCount, strawberries: { ...this.strawberries } };
  }

  private restorePositions(stage: SpringStage) {
    const { ctx } = this;
    const spots = ctx.town.spring.spots();
    moveTo(this.farmer, atLeast(stage, "arrivals") ? spots.farmField : spots.farmerStart);
    if (!atLeast(stage, "sakura")) return;
    this.residents.forEach((person, index) => {
      const lot = ctx.town.lots.slots[index];
      person.root.visible = true;
      if (lot.home) {
        lot.home.residentDoor = false;
        lot.phase = "outside";
        person.place(lot.home.idle.x, lot.home.idle.z);
      }
    });
    if (stage === "hanami-rain" && ctx.progress.data?.hanamiRainStarted && !ctx.progress.data.hanamiCleared) {
      this.people.forEach((person, index) => {
        moveTo(person, spots.shelter[index]);
        person.setBase("sad");
      });
      this.cover(true);
    } else if (atLeast(stage, "picnic")) {
      const people = stage === "complete" ? this.residents : this.people;
      people.forEach((person, index) => sit(person, spots.picnic[index]));
    }
  }

  cover(open: boolean) {
    this.people.forEach((person, index) => {
      let umbrella = this.umbrellas[index];
      if (open && !umbrella) {
        this.props ??= new HanamiScenery(this.ctx.town.scene);
        umbrella = this.umbrellas[index] = this.props.umbrella();
        umbrella.position.set(0, 0.3, 0);
      }
      if (open) person.hand.add(umbrella);
      else umbrella?.removeFromParent();
    });
  }

  async walk(people: Character[], destinations: Seat[], sad = false) {
    await Promise.all(people.map(async (person, index) => {
      const destination = destinations[index];
      if (!destination) return;
      person.root.visible = true;
      person.standUp();
      person.setBase("idle");
      await walkTo(person, destination);
      person.setBase(sad ? "sad" : "idle");
    }));
  }

  sitForPicnic() {
    const { picnic } = this.ctx.town.spring.spots();
    this.people.forEach((person, index) => sit(person, picnic[index]));
  }

  update(dt: number) {
    const { ctx } = this;
    if (!this.inSpring || this.stage !== "complete" || ctx.busy || this.walking) return;
    const dry = picnicWeather(ctx.weather);
    const changed = dry !== this.weatherDry;
    this.weatherDry = dry;
    this.strollTime += dt;
    if (this.strollTime < 9 && !(changed && !dry) && !(changed && this.stroll > 0)) return;
    this.strollTime = 0;
    this.stroll++;
    const spots = ctx.town.spring.spots();
    const generation = this.generation;
    this.walking = true;
    this.cover(!dry);
    this.umbrellas[2]?.removeFromParent();
    const farm = spots.harvest[(this.stroll - 1) % spots.harvest.length] ?? spots.farmField;
    const farmer = walkTo(this.farmer, farm).then((reached) => {
      if (reached && generation === this.generation) this.farmer.emote("bow");
    });
    const residents = this.residents.map(async (person, index) => {
      const bench = dry && (this.stroll + index) % 2 === 1 ? spots.benches[index] : undefined;
      const destination = bench ?? (dry ? spots.riverbank[index] : spots.shelter[index]);
      if (!destination) return;
      person.setBase("idle");
      if (await walkTo(person, destination) && bench && generation === this.generation) sit(person, bench, 0.42);
    });
    void Promise.all([farmer, ...residents]).finally(() => {
      if (generation === this.generation) this.walking = false;
    });
  }

  dispose() {
    this.generation++;
    for (const person of this.people) person.stop();
    this.props?.dispose();
  }
}
