import type { Object3D } from "three";
import { audio } from "../../../audio/audio.ts";
import { artFromDrawing } from "../../../draw/art.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import type { PhraseId } from "../../../speech/phrases.ts";
import { animate } from "../../../world/tween.ts";
import { savedScarfLook } from "../../town.ts";
import type { SlopeKind, SlopeLevel } from "../../winter/api.ts";
import { MAX_SNOWMEN, RESORT_VIEW, SNOW_FIELD } from "../../winter/layout.ts";
import { rollSnowman } from "../../winter/snowman.ts";
import { minimumInkProblem } from "../foodDrawing.ts";
import { moveTo } from "../spring/world.ts";
import type { ResidentDef, Story, StoryContext } from "../types.ts";
import { viewOf } from "./cine.ts";
import { PLAZA_KAI, WinterLife } from "./life.ts";
import { EMI, FESTIVAL_TASKS, HARU, KAI, LANTERN_COUNT, REN, WINTER_ART, YUKI, festivalReady,
  litLanterns, prepared, resortBuilt, snowmanSlots, winterAvailable, winterMarker, winterStage, type FestivalTask } from "./progress.ts";
import { winterRun } from "./runs.ts";
import { buildResort, festivalEvening, yearFinale } from "./scenes.ts";

const residents: ResidentDef[] = [{
  id: KAI, name: "Kai", voice: { pitch: 1.02, rate: 0.9 },
  look: {
    skin: "#efc5a3", hair: "#45362c", hairStyle: "short", shirt: "#477fae", legs: "#334e6b",
    shoes: "#3b3843", extras: ["cap"], extraColor: "#ee7159", scale: 1.2
  },
  home: PLAZA_KAI, seasons: ["winter"], stroll: false,
  request: { en: "Kai wants to go skiing!", ja: "カイは スキーが したいよ！" }
}, {
  id: YUKI, name: "Yuki", voice: { pitch: 1.1, rate: 0.9 },
  look: { skin: "#e8b48f", hair: "#5a3426", hairStyle: "bob", shirt: "#af475c", legs: "#5b4a6e",
    shoes: "#6b4433", extras: ["apron"], apronColor: "#f3e6cf" },
  home: { x: -46.2, z: -4.6 }, stroll: false
}];

const lives = new WeakMap<StoryContext, WinterLife>();
const guest = (id: string) => `guest:${id}` as const;
const kai = guest(KAI);
const yuki = guest(YUKI);

function reply(ctx: StoryContext, answer: PhraseId, en: string, ja: string, id = KAI) {
  return ctx.ask({ kind: "command", options: [answer], briefRetry: true, question: { who: guest(id), en, ja } });
}

function patch(ctx: StoryContext, data: Record<string, unknown>) {
  Object.assign(ctx.progress.data ??= {}, data);
  ctx.persist();
}

async function arrival(ctx: StoryContext) {
  await ctx.say(kai, "Hi! I'm Kai. Brr!", "こんにちは！ カイだよ。ぶるぶる！");
  await reply(ctx, "itsCold", "How's the weather?", "どんな てんき？");
  await reply(ctx, "iLikeWinter", "I like winter. How about you?", "ぼくは ふゆが すき。きみは？");
  await ctx.say(kai, "I want to go skiing! But there's no mountain.", "スキーが したいな！ でも やまが ないね。");
  ctx.setStage("mountain", { kaiAsked: true });
}

async function mountain(ctx: StoryContext) {
  const key = WINTER_ART.mountain;
  if (!ctx.save.creations[key]) {
    await reply(ctx, "letsMakeAMountain", "Can you make a mountain?", "やまを つくって くれる？");
    const spot = townDrawSpot("seasons-winter-mountain", ctx.g.player.position);
    while (true) {
      const out = await ctx.g.drawFor("mountain", spot, { strict: true, allowCancel: true });
      if (!out) return;
      const art = artFromDrawing(out.drawing);
      if (ctx.town.installWinterMountain(art, true)) {
        ctx.save.creations[key] = art;
        ctx.persist();
        ctx.g.markDrawingSaved();
        audio.magic();
        await ctx.cinematic([ctx.town.mountainView()], 2.2);
        break;
      }
      await reply(ctx, "letsYes", "Draw a wide mountain with a clear peak and a base!",
        "ひろい すそと はっきりした てっぺんを かこう！");
    }
  }
  ctx.setStage("snow");
}

async function snow(ctx: StoryContext) {
  if (!await ctx.requestWeather("snowflake", {
    who: kai, en: "I want snow! I want to go skiing.", ja: "ゆきが ほしい！ スキーが したいな。"
  })) return;
  const weather = ctx.town.weather;
  const start = weather.snowCoverage;
  await ctx.cinematic([ctx.town.mountainView(), viewOf(RESORT_VIEW)], 1, async () => {
    await animate(6, t => weather.restoreSnowCoverage(start + (1 - start) * t, true));
  });
  const winter = ctx.save.seasonal.winter ??= {};
  winter.data = { ...winter.data, snow: 1 };
  ctx.setStage("resort");
}

