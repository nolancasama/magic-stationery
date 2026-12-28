/**
 * The autumn story (2026-12-28, DESIGN_DECISIONS "Plan review: autumn expansion — Waterfall Valley").
 *
 * arrival  Ren, by the lake: "Let's go to the mountains!" → the trail north of the lake opens.
 * trail    Up the trail into Waterfall Valley; Ren greets the child at the entrance ("Look at the mountain!").
 * waterfall At the dry basin: "What's missing?" "A waterfall!" "I want a waterfall." "Can you make a waterfall?"
 *          The child paints it on the cliff; the restoration cinematic plays; the waterfall is saved for good.
 * harvest  Back at the farm, three orders: "What do you want?" "I want apples." "How many?" "Three, please."
 *          The child draws the produce once, it grows, is picked by hand and handed over: "Here you are." "Thank you."
 * clothes  "It's cold!" Emi wants a scarf: the child chooses a cloth colour and draws its pattern at Momo's stall;
 *          everyone wears one.
 * finale   Everyone meets in the valley: thanks, a leaf flurry, golden light, the first snow: winter is coming.
 * complete Free play: the valley, its leaves and residents, the harvest and the scarves stay.
 */
import { artFromDrawing } from "../../../draw/art.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { Vector3, type Object3D } from "three";
import { animate } from "../../../world/tween.ts";
import { SCARF_COLOURS, STALL_FRONT, STALL_KEEPER } from "../../autumn/clothes.ts";
import { drawWaterfallOnCliff } from "../../autumn/drawWaterfall.ts";
import { VALLEY_SPOTS, VALLEY_VIEWS, walkHeight } from "../../autumn/valleyLayout.ts";
import { FARM } from "../../layout.ts";
import { moveTo } from "../spring/world.ts";
import { minimumInkProblem } from "../foodDrawing.ts";
import type { ResidentDef, Story, StoryContext } from "../types.ts";
import { AutumnLife, currentOrder, pickedCount, savedScarf } from "./life.ts";
import { autumnAvailable, autumnStage, delivered, EMI, HARU, HARVEST_ORDERS, MOMO, PRODUCE_WORDS, produceKey, REN,
  valleyOpen } from "./progress.ts";
import { autumnFinale, restoreWaterfall } from "./scenes.ts";
import { offerWinter } from "../winter/scenes.ts";

const ren = `guest:${REN}` as const;
const emi = `guest:${EMI}` as const;
const haru = `guest:${HARU}` as const;
const momo = `guest:${MOMO}` as const;
const guest = (id: string) => `guest:${id}` as const;
const lives = new WeakMap<StoryContext, AutumnLife>();
const NAMES: Record<string, string> = { [EMI]: "Emi", [REN]: "Ren", [HARU]: "Haru", [MOMO]: "Momo" };
const COUNT_WORDS = ["", "One", "Two", "Three", "Four", "Five"];
const COUNT_JA = ["", "ひとつ", "ふたつ", "みっつ", "よっつ", "いつつ"];
const COLOUR_NAMES: Record<string, [string, string]> = {
  "#c0392b": ["Red", "あか"], "#e67e22": ["Orange", "オレンジ"], "#f1c40f": ["Yellow", "きいろ"], "#27ae60": ["Green", "みどり"],
  "#2e86c1": ["Blue", "あお"], "#8e44ad": ["Purple", "むらさき"], "#f5f0e6": ["White", "しろ"]
};

const RESIDENTS: readonly ResidentDef[] = [{
  id: MOMO, name: "Momo", voice: { pitch: 1.1, rate: 0.9 },
  look: { skin: "#e8b48f", hair: "#5a3426", hairStyle: "bob", shirt: "#d9824a", legs: "#5b4a6e", shoes: "#6b4433",
    extras: ["apron"], apronColor: "#f3e6cf" },
  home: { x: STALL_KEEPER.x, z: STALL_KEEPER.z }, seasons: ["autumn"], stroll: false
}];

function patch(ctx: StoryContext, values: Record<string, unknown>) {
  ctx.progress.data = { ...ctx.progress.data, ...values };
  ctx.persist();
}

