import { artFromDrawing, type Art } from "../../../draw/art.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { tts } from "../../../speech/tts.ts";
import { animate, wait } from "../../../world/tween.ts";
import { runEatingGame } from "../../minigame/index.ts";
import { treeColourFits } from "../../tree.ts";
import { FARMER_START } from "../../layout.ts";
import { leaveHouseForSpring, nextHouse } from "../houses.ts";
import { HOUSE_STORY_IDS } from "../ids.ts";
import type { View } from "../../../world/areas/room.ts";
import type { SceneCamera, Story, StoryContext } from "../types.ts";
import { hungryFood } from "./food.ts";
import { springFinale } from "./finale.ts";
import { EMI, FARMER, REN, SpringLife } from "./life.ts";
import { checkpoint, nextSpringStage, savedStrawberryCount, springStage, strawberryAnswers, strawberryCount, type SpringStage } from "./progress.ts";
import { directedArrival, doorwayView, doorwayWatch, goWithin, keepPlayerInReach, plotsView, riversideView } from "./direct.ts";
import { foodForSpring, fraction, reachableSpot, walkTo } from "./world.ts";

const farmer = "guest:spring-farmer";
const emi = `guest:${EMI}` as const;
const ren = `guest:${REN}` as const;
const runtimes = new WeakMap<StoryContext, SpringLife>();

function advance(ctx: StoryContext, stage: SpringStage) {
  ctx.setStage(nextSpringStage(stage));
}

function saveArt(ctx: StoryContext, key: string, art: Art) {
  ctx.save.creations[key] = art;
  ctx.persist();
  ctx.g.markDrawingSaved();
}

async function arrival(ctx: StoryContext) {
  await ctx.say("player", "Wow!", "わあ！");
  await ctx.say("player", "There's hardly anything here!", "まだ ほとんど なにも ないね！");
  advance(ctx, "arrival");
}

async function river(ctx: StoryContext) {
  const world = ctx.town.spring;
  let art = ctx.save.creations["spring-river"];
  let params = ctx.save.geography.river;
  if (!art || !params) {
    await ctx.say(farmer, "Hello!", "こんにちは！");
    await ctx.say(farmer, "I'm a farmer.", "ぼくは のうかだよ。");
    await ctx.say(farmer, "My plants need water.", "しょくぶつに みずが ひつようだよ。");
    await ctx.say(farmer, "I want a river.", "かわが ほしいな。");
    await ctx.say(farmer, "Can you make a river?", "かわを つくって くれる？");
    await ctx.ask({ kind: "command", options: ["letsMakeARiver"], briefRetry: true,
      question: { who: farmer, en: "Can you make a river?", ja: "かわを つくって くれる？" } });
    const result = await world.drawRiver();
    if (!result) return;
    ({ art, params } = result);
    ctx.save.geography.river = params;
    saveArt(ctx, "spring-river", art);
  }
  const { river: view } = world.views;
  if (!world.riverBuilt) {
    const riverArt = art, riverParams = params;
    await ctx.cinematic([view], 0.5, () => world.buildRiver(riverArt, riverParams, true));
  }
  ctx.resident(FARMER).emote("cheer");
  await ctx.say(farmer, "A river!", "かわだ！");
  advance(ctx, "river");
}