async function draw(ctx: StoryContext, key: string, title: string, ja: string) {
  if (ctx.save.creations[key]) return true;
  const out = await ctx.g.drawFree(townDrawSpot(key, ctx.g.player.position), { title, say: title, ja, validate: minimumInkProblem });
  if (!out) return false;
  ctx.save.creations[key] = artFromDrawing(out.drawing);
  ctx.persist();
  ctx.g.markDrawingSaved();
  audio.magic();
  return true;
}

async function resort(ctx: StoryContext) {
  await reply(ctx, "letsMakeASkiLift", "How can we get up the mountain?", "どうやって やまに のぼろう？");
  const key = WINTER_ART.liftChair;
  if (!await draw(ctx, key, "Draw a lift chair!", "リフトの いすを かこう！")) return;
  ctx.town.winter.resort.setLiftChair(ctx.save.creations[key]);
  await buildResort(ctx);
  ctx.setStage("ski");
}

async function slope(ctx: StoryContext, kind: SlopeKind, first: boolean) {
  const ski = kind === "ski";
  const data = ctx.progress.data ??= {};
  let level: SlopeLevel = "easy";
  if (first && ski) {
    if (!data.skisAsked) {
      await ctx.say(kai, "We need skis!", "スキーの いたが いるね！");
      patch(ctx, { skisAsked: true });
    }
    if (!await draw(ctx, WINTER_ART.skis, "Draw your skis!", "スキーの いたを かこう！")) return;
    if (!data.canSki) {
      await reply(ctx, "yesICan", "Can you ski?", "スキーが できる？");
      patch(ctx, { canSki: true });
    }
    await reply(ctx, "letsGoSkiing", "The lift is ready!", "リフトの じゅんびが できたよ！");
  } else if (first) {
    await reply(ctx, "letsGoSledding", "Let's race! What shall we do?", "きょうそう しよう！ なにを する？", EMI);
    if (!await draw(ctx, WINTER_ART.sled, "Draw your sled!", "そりを かこう！")) return;
  } else if (ski) {
    const choice = await shopMenu<SlopeLevel>(ctx.g.ui, ["Which course?", "どの コースに する？"], [
      { value: "easy", test: "winter-ski-easy", label: ["Easy", "かんたん"] },
      { value: "normal", test: "winter-ski-normal", label: ["Normal", "ふつう"] },
      { value: "hard", test: "winter-ski-hard", label: ["Hard", "むずかしい"] }
    ], { cancel: ["Not now", "またね"] });
    if (!choice) return;
    level = choice;
  }
  const result = await winterRun(ctx.g, ctx.save, ctx.resident, kind, level, first && ski
    ? async () => { await reply(ctx, "imReady", "Are you ready?", "じゅんびは いい？"); } : undefined);
  if (!result.finished) return;
  const count = ski ? "runs" : "sledRaces";
  patch(ctx, { [count]: Number(data[count] ?? 0) + 1, ...(ski && { skied: true }) });
  if (!first) return;
  ctx.setStage(ski ? "sled" : "lodge");
  if (!ski) await ctx.say(yuki, "Come in! Let's warm up in the lodge.", "おいで！ ロッジで あたたまろう。");
}

async function snowman(ctx: StoryContext, life: WinterLife) {
  const { g, town, save } = ctx;
  const replace = save.snowmen.length >= MAX_SNOWMEN;
  if (replace && !await shopMenu(g.ui, ["Replace your oldest snowman?", "いちばん ふるい ゆきだるまを かえる？"], [
    { value: true, test: "winter-replace-snowman", label: ["Yes, please!", "はい！"] }
  ], { cancel: ["Keep them", "そのまま"] })) return false;
  const slots = snowmanSlots(save.snowmen, MAX_SNOWMEN, replace);
  if (!slots) return false;
  await reply(ctx, "letsMakeASnowman", "Look at all this snow!", "ゆきが いっぱい！");
  const scarf = savedScarfLook(save);
  if (replace) {
    town.winter.snowmen.sync(slots, scarf);
    town.rebuildNav();
  }
  try {
    const [x, z] = town.nav.nearestFree(-36, -1);
    moveTo(g.player, { x, z, look: { x, z: z - 2 } });
    g.seasons?.followWinterPlayer();
    const design = await rollSnowman({
      g, root: town.root, nav: () => town.nav, field: SNOW_FIELD, existing: () => slots, scarf: () => scarf,
      onFrame: cb => g.engine.onUpdate(cb),
      holdCamera(view, snap) {
        town.cameraHold = view;
        if (view) g.focus(view, snap);
      }
    });
    if (!design) return false;
    save.snowmen = [...slots, design];
    ctx.persist();
    return true;
  } finally {
    g.player.stop();
    life.refreshScenery();
  }
}

