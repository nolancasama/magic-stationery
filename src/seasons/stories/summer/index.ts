import { artFromDrawing, renderArt } from "../../../draw/art.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { designYukata } from "../../summer/yukataDesigner.ts";
import { minimumInkProblem } from "../foodDrawing.ts";
import type { ResidentDef, Story, StoryContext } from "../types.ts";
import { summerFinale } from "./finale.ts";
import { anyFoodStall, favoriteStall, saveSummerData } from "./food.ts";
import { savedYukata, SummerLife } from "./life.ts";
import { atLeastSummer, EMI, fireworkArt, fireworkKey, HARU, KEEPERS, MAX_FIREWORKS, nextSummerStage,
  REN, SORA, TAKA, summerAvailable, summerStage, type SummerStage } from "./progress.ts";
import { launchFireworks, scoopGoldfish, summerCount } from "./stations.ts";

const ren = `guest:${REN}` as const;
const emi = `guest:${EMI}` as const;
const haru = `guest:${HARU}` as const;
const lives = new WeakMap<StoryContext, SummerLife>();

const FOOD_RESIDENTS: readonly ResidentDef[] = KEEPERS.map((id, index) => ({
  id, name: ["Aki", "Mio", "Kai"][index], voice: { pitch: [0.96, 1.15, 1.02][index], rate: 0.92 },
  look: { skin: ["#c99172", "#efbb94", "#a36e53"][index], hair: "#3e3029", hairStyle: index === 1 ? "bob" : "short",
    shirt: ["#ee8f64", "#8caf69", "#6096b5"][index], legs: "#526678", shoes: "#574138" },
  home: { x: 20.7, z: -8.9 }, seasons: ["summer"], stroll: false
}));
const FESTIVAL_RESIDENTS: readonly ResidentDef[] = [...FOOD_RESIDENTS, {
  id: SORA, name: "Sora", voice: { pitch: 1.17, rate: 0.9 },
  look: { skin: "#dca17d", hair: "#272533", hairStyle: "bob", shirt: "#77b9bd", legs: "#525075", shoes: "#f0af68" },
  home: { x: 20.7, z: -8.9 }, seasons: ["summer"], stroll: false
}, {
  id: TAKA, name: "Taka", voice: { pitch: 0.88, rate: 0.9 },
  look: { skin: "#bd8266", hair: "#41454c", hairStyle: "short", shirt: "#274c83", legs: "#f4ecd9", shoes: "#593526",
    extras: ["sportsHeadband"], extraColor: "#f5f1e8" },
  home: { x: 20.7, z: -8.9 }, seasons: ["summer"], stroll: false
}];

function advance(ctx: StoryContext, stage: SummerStage) {
  ctx.setStage(nextSummerStage(stage));
}

async function arrival(ctx: StoryContext) {
  await ctx.say(ren, "It's hot!", "あつい！");
  await ctx.say(ren, "I want to swim.", "およぎたいな。");
  await ctx.say(ren, "I want a lake.", "みずうみが ほしいな。");
  advance(ctx, "arrival");
}

async function lake(ctx: StoryContext, life: SummerLife) {
  const { summer: world } = ctx.town;
  if (!ctx.save.geography.lake) {
    await ctx.ask({ kind: "command", options: ["letsMakeALake"], briefRetry: true,
      question: { who: ren, en: "Can you make a lake?", ja: "みずうみを つくって くれる？" } });
    const result = await world.drawLake();
    if (!result) return;
    ctx.save.geography.lake = result.params;
    ctx.save.creations["summer-lake"] = result.art;
    ctx.persist();
    ctx.g.markDrawingSaved();
    await ctx.cinematic([world.views.lake], 0.75, () => world.buildLake(result.params, true));
  }
  if (!ctx.progress.data?.namedLake) {
    await ctx.ask({ kind: "command", options: ["itsALake"], briefRetry: true,
      question: { who: ren, en: "What's this?", ja: "これは なに？" } });
    saveSummerData(ctx, { namedLake: true });
  }
  await ctx.say(ren, "A lake! Let's go swimming!", "みずうみだ！ およぎに いこう！");
  await life.startSwimming();
}

