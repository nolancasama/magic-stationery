import { Sprite, SpriteMaterial } from "three";
import { artFromDrawing, renderArt, type Art } from "../../../draw/art.ts";
import { artTexture } from "../../../draw/artTexture.ts";
import { drawingBounds, renderDrawing, strokesOf, type Drawing } from "../../../draw/drawing.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { exampleFor } from "../../../recognition/examples.ts";
import { POLICY } from "../../../recognition/policy.ts";
import type { Ranked } from "../../../recognition/recognizer.ts";
import { hasMinimumInk } from "../../../recognition/strokes.ts";
import { labelWord, SHAPE_LABELS, withArticle, WORDS, type TargetId } from "../../../recognition/vocab.ts";
import { h } from "../../../ui/dom.ts";
import type { Guess } from "../../../ui/drawPanel.ts";
import type { Character } from "../../../world/characters.ts";
import { animate, wait } from "../../../world/tween.ts";
import { foodSources, GUIDED_FOODS, isFoodLabel, SUGGESTED_FOODS } from "../../food.ts";
import type { StoryContext } from "../types.ts";
import { checkpoint } from "./progress.ts";

const FOOD_KEY = "spring-food";
const FREE_ATTEMPTS = 2;
const EXTRA_WORDS: Record<string, string> = {
  car: "くるま", dog: "いぬ", flower: "はな", bus: "バス",
  pizza: "ピザ", donut: "ドーナツ", "ice cream": "アイスクリーム"
};
const FOOD_PICTURES: Record<string, string> = {
  strawberry: "🍓", donut: "🍩", sandwich: "🥪", pizza: "🍕", "ice cream": "🍦"
};

function japaneseLabel(label: string): string {
  return WORDS[label as TargetId]?.ja ?? EXTRA_WORDS[label] ?? `「${labelWord(label)}」`;
}

export function foodAttempt(ranked: readonly Ranked[], previousMisses: number) {
  const best = ranked[0];
  if (best && isFoodLabel(best.label) && best.p >= POLICY.acceptScore) return { kind: "accept", label: best.label } as const;
  const label = best && !isFoodLabel(best.label) && !SHAPE_LABELS.has(best.label) && best.p >= POLICY.surpriseP
    ? best.label : undefined;
  const misses = previousMisses + 1;
  return { kind: misses < FREE_ATTEMPTS ? "retry" : "guide", label, misses } as const;
}

export function foodGuess(ranked: readonly Ranked[]): Guess | null {
  const best = ranked[0];
  if (!best) return null;
  if (isFoodLabel(best.label)) {
    if (foodAttempt(ranked, 0).kind === "accept") return { text: withArticle(best.label), isTarget: true };
    if (best.p >= POLICY.top3Score) return { text: withArticle(best.label), isTarget: false };
  } else if (!SHAPE_LABELS.has(best.label) && best.p >= POLICY.surpriseP) {
    return { text: "", isTarget: false, message: "Hmm... draw some food!", ja: "たべものを かいてね！" };
  }
  return null;
}

function drawingProblem(drawing: Drawing, en: string, ja: string) {
  const bounds = drawingBounds(drawing);
  return { en, ja, at: [bounds.minX + bounds.w / 2, bounds.minY + bounds.h / 2] as [number, number] };
}

async function chooseFood(ctx: StoryContext, spot: ReturnType<typeof townDrawSpot>) {
  const { g } = ctx;
  const label = await shopMenu(g.ui, ["Let's draw one of these!", "この なかから えらんで かこう！"],
    GUIDED_FOODS.map((value) => ({
      value, test: `spring-food-${value}`, label: [labelWord(value), japaneseLabel(value)],
      picture: renderDrawing(exampleFor(value)!, { size: 72 })
    })), { cancel: ["Not now", "またね"] });
  if (!label) return null;

  const out = await g.drawFor(label, spot, { allowCancel: true, strict: true, help: 1 });
  return out ? { label, art: artFromDrawing(out.drawing) } : null;
}

function suggestionsTitle() {
  const row = h("div", { "data-test": "spring-food-suggestions", style: {
    display: "flex", flexWrap: "wrap", gap: "4px 12px", fontSize: "13px", lineHeight: "1.1"
  } });
  for (const label of SUGGESTED_FOODS) {
    const example = exampleFor(label as TargetId);
    const picture = example
      ? h("img", { src: renderDrawing(example, { size: 56, lineWidth: 3 }).toDataURL(), width: "26", height: "26", alt: "" })
      : h("span", { "aria-hidden": "true", style: { fontSize: "22px", lineHeight: "26px" } }, FOOD_PICTURES[label]);
    row.append(h("span", { style: { display: "grid", justifyItems: "center" } }, picture, labelWord(label)));
  }
  return `Draw some food!${row.outerHTML}`;
}

async function drawFood(ctx: StoryContext, residentId: string) {
  const { g } = ctx;
  const speaker = `guest:${residentId}` as const;
  const spot = townDrawSpot("spring-food", ctx.resident(residentId).position);
  const savedMisses = ctx.progress.data?.foodMisses;
  let misses = typeof savedMisses === "number" ? savedMisses : 0;
  const model = g.recognizer;
  const title = model && misses < FREE_ATTEMPTS ? suggestionsTitle() : "Draw some food!";
  while (model && misses < FREE_ATTEMPTS) {
    const out = await g.drawFree(spot, {
      title, ja: "たべものを かこう！", say: "Draw some food!",
      guess: (drawing) => foodGuess(model.recognize(strokesOf(drawing)).ranked),
      validate: (drawing) => hasMinimumInk(strokesOf(drawing), POLICY) ? null : drawingProblem(drawing,
        "Draw it bigger!", "もっと おおきく かいてね！")
    }, { celebrate: false });
    if (!out) return null;
    const result = foodAttempt(model.recognize(strokesOf(out.drawing)).ranked, misses);
    if (result.kind === "accept") return { label: result.label, art: artFromDrawing(out.drawing) };

    misses = result.misses;
    checkpoint(ctx, { foodMisses: misses });
    g.markDrawingSaved();
    if (result.label) {
      await ctx.say(speaker, `That's ${withArticle(result.label)}! It's not food.`,
        `${japaneseLabel(result.label)}だね！ たべものじゃ ないよ。`);
    } else {
      await ctx.say(speaker, "I can't tell yet. Try one of these!", "まだ わからないな。この なかから かいてみよう！");
    }
  }
  return chooseFood(ctx, spot);
}

async function getFood(ctx: StoryContext, residentId: string) {
  const { g } = ctx;
  const options = foodSources(null, g.storage ?? undefined).food.flatMap(({ label, art }) => art ? [{ label, art }] : []);
  if (options.length) {
    const action = await shopMenu(g.ui, ["Can you make some food?", "たべものを つくって くれる？"], [
      { value: "draw", test: "spring-food-draw", label: ["Draw some food", "たべものを かく"] },
      { value: "reuse", test: "spring-food-reuse", label: ["Use my drawing", "じぶんの えを つかう"] }
    ], { cancel: ["Not now", "またね"] });
    if (!action) return null;
    if (action === "reuse") {
      return shopMenu(g.ui, ["Use my drawing", "じぶんの えを つかう"], options.map((value, index) => ({
        value, test: `spring-food-reuse-${index}`, label: [labelWord(value.label), japaneseLabel(value.label)],
        picture: renderArt(value.art, 72).canvas
      })), { cancel: ["Not now", "またね"] });
    }
  }
  return drawFood(ctx, residentId);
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
    const result = await getFood(ctx, residentId);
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
