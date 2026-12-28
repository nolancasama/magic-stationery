import type { Story } from "./types.ts";
import { winterSki } from "./winter.ts";
import { houseStories } from "./houses.ts";
import { spring } from "./spring/index.ts";
import { summer } from "./summer/index.ts";
import { autumn } from "./autumn/index.ts";
import { winter } from "./winter/index.ts";

/** A small foundation story; the longer seasonal stories register in this array later. */
const windWish: Story = {
  id: "wind-wish",
  residents: [{
    id: "nori", name: "Nori", voice: { pitch: 1.16, rate: 0.9 },
    look: { skin: "#efc5a3", hair: "#493025", hairStyle: "short", shirt: "#69bca5", legs: "#536b9b", shoes: "#6a4b38", scale: 1.18 },
    home: { x: 5.3, z: -6.95 }, seasons: ["winter"],
    request: { en: "Nori wants a windy day!", ja: "ノリは かぜの ひが ほしいよ！" }
  }],
  available: () => true,
  marker: (ctx) => ctx.progress.done ? null : "nori",
  async run(ctx) {
    if (ctx.progress.done) {
      await ctx.say("guest:nori", "Thank you for the wind!", "かぜを ありがとう！");
      return;
    }
    ctx.setStage("weather");
    if (!await ctx.requestWeather("wind", { who: "guest:nori", en: "I want a windy day!", ja: "かぜの ひが ほしいな！" })) return;
    await ctx.say("guest:nori", "Look at the leaves! Thank you!", "はっぱを みて！ ありがとう！");
    ctx.complete();
  }
};

export const STORIES: readonly Story[] = [...houseStories, spring, summer, autumn, winter, windWish, winterSki];
export const STORY_IDS: readonly string[] = STORIES.map((story) => story.id);
