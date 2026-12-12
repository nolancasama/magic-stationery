import { artFromDrawing, type Art } from "../../../draw/art.ts";
import { drawingBounds, type Drawing } from "../../../draw/drawing.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import type { PhraseId } from "../../../speech/phrases.ts";
import { tts } from "../../../speech/tts.ts";
import { animate } from "../../../world/tween.ts";
import { runEatingGame } from "../../minigame/index.ts";
import { treeColourFits } from "../../tree.ts";
import { FARMER_START } from "../../layout.ts";
import { nextHouse } from "../houses.ts";
import { HOUSE_STORY_IDS } from "../ids.ts";
import type { Story, StoryContext } from "../types.ts";
import { hungryFood } from "./food.ts";
import { EMI, FARMER, REN, SpringLife } from "./life.ts";
import { nextSpringStage, springStage, type SpringStage } from "./progress.ts";
import { foodForSpring, fraction, walkTo } from "./world.ts";

const farmer = "guest:spring-farmer";
const emi = `guest:${EMI}` as const;
const ren = `guest:${REN}` as const;
const runtimes = new WeakMap<StoryContext, SpringLife>();
const numberAnswers: PhraseId[] = ["onePlease", "twoPlease", "threePlease", "fourPlease", "fivePlease"];

function advance(ctx: StoryContext, stage: SpringStage) {
  ctx.setStage(nextSpringStage(stage));
}