const view = (key: keyof typeof VALLEY_VIEWS) => ({ pos: new Vector3(...VALLEY_VIEWS[key].pos), look: new Vector3(...VALLEY_VIEWS[key].look) });

// ───────────── arrival and the trail ─────────────

async function invite(ctx: StoryContext) {
  await ctx.say(ren, "Look at the leaves! It's autumn!", "はっぱを みて！ あきだね！");
  await ctx.ask({ kind: "command", options: ["letsGo"], briefRetry: true,
    question: { who: ren, en: "Let's go to the mountains!", ja: "やまへ いこう！" }, help: "「Let's go!」と こたえよう。" });
  ctx.setStage("trail");
  await ctx.say(ren, "The mountain trail starts here, north of the lake. Let's go up!", "みずうみの きたに やまみちが あるよ。のぼろう！");
}

async function valleyWelcome(ctx: StoryContext) {
  const seasons = ctx.g.seasons, valley = seasons?.valleyWorld;
  if (!seasons || !valley) return;
  await ctx.say(ren, "Welcome to Waterfall Valley!", "たきの たにへ ようこそ！");
  await ctx.cinematic([view("panorama"), view("maple")], 0.6, () => ctx.say(ren, "Look at the mountain!", "やまを みて！"));
  ctx.setStage("waterfall");
  // Walk up to the basin together (a short fade).
  await ctx.g.fadeTo(() => {
    moveTo(ctx.g.player, VALLEY_SPOTS.basinFront);
    moveTo(ctx.resident(REN), VALLEY_SPOTS.guide);
    ctx.g.player.position.y = walkHeight(VALLEY_SPOTS.basinFront.x, VALLEY_SPOTS.basinFront.z);
    ctx.resident(REN).position.y = walkHeight(VALLEY_SPOTS.guide.x, VALLEY_SPOTS.guide.z);
  });
  await waterfallRequest(ctx);
}

async function waterfallRequest(ctx: StoryContext) {
  const seasons = ctx.g.seasons, valley = seasons?.valleyWorld;
  if (!seasons || !valley) return;
  const host = seasons.valleyHost();
  // A waterfall saved before its cinematic finished (reload, checkpoint) replays the restoration.
  const saved = ctx.save.geography.waterfall;
  if (saved) {
    await restoreWaterfall(ctx, valley, saved, [ctx.resident(REN)]);
    await waterfallThanks(ctx);
    return;
  }
  host.holdCamera({ pos: new Vector3(-6.8, 4.6, -9.4), look: new Vector3(-0.8, 6.4, -25) });
  try {
    if (!ctx.progress.data?.missingAsked) {
      await ctx.say(ren, "The river comes from here… but the cliff is dry.", "かわは ここから… でも がけに みずが ないね。");
      await ctx.ask({ kind: "command", options: ["aWaterfall"], briefRetry: true,
        question: { who: ren, en: "What's missing?", ja: "なにが たりないかな？" }, help: "たきが ない！「A waterfall!」" });
      patch(ctx, { missingAsked: true });
    }
    await ctx.say(ren, "Yes! I want a waterfall.", "そう！ たきが ほしいな。");
    await ctx.ask({ kind: "command", options: ["letsMakeAWaterfall"], briefRetry: true,
      question: { who: ren, en: "Can you make a waterfall?", ja: "たきを つくって くれる？" }, help: "「Let's make a waterfall!」と いおう。" });
  } finally { host.holdCamera(null); }
  const result = await drawWaterfallOnCliff(host);
  if (!result) {
    await ctx.say(ren, "OK! Let's make it later.", "いいよ！ あとで つくろう。");
    return;
  }
  ctx.save.geography.waterfall = result.params;
  ctx.save.creations["autumn-waterfall"] = result.art;
  ctx.persist();
  ctx.g.markDrawingSaved();
  await restoreWaterfall(ctx, valley, result.params, [ctx.resident(REN)]);
  await waterfallThanks(ctx);
}

