import { artFromDrawing, renderArt } from "../../../draw/art.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { exampleFor } from "../../../recognition/examples.ts";
import { judgeWord } from "../../../recognition/policy.ts";
import { WORDS, type TargetId } from "../../../recognition/vocab.ts";
import type { PhraseId } from "../../../speech/phrases.ts";
import { foodSources, isFoodLabel } from "../../food.ts";
import type { SeasonsSave } from "../../save.ts";
import type { StallItem } from "../../summer/api.ts";
import { getFood } from "../foodDrawing.ts";
import type { StoryContext } from "../types.ts";
import { EMI, HARU } from "./progress.ts";

const FAVORITES = {
  iLikePizza: ["pizza", "ピザ", "🍕", "a pizza"],
  iLikeIceCream: ["ice cream", "アイスクリーム", "🍦", "ice cream"],
  iLikeHamburgers: ["hamburger", "ハンバーガー", "🍔", "a hamburger"],
  iLikeHotDogs: ["hot dog", "ホットドッグ", "🌭", "a hot dog"],
  iLikeDonuts: ["donut", "ドーナツ", "🍩", "a donut"],
  iLikeCake: ["cake", "ケーキ", "🍰", "a cake"],
  iLikeCookies: ["cookie", "クッキー", "🍪", "a cookie"],
  iLikeWatermelon: ["watermelon", "すいか", "🍉", "a watermelon"],
  iLikeStrawberries: ["strawberry", "いちご", "🍓", "a strawberry"],
  iLikeBananas: ["banana", "バナナ", "🍌", "a banana"],
  iLikeApples: ["apple", "りんご", "🍎", "an apple"]
} as const satisfies Partial<Record<PhraseId, readonly [string, string, string, string]>>;

const choices = Object.keys(FAVORITES) as (keyof typeof FAVORITES)[];
const foods = Object.values(FAVORITES);
export const FAVORITE_FOOD_OPTIONS: readonly PhraseId[] = choices;

export function favoriteFoodLabel(answer: string) {
  return choices.includes(answer as keyof typeof FAVORITES) ? FAVORITES[answer as keyof typeof FAVORITES][0] : undefined;
}

export function picnicStall(save: SeasonsSave): StallItem {
  const food = save.creations["spring-food"], strawberry = save.creations["spring-strawberry"];
  const label = save.stories.spring?.data?.foodLabel;
  if (food) return { art: food, label: typeof label === "string" && label ? label : "sandwich" };
  if (strawberry) return { art: strawberry, label: "strawberry" };
  return { art: null, label: "kakigori" };
}

export function summerStalls(save: SeasonsSave): StallItem[] {
  const data = save.stories.summer?.data;
  const drawn = (index: number, label: unknown): StallItem => {
    const art = save.creations[`summer-food-${index}`];
    return art && typeof label === "string" && isFoodLabel(label) ? { art, label } : { art: null, label: "?" };
  };
  return [drawn(0, data?.food0), drawn(1, data?.food1), picnicStall(save)];
}

export function saveSummerData(ctx: StoryContext, data: Record<string, unknown>) {
  ctx.setStage(ctx.progress.stage, { ...ctx.progress.data, ...data });
}

export async function favoriteStall(ctx: StoryContext) {
  if (ctx.save.creations["summer-food-0"]) return true;
  const { g } = ctx;
  let food = foods.find(([label]) => label === ctx.progress.data?.food0);
  if (!food) {
    const answer = await ctx.ask({ kind: "choice", options: [...FAVORITE_FOOD_OPTIONS], briefRetry: true,
      question: { who: `guest:${EMI}`, en: "What food do you like?", ja: "なにが すき？" } });
    food = foods.find(([label]) => label === favoriteFoodLabel(answer));
    if (!food) return false;
    saveSummerData(ctx, { food0: food[0] });
  }
  const [label, ja, picture, name] = food;
  const saved = foodSources(null, g.storage ?? undefined).food.find((item) => item.label === label && item.art)?.art;
  const choice = saved ? await shopMenu(g.ui, [`Draw ${name}!`, `${ja}を かこう！`], [
    { value: "reuse", test: "summer-favorite-reuse", label: ["Use my drawing", "じぶんの えを つかう"], picture: renderArt(saved, 72).canvas },
    { value: "draw", test: "summer-favorite-draw", label: ["Draw it", "えを かく"] }
  ], { cancel: ["Not now", "またね"] }) : "draw";
  if (!choice) return false;
  let art = choice === "reuse" ? saved : undefined;
  if (!art) {
    const target = label as TargetId;
    const model = g.recognizer;
    const spot = townDrawSpot("summer-food-0", ctx.resident(EMI).position);
    const out = await g.drawFor(WORDS[target] ? target : { en: label, ja, name, promptJa: `${ja}を かこう！`,
      example: exampleFor(target), reference: picture,
      judge: model ? (strokes) => judgeWord(model.recognize(strokes), { accepts: { [label]: 1 } }) : null
    }, spot, { allowCancel: true, help: 1 });
    if (!out) return false;
    art = artFromDrawing(out.drawing);
  }
  ctx.save.creations["summer-food-0"] = art;
  ctx.persist();
  g.markDrawingSaved();
  return true;
}

export async function anyFoodStall(ctx: StoryContext) {
  if (ctx.save.creations["summer-food-1"]) return true;
  if (!ctx.progress.data?.secondFoodAsked) {
    await ctx.say(`guest:${HARU}`, "Can you make some food?", "たべものを つくって くれる？");
    saveSummerData(ctx, { secondFoodAsked: true });
  }
  const food = await getFood(ctx, HARU, "summer-stall-food", isFoodLabel);
  if (!food) return false;
  ctx.save.creations["summer-food-1"] = food.art;
  saveSummerData(ctx, { food1: food.label });
  ctx.g.markDrawingSaved();
  return true;
}
