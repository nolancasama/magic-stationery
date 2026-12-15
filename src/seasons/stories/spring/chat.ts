import type { StoryContext } from "../types.ts";
import { EMI, REN } from "./life.ts";
import { atLeast, springStage } from "./progress.ts";

type Line = readonly [who: "self" | "player", en: string, ja: string];

/**
 * What Emi and Ren say when tapped after the cherry blossoms, away from home (2026-12-15, DESIGN_DECISIONS "Plan
 * review: Pet Shop visibility and spring refinements" §9). Optional small talk: each tap plays the next exchange;
 * nothing here asks the child to speak, and an active request always wins (the caller checks the marker first).
 */
export function springChatLines(id: string, stage: ReturnType<typeof springStage>, rainy: boolean): readonly (readonly Line[])[] {
  const picnicDone = atLeast(stage, "minigame");
  if (id === EMI) {
    return [
      [["self", "Do you like cherry blossoms?", "さくらは すき？"], ["player", "Yes, I do!", "うん、すき！"], ["self", "Me too!", "わたしも！"]],
      [["self", "They're beautiful!", "きれいだね！"]],
      [["self", "I like spring.", "はるが すき。"]]
    ];
  }
  if (id === REN) {
    return [
      picnicDone ? [["self", "The picnic was fun!", "ピクニック たのしかったね！"]] : [["self", "Let's have a picnic!", "ピクニックを しよう！"]],
      [["self", "What food do you like?", "なにが すき？"], ["player", "I like strawberries!", "いちごが すき！"], ["self", "Me too!", "ぼくも！"]],
      rainy ? [["self", "It's rainy today.", "きょうは あめだね。"]] : [["self", "It's a beautiful day!", "いい てんきだね！"]]
    ];
  }
  return [];
}

const turns = new WeakMap<StoryContext, Map<string, number>>();

export async function springChat(ctx: StoryContext, id: string) {
  const rainy = ctx.weather === "rain" || ctx.weather === "lightning";
  const exchanges = springChatLines(id, springStage(ctx.progress), rainy);
  if (!exchanges.length) return;
  const count = turns.get(ctx) ?? new Map<string, number>();
  turns.set(ctx, count);
  const turn = count.get(id) ?? 0;
  count.set(id, turn + 1);
  const person = ctx.resident(id);
  person.emote("wave", 1);
  for (const [who, en, ja] of exchanges[turn % exchanges.length]) {
    if (who === "self") await ctx.say(`guest:${id}`, en, ja);
    else {
      ctx.g.player.emote("nod", 1);
      await ctx.say("player", en, ja);
    }
  }
}