async function bridge(ctx: StoryContext) {
  const world = ctx.town.spring;
  let art = ctx.save.creations["spring-bridge"];
  if (!art) {
    await ctx.say(farmer, "Thank you!", "ありがとう！");
    await ctx.say(farmer, "Oh no!", "あっ！");
    await ctx.say(farmer, "My farm is over there.", "ぼくの はたけは あっちだよ。");
    await ctx.say(farmer, "I want a bridge.", "はしが ほしいな。");
    await ctx.say(farmer, "Can you make a bridge?", "はしを つくって くれる？");
    const out = await world.designBridge();
    if (!out) return;
    art = out.art;
    ctx.save.geography.bridge = out.params;
    saveArt(ctx, "spring-bridge", art);
  }
  const bridgeArt = art;
  const person = ctx.resident(FARMER);
  if (ctx.save.geography.bridge?.v === 3 && !ctx.save.geography.bridge.verified) {
    if (!world.bridgeBuilt) await ctx.cinematic([world.views.bridge], 0, () => world.buildBridge(bridgeArt, ctx.save.geography.bridge!, true));
    if (world.bridgeTest.phase === "idle") {
      await ctx.say(farmer, "Let's try it!", "わたって みよう！");
      world.startBridgeTest(person);
    }
    return;
  }
  let crossed = false;
  await ctx.cinematic([world.views.bridge], 0.5, async () => {
    if (!world.bridgeBuilt) await world.buildBridge(bridgeArt, ctx.save.geography.bridge ?? null, true);
    const spots = world.spots();
    if (!spots.bridge) return;
    crossed = await walkTo(person, spots.bridge.community)
      && await walkTo(person, spots.bridge.farm)
      && await walkTo(person, spots.farmField);
  });
  if (!crossed) {
    await ctx.say(farmer, "Let's try crossing the bridge again.", "もういちど はしを わたってみよう。");
    return;
  }
  advance(ctx, "bridge");
}

const bridgeHandling = new WeakSet<StoryContext>();

/** Test input is ordinary play; only a fall or a completed crossing takes the story lock again. */
function updateBridgeStage(ctx: StoryContext) {
  const world = ctx.town.spring;
  if (springStage(ctx.progress) !== "bridge" || ctx.season !== "spring" || ctx.busy || bridgeHandling.has(ctx)) return;
  const params = ctx.save.geography.bridge;
  if (params?.v !== 3 || !world.bridgeBuilt) return;
  if (world.bridgeTest.phase === "idle" && !params.verified) world.startBridgeTest(ctx.resident(FARMER));
  const phase = world.bridgeTest.phase;
  if (phase !== "fell" && phase !== "crossed") return;
  bridgeHandling.add(ctx);
  void (async () => {
    if (phase === "fell") {
      const fall = world.bridgeTest.fall!, kind = world.bridgeTest.kind;
      await ctx.scene(async () => {
        await world.floatFromBridge();
        await ctx.say(farmer, "Oh no!", "あっ！");
        if (kind === "short") {
          await ctx.say(farmer, "The bridge is too short!", "はしが みじかいよ！");
          await ctx.say(farmer, "Make it longer!", "もっと ながく かこう！");
        } else {
          await ctx.say(farmer, "There are gaps!", "すきまが あるよ！");
          await ctx.say(farmer, "We need more planks!", "もっと いたを かこう！");
        }
        // Haru's last line must not stay over the drawing toolbar.
        ctx.g.dialogue.hide();
        const out = await world.designBridge({ art: ctx.save.creations["spring-bridge"], fall });
        if (out) {
          ctx.save.geography.bridge = out.params;
          saveArt(ctx, "spring-bridge", out.art);
          await world.buildBridge(out.art, out.params, true);
        }
        world.startBridgeTest(ctx.resident(FARMER));
      });
      return;
    }
    await ctx.scene(async (camera) => {
      const route = world.verifyBridge();
      if (!route.length) return;
      params.verified = true;
      ctx.persist();
      camera.set(world.views.bridge);
      const bank = world.spots().bridge!;
      const dx = bank.farm.x - bank.community.x, dz = bank.farm.z - bank.community.z, span = Math.hypot(dx, dz);
      // Step aside on the bank so Haru can use the landing the child just reached.
      await ctx.g.player.walkTo(bank.farm.x - dz / span, bank.farm.z + dx / span);
      const person = ctx.resident(FARMER);
      person.speed = 2.2;
      const held = person.holdPosition;
      person.holdPosition = true;
      // Haru waited on the farm bank; he now walks on the very surface the child proved.
      try {
        for (let i = route.length - 1; i >= 0; i--) {
          const p = route[i];
          await person.walkTo(p.x, p.z);
          if (Math.hypot(person.position.x - p.x, person.position.z - p.z) > 0.15) return;
        }
        if (!await walkTo(person, world.spots().farmField)) return;
      } finally { person.holdPosition = held; }
      advance(ctx, "bridge");
      // Same lock: the bus comes straight after Haru's crossing, with no unlocked moment in between.
      await residentArrival(ctx, runtimes.get(ctx)!, camera);
    });
  })().finally(() => bridgeHandling.delete(ctx));
}