const tasks: Record<FestivalTask, [string, string]> = {
  sculpture: ["Draw a snow sculpture", "ゆきの ちょうこくを かく"],
  snowman: ["Make a snowman", "ゆきだるまを つくる"],
  lanterns: ["Light the lanterns", "とうろうに ひを つける"]
};

async function prepare(ctx: StoryContext, life: WinterLife, task: FestivalTask) {
  delete ctx.progress.data?.lighting;
  patch(ctx, { prepared: [...prepared(ctx.progress), task] });
  life.refreshScenery();
  if (festivalReady(ctx.progress)) await celebrate(ctx, life);
}

async function celebrate(ctx: StoryContext, life: WinterLife) {
  await festivalEvening(ctx, life);
  ctx.setStage("finale", { ...ctx.progress.data, evening: true });
}

async function festival(ctx: StoryContext, life: WinterLife) {
  if (festivalReady(ctx.progress)) return celebrate(ctx, life);
  const remaining = FESTIVAL_TASKS.filter(id => !prepared(ctx.progress).includes(id));
  const task = await shopMenu(ctx.g.ui, ["What shall we make for the snow festival?", "ゆきまつりで なにを つくろう？"],
    remaining.map(value => ({ value, test: `winter-${value}`, label: tasks[value] })), { cancel: ["Not now", "またね"] });
  if (task === "sculpture") {
    if (await draw(ctx, WINTER_ART.sculpture, "Draw a snow sculpture!", "ゆきの ちょうこくを かこう！")) await prepare(ctx, life, task);
  } else if (task === "snowman") {
    if (await snowman(ctx, life)) await prepare(ctx, life, task);
  } else if (task === "lanterns") {
    await reply(ctx, "letsLightTheLanterns", "It's getting dark!", "くらく なってきたね！");
    patch(ctx, { lighting: true });
  }
}

function objective(ctx: StoryContext) {
  const stage = winterStage(ctx.progress);
  const life = lives.get(ctx);
  if (life?.meals) {
    if (life.meals.serving) return { en: "Tap Eat to finish your meal!", ja: "たべるを タップしてね！" };
    if (stage === "lodge" && ctx.progress.data?.lodgeVisited) return { en: "Go outside for the snow festival!", ja: "そとで ゆきまつりを しよう！" };
    return { en: "Order food from Yuki!", ja: "ユキに たべものを たのもう！" };
  }
  if (stage === "sled") return { en: "Go sledding with Emi!", ja: "エミと そりに のろう！" };
  if (stage === "lodge") return { en: "Tap the lodge door to warm up!", ja: "ロッジの ドアを タップしてね！" };
  if (stage === "festival") {
    if (ctx.progress.data?.lighting) {
      const left = LANTERN_COUNT - litLanterns(ctx.progress).length;
      return { en: `Tap the lanterns! ${left} left.`, ja: `とうろうを タップしてね！ あと ${left}こ。` };
    }
    if (festivalReady(ctx.progress)) return { en: "Meet Kai for the snow festival!", ja: "カイと ゆきまつりに いこう！" };
    return { en: "Prepare the snow festival with Kai!", ja: "カイと ゆきまつりの じゅんびを しよう！" };
  }
  if (stage === "finale") return { en: "Say goodbye to Kai!", ja: "カイに さよならを いおう！" };
  if (stage === "ski") return { en: "Go skiing with Kai!", ja: "カイと スキーに いこう！" };
  if (stage === "resort") return { en: "Make a ski lift with Kai!", ja: "カイと リフトを つくろう！" };
  if (stage === "snow") return { en: "Make it snow with Kai!", ja: "カイと ゆきを ふらせよう！" };
  if (stage === "mountain") return { en: "Make a mountain with Kai!", ja: "カイと やまを つくろう！" };
  return { en: "Talk to Kai in the plaza!", ja: "ひろばで カイと はなそう！" };
}

