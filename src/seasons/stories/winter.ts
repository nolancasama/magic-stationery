import { Mesh, MeshLambertMaterial } from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import { townDrawSpot } from "../../game/town/common.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { Parts } from "../../world/parts.ts";
import type { Story, StoryContext } from "./types.ts";

const HOME = { x: -2, z: -16.2 };
const FOOT = { x: 0, z: -16.2 };
const MOUNTAIN = "winter-mountain";
const clothing = new WeakMap<StoryContext, { scarf: Mesh; skis: Mesh; material: MeshLambertMaterial }>();

/** NPC dialogue is the question of a guarded speaking turn, like the weather requests. */
async function reply(ctx: StoryContext, en: string, ja: string, answer: PhraseId) {
  await ctx.say("guest:kai", en, ja);
  return ctx.ask({ kind: "command", options: [answer], briefRetry: true, question: { who: "guest:kai", en, ja } });
}

function syncSkier(ctx: StoryContext) {
  const kai = ctx.resident("kai");
  let outfit = clothing.get(ctx);
  if (!outfit) {
    // Both accessories use the resident's existing Look colour fields, including the cap colour.
    const colour = kai.look.extraColor ?? kai.look.shirt;
    const material = new MeshLambertMaterial({ vertexColors: true });
    const scarf = new Mesh(new Parts()
      .torus(0.17, 0.055, colour, { p: [0, 0.755, 0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 6, 12)
      .box(0.09, 0.28, 0.045, colour, { p: [0.09, 0.625, 0.185], r: [0.08, 0, -0.08] }).build(), material);
    scarf.name = "winter-skier-scarf";
    const parts = new Parts();
    for (const x of [-0.12, 0.12]) {
      parts.box(0.105, 0.035, 1.35, colour, { p: [x, 0.025, 0.16] });
      parts.box(0.105, 0.035, 0.2, colour, { p: [x, 0.055, 0.92], r: [-0.3, 0, 0] });
      parts.box(0.09, 0.045, 0.17, "#34394b", { p: [x, 0.065, 0.02] });
    }
    const skis = new Mesh(parts.build(), material);
    skis.name = "winter-skier-skis";
    kai.model.add(scarf, skis);
    outfit = { scarf, skis, material };
    clothing.set(ctx, outfit);
  }
  outfit.skis.visible = ctx.progress.done;
  if (ctx.progress.done) {
    kai.stop();
    kai.place(FOOT.x, FOOT.z, 0);
    kai.holdPosition = true;
  }
}

export const winterSki: Story = {
  id: "winter-ski",
  residents: [{
    id: "kai", name: "Kai", voice: { pitch: 1.02, rate: 0.9 },
    look: {
      skin: "#efc5a3", hair: "#45362c", hairStyle: "short", shirt: "#477fae", legs: "#334e6b",
      shoes: "#3b3843", extras: ["cap"], extraColor: "#ee7159", scale: 1.2
    },
    home: HOME, seasons: ["winter"],
    request: { en: "Kai wants to go skiing!", ja: "カイは スキーが したいよ！" }
  }],
  available: () => true,
  marker: (ctx) => ctx.progress.done ? null : "kai",
  sync(ctx) {
    if (ctx.progress.stage === "start") ctx.setStage("mountain");
    syncSkier(ctx);
  },
  async run(ctx) {
    if (ctx.progress.done) {
      await reply(ctx, "The ski area is coming soon!", "スキーじょうは もうすぐ できるよ！", "letsYes");
      return;
    }
    if (!ctx.save.creations[MOUNTAIN] || ctx.progress.stage === "mountain") {
      ctx.setStage("mountain");
      await reply(ctx, "I want to go skiing, but there is no mountain!", "スキーが したいのに、やまが ないよ！", "letsYes");
      let art = ctx.save.creations[MOUNTAIN];
      let installed = !!art && ctx.town.installWinterMountain(art);
      while (!installed) {
        const spot = townDrawSpot("seasons-winter-mountain", ctx.g.player.position);
        const out = await ctx.g.drawFor("mountain", spot, { strict: true, allowCancel: true });
        if (!out) return;
        art = artFromDrawing(out.drawing);
        installed = ctx.town.installWinterMountain(art, true);
        if (!installed) {
          await reply(ctx, "I couldn't make a solid mountain. Draw a wide mountain with a clear peak and a base!",
            "やまを つくれなかったよ。ひろい すそと はっきりした てっぺんを かこう！", "letsYes");
          continue;
        }
        ctx.save.creations[MOUNTAIN] = art;
        ctx.persist();
        ctx.g.markDrawingSaved();
        audio.magic();
        await ctx.cinematic([ctx.town.mountainView()], 2.2);
      }
      ctx.resident("kai").emote("cheer", 2);
      await reply(ctx, "A mountain! Thank you!", "やまだ！ ありがとう！", "youreWelcome");
      ctx.setStage("snow");
    }
    if (!await ctx.requestWeather("snowflake", {
      who: "guest:kai", en: "There is no snow. I want snow! I want to go skiing.",
      ja: "ゆきが ないよ。ゆきが ほしい！ スキーが したいな。"
    })) return;
    // Timed story beat: the shared accumulation keeps growing while the child sees the slopes whiten.
    await ctx.cinematic([ctx.town.mountainView()], 8);
    ctx.resident("kai").emote("cheer", 2);
    await reply(ctx, "Now I can ski! Thank you!", "これで スキーが できるよ！ ありがとう！", "youCanSkiInWinter");
    ctx.complete();
  },
  dispose(ctx) {
    const outfit = clothing.get(ctx);
    if (!outfit) return;
    outfit.scarf.removeFromParent();
    outfit.skis.removeFromParent();
    outfit.scarf.geometry.dispose();
    outfit.skis.geometry.dispose();
    outfit.material.dispose();
    clothing.delete(ctx);
  }
};