const arrivalRuns = new WeakMap<StoryContext, Promise<void>>();

/**
 * The one entry point to Emi and Ren's arrival (2026-12-13 fs8, DESIGN_DECISIONS "Plan review: resident arrival
 * fix…"). Before this, the bridge test called the sequence outside the engine's interaction, and the last walk to
 * the plots ran unlocked while the stage was still "arrivals": Haru kept his star, and a tap replayed the bus.
 * Now a call while it runs joins the running sequence; a call at any other stage does nothing; and the whole
 * sequence holds one input lock (the caller's scene when given, else its own) up to the stage change.
 */
export function residentArrival(ctx: StoryContext, life: SpringLife, camera?: SceneCamera): Promise<void> {
  if (springStage(ctx.progress) !== "arrivals") return Promise.resolve();
  const running = arrivalRuns.get(ctx);
  if (running) return running;
  const run = (camera ? playArrival(ctx, life, camera) : ctx.scene((own) => playArrival(ctx, life, own)))
    .finally(() => arrivalRuns.delete(ctx));
  arrivalRuns.set(ctx, run);
  return run;
}

/**
 * Three shots instead of a walk across town (2026-12-13, DESIGN_DECISIONS "Plan review: spring arrival cinematic
 * and post-housing progression fix"): (1) the wide shot of the bus driving in from the right and stopping; (2) a
 * cut to the doorway, Emi and Ren stepping off and a short hold on them; (3) a cut to the riverside from the north,
 * the two already a few steps from the water, while the bus pulls away behind them. After their lines, one more
 * cut to the plots instead of the long walk there. People are only placed at cuts; every walk is bounded.
 */
async function playArrival(ctx: StoryContext, life: SpringLife, camera: SceneCamera) {
  const world = ctx.town.spring;
  const spots = world.spots();
  const nav = ctx.town.nav;
  const done = (key: string) => ctx.progress.data?.[key] === true;
  const settle = async (view: View) => { camera.set(view); await wait(1.3); }; // timed-mechanic: camera smoothing
  // The bridge request is done; no stale objective over the arrival (the town restores it after the lock).
  ctx.g.objective(null);
  const riverbank = spots.riverbank.slice(0, life.residents.length);
  // They come up the meadow from the road (south), towards the camera.
  const toRiver = () => {
    camera.set(riversideView(riverbank), true);
    return directedArrival(nav, life.residents, riverbank, { x: 0, z: 1 }, 4);
  };
  let walks: Promise<unknown> | null = null;
  if (!done("arrivalBus")) {
    await settle(world.views.panorama);
    await ctx.g.seasons?.unloadSpringResidents(life.residents, spots.arrivals, {
      // The child steps aside along the pavement while the bus is still far off, out of the doorway shot.
      approaching: (door, heading) => {
        const { player } = ctx.g, spot = doorwayWatch(door, heading);
        if (!nav.collides(spot.x, spot.z, player.radius)) void goWithin(player, spot, 4).then(() => player.faceTo(door.x, door.z));
      },
      stopped: (door, heading) => camera.set(doorwayView(door, heading), true),
      unloaded: async () => {
        await wait(1.5); // timed-mechanic: hold on the new residents beside the bus
        walks = toRiver();
        await wait(0.5); // timed-mechanic: the riverside reads before the bus moves
      }
    });
    checkpoint(ctx, { arrivalBus: true });
  }
  if (springStage(ctx.progress) !== "arrivals") return;
  // Resumed after a reload (the bus has been, once), or no bus could run: straight to the riverside.
  walks ??= toRiver();
  await walks;
  if (!done("arrivalAdmired")) {
    await ctx.say(emi, "It's beautiful!", "きれいだね！");
    await ctx.say(ren, "I like this river.", "この かわが すきだな。");
    await ctx.say(emi, "I want to live here!", "ここに すみたいな！");
    checkpoint(ctx, { arrivalAdmired: true });
  }
  ctx.g.dialogue.hide();
  await wait(0.4); // timed-mechanic: let the last line clear before the cut
  // Cut to the plots: each resident a few steps from their sale sign, coming from the river (east).
  const plots = life.residents.map((_, index) => {
    const { approach } = ctx.town.lots.slots[index];
    return { x: approach.x - 0.94, z: approach.z + 0.42, look: { x: approach.x, z: approach.z - 2 } };
  });
  camera.set(plotsView(plots), true);
  // The plots are what this shot is about: their sale signs go up at the cut (the houses stage keeps them).
  world.setSigns(true);
  await directedArrival(nav, life.residents, plots, { x: 0.8, z: 0.6 }, 4);
  await wait(0.9); // timed-mechanic: a beat on the plots before the stage changes
  // An outdated call must never move the story on twice.
  if (springStage(ctx.progress) !== "arrivals") return;
  checkpoint(ctx, { residentsArrived: true });
  advance(ctx, "arrivals");
}