async function waterfallThanks(ctx: StoryContext) {
  await ctx.say(ren, "A waterfall! It's beautiful!", "たきだ！ きれい！");
  await ctx.say(ren, "Thank you!", "ありがとう！");
  ctx.setStage("harvest", { ...ctx.progress.data, waterfallMade: true });
  await ctx.say(ren, "Let's go back to town. It's harvest time at the farm!", "まちに もどろう。はたけは しゅうかくの じきだよ！");
}

// ───────────── harvest ─────────────

async function harvestTalk(ctx: StoryContext, id: string, life: AutumnLife) {
  const order = currentOrder(ctx);
  if (!order || id !== order.who) {
    await ctx.say(guest(id), "It's harvest time! Look at the farm!", "しゅうかくの じきだよ！ はたけを みて！");
    return;
  }
  const words = PRODUCE_WORDS[order.produce];
  const who = guest(id), countEn = COUNT_WORDS[order.count], countJa = COUNT_JA[order.count];
  const unit = order.count === 1 ? words.one : words.many;
  if (ctx.progress.data?.orderTaken !== order.produce) {
    await ctx.ask({ kind: "command", options: ["whatDoYouWant"], briefRetry: true,
      question: { who, en: "Hello! It's harvest time!", ja: "こんにちは！ しゅうかくの じきだね！" }, help: "ほしいものを きこう：「What do you want?」" });
    await ctx.ask({ kind: "command", options: ["howMany"], briefRetry: true,
      question: { who, en: `I want ${words.many}.`, ja: `${words.ja}が ほしいな。` }, help: "かずを きこう：「How many?」" });
    await ctx.say(who, `${countEn}, please.`, `${countJa} ください。`);
    const key = produceKey(order.produce);
    if (!ctx.save.creations[key]) {
      const out = await ctx.g.drawFree(townDrawSpot(key, { x: FARM.minX + 4.5, z: FARM.maxZ + 0.6 }), {
        title: words.draw[0], say: words.draw[0], ja: words.draw[1], validate: minimumInkProblem
      });
      if (!out) return;
      ctx.save.creations[key] = artFromDrawing(out.drawing);
      ctx.g.markDrawingSaved();
    }
    patch(ctx, { orderTaken: order.produce, picked: 0 });
    ctx.town.root.updateMatrixWorld();
    life.sync();
    const crops = life.world;
    if (crops) {
      await ctx.cinematic([{ pos: new Vector3(FARM.minX + 4.4, 6.4, FARM.maxZ + 6.2), look: new Vector3(FARM.minX + 4.4, 0.6, -12.2) }], 0.6, async () => {
        await animate(2.4, (t) => crops.setGrowth(order.produce, t));
      });
    }
    await ctx.say(who, `Please pick ${order.count === 1 ? "one" : countEn.toLowerCase()} ${unit}!`, `${words.ja}を ${countJa} とってね！`);
    return;
  }
  const picked = pickedCount(ctx);
  if (picked < order.count) {
    await ctx.say(who, `Pick ${order.count - picked} more, please!`, `あと ${COUNT_JA[order.count - picked]} とってね！`);
    return;
  }
  await ctx.ask({ kind: "command", options: ["hereYouAre"], briefRetry: true,
    question: { who, en: `My ${unit}!`, ja: `${words.ja}だ！` }, help: "「Here you are.」と いって わたそう。" });
  ctx.resident(id).emote("cheer", 1.3);
  await ctx.say(who, "Thank you.", "ありがとう。");
  const done = [...delivered(ctx.progress), order.produce];
  patch(ctx, { delivered: done, orderTaken: null, picked: 0 });
  if (done.length >= HARVEST_ORDERS.length) {
    await ctx.say(haru, "What a good harvest! Thank you!", "たくさん とれたね！ ありがとう！");
    ctx.setStage("clothes");
    await ctx.say(emi, "Brr… it's getting cold. Let's go to Momo's clothes stall!", "さむく なってきたね。モモさんの ふくやさんへ いこう！");
  } else {
    const next = HARVEST_ORDERS[done.length];
    await ctx.say(who, `Talk to ${NAMES[next.who] ?? "everyone"} next!`, "つぎの ひとと はなそう！");
  }
  life.sync();
}

