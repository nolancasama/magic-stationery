import { Vector3, type Object3D } from "three";
import { artFromDrawing } from "../../../draw/art.ts";
import { drawingBounds, type Drawing } from "../../../draw/drawing.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import type { Speaker } from "../../../ui/dialogue.ts";
import type { DrawingProblem } from "../../../ui/drawPanel.ts";
import type { Character } from "../../../world/characters.ts";
import type { View } from "../../../world/areas/room.ts";
import { PARK } from "../../layout.ts";
import { treeColourFits } from "../../tree.ts";
import { isRiceBall } from "../hanamiGeometry.ts";
import type { Story, StoryContext } from "../types.ts";
import { FAMILY_IDS, FOOD, foodTurn, picnicWeather, waitingFamily } from "./flow.ts";
import { HanamiScenery } from "./scenery.ts";

const CENTER = { x: (PARK.minX + PARK.maxX) / 2, z: (PARK.minZ + PARK.maxZ) / 2 };
const SEATS = [{ x: 6.45, z: -12.5 }, { x: 8.15, z: -12.1 }, { x: 7.3, z: -10.45 }];
const SHELTER = FAMILY_IDS.map((_, i) => ({ x: 3.7, z: -13 + i * 1.15 }));
const PARK_VIEW: View = { pos: new Vector3(6.4, 9, 0.6), look: new Vector3(5.9, 1, -11.9) };
const who = (id: string): Speaker => `guest:${id}`;
const runtimes = new WeakMap<StoryContext, HanamiLife>();

/** Story-local live state only: the save contains stages and the child's artwork. */
class HanamiLife {
  readonly scenery: HanamiScenery;
  readonly family: Character[];
  scripted = false;
  private mode = "";
  private time = 0;
  private routine = 0;
  private umbrellas = false;
  private readonly handProps: Object3D[] = [];
  private closing = 0;
  private walking = false;
  private generation = 0;

  constructor(readonly ctx: StoryContext) {
    this.scenery = new HanamiScenery(ctx.town.scene);
    this.family = FAMILY_IDS.map((id) => ctx.resident(id));
  }

  begin() {
    this.scripted = true;
    this.generation++;
    this.walking = false;
    this.family.forEach((person) => { person.stop(); person.holdPosition = true; });
  }

  resume() {
    this.scripted = false;
    this.mode = "";
    this.sync();
  }

  umbrellasOn(on: boolean) {
    if (on === this.umbrellas) return;
    this.umbrellas = on;
    this.closing = on ? 0 : 0.35;
    for (let i = 0; i < this.family.length; i++) {
      const person = this.family[i];
      if (on) {
        person.emptyHand();
        const umbrella = this.handProps[i] ??= this.scenery.umbrella();
        umbrella.scale.set(1, 1, 1);
        // Keep the canopy upright while the arm swings underneath it.
        person.hand.add(umbrella);
        umbrella.position.set(0, 0.3, 0); // canopy above the head, not in front of the face (2026-12-10 review)
      }
    }
  }

  async walk(shelter: boolean) {
    const destinations = shelter ? SHELTER : SEATS;
    const generation = this.generation;
    await Promise.all(this.family.map(async (person, i) => {
      person.standUp(); person.setBase("idle");
      await person.go(destinations[i].x, destinations[i].z);
      if (generation !== this.generation) return;
      person.faceTo(7.25, -11.65);
      person.setBase(shelter ? "sad" : "idle");
    }));
  }

  sit() {
    for (let i = 0; i < this.family.length; i++) {
      const seat = SEATS[i];
      this.family[i].sitAt(seat.x, seat.z, 7.25, -11.65, 0);
    }
  }