/**
 * After the second house (2026-12-13): both residents finish with their houses (bounded), then one cut to the
 * riverside where they walk the last steps to the water, and the camera returns to the child. Replaces watching
 * them cross town (with unseen snaps) from the grove view.
 */
export async function gatherAtRiver(ctx: StoryContext, life: SpringLife) {
  await ctx.scene(async (camera) => {
    const world = ctx.town.spring;
    const nav = ctx.town.nav;
    const riverbank = world.spots().riverbank.slice(0, life.residents.length);
    await Promise.all(life.residents.map((_, index) => leaveHouseForSpring(ctx, index)));
    ctx.g.dialogue.hide();
    camera.set(riversideView(riverbank), true);
    const arrived = directedArrival(nav, life.residents, riverbank, { x: 0, z: 1 }, 4);
    // The child is off camera at the cut: make sure they can walk to Emi afterwards.
    const target = riverbank[0];
    if (target) {
      keepPlayerInReach(nav, ctx.g.player, target, (from) =>
        reachableSpot(nav, from, target, ctx.g.player.radius));
    }
    await arrived;
    life.residents.forEach((person) => {
      person.holdPosition = true;
      person.emote("nod");
    });
    await wait(1.2); // timed-mechanic: a beat on the two by the river
    advance(ctx, "gather");
  });
}

async function sakura(ctx: StoryContext) {
  const world = ctx.town.spring;
  const riverbank = world.spots().riverbank;
  await ctx.cinematic([world.views.grove], 0, async () => {
    await ctx.say(emi, "It's spring!", "はるだね！");
    await ctx.say(ren, "I like cherry blossoms.", "さくらが すき。");
    await ctx.say(emi, "I want to see cherry blossoms.", "さくらが みたいな。");
    await ctx.say(ren, "Let's have a picnic!", "ピクニックを しよう！");
  });
  let art: Art | undefined = ctx.save.creations["spring-sakura"];
  const oldArt = ctx.save.creations["hanami-sakura"];
  if (!art && oldArt) {
    const choice = await shopMenu(ctx.g.ui, ["Draw a cherry tree!", "さくらを かこう！"], [
      { value: "reuse", test: "spring-sakura-reuse", label: ["Use my drawing", "じぶんの えを つかう"] },
      { value: "draw", test: "spring-sakura-redraw", label: ["Draw it again", "もういちど かく"] }
    ], { cancel: ["Not now", "またね"] });
    if (!choice) return;
    if (choice === "reuse") art = oldArt;
  }
  while (!art) {
    const out = await ctx.g.drawFor("tree", townDrawSpot("spring-sakura", riverbank[0], world.views.grove),
      { strict: true, allowCancel: true, color: "#e91e63" });
    if (!out) return;
    art = artFromDrawing(out.drawing);
    if (!treeColourFits(art, "spring")) {
      art = undefined;
      ctx.g.markDrawingSaved();
      await ctx.say(emi, "Use pink or white for the cherry blossoms!", "さくらは ピンクか しろで かこう！");
    }
  }
  saveArt(ctx, "spring-sakura", art);
  if (!world.groveBuilt) {
    const tree = art;
    await ctx.cinematic([world.views.grove], 0.75, () => world.plantGrove(tree, true));
  }
  advance(ctx, "sakura");
}