/** A tap on ripe produce: walk to it, pick it, count it into the basket. */
async function pickProduce(ctx: StoryContext, life: AutumnLife, object: Object3D) {
  const order = currentOrder(ctx), crops = life.world;
  const item = crops?.itemOf(object);
  if (!order || !crops || !item || item.produce !== order.produce) return;
  const player = ctx.g.player;
  if (Math.hypot(player.position.x - item.stand.x, player.position.z - item.stand.z) > 0.6) {
    const [x, z] = ctx.town.nav.nearestFree(item.stand.x, item.stand.z);
    if (!await player.go(x, z)) return;
  }
  player.faceTo(item.at.x, item.at.z);
  player.emote("give", 0.6);
  await crops.pick(object, player.position.clone().setY(player.position.y + 0.9));
  const n = Math.min(order.count, pickedCount(ctx) + 1);
  patch(ctx, { picked: n });
  const words = PRODUCE_WORDS[order.produce], name = NAMES[order.who] ?? "";
  if (n >= order.count) {
    ctx.g.hud.say(`${order.count} ${order.count === 1 ? words.one : words.many}! Give them to ${name}!`, `${words.ja}が ${COUNT_JA[order.count]}！ ${name}に わたそう！`, 3400);
  } else ctx.g.hud.say(`${n} / ${order.count}`, `${words.ja} ${n} / ${order.count}`, 1800);
}

// ───────────── clothes ─────────────

function swatch(colour: string) {
  const c = document.createElement("canvas");
  c.width = 72; c.height = 44;
  const g = c.getContext("2d")!;
  g.fillStyle = colour;
  g.beginPath(); g.roundRect(4, 8, 64, 28, 8); g.fill();
  g.strokeStyle = "rgba(0,0,0,0.25)"; g.lineWidth = 2; g.stroke();
  g.fillStyle = "rgba(0,0,0,0.12)";
  for (let x = 10; x < 64; x += 7) g.fillRect(x, 8, 2, 28);
  return c;
}

async function clothes(ctx: StoryContext, life: AutumnLife) {
  const { g } = ctx;
  if (!savedScarf(ctx)) {
    await ctx.say(emi, "Brr! It's cold!", "さむい！");
    await ctx.say(emi, "I want a scarf.", "マフラーが ほしいな。");
    await ctx.ask({ kind: "command", options: ["letsMakeAScarf"], briefRetry: true,
      question: { who: emi, en: "Can you make a scarf?", ja: "マフラーを つくって くれる？" }, help: "「Let's make a scarf!」と いおう。" });
    await ctx.say(momo, "Welcome! Choose a colour for the scarf!", "いらっしゃい！ マフラーの いろを えらんでね！");
    const colour = await shopMenu(g.ui, ["What colour?", "なにいろに する？"], SCARF_COLOURS.map((c) => ({
      value: c, test: `autumn-scarf-${c.slice(1)}`, label: COLOUR_NAMES[c] ?? [c, c], picture: swatch(c)
    })), { cancel: ["Not now", "またね"] });
    if (!colour) return;
    const out = await g.drawFree(townDrawSpot("autumn-scarf", STALL_FRONT), {
      title: "Draw a pattern for the scarf!", say: "Draw a pattern for the scarf!", ja: "マフラーの もようを かこう！", validate: minimumInkProblem
    }, { color: colour === "#f5f0e6" || colour === "#f1c40f" ? "#c0392b" : "#ffffff", paper: { color: colour, en: "Scarf", ja: "マフラー" } });
    if (!out) return;
    ctx.save.creations["autumn-scarf"] = artFromDrawing(out.drawing);
    patch(ctx, { scarfColour: colour });
    g.markDrawingSaved();
  }
  await ctx.say(momo, "What a nice scarf! Let's make scarves for everyone!", "すてきな マフラー！ みんなの ぶんも つくろう！");
  ctx.setStage("finale");
  life.sync();
  const p = ctx.resident(EMI).position;
  await ctx.cinematic([{ pos: new Vector3(p.x + 1.6, 2.4, p.z + 3.8), look: new Vector3(p.x - 0.2, 1.1, p.z - 0.4) }], 1.2, async () => {
    for (const person of life.people) person.emote("cheer", 1.4);
  });
  await ctx.say(emi, "It's warm! Thank you!", "あったかい！ ありがとう！");
  await ctx.say(emi, "Let's go to the valley with everyone! Ren is waiting at the trail.", "みんなで たにへ いこう！ レンが やまみちで まってるよ。");
}