export const winter: Story = {
  id: "winter",
  residents,
  available: ctx => winterAvailable(ctx.season, ctx.save) || resortBuilt(ctx.progress),
  residentActive: (ctx, id) => id === YUKI ? resortBuilt(ctx.progress) : winterAvailable(ctx.season, ctx.save),
  marker(ctx) {
    const inside = !!ctx.g.seasons?.inLodge;
    if (!winterAvailable(ctx.season, ctx.save) || lives.get(ctx)?.meals?.serving) return null;
    return winterMarker(ctx.progress, inside);
  },
  request: objective,
  hint(ctx) {
    if (ctx.g.seasons?.inLodge) return objective(ctx);
    return winterAvailable(ctx.season, ctx.save) && winterStage(ctx.progress) !== "complete" ? objective(ctx) : null;
  },
  activityState(ctx) {
    return { prepared: prepared(ctx.progress), lanterns: litLanterns(ctx.progress), lighting: !!ctx.progress.data?.lighting,
      lodgeVisited: !!ctx.progress.data?.lodgeVisited, meals: lives.get(ctx)?.meals?.state() ?? null };
  },
  sync(ctx) {
    let life = lives.get(ctx);
    if (!life) {
      life = new WinterLife(ctx);
      lives.set(ctx, life);
    }
    life.sync();
  },
  update: ctx => lives.get(ctx)?.update(),
  dispose: ctx => lives.get(ctx)?.dispose(),
  enterLodge: ctx => lives.get(ctx)?.enterLodge(),
  leaveLodge(ctx) {
    lives.get(ctx)?.leaveLodge();
    if (ctx.season === "winter" && winterStage(ctx.progress) === "lodge" && ctx.progress.data?.lodgeVisited) {
      ctx.setStage("festival");
    }
  },
  lodgeUpdate(ctx) {
    const seasons = ctx.g.seasons;
    if (seasons) seasons.lodgeMealActive = !!lives.get(ctx)?.meals?.serving;
  },
  lodgeArrival: ctx => winterAvailable(ctx.season, ctx.save) && winterStage(ctx.progress) === "lodge" && !ctx.progress.data?.lodgeVisited ? YUKI : null,
  async run(ctx, id) {
    const life = lives.get(ctx)!;
    if (life.meals) {
      if (id === YUKI) await life.meals.order();
      else await ctx.say(guest(id), "Yum!", "おいしい！");
      return;
    }
    if (id === YUKI) {
      // 2026-12-28: Yuki stands beside the lodge door, so a child's tap on the door often lands on her: she takes the
      // child in (and serves at once on the lodge stage) rather than sending them back to tap the door.
      await ctx.say(yuki, "Come in! Let's warm up.", "おいで！ あたたまろう。");
      await ctx.g.seasons?.enterLodge(false);
      if (ctx.g.seasons?.inLodge && winter.lodgeArrival?.(ctx)) await lives.get(ctx)?.meals?.order();
      return;
    }
    if (id !== winter.marker(ctx)) {
      await ctx.say(guest(id), "I like winter!", "ふゆが すき！");
      return;
    }
    switch (winterStage(ctx.progress)) {
      case "arrival": return arrival(ctx);
      case "mountain": return mountain(ctx);
      case "snow": return snow(ctx);
      case "resort": return resort(ctx);
      case "ski": return slope(ctx, "ski", true);
      case "sled": return slope(ctx, "sled", true);
      case "festival": return festival(ctx, life);
      case "finale":
        await ctx.say(kai, "Goodbye! See you next winter!", "さようなら！ また らいねんの ふゆに あおう！");
        // The festival night is over: the year tour flies over the town by day.
        life.evening(0);
        await yearFinale(ctx, () => [EMI, REN, HARU, YUKI].map(id => ctx.resident(id)));
        ctx.complete();
    }
  },
  sceneryTargets(ctx) {
    if (!resortBuilt(ctx.progress) || ctx.g.seasons?.inLodge) return [];
    const { resort, lanterns, pile } = ctx.town.winter;
    const targets: Object3D[] = Object.values(resort.targets);
    if (pile.visible) targets.push(pile);
    if (ctx.season === "winter" && ctx.progress.data?.lighting) {
      const lit = litLanterns(ctx.progress);
      targets.push(...lanterns.targets().filter((_, i) => !lit.includes(i)));
    }
    return targets;
  },
  async clickScenery(ctx, object) {
    const life = lives.get(ctx)!;
    const { resort, lanterns, pile } = ctx.town.winter;
    if (object === resort.targets.lodgeDoor) return ctx.g.seasons?.enterLodge(false);
    if (ctx.season !== "winter") {
      await ctx.say("narrator", "Let's come back in winter!", "ふゆに また こよう！");
      return;
    }
    const stage = winterStage(ctx.progress);
    if (object === resort.targets.liftGate) return slope(ctx, "ski", stage === "ski");
    if (object === resort.targets.sledStart) {
      if (stage === "ski") return ctx.say(kai, "Let's go skiing first!", "まず スキーに いこう！");
      return slope(ctx, "sled", stage === "sled");
    }
    if (object === pile) {
      await snowman(ctx, life);
      return;
    }
    const index = lanterns.targets().indexOf(object);
    const lit = litLanterns(ctx.progress);
    if (index < 0 || lit.includes(index) || !ctx.progress.data?.lighting) return;
    ctx.town.winter.light(index);
    patch(ctx, { lanterns: [...lit, index] });
    if (lit.length + 1 === LANTERN_COUNT) await prepare(ctx, life, "lanterns");
  }
};
