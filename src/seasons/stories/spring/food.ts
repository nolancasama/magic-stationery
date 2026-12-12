import { Sprite, SpriteMaterial } from "three";
import { artFromDrawing, type Art } from "../../../draw/art.ts";
import { artTexture } from "../../../draw/artTexture.ts";
import { drawingBounds, strokesOf, type Drawing } from "../../../draw/drawing.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { judgeWord, POLICY } from "../../../recognition/policy.ts";
import { hasMinimumInk } from "../../../recognition/strokes.ts";
import { labelWord, withArticle, WORDS, type TargetId } from "../../../recognition/vocab.ts";
import type { Character } from "../../../world/characters.ts";
import { animate, wait } from "../../../world/tween.ts";
import { isFoodLabel, SUGGESTED_FOODS } from "../../food.ts";
import { isRiceBall } from "../hanamiGeometry.ts";
import type { StoryContext } from "../types.ts";

const FOOD_KEY = "spring-food";
const FREE_ATTEMPTS = 2;
const EXTRA_WORDS: Record<string, string> = {
  car: "くるま", dog: "いぬ", flower: "はな", bus: "バス",
  pizza: "ピザ", cake: "ケーキ", donut: "ドーナツ", cookie: "クッキー",
  "ice cream": "アイスクリーム", "hot dog": "ホットドッグ", hamburger: "ハンバーガー",
  bread: "パン", "rice-ball": "おにぎり", "rice ball": "おにぎり"
};
const FOOD_PICTURES: Record<string, string> = {
  pizza: "🍕", cake: "🍰", donut: "🍩", cookie: "🍪", "ice cream": "🍦", "hot dog": "🌭",
  hamburger: "🍔", bread: "🍞"
};

function japaneseLabel(label: string): string {
  return WORDS[label as TargetId]?.ja ?? EXTRA_WORDS[label] ?? `「${labelWord(label)}」`;
}

export function foodAttempt(ranked: readonly { label: string }[], previousMisses: number) {
  const label = ranked[0]?.label;
  if (label && isFoodLabel(label)) return { kind: "accept", label } as const;
  const misses = previousMisses + 1;
  return { kind: misses < FREE_ATTEMPTS ? "retry" : "guide", label, misses } as const;
}

function drawingProblem(drawing: Drawing, en: string, ja: string) {
  const bounds = drawingBounds(drawing);
  return { en, ja, at: [bounds.minX + bounds.w / 2, bounds.minY + bounds.h / 2] as [number, number] };
}

async function chooseFood(ctx: StoryContext, spot: ReturnType<typeof townDrawSpot>) {
  const { g } = ctx;
  const label = await shopMenu(g.ui, ["Let's draw one of these!", "この なかから えらんで かこう！"],
    SUGGESTED_FOODS.map((value) => ({
      value, test: `spring-food-${value.replaceAll(" ", "-")}`, label: [labelWord(value), japaneseLabel(value)]
    })), { cancel: ["Not now", "またね"] });
  if (!label) return null;

  const ja = japaneseLabel(label);
  const model = g.recognizer;
  const options = { allowCancel: true, strict: true, help: 1 } as const;
  if (label === "rice-ball" || label === "rice ball") {
    const out = await g.drawFree(spot, {
      title: "Draw a rice ball!", ja: "おにぎりを かこう！", say: "Draw a rice ball!",
      validate: (drawing) => isRiceBall(artFromDrawing(drawing)) ? null : drawingProblem(drawing,
        "Draw a big, closed round or triangular rice ball!", "おおきく まるか さんかくを かいて、とじよう！")
    });
    return out ? { label, drawing: out.drawing } : null;
  }
  const out = Object.hasOwn(WORDS, label)
    ? await g.drawFor(label as TargetId, spot, options)
    : await g.drawFor({
      en: labelWord(label), ja, name: withArticle(label), promptJa: `${ja}を かこう！`,
      reference: FOOD_PICTURES[label] ?? "", example: null,
      judge: model?.has(label) ? (strokes) => judgeWord(model.recognize(strokes), { accepts: { [label]: 1 } }) : null
    }, spot, options);
  return out ? { label, drawing: out.drawing } : null;
}

async function drawFood(ctx: StoryContext, residentId: string) {
  const { g } = ctx;
  const speaker = `guest:${residentId}` as const;
  const spot = townDrawSpot("spring-food", ctx.resident(residentId).position);
  const savedMisses = ctx.progress.data?.foodMisses;
  let misses = typeof savedMisses === "number" ? savedMisses : 0;
  const model = g.recognizer;
  while (model && misses < FREE_ATTEMPTS) {
    const out = await g.drawFree(spot, {
      title: "Draw some food!", ja: "たべものを かこう！", say: "Draw some food!",
      validate: (drawing) => hasMinimumInk(strokesOf(drawing), POLICY) ? null : drawingProblem(drawing,
        "Draw it bigger!", "もっと おおきく かいてね！")
    }, { celebrate: false });
    if (!out) return null;
    const result = foodAttempt(model.recognize(strokesOf(out.drawing)).ranked, misses);
    if (result.kind === "accept") return { label: result.label, drawing: out.drawing };

    misses = result.misses;
    ctx.progress.data = { ...ctx.progress.data, foodMisses: misses };
    ctx.persist();
    g.markDrawingSaved();
    if (result.label) {
      await ctx.say(speaker, `That's ${withArticle(result.label)}! It's not food.`,
        `${japaneseLabel(result.label)}だね！ たべものじゃ ないよ。`);
    } else {
      await ctx.say(speaker, "I can't tell what food that is. Let's try again!", "なんの たべものかな？ もういちど かこう！");
    }
  }
  return chooseFood(ctx, spot);
}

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
  const speaker = `guest:${residentId}` as const;
  let art = ctx.save.creations[FOOD_KEY];
  if (!art) {
    await ctx.say(speaker, "I'm hungry.", "おなかが すいた。");
    await ctx.say(speaker, "I want something to eat.", "なにか たべたいな。");
    await ctx.say(speaker, "Can you make some food?", "たべものを つくって くれる？");
    const result = await drawFood(ctx, residentId);
    if (!result) return false;
    art = ctx.save.creations[FOOD_KEY] = artFromDrawing(result.drawing);
    ctx.progress.data = { ...ctx.progress.data, foodLabel: result.label };
    ctx.persist();
    ctx.g.markDrawingSaved();
  }

  await showAndEat(ctx.resident(residentId), art);
  await ctx.say(speaker, "Delicious!", "おいしい！");
  await ctx.say(speaker, "Thank you!", "ありがとう！");
  await ctx.say(speaker, "Let's have a picnic!", "ピクニックを しよう！");
  return true;
}