// ───────────── chats ─────────────

async function chat(ctx: StoryContext, id: string) {
  const stage = autumnStage(ctx.progress), inValley = !!ctx.g.seasons?.inValley;
  const lines: Record<string, [string, string]> = stage === "complete" ? {
    [REN]: inValley ? ["The waterfall is beautiful!", "たきが きれいだね！"] : ["Let's go to the valley again!", "また たにへ いこう！"],
    [EMI]: ["I like my scarf!", "この マフラー、すきだよ！"],
    [HARU]: ["What a good harvest this year!", "ことしは たくさん とれたね！"],
    [MOMO]: ["Scarves for the winter!", "ふゆも マフラーで あったかいよ！"]
  } : {
    [REN]: ["I like autumn!", "あきが すき！"],
    [EMI]: ["The leaves are red and yellow!", "はっぱが あかと きいろだね！"],
    [HARU]: ["The farm is busy in autumn.", "あきの はたけは いそがしいよ。"],
    [MOMO]: ["Welcome!", "いらっしゃい！"]
  };
  const [en, ja] = lines[id] ?? ["It's autumn!", "あきだね！"];
  await ctx.say(guest(id), en, ja);
}

function required(ctx: StoryContext): string | null {
  switch (autumnStage(ctx.progress)) {
    case "arrival": case "trail": case "waterfall": case "finale": return REN;
    case "harvest": {
      const order = currentOrder(ctx);
      if (!order) return null;
      const taken = ctx.progress.data?.orderTaken === order.produce;
      return !taken || pickedCount(ctx) >= order.count ? order.who : null;
    }
    case "clothes": return EMI;
    case "complete": return null;
  }
}

