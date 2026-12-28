/**
 * Autumn's big moments (2026-12-28): the waterfall's restoration cinematic, the autumn finale in the valley, and
 * the short lapse that carries the child from the summer festival into October.
 */
import { Vector3 } from "three";
import { audio } from "../../../audio/audio.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { h } from "../../../ui/dom.ts";
import type { View } from "../../../world/areas/room.ts";
import type { Character, Pose } from "../../../world/characters.ts";
import { animate, ease, wait } from "../../../world/tween.ts";
import type { WaterfallValley } from "../../autumn/valley.ts";
import { STREAM_SAMPLES, VALLEY_VIEWS, walkHeight } from "../../autumn/valleyLayout.ts";
import type { WaterfallParams } from "../../autumn/waterfall.ts";
import type { SceneCamera, StoryContext } from "../types.ts";
import { REN } from "./progress.ts";

const v3 = (p: readonly number[]) => new Vector3(p[0], p[1], p[2]);
const view = (pos: readonly number[], look: readonly number[]): View => ({ pos: v3(pos), look: v3(look) });
const named = (key: keyof typeof VALLEY_VIEWS) => view(VALLEY_VIEWS[key].pos, VALLEY_VIEWS[key].look);

function card(ctx: StoryContext, test: string) {
  const en = h("strong", {}), ja = h("div", { lang: "ja" });
  const el = h("section", { class: "scenic-keep", "data-test": test, style: {
    position: "absolute", left: "50%", bottom: "24px", transform: "translateX(-50%)", width: "max-content",
    maxWidth: "calc(100% - 32px)", padding: "14px 22px", borderRadius: "18px", textAlign: "center",
    background: "rgba(255, 250, 231, .9)", color: "var(--ink)", boxShadow: "var(--shadow)", opacity: "0", zIndex: "12"
  } }, en, ja);
  ctx.g.ui.append(el);
  return {
    show: async (e: string, j: string) => {
      en.textContent = e; ja.textContent = j;
      await animate(0.5, (t) => { el.style.opacity = String(t); });
    },
    hide: () => animate(0.5, (t) => { el.style.opacity = String(1 - t); }),
    remove: () => el.remove()
  };
}

/** A camera path sampled once (per-frame `set` with snap). */
function along(camera: SceneCamera, points: View[]) {
  const out = { pos: new Vector3(), look: new Vector3() };
  return (t: number) => {
    const k = ease.inOut(Math.min(1, Math.max(0, t))) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(k)), f = k - i;
    out.pos.lerpVectors(points[i].pos, points[i + 1].pos, f);
    out.look.lerpVectors(points[i].look, points[i + 1].look, f);
    camera.set(out, true);
  };
}

/** The stream's course for the camera: beside it, looking a little ahead and down. */
function streamPath(): View[] {
  const picks = [0.06, 0.25, 0.45, 0.65, 0.85].map((f) => STREAM_SAMPLES[Math.round(f * (STREAM_SAMPLES.length - 1))]);
  return picks.map((p, i) => {
    const ahead = STREAM_SAMPLES[Math.min(STREAM_SAMPLES.length - 1, Math.round((0.12 + i * 0.2) * (STREAM_SAMPLES.length - 1)))];
    const y = walkHeight(p.x, p.z);
    return view([p.x - 5.5, y + 5.2, p.z - 4.5], [ahead.x, walkHeight(ahead.x, ahead.z), ahead.z + 4]);
  });
}

/**
 * Restoration (DESIGN_DECISIONS 2026-12-28): the first water appears at the lip and runs down the face, the fall
 * strengthens, the basin fills, the stream runs down the valley, the residents react, then a wide shot.
 */
export async function restoreWaterfall(ctx: StoryContext, valley: WaterfallValley, params: WaterfallParams, people: Character[]) {
  await ctx.scene(async (camera) => {
    valley.setWaterfall(params, false);
    camera.set(view([-2.2, 7.4, -12.6], [0.2, 12.2, -27.4]));
    await wait(1.4); // timed-mechanic: the camera settles on the dry lip before the water arrives
    camera.clean(true);
    const rush = audio.waterRush(40);
    rush.level(0.15);
    // 1. The water front runs down the face.
    await animate(3.6, (t) => { valley.setFlow({ fall: ease.inOut(t), strength: 0.3, basin: 0, stream: 0 }); rush.level(0.15 + t * 0.25); });
    // 2. It strengthens, seen straight on.
    camera.set(named("cliff"));
    await animate(2.2, (t) => { valley.setFlow({ fall: 1, strength: 0.3 + 0.7 * ease.out(t), basin: 0, stream: 0 }); rush.level(0.4 + t * 0.3); });
    // 3. The basin fills.
    camera.set(named("basinLow"));
    await animate(3.2, (t) => valley.setFlow({ fall: 1, strength: 1, basin: ease.inOut(t), stream: 0 }));
    // 4. The stream runs down the valley; the camera follows its front.
    const path = along(camera, streamPath());
    await animate(7, (t) => { valley.setFlow({ fall: 1, strength: 1, basin: 1, stream: t }); path(t * 0.95); rush.level(0.7 - t * 0.3); });
    // 5. The residents and the child react.
    const lead = people[0];
    if (lead) {
      const p = lead.position;
      camera.set(view([p.x + 2.6, p.y + 2.4, p.z + 4.6], [p.x - 0.4, p.y + 1.3, p.z - 1.2]));
      await wait(0.8);
      const poses: Pose[] = ["cheer", "surprised", "laugh", "point"];
      [...people, ctx.g.player].forEach((person, i) => person.emote(poses[i % poses.length], 1.6));
      await wait(2.2);
    }
    // 6. Wide over the restored valley.
    camera.set(named("panorama"));
    await wait(4.2); // timed-mechanic: hold the wide shot
    rush.stop(1.2);
    camera.clean(false);
  });
}