async function swim(ctx: StoryContext) {
  const { g } = ctx;
  let art = ctx.save.creations["summer-ring"];
  if (!art || !ctx.progress.data?.ringMade) {
    await ctx.say(emi, "I want to swim.", "およぎたいな。");
    await ctx.say(emi, "I want a swimming ring.", "うきわが ほしいな。");
    await ctx.say(emi, "Can you make a swimming ring?", "うきわを つくって くれる？");
    const action = art ? await shopMenu(g.ui, ["Draw a swimming ring!", "うきわを かこう！"], [
      { value: "reuse", test: "summer-ring-reuse", label: ["Use my drawing", "じぶんの えを つかう"], picture: renderArt(art, 72).canvas }
    ], { cancel: ["Not now", "またね"] }) : "draw";
    if (!action) return;
    if (!art) {
      const out = await g.drawFree(townDrawSpot("summer-ring", ctx.resident(EMI).position), {
        title: "Draw a swimming ring!", say: "Draw a swimming ring!", ja: "うきわを かこう！", validate: minimumInkProblem
      });
      if (!out) return;
      art = ctx.save.creations["summer-ring"] = artFromDrawing(out.drawing);
    }
    saveSummerData(ctx, { ringMade: true });
    g.markDrawingSaved();
  }
  await ctx.say(emi, "Thank you! Let's swim!", "ありがとう！ およごう！");
  advance(ctx, "swim");
}

async function festival(ctx: StoryContext) {
  const world = ctx.town.summer;
  await ctx.say(haru, "Let's have a festival!", "おまつりを しよう！");
  await ctx.cinematic([world.views.grounds], 0.6, async () => {
    saveSummerData(ctx, { festivalSetUp: true });
    await ctx.say(`guest:${KEEPERS[0]}`, "I want a matsuri.", "おまつりが したいな。");
    await ctx.say(emi, "I want to wear a yukata.", "ゆかたを きたいな。");
    await ctx.say(`guest:${KEEPERS[2]}`, "I want to eat good food.", "おいしいものを たべたいな。");
    await ctx.say(ren, "I want to see fireworks.", "はなびが みたいな。");
  });
  advance(ctx, "festival");
}

async function yukata(ctx: StoryContext) {
  const saved = savedYukata(ctx);
  if (!saved) {
    await ctx.say(emi, "I want a yukata.", "ゆかたが ほしいな。");
    await ctx.say(emi, "Can you make a yukata?", "ゆかたを つくって くれる？");
    const design = await designYukata(ctx.g, { initial: saved });
    if (!design) return;
    ctx.save.creations["summer-yukata"] = design.art;
    saveSummerData(ctx, { yukataBase: design.base, yukataObi: design.obi });
    ctx.g.markDrawingSaved();
  }
  await ctx.say(emi, "Thank you! I like my yukata!", "ありがとう！ この ゆかた、すきだよ！");
  advance(ctx, "yukata");
}