async function strawberries(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  const spots = world.spots();
  let art: Art | undefined = ctx.save.creations["spring-strawberry"];
  if (!art) {
    await ctx.say(farmer, "It's spring.", "はるだね。");
    await ctx.say(farmer, "I want strawberries.", "いちごが ほしいな。");
    await ctx.say(farmer, "Let's grow strawberries!", "いちごを そだてよう！");
    const out = await ctx.g.drawFor("strawberry", townDrawSpot("spring-strawberry", spots.farmField, world.views.farm),
      { allowCancel: true, strict: true });
    if (!out) return;
    art = artFromDrawing(out.drawing);
    saveArt(ctx, "spring-strawberry", art);
    checkpoint(ctx, { growth: 0.2, picked: 0 });
    life.setStrawberries(art, 0.2, 0);
  }
  const fruit = art;
  if (fraction(ctx.progress.data?.growth) < 1) {
    await ctx.cinematic([world.views.farm], 0, async () => {
      if (!ctx.progress.data?.irrigated) {
        await animate(3, (t) => world.setIrrigation(t));
        checkpoint(ctx, { irrigated: true });
      }
      const picked = fraction(ctx.progress.data?.picked);
      const initial = Math.max(0.2, fraction(ctx.progress.data?.growth));
      await animate(4, (t) => life.setStrawberries(fruit, initial + (1 - initial) * t, picked));
      checkpoint(ctx, { growth: 1, irrigated: true });
    });
  }
  if (!ctx.progress.data?.handedOver) {
    const rows = spots.harvest.length ? spots.harvest : [spots.farmField];
    let count = savedStrawberryCount(ctx.progress.data?.harvestCount);
    if (!count) {
      await ctx.say(farmer, "Let's pick strawberries!", "いちごを つもう！");
      await ctx.say(farmer, "How many strawberries?", "いちごは いくつ？");
      const answer = await ctx.ask({ kind: "choice", options: [...strawberryAnswers], briefRetry: true,
        question: { who: farmer, en: "How many strawberries?", ja: "いちごは いくつ？" } });
      count = strawberryCount(answer);
      if (!count) return;
      checkpoint(ctx, { harvestCount: count, handedOver: false });
    }
    const picked = Math.min(count, Math.round(count * fraction(ctx.progress.data?.picked)));
    life.setBasket("farmer", picked, fruit);
    await ctx.cinematic([world.views.farm], 0.5, async () => {
      for (let index = picked; index < count; index++) {
        await walkTo(life.farmer, rows[index % rows.length]);
        life.farmer.emote("bow", 0.85);
        await animate(0.8, (t) => life.setStrawberries(fruit, 1, (index + t) / count));
        life.setBasket("farmer", index + 1, fruit);
        checkpoint(ctx, { picked: (index + 1) / count });
      }
      const player = ctx.g.player;
      const p = player.position;
      const near = reachableSpot(ctx.town.nav, p, p, life.farmer.radius, life.farmer.position,
        (spot) => Math.hypot(p.x - spot.x, p.z - spot.z) >= 1.0);
      if (near) await walkTo(life.farmer, near);
      life.farmer.faceTo(p.x, p.z);
      player.faceTo(life.farmer.position.x, life.farmer.position.z);
      life.farmer.emote("give", 0);
      await ctx.say(farmer, "Here you are!", "はい、どうぞ！");
      player.emote("give", 1);
      life.setBasket("player", count, fruit);
      checkpoint(ctx, { handedOver: true });
      life.farmer.emote("nod");
      await wait(0.5);
    });
  }
  if (!ctx.progress.data?.handoverThanks) {
    await ctx.say(farmer, "What do you say?", "なんて いう？");
    await ctx.ask({ kind: "command", options: ["thankYou"], briefRetry: true,
      question: { who: farmer, en: "What do you say?", ja: "なんて いう？" } });
    ctx.g.player.emote("bow");
    await ctx.say(farmer, "You're welcome!", "どういたしまして！");
    checkpoint(ctx, { handoverThanks: true });
  }
  advance(ctx, "strawberries");
}

