import { Sprite, SpriteMaterial } from "three";
import type { Art } from "../../../draw/art.ts";
import { artTexture } from "../../../draw/artTexture.ts";
import type { Character } from "../../../world/characters.ts";
import { animate, wait } from "../../../world/tween.ts";
import { getFood } from "../foodDrawing.ts";
import type { StoryContext } from "../types.ts";
import { checkpoint } from "./progress.ts";

export { foodAttempt, foodGuess } from "../foodDrawing.ts";

const FOOD_KEY = "spring-food";

async function showAndEat(resident: Character, art: Art) {
  const map = artTexture(art, art.w / art.h);
  const material = new SpriteMaterial({ map });
  const food = new Sprite(material);
  const size = Math.max(art.w, art.h);
  food.name = FOOD_KEY;
  food.scale.set(0.52 * art.w / size, 0.52 * art.h / size, 1);
  food.position.y = 0.12;
  resident.hand.add(food);
  try {
    resident.emote("give", 1.2);
    await wait(0.8);
    resident.emote("think", 0.9);
    const scale = food.scale.clone();
    await animate(0.8, (t) => food.scale.copy(scale).multiplyScalar(1 - t));
    resident.emote("nod", 0.8);
  } finally {
    food.removeFromParent();
    material.dispose();
    map.dispose();
  }
}

/** Returns false when a child stops drawing so the resident's request stays available. */
export async function hungryFood(ctx: StoryContext, residentId: string): Promise<boolean> {
  if (ctx.progress.data?.foodServed) return true;
  const speaker = `guest:${residentId}` as const;
  let art = ctx.save.creations[FOOD_KEY];
  if (!art) {
    if (!ctx.progress.data?.foodRequestStarted) {
      await ctx.say(speaker, "I'm hungry.", "おなかが すいた。");
      await ctx.say(speaker, "I want something to eat.", "なにか たべたいな。");
      await ctx.say(speaker, "Can you make some food?", "たべものを つくって くれる？");
      checkpoint(ctx, { foodRequestStarted: true });
    }
    const result = await getFood(ctx, residentId, FOOD_KEY);
    if (!result) return false;
    art = ctx.save.creations[FOOD_KEY] = result.art;
    checkpoint(ctx, { foodLabel: result.label });
    ctx.g.markDrawingSaved();
  }

  await showAndEat(ctx.resident(residentId), art);
  await ctx.say(speaker, "Delicious!", "おいしい！");
  await ctx.say(speaker, "Thank you!", "ありがとう！");
  await ctx.say(speaker, "Let's have a picnic!", "ピクニックを しよう！");
  checkpoint(ctx, { foodServed: true });
  return true;
}