  sync() {
    const { ctx } = this;
    const dry = picnicWeather(ctx.weather);
    const picnic = ctx.season === "spring" && dry && (ctx.progress.done || ctx.progress.stage === "picnic");
    this.scenery.sync(ctx.save.creations, ctx.season, picnic);
    if (this.scripted) return;
    const mode = ctx.season !== "spring" ? "away" : ctx.progress.done ? dry ? "picnic" : "shelter" : ctx.progress.stage;
    if (mode === this.mode) return;
    this.mode = mode;
    this.generation++;
    this.walking = false;
    this.time = 0;
    this.routine = 0;
    for (const person of this.family) { person.stop(); person.standUp(); person.holdPosition = true; person.setBase("idle"); }
    this.umbrellasOn(mode === "shelter" || (mode === "rain" && !dry));
    if (mode === "picnic") this.sit();
    else if (mode === "shelter" || (mode === "rain" && !dry)) {
      void this.walk(true);
    } else if (mode === "start" || mode === "blossoms") {
      this.family.forEach((person) => person.setBase("sad"));
    }
  }

  private readonly seen: Vector3[] = [];

  update(dt: number) {
    this.seen.length = 0;
    this.seen.push(this.ctx.g.player.position);
    for (const person of this.family) if (person.root?.parent && person.position) this.seen.push(person.position);
    this.scenery.update(dt, this.ctx.g.engine.camPos, this.seen);
    if (this.closing > 0) {
      this.closing = Math.max(0, this.closing - dt);
      const width = Math.max(0.05, this.closing / 0.35);
      for (const prop of this.handProps) prop.scale.set(width, 1, width);
      if (this.closing === 0) this.family.forEach((person) => person.emptyHand());
    }
    this.sync();
    if (this.scripted || this.ctx.busy || this.ctx.season !== "spring" || !this.ctx.progress.done) return;
    this.family.forEach((person) => { person.holdPosition = true; });
    if (!picnicWeather(this.ctx.weather) || this.walking) return;
    this.time += dt;
    if (this.time < 5) return;
    this.time = 0;
    if (++this.routine % 3 !== 0) {
      this.family[this.routine % 3].emote(this.routine % 2 ? "nod" : "give", 1);
      return;
    }
    const index = (this.routine / 3 - 1) % 3;
    const person = this.family[index];
    const seat = SEATS[index];
    const generation = this.generation;
    this.walking = true;
    person.standUp();
    void (async () => {
      await person.go(seat.x + (index === 1 ? -0.6 : 0.6), seat.z + 1.15);
      if (generation !== this.generation) return;
      await person.go(seat.x, seat.z);
      if (generation !== this.generation) return;
      person.sitAt(seat.x, seat.z, 7.25, -11.65, 0);
      this.walking = false;
    })();
  }

  dispose() {
    this.generation++;
    this.family.forEach((person) => { person.stop(); person.emptyHand(); });
    this.scenery.dispose();
  }
}

function life(ctx: StoryContext): HanamiLife {
  let runtime = runtimes.get(ctx);
  if (!runtime) { runtime = new HanamiLife(ctx); runtimes.set(ctx, runtime); }
  return runtime;
}

function problem(drawing: Drawing, en: string, ja: string): DrawingProblem {
  const b = drawingBounds(drawing);
  return { en, ja, at: [b.minX + b.w / 2, b.minY + b.h / 2] };
}

async function reuse(ctx: StoryContext, key: string, label: string): Promise<"reuse" | "draw" | null> {
  if (!ctx.save.creations[key]) return "draw";
  return shopMenu(ctx.g.ui, [label, "じぶんの えを つかう？"], [
    { value: "reuse", test: "hanami-reuse", label: ["Use my drawing", "じぶんの えを つかう"] },
    { value: "draw", test: "hanami-redraw", label: ["Draw it again", "もういちど かく"] }
  ], { cancel: ["Not now", "またね"] });
}