export async function picnic(ctx: StoryContext, life: SpringLife) {
  await ctx.scene(async (camera) => {
    await life.arriveForPicnic(camera);
    life.sitForPicnic();
    await ctx.say(emi, "Let's have a picnic!", "ピクニックを しよう！");
    await ctx.say(ren, "Look at the cherry blossoms!", "さくらを みて！");
    life.picnicPeople.forEach((person) => person.emote("nod", 1.1));
    await ctx.say(farmer, "I like strawberries!", "いちごが すきだよ！");
    await ctx.say(ren, "It's delicious!", "おいしい！");
    await ctx.say(emi, "Do you like cherry blossoms?", "さくらは すき？");
    await ctx.ask({ kind: "command", options: ["likeYes"], briefRetry: true,
      question: { who: emi, en: "Do you like cherry blossoms?", ja: "さくらは すき？" } });
    await ctx.say(emi, "Me too!", "わたしも！");
    await ctx.say(ren, "Thank you!", "ありがとう！");
  });
  advance(ctx, "picnic");
}

async function minigame(ctx: StoryContext) {
  await ctx.say(ren, "Let's play a game!", "ゲームを しよう！");
  ctx.g.player.standUp();
  const score = await playEatingGame(ctx);
  ctx.setStage("finale", { ...ctx.progress.data, ...score, minigameCompleted: true });
}

const picnicRuns = new WeakMap<StoryContext, Promise<void>>();

/** One activity from the food request through the game; old saves resume at their saved stage. */
export function picnicSequence(ctx: StoryContext, life: SpringLife): Promise<void> {
  const running = picnicRuns.get(ctx);
  if (running) return running;
  if (!["hungry", "picnic", "minigame"].includes(springStage(ctx.progress))) return Promise.resolve();
  const run = (async () => {
    ctx.g.objective(null);
    if (springStage(ctx.progress) === "hungry") {
      if (!await hungryFood(ctx, EMI) || springStage(ctx.progress) !== "hungry") return;
      advance(ctx, "hungry");
    }
    if (springStage(ctx.progress) === "picnic") await picnic(ctx, life);
    if (springStage(ctx.progress) === "minigame") {
      await minigame(ctx);
      life.sitForPicnic();
    }
  })().finally(() => picnicRuns.delete(ctx));
  picnicRuns.set(ctx, run);
  return run;
}

async function playEatingGame(ctx: StoryContext) {
  ctx.g.dialogue.hide();
  const previous = ctx.progress.data?.best;
  const best = typeof previous === "number" ? previous : 0;
  const result = await runEatingGame(ctx.g.ui, {
    items: foodForSpring(ctx.save, ctx.g.storage ?? undefined).game, player: ctx.g.player.look, best,
    speak: (en) => tts.speak(en)
  });
  return { best: Math.max(best, result.best), lastScore: result.score };
}

function requiredResident(ctx: StoryContext) {
  switch (springStage(ctx.progress)) {
    case "arrival": case "river": case "bridge": case "arrivals": case "strawberries": return FARMER;
    case "houses": return HOUSE_STORY_IDS[nextHouse(ctx)] ?? null;
    case "sakura": case "hungry": case "picnic": case "minigame": return EMI;
    default: return null;
  }
}