/**
 * The autumn finale (valley, everyone gathered): thanks, a leaf flurry as the camera rises to the panorama, the
 * light turns golden, then the first snowflakes: winter is on its way.
 */
export async function autumnFinale(ctx: StoryContext, valley: WaterfallValley, people: Character[]) {
  const ren = `guest:${REN}` as const;
  const words = card(ctx, "autumn-finale-card");
  try {
    await ctx.scene(async (camera) => {
      camera.set(named("gathering"));
      await wait(1.2);
      for (const person of people) person.faceTo(0, -24);
      await ctx.say(ren, "Look at the mountain!", "やまを みて！");
      const [emi, haru] = people.slice(1);
      if (emi) { emi.emote("cheer", 1.4); await ctx.say(`guest:${emi.root.name.replace("seasons-resident-", "")}`, "It's beautiful!", "きれい！"); }
      if (haru) await ctx.say(`guest:${haru.root.name.replace("seasons-resident-", "")}`, "Thank you for the waterfall!", "たきを ありがとう！");
      ctx.g.dialogue.hide();
      camera.clean(true);
      // A gust: the leaves fly; everyone points and laughs.
      const up = along(camera, [named("gathering"), named("maple"), named("panorama")]);
      people.forEach((person, i) => person.emote(i % 2 ? "laugh" : "point", 1.4));
      await animate(9, (t) => {
        valley.setGust(Math.sin(Math.PI * Math.min(1, t * 1.3)) * 1.6);
        up(t);
      });
      valley.setGust(0);
      valley.setTimeOfDay("goldenHour");
      await words.show("Autumn · あき", "Thank you for the beautiful valley!");
      await wait(3);
      await words.hide();
      // The first snow drifts down over the valley.
      camera.set(named("gathering"));
      await wait(1.2);
      await animate(4, (t) => valley.setSnow(t * 0.55));
      camera.clean(false);
      await ctx.say(ren, "Brr! It's cold.", "さむい！");
      people.forEach((person) => person.emote("surprised", 1.2));
      await ctx.say(ren, "Look! It's snow. Winter is coming!", "みて！ ゆきだ。ふゆが くるよ！");
      ctx.g.dialogue.hide();
      camera.clean(true);
      camera.set(named("panorama"));
      await words.show("Winter is coming…", "ふゆが もうすぐ くるよ…");
      await wait(3.4);
      await words.hide();
      await animate(2, (t) => valley.setSnow(0.55 * (1 - t)));
      valley.setTimeOfDay("day");
      camera.clean(false);
    });
  } finally { words.remove(); valley.setGust(0); valley.setSnow(0); }
}

/** After the summer finale: go to autumn now? Yes plays a short lapse to October (the summer→autumn colours). */
export async function offerAutumn(ctx: StoryContext) {
  const ren = `guest:${REN}` as const;
  await ctx.say(ren, "The leaves are changing. Autumn is coming!", "はっぱの いろが かわってきたね。あきが くるよ！");
  const en = "Do you want to go to autumn?", ja = "あきへ いきたいですか？";
  const yes = await shopMenu(ctx.g.ui, [en, ja], [
    { value: true, test: "seasons-autumn-yes", label: ["Yes, please!", "はい！"] },
    { value: false, test: "seasons-autumn-no", label: ["Not yet.", "まだ あそぶ。"] }
  ], { cancel: false });
  if (!yes) {
    await ctx.say(ren, "OK! Tap the calendar to go to autumn.", "いいよ！ カレンダーで あきへ いけるよ。");
    return false;
  }
  const words = card(ctx, "seasons-autumn-lapse");
  try {
    await ctx.scene(async (camera) => {
      camera.set(view([0, 21, 40], [0, 4, -24]));
      camera.clean(true);
      await wait(1.2);
      await words.show("August → October", "8月 → 10月");
      await animate(5.5, (t) => ctx.town.blendSeason("summer", "autumn", t * t * (3 - 2 * t)));
      await ctx.g.seasons?.arriveInMonth(10, () => {});
      await wait(1);
      await words.hide();
      await words.show("October · Autumn", "10月 · 秋");
      await wait(2.4);
      await words.hide();
      camera.clean(false);
    });
  } finally { words.remove(); }
  return true;
}