async function blossoms(ctx: StoryContext, runtime: HanamiLife) {
  await ctx.say(who(FAMILY_IDS[0]), "It's spring!", "はるだね！");
  await ctx.say(who(FAMILY_IDS[1]), "I want to see cherry blossoms.", "さくらが みたいな。");
  await ctx.say(who(FAMILY_IDS[2]), "I like cherry blossoms.", "さくらが すき。");
  const choice = await reuse(ctx, "hanami-sakura", "Draw a cherry tree!");
  if (!choice) return;
  if (choice === "draw") {
    for (;;) {
      const out = await ctx.g.drawFor("tree", townDrawSpot("seasons-hanami-tree", CENTER, PARK_VIEW), { strict: true, allowCancel: true, color: "#e91e63" });
      if (!out) return;
      const art = artFromDrawing(out.drawing);
      if (!treeColourFits(art, "spring")) {
        ctx.g.markDrawingSaved(); // This rejected drawing is intentionally discarded.
        await ctx.say(who(FAMILY_IDS[1]), "Use pink or white for the cherry blossoms!", "さくらは ピンクか しろで かこう！");
        continue;
      }
      ctx.save.creations["hanami-sakura"] = art;
      ctx.persist(); ctx.g.markDrawingSaved();
      break;
    }
  }
  runtime.scenery.sync(ctx.save.creations, ctx.season, false);
  runtime.family.forEach((person) => { person.setBase("idle"); person.emote("cheer", 2); });
  runtime.scenery.grow();
  await ctx.cinematic([PARK_VIEW], 2);
  ctx.setStage("rain");
  ctx.setWeather("rain");
  runtime.umbrellasOn(true);
  await runtime.walk(true);
}

async function rain(ctx: StoryContext, runtime: HanamiLife) {
  if (ctx.weather !== "rain") ctx.setWeather("rain");
  runtime.umbrellasOn(true);
  await runtime.walk(true);
  const en = "Oh no! It's rainy. I want a sunny day!";
  await ctx.say(who(FAMILY_IDS[0]), en, "あっ、あめだ！ はれてほしいな！");
  if (!await ctx.requestWeather("sun", { who: who(FAMILY_IDS[0]), en, ja: "はれてほしいな！" })) return;
  runtime.umbrellasOn(false);
  await runtime.walk(false);
  ctx.setStage("food", { food: 0 });
}

async function food(ctx: StoryContext) {
  const index = foodTurn(ctx.progress);
  const request = FOOD[index];
  await ctx.say(who(request.resident), request.line, request.ja);
  await ctx.ask({ kind: "command", options: ["hereYouAre"], briefRetry: true,
    question: { who: who(request.resident), en: request.line, ja: request.ja } });
  const key = `hanami-${request.id}`;
  const choice = await reuse(ctx, key, request.line);
  if (!choice) return;
  if (choice === "draw") {
    const spot = townDrawSpot(`seasons-hanami-${request.id}`, CENTER, PARK_VIEW);
    const out = request.id === "rice-ball"
      ? await ctx.g.drawFree(spot, { title: "Draw a rice ball!", ja: "おにぎりを かこう！", say: "Draw a rice ball!",
        validate: (drawing) => isRiceBall(artFromDrawing(drawing)) ? null : problem(drawing,
          "Draw a big, closed round or triangular rice ball!", "おおきく まるか さんかくを かいて、とじよう！") })
      : await ctx.g.drawFor(request.id, spot, { strict: true, allowCancel: true });
    if (!out) return;
    ctx.save.creations[key] = artFromDrawing(out.drawing);
    ctx.persist(); ctx.g.markDrawingSaved();
  }
  await ctx.say(who(request.resident), "Thank you!", "ありがとう！");
  if (index + 1 === FOOD.length) ctx.setStage("picnic");
  else ctx.setStage("food", { food: index + 1 });
}