export async function fireworks(ctx: StoryContext) {
  const { g } = ctx;
  if (!fireworkArt(ctx.save).length) {
    await ctx.say(ren, "I want to see fireworks.", "はなびが みたいな。");
    await ctx.say(ren, "Can you make fireworks?", "はなびを つくって くれる？");
  }
  for (let i = 0; i < MAX_FIREWORKS && !ctx.progress.data?.fireworksDone; i++) {
    const key = fireworkKey(i);
    if (ctx.save.creations[key]) continue;
    if (i > 0 && ctx.progress.data?.nextFirework !== i) {
      const more = await shopMenu(g.ui, ["Draw another one?", "もう ひとつ かく？"], [
        { value: true, test: "summer-firework-yes", label: ["Yes, please!", "はい！"] },
        { value: false, test: "summer-firework-no", label: ["No, thank you.", "いいえ、だいじょうぶ。"] }
      ], { cancel: false });
      if (!more) {
        saveSummerData(ctx, { fireworksDone: true });
        break;
      }
      saveSummerData(ctx, { nextFirework: i });
    }
    const out = await g.drawFree(townDrawSpot(key, ctx.resident(REN).position), {
      title: "Draw a firework!", say: "Draw a firework!", ja: "はなびを かこう！", validate: minimumInkProblem
    }, { color: "#fb8c00", paper: { color: "#131d42", en: "Night sky", ja: "よるの そら" } });
    if (!out) return false;
    ctx.save.creations[key] = artFromDrawing(out.drawing);
    ctx.persist();
    g.markDrawingSaved();
  }
  await ctx.say(ren, "Tonight!", "こんやね！");
  return true;
}

function required(stage: SummerStage) {
  switch (stage) {
    case "arrival": case "lake": case "fireworks": case "evening": case "matsuri": case "finale": return REN;
    case "swim": case "yukata": case "food": return EMI;
    case "festival": case "stalls": return HARU;
    case "complete": return null;
  }
}

export async function offerFinale(ctx: StoryContext) {
  if (!summerCount(ctx, "manualLaunches")) {
    await ctx.say(ren, "Try the fireworks with Taka!", "タカさんと はなびを あげてみよう！");
    return false;
  }
  const en = "Are you ready for the big fireworks?", ja = "おおきな はなびを みる？";
  await ctx.say(ren, en, ja);
  const ready = await shopMenu(ctx.g.ui, [en, ja], [
    { value: true, test: "summer-finale-yes", label: ["Yes", "はい"] },
    { value: false, test: "summer-finale-no", label: ["Not yet", "まだ"] }
  ], { cancel: false });
  if (!ready) return false;
  await ctx.say(ren, "Let's watch the fireworks!", "はなびを みよう！");
  advance(ctx, "matsuri");
  return true;
}