export const autumn: Story = {
  id: "autumn",
  residents: RESIDENTS,
  available: (ctx) => autumnAvailable(ctx.season, ctx.save),
  residentActive: (ctx, id) => id !== MOMO || ["clothes", "finale", "complete"].includes(autumnStage(ctx.progress)),
  marker(ctx) {
    const life = lives.get(ctx), id = required(ctx);
    return id && life?.ready(id) ? id : null;
  },
  request(ctx) {
    const stage = autumnStage(ctx.progress);
    if (stage === "trail") return { en: "Walk up the mountain trail north of the lake!", ja: "みずうみの きたの やまみちを のぼろう！" };
    if (stage === "waterfall") return { en: "Make a waterfall with Ren in the valley!", ja: "たにで レンと たきを つくろう！" };
    if (stage === "finale") return { en: "Go to Waterfall Valley with everyone!", ja: "みんなで たきの たにへ いこう！" };
    if (stage === "harvest") {
      const order = currentOrder(ctx);
      if (order && ctx.progress.data?.orderTaken === order.produce) {
        return { en: `Give the ${PRODUCE_WORDS[order.produce].many} to ${NAMES[order.who]}!`, ja: `${NAMES[order.who]}に ${PRODUCE_WORDS[order.produce].ja}を わたそう！` };
      }
      return { en: `Talk to ${NAMES[order?.who ?? HARU]}!`, ja: `${NAMES[order?.who ?? HARU]}と はなそう！` };
    }
    if (stage === "clothes") return { en: "Talk to Emi at the clothes stall!", ja: "ふくやさんで エミと はなそう！" };
    return { en: "Talk to Ren by the lake!", ja: "みずうみの そばで レンと はなそう！" };
  },
  hint(ctx) {
    const order = currentOrder(ctx);
    if (autumnStage(ctx.progress) === "harvest" && order && ctx.progress.data?.orderTaken === order.produce) {
      const left = order.count - pickedCount(ctx), words = PRODUCE_WORDS[order.produce];
      if (left > 0) return { en: `Pick ${left} ${left === 1 ? words.one : words.many} at the farm! Tap them.`, ja: `はたけで ${words.ja}を ${COUNT_JA[left]} とろう！ タップしてね。` };
    }
    if (autumnStage(ctx.progress) === "complete") return null;
    return null;
  },
  activityState(ctx) {
    if (!autumnAvailable(ctx.season, ctx.save)) return undefined;
    return { order: currentOrder(ctx)?.produce ?? null, orderTaken: ctx.progress.data?.orderTaken ?? null, picked: pickedCount(ctx),
      delivered: delivered(ctx.progress), scarf: !!savedScarf(ctx), waterfall: !!ctx.save.geography.waterfall,
      pickable: lives.get(ctx)?.sceneryTargets().length ?? 0 };
  },
  sync(ctx) {
    let life = lives.get(ctx);
    if (!life && autumnAvailable(ctx.season, ctx.save)) { life = new AutumnLife(ctx); lives.set(ctx, life); }
    life?.sync();
  },
  async run(ctx, id) {
    if (!autumnAvailable(ctx.season, ctx.save)) return;
    const life = lives.get(ctx)!;
    const stage = autumnStage(ctx.progress);
    if (ctx.g.seasons?.inValley) {
      if (id === REN && stage === "trail") await valleyWelcome(ctx);
      else if (id === REN && stage === "waterfall") await waterfallRequest(ctx);
      else if (id === REN && stage === "finale") await finale(ctx, life);
      else await chat(ctx, id);
      return;
    }
    if (id !== required(ctx)) {
      if (stage === "harvest") await harvestTalk(ctx, id, life);
      // 2026-12-28: after autumn, Ren offers winter (until the winter story is finished).
      else if (stage === "complete" && id === REN && !ctx.save.stories.winter?.done) await offerWinter(ctx);
      else await chat(ctx, id);
      return;
    }
    switch (stage) {
      case "arrival": await invite(ctx); break;
      case "trail": case "waterfall":
        await ctx.say(ren, "The valley is up this trail. Let's go!", "たには この やまみちの うえだよ。いこう！"); break;
      case "harvest": await harvestTalk(ctx, id, life); break;
      case "clothes": await clothes(ctx, life); break;
      case "finale": await ctx.say(ren, "Everyone is going to the valley. Let's go up the trail!", "みんなで たにへ いくよ。やまみちを のぼろう！"); break;
      case "complete": await chat(ctx, id); break;
    }
  },
  update: (ctx) => lives.get(ctx)?.update(),
  dispose: (ctx) => lives.get(ctx)?.dispose(),
  valleyOpen: (ctx) => valleyOpen(ctx.season, ctx.progress),
  enterValley: (ctx) => lives.get(ctx)?.enterValley(),
  valleyArrival(ctx) {
    const stage = autumnStage(ctx.progress);
    return stage === "trail" || stage === "waterfall" || stage === "finale" ? REN : null;
  },
  sceneryTargets: (ctx) => lives.get(ctx)?.sceneryTargets() ?? [],
  clickScenery: async (ctx, object) => { const life = lives.get(ctx); if (life) await pickProduce(ctx, life, object); }
};

async function finale(ctx: StoryContext, life: AutumnLife) {
  const valley = ctx.g.seasons?.valleyWorld;
  if (!valley) return;
  const people = [REN, EMI, HARU, MOMO, "house-lot-3", "house-lot-4"].map(ctx.resident)
    .filter((person) => ctx.g.seasons?.valleyPeople.includes(person));
  await autumnFinale(ctx, valley, people);
  ctx.complete();
  life.sync();
  // Winter follows (2026-12-28): Ren offers it; yes walks everyone down to the town for the lapse to December.
  if (await offerWinter(ctx, async () => { await ctx.g.seasons?.leaveValley(); })) return;
  ctx.g.hud.say("Explore the valley! Can you find the five beautiful leaves?", "たにを たんけんしよう！ きれいな はっぱを いつつ みつけられるかな？", 4200);
}
