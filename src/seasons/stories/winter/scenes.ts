/**
 * Winter's seasonal moments (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter"): the lapse from autumn
 * into December, and the year finale — the memory album over a tour of the town, spring returning, and thanks.
 */
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import type { PhraseId } from "../../../speech/phrases.ts";
import type { Character } from "../../../world/characters.ts";
import { animate, wait } from "../../../world/tween.ts";
import type { Season } from "../../calendar.ts";
import { HANAMI_MEADOW, LOTS_V2 } from "../../layout.ts";
import { RESORT_PARTS } from "../../winter/api.ts";
import { FIELD_VIEW, LIFT_VIEW, RESORT_VIEW } from "../../winter/layout.ts";
import { moveTo } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { along, card, view, viewOf } from "./cine.ts";
import { memoryAlbum, seasonMemories } from "./memories.ts";
import { EMI, REN } from "./progress.ts";
import type { WinterLife } from "./life.ts";

export async function buildResort(ctx: StoryContext) {
  const { resort } = ctx.town.winter;
  await ctx.scene(async camera => {
    camera.clean(true);
    camera.set(viewOf(RESORT_VIEW), true);
    for (const part of RESORT_PARTS) {
      if (part === "liftBase") camera.set(viewOf(LIFT_VIEW));
      if (part === "signs") camera.set(viewOf(RESORT_VIEW));
      await animate(1.1, t => resort.reveal(part, t));
    }
    await wait(1.5);
  });
}

export async function festivalEvening(ctx: StoryContext, life: WinterLife) {
  await ctx.scene(async camera => {
    camera.clean(true);
    const path = along(camera, [viewOf(RESORT_VIEW), viewOf(FIELD_VIEW), view([-39, 3.5, 5], [-41.5, 1, -2])]);
    life.gather();
    await animate(7, t => {
      path(t);
      life.evening(t);
    });
    await wait(2);
  });
}

const ren = `guest:${REN}` as const;
const emi = `guest:${EMI}` as const;
const smooth = (t: number) => t * t * (3 - 2 * t);

/** Emi and Ren meet the child outside Emi's house after the lapse (lot 1's front garden). */
export const LAPSE_MEET = (() => {
  const lot = LOTS_V2[0];
  return { x: lot.x + 1.2, z: lot.z + 4.2 };
})();

/**
 * After the autumn finale (or later, from Ren): go to winter now? Yes plays the autumn → winter lapse: the last
 * leaves blow away, the trees stand bare, snow falls and settles on roofs, roads and the hills, and the residents
 * appear in their autumn scarves. Not yet → the calendar.
 */
export async function offerWinter(ctx: StoryContext, beforeLapse?: () => Promise<void>) {
  await ctx.say(ren, "Brr! It's getting cold. Winter is coming!", "さむく なってきたね。ふゆが くるよ！");
  const yes = await shopMenu(ctx.g.ui, ["Do you want to go to winter?", "ふゆへ いきたいですか？"], [
    { value: true, test: "seasons-winter-yes", label: ["Yes, please!", "はい！"] },
    { value: false, test: "seasons-winter-no", label: ["Not yet.", "まだ あそぶ。"] }
  ], { cancel: false });
  if (!yes) {
    await ctx.say(ren, "OK! Tap the calendar to go to winter.", "いいよ！ カレンダーで ふゆへ いけるよ。");
    return false;
  }
  await beforeLapse?.();
  await winterLapse(ctx);
  return true;
}

export async function winterLapse(ctx: StoryContext) {
  const words = card(ctx, "seasons-winter-lapse");
  try {
    await ctx.scene(async (camera) => {
      camera.clean(true);
      // High over the houses, looking north-west toward the district and the (empty) foothills.
      const path = along(camera, [view([-6, 17, 20], [-20, 3, -18]), view([-12, 15, 16], [-28, 4, -22])]);
      path(0);
      await wait(0.8);
      await words.show("October → December", "10月 → 12月");
      // The last leaves blow away; the trees go bare.
      ctx.setWeather("wind");
      await animate(4.5, (t) => { path(t * 0.5); ctx.town.blendSeason("autumn", "winter", smooth(t)); });
      await ctx.g.seasons?.arriveInMonth(12, () => {});
      await words.hide();
      // The first real snowfall settles on roofs, roads, trees and hills.
      ctx.setWeather("snowflake");
      const weather = ctx.town.weather;
      await animate(6, (t) => { path(0.5 + t * 0.5); weather.restoreSnowCoverage(0.9 * smooth(t), true); });
      await words.show("December · Winter", "12月 · ふゆ");
      await wait(2.2);
      await words.hide();
      // Emi and Ren in their autumn scarves.
      const people = [ctx.resident(EMI), ctx.resident(REN)];
      moveTo(people[0], { x: LAPSE_MEET.x - 0.7, z: LAPSE_MEET.z, look: { x: LAPSE_MEET.x, z: LAPSE_MEET.z + 2 } });
      moveTo(people[1], { x: LAPSE_MEET.x + 0.8, z: LAPSE_MEET.z + 0.2, look: { x: LAPSE_MEET.x, z: LAPSE_MEET.z + 2 } });
      moveTo(ctx.g.player, { x: LAPSE_MEET.x, z: LAPSE_MEET.z + 2.2, look: LAPSE_MEET });
      camera.set(view([LAPSE_MEET.x + 0.8, 2.4, LAPSE_MEET.z + 5.4], [LAPSE_MEET.x, 1.1, LAPSE_MEET.z]), true);
      camera.clean(false);
      people.forEach((person) => person.emote("cheer", 1.2));
      await ctx.say(emi, "Look! Snow! Our scarves are warm.", "みて！ ゆきだよ。マフラーが あったかい！");
    });
  } finally { words.remove(); }
}