function checkpoint(ctx: StoryContext, data: Record<string, unknown>) {
  ctx.setStage(ctx.progress.stage, { ...ctx.progress.data, ...data });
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
    const out = await ctx.g.drawFree(townDrawSpot("spring-bridge", ctx.resident(FARMER).position, world.views.bridge), {
      title: "Draw a bridge!", ja: "はしを かこう！", say: "Draw a bridge!",
      validate(drawing: Drawing) {
        const problem = world.checkBridge(artFromDrawing(drawing));
        if (!problem) return null;
        const b = drawingBounds(drawing);
        return { ...problem, at: [b.minX + b.w / 2, b.minY + b.h / 2] };
      }
    });
    if (!out) return;
    art = artFromDrawing(out.drawing);
    saveArt(ctx, "spring-bridge", art);
  }
  const bridgeArt = art;
  const person = ctx.resident(FARMER);
  let crossed = false;
  await ctx.cinematic([world.views.bridge], 0.5, async () => {
    if (!world.bridgeBuilt || !ctx.save.geography.bridge) {
      ctx.save.geography.bridge = await world.buildBridge(bridgeArt, true);
      ctx.persist();
    }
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

async function arrivals(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  const spots = world.spots();
  await ctx.cinematic([world.views.panorama], 0, async () => {
    await ctx.g.seasons?.unloadSpringResidents(life.residents, spots.arrivals);
  });
  await ctx.cinematic([world.views.river], 0, async () => {
    await life.walk(life.residents, spots.riverbank);
    await ctx.say(emi, "It's beautiful!", "きれいだね！");
    await ctx.say(ren, "I like this river.", "この かわが すきだな。");
    await ctx.say(emi, "I want to live here!", "ここに すみたいな！");
  });
  await Promise.all(life.residents.map((person, index) => {
    const { approach } = ctx.town.lots.slots[index];
    return walkTo(person, { x: approach.x - 0.94, z: approach.z + 0.42 });
  }));
  advance(ctx, "arrivals");
}

async function sakura(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  const riverbank = world.spots().riverbank;
  await ctx.cinematic([world.views.grove], 0, async () => {
    await life.walk(life.residents, riverbank);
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
    await ctx.say(farmer, "My plants need water.", "しょくぶつに みずが ひつようだよ。");
    await ctx.say(farmer, "I want rain.", "あめが ほしいな。");
    if (!await ctx.requestWeather("rain", { who: farmer, en: "I want rain.", ja: "あめが ほしいな。", deferChange: true })) return;
    await ctx.cinematic([world.views.farm], 0, async () => {
      ctx.setWeather("rain");
      await animate(6, (t) => life.setStrawberries(fruit, 0.2 + 0.8 * t, 0));
      ctx.setWeather("sun");
      checkpoint(ctx, { growth: 1 });
    });
  }
  if (fraction(ctx.progress.data?.picked) < 1) {
    const rows = spots.harvest.length ? spots.harvest : [spots.farmField];
    await ctx.cinematic([world.views.farm], 0.5, async () => {
      if (!ctx.progress.data?.harvestCounted) {
        await ctx.say(farmer, "Let's pick strawberries!", "いちごを つもう！");
        const count = Math.min(rows.length, numberAnswers.length);
        const berries = Array<string>(count).fill("🍓").join(" ");
        await ctx.ask({ kind: "command", options: [numberAnswers[count - 1]], briefRetry: true,
          question: { who: farmer, en: `How many strawberries? ${berries}`, ja: `いちごは いくつ？ ${berries}` } });
        checkpoint(ctx, { harvestCounted: true });
      }
      const firstRow = Math.round(fraction(ctx.progress.data?.picked) * rows.length);
      for (let index = firstRow; index < rows.length; index++) {
        await walkTo(life.farmer, rows[index]);
        life.farmer.emote("bow");
        await animate(0.9, (t) => life.setStrawberries(fruit, 1, (index + t) / rows.length));
        checkpoint(ctx, { picked: (index + 1) / rows.length });
      }
      await ctx.say(farmer, "I like strawberries.", "いちごが すきだよ。");
    });
  }
  advance(ctx, "strawberries");
}

async function hanamiRain(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  const spots = world.spots();
  if (!ctx.progress.data?.hanamiRainStarted) {
    await ctx.cinematic([world.views.postcard], 0, async () => {
      await life.walk(life.people, spots.picnic);
      checkpoint(ctx, { hanamiRainStarted: true });
      ctx.setWeather("rain");
      life.cover(true);
      await life.walk(life.people, spots.shelter, true);
    });
  }
  if (!ctx.progress.data?.hanamiCleared) {
    await ctx.say(emi, "Oh no!", "あっ！");
    await ctx.say(ren, "It's rainy.", "あめだね。");
    await ctx.say(emi, "I want a sunny day.", "はれて ほしいな。");
    if (!await ctx.requestWeather("sun", { who: emi, en: "I want a sunny day.", ja: "はれて ほしいな。", deferChange: true })) return;
    await ctx.cinematic([world.views.postcard], 1.5, async () => {
      ctx.setWeather("sun");
      checkpoint(ctx, { hanamiCleared: true });
      life.cover(false);
      await life.walk(life.people, spots.picnic);
    });
  }
  advance(ctx, "hanami-rain");
}

async function picnic(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  await ctx.cinematic([world.views.postcard], 1, async () => {
    life.sitForPicnic();
    await ctx.say(emi, "Let's have a picnic!", "ピクニックを しよう！");
    await ctx.say(ren, "Look at the cherry blossoms!", "さくらを みて！");
    life.people.forEach((person) => person.emote("nod", 1.1));
    await ctx.say(farmer, "I like strawberries!", "いちごが すきだよ！");
    await ctx.say(ren, "It's delicious!", "おいしい！");
    await ctx.ask({ kind: "command", options: ["likeYes"], briefRetry: true,
      question: { who: emi, en: "Do you like cherry blossoms?", ja: "さくらは すき？" } });
    await ctx.say(emi, "I love spring!", "はるが だいすき！");
    await ctx.say(ren, "Thank you!", "ありがとう！");
  });
  advance(ctx, "picnic");
}

async function minigame(ctx: StoryContext) {
  await ctx.say(ren, "Let's play a game!", "ゲームを しよう！");
  await playEatingGame(ctx);
  advance(ctx, "minigame");
}

async function playEatingGame(ctx: StoryContext) {
  ctx.g.dialogue.hide();
  const previous = ctx.progress.data?.best;
  const best = typeof previous === "number" ? previous : 0;
  const result = await runEatingGame(ctx.g.ui, {
    items: foodForSpring(ctx.save, ctx.g.storage ?? undefined).game, player: ctx.g.player.look, best,
    speak: (en) => tts.speak(en)
  });
  checkpoint(ctx, { best: Math.max(best, result.best), lastScore: result.score });
}

function marker(ctx: StoryContext) {
  switch (springStage(ctx.progress)) {
    case "arrival": case "river": case "bridge": case "arrivals": case "strawberries": return FARMER;
    case "houses": return HOUSE_STORY_IDS[nextHouse(ctx)] ?? null;
    case "sakura": case "hungry": case "hanami-rain": case "picnic": case "minigame": return EMI;
    default: return null;
  }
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
    life.sync();
  },
  async run(ctx, residentId) {
    const stage = springStage(ctx.progress);
    const life = runtimes.get(ctx)!;
    if (stage !== "closing" && stage !== "complete" && residentId !== marker(ctx)) return;
    switch (stage) {
      case "arrival": await arrival(ctx); break;
      case "river": await river(ctx); break;
      case "bridge":
        await bridge(ctx);
        if (springStage(ctx.progress) !== "arrivals") break;
        await arrivals(ctx, life);
        break;
      case "arrivals": await arrivals(ctx, life); break;
      case "sakura": await sakura(ctx, life); break;
      case "strawberries":
        await strawberries(ctx, life);
        if (springStage(ctx.progress) === "hungry") {
          const home = ctx.town.lots.slots[0].home;
          if (home) await walkTo(life.residents[0], home.idle);
        }
        break;
      case "hungry":
        if (await hungryFood(ctx, EMI)) advance(ctx, "hungry");
        break;
      case "hanami-rain": await hanamiRain(ctx, life); break;
      case "picnic": await picnic(ctx, life); break;
      case "minigame": await minigame(ctx); break;
      case "closing": {
        const { panorama, bridge, farm, postcard } = ctx.town.spring.views;
        await ctx.cinematic([panorama, bridge, farm, postcard], 1);
        await ctx.g.seasons?.closeSpringWithCal();
        ctx.save.calendarUnlocked = true;
        ctx.complete();
        break;
      }
      case "complete":
        if (residentId === EMI) {
          const choice = await shopMenu(ctx.g.ui, ["Play again?", "もういちど あそぶ？"], [
            { value: "play", test: "spring-replay", label: ["Play the picnic game", "ピクニックの ゲームで あそぶ"] }
          ], { cancel: ["Not now", "またね"] });
          if (choice) await playEatingGame(ctx);
        }
        else await ctx.say(farmer, "I like strawberries!", "いちごが すきだよ！");
        break;
    }
  },
  update: (ctx, dt) => runtimes.get(ctx)?.update(dt),
  dispose: (ctx) => runtimes.get(ctx)?.dispose()
};