async function picnic(ctx: StoryContext, runtime: HanamiLife) {
  runtime.umbrellasOn(false);
  await runtime.walk(false);
  runtime.scenery.sync(ctx.save.creations, ctx.season, picnicWeather(ctx.weather));
  runtime.sit();
  await ctx.say(who(FAMILY_IDS[0]), "Let's have a picnic!", "ピクニックを しよう！");
  runtime.family[1].emote("give", 1);
  await ctx.say(who(FAMILY_IDS[1]), "Thank you!", "ありがとう！");
  await ctx.say(who(FAMILY_IDS[2]), "I love spring!", "はるが だいすき！");
  await ctx.ask({ kind: "command", options: ["likeYes"], briefRetry: true,
    question: { who: who(FAMILY_IDS[0]), en: "Do you like cherry blossoms?", ja: "さくらは すき？" } });
  await ctx.say(who(FAMILY_IDS[0]), "You can see cherry blossoms in spring.", "はるには さくらが みられるよ。");
  await ctx.cinematic([PARK_VIEW], 2);
  ctx.complete();
}

export const hanami: Story = {
  id: "hanami",
  residents: [
    { id: FAMILY_IDS[0], name: "Mika", voice: { pitch: 1.04, rate: 0.9 },
      look: { skin: "#e9b590", hair: "#3c2922", hairStyle: "bun", shirt: "#82b8a2", legs: "#4b6388", shoes: "#685043", scale: 1.24 },
      home: SEATS[0], seasons: ["spring"], stroll: false, request: { en: "Help Mika's family have a picnic!", ja: "ミカの かぞくの ピクニックを てつだおう！" } },
    { id: FAMILY_IDS[1], name: "Aki", voice: { pitch: 1.25, rate: 0.92 },
      look: { skin: "#f1c29e", hair: "#49352b", hairStyle: "spiky", shirt: "#f5b858", legs: "#5978b4", shoes: "#a55e48", shorts: true, scale: 0.94 },
      home: SEATS[1], seasons: ["spring"], stroll: false, request: { en: "Help Aki with the spring picnic!", ja: "アキの はるの ピクニックを てつだおう！" } },
    { id: FAMILY_IDS[2], name: "Yui", voice: { pitch: 1.35, rate: 0.88 },
      look: { skin: "#edbe9a", hair: "#302822", hairStyle: "pigtails", shirt: "#df86b1", legs: "#78558f", shoes: "#a44769", skirt: true, extras: ["bows"], scale: 0.85 },
      home: SEATS[2], seasons: ["spring"], stroll: false, request: { en: "Help Yui with the picnic food!", ja: "ユイの ピクニックの たべものを かこう！" } }
  ],
  // Keep sync/update alive in other seasons so the permanent avenue changes its tint.
  available: () => true,
  marker: (ctx) => ctx.season === "spring" ? waitingFamily(ctx.progress) : null,
  async run(ctx, residentId) {
    const runtime = life(ctx);
    runtime.begin();
    try {
      if (ctx.progress.done) {
        await ctx.say(who(residentId), picnicWeather(ctx.weather) ? "I love spring! Thank you!" : "Let's have a picnic on a sunny day!",
          picnicWeather(ctx.weather) ? "はるが だいすき！ ありがとう！" : "はれたら ピクニックを しよう！");
      } else if (residentId !== waitingFamily(ctx.progress)) {
        await ctx.say(who(residentId), "Let's help our family!", "かぞくを てつだおう！");
      } else if (ctx.progress.stage === "blossoms" || ctx.progress.stage === "start") await blossoms(ctx, runtime);
      else if (ctx.progress.stage === "rain") await rain(ctx, runtime);
      else if (ctx.progress.stage === "food") await food(ctx);
      else if (ctx.progress.stage === "picnic") await picnic(ctx, runtime);
    } finally { runtime.resume(); }
  },
  sync(ctx) {
    if (ctx.progress.stage === "start") ctx.setStage("blossoms");
    life(ctx).sync();
  },
  update(ctx, dt) { life(ctx).update(dt); },
  dispose(ctx) { runtimes.get(ctx)?.dispose(); runtimes.delete(ctx); }
};