const TOUR: Record<Season, { pos: number[]; look: number[] }> = {
  spring: { pos: [-1, 9, 2], look: [5.4, 0.5, -13] },
  summer: { pos: [25, 11, 1], look: [32, 0, -17] },
  autumn: { pos: [23, 9, -12], look: [31, 2, -29] },
  winter: { pos: [...RESORT_VIEW.pos], look: [...RESORT_VIEW.look] }
};

const SEASON_ANSWERS: PhraseId[] = ["iLikeSpring", "iLikeSummer", "iLikeAutumn", "iLikeWinter"];
const ANSWER_SEASON: Partial<Record<PhraseId, [string, string]>> = {
  iLikeSpring: ["spring", "はる"], iLikeSummer: ["summer", "なつ"], iLikeAutumn: ["autumn", "あき"], iLikeWinter: ["winter", "ふゆ"]
};

/**
 * The year finale: a tour over the town with the child's drawings from each season, then the snow melts and the
 * cherry blossoms return in April; everyone gathers by the grove and thanks the child. `people` are the residents
 * who gather (Kai has said goodbye before this: he is a winter visitor).
 */
export async function yearFinale(ctx: StoryContext, people: () => Character[]) {
  const words = card(ctx, "seasons-year-finale");
  const album = memoryAlbum(ctx.g.ui);
  try {
    await ctx.scene(async (camera) => {
      camera.clean(true);
      await words.show("One year in Four Seasons Town", "しきの まちの いちねん");
      await wait(1.6);
      await words.hide();
      const seasons: Season[] = ["spring", "summer", "autumn", "winter"];
      for (const [i, season] of seasons.entries()) {
        const from = i ? viewOf(TOUR[seasons[i - 1]]) : view([-8, 20, 26], [0, 2, -14]);
        const path = along(camera, [from, viewOf(TOUR[season])]);
        await animate(2.6, path);
        await album.show(season, seasonMemories(ctx.save, season));
        await wait(2.4);
        await album.hide();
      }
      // Spring comes back: the snow melts and the cherry blossoms open.
      const grove = { x: HANAMI_MEADOW.minX + (HANAMI_MEADOW.maxX - HANAMI_MEADOW.minX) / 2, z: HANAMI_MEADOW.maxZ - 1 };
      const toGrove = along(camera, [viewOf(TOUR.winter), view([grove.x - 3, 8, grove.z + 12], [grove.x, 2.4, grove.z - 5])]);
      await animate(3, toGrove);
      await words.show("Winter → Spring", "ふゆ → はる");
      const weather = ctx.town.weather, snow = weather.snowCoverage;
      ctx.setWeather("sun");
      await animate(6, (t) => { ctx.town.blendSeason("winter", "spring", smooth(t)); weather.restoreSnowCoverage(snow * (1 - smooth(t)), true); });
      await ctx.g.seasons?.arriveInMonth(4, () => {});
      ctx.setWeather("sun");
      await words.hide();
      await words.show("April · Spring", "4月 · はる");
      await wait(2);
      await words.hide();
      // Everyone gathers under the blossoms.
      const crowd = people();
      const centre = { x: grove.x, z: grove.z + 3.2 };
      crowd.forEach((person, i) => {
        const a = -0.9 + (i / Math.max(1, crowd.length - 1)) * 1.8;
        moveTo(person, { x: centre.x + Math.sin(a) * 2.4, z: centre.z - Math.cos(a) * 1.4, look: { x: centre.x, z: centre.z + 1.6 } });
      });
      moveTo(ctx.g.player, { x: centre.x, z: centre.z + 1.6, look: centre });
      camera.set(view([centre.x + 1, 3.2, centre.z + 7.5], [centre.x, 1.3, centre.z - 0.4]), true);
      camera.clean(false);
      crowd.forEach((person) => person.emote("cheer", 1.4));
      await ctx.say("guest:cal", "The cherry blossoms are back. It's spring again!", "さくらが さいたよ。また はるだね！");
      await ctx.say("guest:cal", "You made our river, our houses, the lake, the waterfall and the mountain.", "かわも いえも みずうみも たきも やまも、きみが つくったね。");
      await ctx.say("guest:cal", "Thank you for making our town!", "まちを つくって くれて ありがとう！");
      const said = await ctx.ask({ kind: "choice", options: SEASON_ANSWERS,
        question: { who: "guest:cal", en: "What season do you like?", ja: "どの きせつが すき？" } });
      const [seasonEn, seasonJa] = ANSWER_SEASON[said] ?? ["winter", "ふゆ"];
      crowd.forEach((person, i) => person.emote(i % 2 ? "laugh" : "cheer", 1.2));
      await ctx.say("guest:cal", `I like ${seasonEn}, too!`, `ぼくも ${seasonJa}が すき！`);
      for (const person of crowd.slice(0, 3)) {
        const id = person.root.name.replace("seasons-resident-", "");
        await ctx.say(`guest:${id}`, "Thank you!", "ありがとう！");
      }
      ctx.g.dialogue.hide();
      camera.clean(true);
      const up = along(camera, [view([centre.x + 1, 3.2, centre.z + 7.5], [centre.x, 1.3, centre.z - 0.4]), view([-4, 30, 40], [-4, 4, -16])]);
      await animate(5, up);
      await words.show("Four Seasons Complete!", "しきの まち かんせい！");
      await wait(3);
      await words.hide();
      await words.show("Every season is open. Visit any month with the calendar!", "どの きせつにも いけるよ。カレンダーで あそぼう！");
      await wait(3.2);
      await words.hide();
      camera.clean(false);
    });
  } finally { words.remove(); album.remove(); }
}
