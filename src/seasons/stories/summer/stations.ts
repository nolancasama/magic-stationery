import { artFromDrawing } from "../../../draw/art.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { goldfishPhrase, PHRASES } from "../../../speech/phrases.ts";
import { tts } from "../../../speech/tts.ts";
import { voiceOf } from "../../../ui/dialogue.ts";
import { playGoldfish } from "../../summer/goldfish.ts";
import { openLaunchPanel } from "../../summer/launchPanel.ts";
import { minimumInkProblem } from "../foodDrawing.ts";
import type { Seat } from "../../summer/api.ts";
import { moveTo, walkTo } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { saveSummerData } from "./food.ts";
import { fireworkArt, SORA, TAKA } from "./progress.ts";

const sora = `guest:${SORA}` as const;
const taka = `guest:${TAKA}` as const;
export const GOLDFISH_KEY = "summer-goldfish";

export function summerCount(ctx: StoryContext, key: "goldfishBest" | "manualLaunches") {
  const value = ctx.progress.data?.[key];
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/** Step the child up to a station (in frame of its view) and face its work. */
async function stepUp(ctx: StoryContext, spot: Seat) {
  const { player } = ctx.g;
  if (Math.hypot(player.position.x - spot.x, player.position.z - spot.z) > 0.12) {
    const speed = player.speed;
    try { if (!await walkTo(player, spot)) moveTo(player, spot); } finally { player.speed = speed; }
  }
  player.faceTo(spot.look.x, spot.look.z);
}

export async function scoopGoldfish(ctx: StoryContext) {
  const { g, town: { summer: world } } = ctx;
  let fish = ctx.save.creations[GOLDFISH_KEY];
  const choice = fish ? await shopMenu(g.ui, ["Goldfish scooping", "きんぎょすくい"], [
    { value: "play", test: "summer-goldfish-play", label: ["Play", "あそぶ"] },
    { value: "draw", test: "summer-goldfish-redraw", label: ["Draw a new goldfish", "あたらしい きんぎょを かく"] }
  ], { cancel: ["Not now", "またね"] }) : "draw";
  if (!choice) return;
  if (choice === "draw") {
    await ctx.say(sora, "Can you draw a goldfish?", "きんぎょを かいて くれる？");
    const out = await g.drawFree(townDrawSpot(GOLDFISH_KEY, ctx.resident(SORA).position), {
      title: "Draw a goldfish!", say: "Draw a goldfish!", ja: "きんぎょを かこう！", validate: minimumInkProblem
    }, { color: "#fb8c00", paper: { color: "#cbefff", en: "Water", ja: "みず" } });
    if (!out) return;
    fish = ctx.save.creations[GOLDFISH_KEY] = artFromDrawing(out.drawing);
    ctx.persist();
    g.markDrawingSaved();
    world.setGoldfish(fish);
  }
  await ctx.say(sora, "Let's scoop goldfish!", "きんぎょすくいを しよう！");
  const best = Math.min(8, summerCount(ctx, "goldfishBest"));
  let caught = 0;
  await ctx.scene(async (camera) => {
    camera.set(world.views.goldfish, true);
    await stepUp(ctx, world.spots().goldfishFront);
    const result = await playGoldfish(g, { fish, best });
    caught = result?.caught ?? 0;
  });
  saveSummerData(ctx, { goldfishPlayed: true });
  if (!caught) {
    await ctx.say(sora, "Let's try again!", "もういちど やってみよう！");
    return;
  }
  if (caught > best) saveSummerData(ctx, { goldfishBest: caught });
  const question = { who: sora, en: "How many goldfish?", ja: "きんぎょは なんびき？" };
  await ctx.say(sora, question.en, question.ja);
  const answer = goldfishPhrase(caught);
  await ctx.ask({ kind: "command", options: [answer], briefRetry: true, question,
    countNoun: { singular: "goldfish", plural: "goldfish" } });
  await ctx.say(sora, `${PHRASES[answer].en.slice(0, -1)}! Great!`, `きんぎょが ${caught}ひき！ すごい！`);
}

export async function launchFireworks(ctx: StoryContext, night: boolean, active: Set<Promise<void>>) {
  if (!night) {
    await ctx.say(taka, "Let's wait for the night!", "よるまで まとう！");
    return;
  }
  const designs = fireworkArt(ctx.save);
  if (!designs.length) {
    await ctx.say(taka, "Coming soon!", "もうすぐだよ！");
    return;
  }
  const countdown = ctx.progress.data?.launchIntro !== true;
  if (countdown) {
    const question = { who: taka, en: "Are you ready?", ja: "じゅんびは いい？" };
    await ctx.say(taka, question.en, question.ja);
    await ctx.ask({ kind: "command", options: ["letsGo"], briefRetry: true, question });
    saveSummerData(ctx, { launchIntro: true });
  }
  const { g, town: { summer: world } } = ctx;
  const firstLaunch = summerCount(ctx, "manualLaunches") === 0;
  await ctx.scene(async (camera) => {
    camera.set(world.views.launch, true);
    await stepUp(ctx, world.spots().launchFront);
    await openLaunchPanel(g, {
      designs, countdown, cooldown: 1, maxLive: 4, live: () => active.size,
      speak: (en, ja) => {
        g.hud.say(en, ja);
        void tts.speak(en, voiceOf(taka));
      },
      launch: (index) => {
        if (active.size >= 4 || !designs[index]) return;
        const count = summerCount(ctx, "manualLaunches") + 1;
        world.pressLauncher();
        const burst = world.launchFirework(designs[index], { index: (count * 7 % 17) / 16 });
        active.add(burst);
        void burst.then(() => active.delete(burst), () => active.delete(burst));
        saveSummerData(ctx, { manualLaunches: count });
        if (count % 3 === 1) {
          const resident = ctx.resident(count % 2 ? SORA : TAKA);
          resident.emote("cheer", 1.2);
          g.hud.say(count % 2 ? "Wow!" : "Beautiful!", count % 2 ? "わあ！" : "きれい！");
        }
      }
    });
  });
  if (firstLaunch && summerCount(ctx, "manualLaunches") > 0) {
    await ctx.say(taka, "Beautiful! Enjoy the festival!", "きれい！ おまつりを たのしんでね！");
  }
}