function marker(ctx: StoryContext) {
  if (picnicRuns.has(ctx)) return null;
  if (springStage(ctx.progress) === "bridge" && ctx.save.geography.bridge?.v === 3 && !ctx.save.geography.bridge.verified) return FARMER;
  const id = requiredResident(ctx);
  return id && runtimes.get(ctx)?.ready(id) ? id : null;
}

export const spring: Story = {
  id: "spring",
  residents: [{
    id: FARMER, name: "Haru", voice: { pitch: 0.92, rate: 0.91 },
    home: FARMER_START,
    look: { skin: "#bf8c65", hair: "#4e392b", hairStyle: "short", shirt: "#789557", legs: "#5b6277", shoes: "#593c2a",
      extras: ["yellowHat"] },
    stroll: false
  }],
  available: (ctx) => ctx.season === "spring",
  marker,
  request(ctx) {
    if (springStage(ctx.progress) === "bridge" && ctx.save.geography.bridge?.v === 3 && !ctx.save.geography.bridge.verified) {
      return { en: "Cross your bridge!", ja: "はしを わたって みよう！" };
    }
    if (springStage(ctx.progress) === "sakura") {
      return { en: "Talk to Emi by the river!", ja: "かわの そばに いる エミと はなそう！" };
    }
    const current = marker(ctx);
    if (current === FARMER) return { en: "Talk to Haru!", ja: "ハルと はなそう！" };
    if (current === REN) return { en: "Talk to Ren!", ja: "レンと はなそう！" };
    return { en: "Talk to Emi!", ja: "エミと はなそう！" };
  },
  sync(ctx) {
    let life = runtimes.get(ctx);
    if (!life) { life = new SpringLife(ctx); runtimes.set(ctx, life); }
    if (ctx.progress.stage === "start") ctx.progress.stage = "arrival";
    if (ctx.season === "spring" && springStage(ctx.progress) === "houses" && nextHouse(ctx) === -1) advance(ctx, "houses");
    life.sync(requiredResident(ctx));
  },
  async run(ctx, residentId) {
    const stage = springStage(ctx.progress);
    const life = runtimes.get(ctx)!;
    if (stage !== "gather" && stage !== "finale" && stage !== "complete" && residentId !== marker(ctx)) return;
    switch (stage) {
      case "arrival": await arrival(ctx); break;
      case "river": await river(ctx); break;
      case "bridge":
        await bridge(ctx);
        await residentArrival(ctx, life);
        break;
      case "arrivals": await residentArrival(ctx, life); break;
      case "gather": await gatherAtRiver(ctx, life); break;
      case "sakura": await sakura(ctx); break;
      case "strawberries": await strawberries(ctx, life); break;
      case "hungry":
      case "picnic":
      case "minigame": await picnicSequence(ctx, life); break;
      case "finale": await springFinale(ctx, life); break;
      case "complete":
        if (residentId === EMI) {
          const choice = await shopMenu(ctx.g.ui, ["Play again?", "もういちど あそぶ？"], [
            { value: "play", test: "spring-replay", label: ["Play the picnic game", "ピクニックの ゲームで あそぶ"] }
          ], { cancel: ["Not now", "またね"] });
          if (choice) checkpoint(ctx, await playEatingGame(ctx));
        }
        else await ctx.say(farmer, "I like strawberries!", "いちごが すきだよ！");
        break;
    }
  },
  update: (ctx, dt) => {
    const bridgeTest = springStage(ctx.progress) === "bridge" && ctx.save.geography.bridge?.v === 3;
    if (bridgeTest) updateBridgeStage(ctx);
    // The bridge stage owns Haru's bank position, including when he is unreachable across the water.
    if (!bridgeTest) runtimes.get(ctx)?.update(dt);
  },
  dispose: (ctx) => runtimes.get(ctx)?.dispose()
};