export const summer: Story = {
  id: "summer",
  residents: FESTIVAL_RESIDENTS,
  available: (ctx) => summerAvailable(ctx.season, ctx.save),
  residentActive(ctx, id) {
    const stage = summerStage(ctx.progress);
    return atLeastSummer(stage, "festival") || (id === KEEPERS[1] && atLeastSummer(stage, "lake"));
  },
  marker(ctx) {
    const life = lives.get(ctx);
    const stage = summerStage(ctx.progress);
    const id = stage === "matsuri" && !summerCount(ctx, "manualLaunches") ? TAKA
      : required(stage) ?? (life?.canOfferLake ? REN : null);
    return id && life?.ready(id) ? id : null;
  },
  extraMarkers(ctx) {
    const life = lives.get(ctx), stage = summerStage(ctx.progress);
    if ((stage !== "matsuri" && stage !== "complete") || !life?.isFestival || !life.night
      || !summerCount(ctx, "manualLaunches")) return [];
    return [!ctx.progress.data?.goldfishPlayed && SORA, !ctx.progress.data?.foodOrdered && KEEPERS[0]]
      .filter((id): id is string => !!id && life.ready(id));
  },
  request(ctx) {
    const stage = summerStage(ctx.progress), id = required(stage);
    if (stage === "matsuri") {
      if (!summerCount(ctx, "manualLaunches")) return { en: "Launch your fireworks with Taka!", ja: "タカさんと はなびを あげよう！" };
      if (!ctx.progress.data?.goldfishPlayed || !ctx.progress.data?.foodOrdered) return {
        en: "Try the food and the goldfish! Talk to Ren when you're ready.",
        ja: "たべものと きんぎょすくいを してみよう！ じゅんびが できたら レンと はなそう。" };
      return { en: "Enjoy the festival! Talk to Ren when you're ready.",
        ja: "おまつりを たのしもう！ じゅんびが できたら レンと はなそう。" };
    }
    if (stage === "complete") return { en: "Talk to Ren about the lake!", ja: "みずうみの ことを レンと はなそう！" };
    if (id === EMI) return { en: "Talk to Emi!", ja: "エミと はなそう！" };
    if (id === HARU) return { en: "Talk to Haru!", ja: "ハルと はなそう！" };
    return { en: "Talk to Ren!", ja: "レンと はなそう！" };
  },
  hint(ctx) {
    const stage = summerStage(ctx.progress);
    if (stage === "matsuri" && !summerCount(ctx, "manualLaunches")) {
      return { en: "Meet Taka by the lake!", ja: "みずうみの そばで タカさんに あおう！" };
    }
    if (stage === "matsuri" || stage === "evening" || stage === "finale") {
      return { en: "Meet Ren at the festival gate!", ja: "おまつりの いりぐちで レンに あおう！" };
    }
    if (stage === "stalls") return { en: "Meet Haru at the festival gate!", ja: "おまつりの いりぐちで ハルに あおう！" };
    if (stage === "complete") return lives.get(ctx)?.canOfferLake ? summer.request!(ctx) : null;
    if (stage === "festival") return { en: "Meet Haru at the beach!", ja: "みずうみの はまで ハルに あおう！" };
    if (required(stage) === EMI) return { en: "Meet Emi by the lake!", ja: "みずうみの そばで エミに あおう！" };
    return { en: "Meet Ren by the lake!", ja: "みずうみの そばで レンに あおう！" };
  },
  activityState: (ctx) => summerAvailable(ctx.season, ctx.save) ? lives.get(ctx)?.state() : undefined,
  sync(ctx) {
    let life = lives.get(ctx);
    if (!life && summerAvailable(ctx.season, ctx.save)) { life = new SummerLife(ctx); lives.set(ctx, life); }
    life?.sync();
  },
  async run(ctx, id) {
    if (!summerAvailable(ctx.season, ctx.save)) return;
    const life = lives.get(ctx)!;
    const stage = summerStage(ctx.progress);
    if (id === REN && life.canOfferLake) {
      await life.offerLake();
      return;
    }
    if (id !== required(stage)) {
      const keeper = KEEPERS.findIndex((value) => value === id);
      if (life.isFestival && keeper >= 0) await life.buy(keeper);
      else if (life.isFestival && id === SORA) await scoopGoldfish(ctx);
      else if (id === TAKA) await launchFireworks(ctx, life.isFestival && life.night, life.launches);
      else if (life.isFestival) await ctx.say(`guest:${id}`, "I like the festival!", "おまつりが すきだよ！");
      else await ctx.say(`guest:${id}`, "It's hot today!", "きょうは あついね！");
      return;
    }
    switch (stage) {
      case "arrival": await arrival(ctx); await lake(ctx, life); break;
      case "lake": await lake(ctx, life); break;
      case "swim": await swim(ctx); break;
      case "festival": await festival(ctx); break;
      case "yukata": await yukata(ctx); break;
      case "food": if (await favoriteStall(ctx)) advance(ctx, stage); break;
      case "stalls": if (await anyFoodStall(ctx)) advance(ctx, stage); break;
      case "fireworks": case "evening":
        if (stage === "evening" || await fireworks(ctx)) {
          await life.openFestival();
          if (!summerCount(ctx, "manualLaunches")) await ctx.say(ren, "Let's launch your fireworks! Talk to Taka!", "はなびを あげよう！ タカさんと はなそう！");
        }
        break;
      case "matsuri":
        if (await offerFinale(ctx)) await summerFinale(ctx, () => life.gatherForFireworks(true));
        break;
      case "finale": await summerFinale(ctx, () => life.gatherForFireworks(true)); break;
    }
  },
  update: (ctx, dt) => lives.get(ctx)?.update(dt),
  dispose: (ctx) => lives.get(ctx)?.dispose()
};
