import { artFromDrawing, renderArt } from "../../draw/art.ts";
import { drawingBounds, renderDrawing, strokesOf, type Drawing } from "../../draw/drawing.ts";
import { shopMenu } from "../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../game/town/common.ts";
import { exampleFor } from "../../recognition/examples.ts";
import { POLICY } from "../../recognition/policy.ts";
import type { Ranked } from "../../recognition/recognizer.ts";
import { hasMinimumInk } from "../../recognition/strokes.ts";
import { labelWord, SHAPE_LABELS, withArticle, WORDS, type TargetId } from "../../recognition/vocab.ts";
import { h } from "../../ui/dom.ts";
import type { Guess } from "../../ui/drawPanel.ts";
import { foodSources, GUIDED_FOODS, isFoodLabel, SUGGESTED_FOODS } from "../food.ts";
import type { StoryContext } from "./types.ts";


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

/** Live guess while drawing (2026-12-13, from main's spring pass): names food it sees, nudges away from non-food. */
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

export function minimumInkProblem(drawing: Drawing) {
  if (hasMinimumInk(strokesOf(drawing), POLICY)) return null;
  const bounds = drawingBounds(drawing);
  return { en: "Draw it bigger!", ja: "もっと おおきく かいてね！", at: [bounds.minX + bounds.w / 2, bounds.minY + bounds.h / 2] as [number, number] };
}

async function chooseFood(ctx: StoryContext, spot: ReturnType<typeof townDrawSpot>, key: string) {
  const { g } = ctx;
  const label = await shopMenu(g.ui, ["Let's draw one of these!", "この なかから えらんで かこう！"],
    GUIDED_FOODS.map((value) => ({
      value, test: `${key}-${value}`, label: [labelWord(value), japaneseLabel(value)],
      picture: renderDrawing(exampleFor(value)!, { size: 72 })
    })), { cancel: ["Not now", "またね"] });
  if (!label) return null;

  const out = await g.drawFor(label, spot, { allowCancel: true, strict: true, help: 1 });
  return out ? { label, art: artFromDrawing(out.drawing) } : null;
}

function suggestionsTitle(key: string) {
  const row = h("div", { "data-test": `${key}-suggestions`, style: {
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

async function drawFood(ctx: StoryContext, residentId: string, key: string) {
  const { g } = ctx;
  const speaker = `guest:${residentId}` as const;
  const spot = townDrawSpot(key, ctx.resident(residentId).position);
  const savedMisses = ctx.progress.data?.foodMisses;
  let misses = typeof savedMisses === "number" ? savedMisses : 0;
  const model = g.recognizer;
  const title = model && misses < FREE_ATTEMPTS ? suggestionsTitle(key) : "Draw some food!";
  while (model && misses < FREE_ATTEMPTS) {
    const out = await g.drawFree(spot, {
      title, ja: "たべものを かこう！", say: "Draw some food!",
      guess: (drawing) => foodGuess(model.recognize(strokesOf(drawing)).ranked),
      validate: minimumInkProblem
    }, { celebrate: false });
    if (!out) return null;
    const result = foodAttempt(model.recognize(strokesOf(out.drawing)).ranked, misses);
    if (result.kind === "accept") return { label: result.label, art: artFromDrawing(out.drawing) };

    misses = result.misses;
    ctx.setStage(ctx.progress.stage, { ...ctx.progress.data, foodMisses: misses });
    g.markDrawingSaved();
    if (result.label) {
      await ctx.say(speaker, `That's ${withArticle(result.label)}! It's not food.`,
        `${japaneseLabel(result.label)}だね！ たべものじゃ ないよ。`);
    } else {
      await ctx.say(speaker, "I can't tell yet. Try one of these!", "まだ わからないな。この なかから かいてみよう！");
    }
  }
  return chooseFood(ctx, spot, key);
}

export async function getFood(ctx: StoryContext, residentId: string, key: string, importLabel = (_label: string) => true) {
  const { g } = ctx;
  const options = foodSources(null, g.storage ?? undefined).food.flatMap(({ label, art }) => art && importLabel(label) ? [{ label, art }] : []);
  if (options.length) {
    const action = await shopMenu(g.ui, ["Can you make some food?", "たべものを つくって くれる？"], [
      { value: "draw", test: `${key}-draw`, label: ["Draw some food", "たべものを かく"] },
      { value: "reuse", test: `${key}-reuse`, label: ["Use my drawing", "じぶんの えを つかう"] }
    ], { cancel: ["Not now", "またね"] });
    if (!action) return null;
    if (action === "reuse") {
      return shopMenu(g.ui, ["Use my drawing", "じぶんの えを つかう"], options.map((value, index) => ({
        value, test: `${key}-reuse-${index}`, label: [labelWord(value.label), japaneseLabel(value.label)],
        picture: renderArt(value.art, 72).canvas
      })), { cancel: ["Not now", "またね"] });
    }
  }
  return drawFood(ctx, residentId, key);
}
