import { renderArt } from "../../../draw/art.ts";
import { PHRASES, summerFoodPhrase } from "../../../speech/phrases.ts";
import { h } from "../../../ui/dom.ts";
import { BENCH_SEAT_Y } from "../../../world/town/seats.ts";
import { wait } from "../../../world/tween.ts";
import type { Seat, StallItem } from "../../summer/api.ts";
import { routeReaches, sit, walkTo } from "../spring/world.ts";
import type { StoryContext } from "../types.ts";
import { saveSummerData } from "./food.ts";

export class SummerMeals {
  private food: StallItem | null = null;
  private bites = 0;
  private eating = false;
  private button?: HTMLButtonElement;
  private bench?: Seat;

  constructor(private readonly ctx: StoryContext, private readonly benches: () => readonly Seat[],
    private readonly delay = wait) {}

  state() {
    return { heldFood: this.food?.label ?? null, bites: this.bites, eating: this.eating };
  }

  async order(id: string, item: StallItem) {
    const who = `guest:${id}` as const;
    const phrase = summerFoodPhrase(item.label);
    if (!phrase) {
      await this.ctx.say(who, "Coming soon!", "もうすぐだよ！");
      return;
    }
    await this.eat(true);
    const { ctx } = this;
    const question = { who, en: "What do you want?", ja: "なにに する？" };
    await ctx.say(who, question.en, question.ja);
    await ctx.ask({ kind: "command", options: [phrase], question, briefRetry: true });
    const keeper = ctx.resident(id);
    keeper.emote("give");
    await Promise.all([ctx.say(who, "Here you are!", "はい、どうぞ！"),
      ctx.town.summer.handFood(keeper, ctx.g.player, item)]);
    this.hold(item);
    saveSummerData(ctx, { foodOrdered: true });
    await ctx.ask({ kind: "command", options: ["thankYou"], briefRetry: true,
      question: { who, en: "Here you are!", ja: "はい、どうぞ！" },
      goal: { en: PHRASES.thankYou.en, ja: "ありがとう。" } });
  }

  hold(item: StallItem) {
    this.food = item;
    this.bites = 0;
    const { g } = this.ctx;
    if (!g.ui) return;
    this.button?.remove();
    const picture = item.art ? renderArt(item.art, 30).canvas : h("span", { "aria-hidden": "true" }, "🍧");
    this.button = h("button", { type: "button", class: "seasons-view", "data-test": "summer-eat",
      style: { top: "auto", right: "auto", bottom: "68px", left: "50%", transform: "translateX(-50%)", zIndex: "6" },
      onclick: () => {
        if (!g.canInteractInSeasons || this.ctx.busy || this.eating) return;
        void this.ctx.scene(() => this.eat(false));
      }
    }, picture, h("span", {}, "Eat", h("small", { lang: "ja" }, "たべる")));
    g.ui.append(this.button);
  }

  seatAt(bench: Seat) {
    sit(this.ctx.g.player, bench, BENCH_SEAT_Y);
    this.bench = bench;
  }

  updateSeat() {
    const { bench, ctx: { g: { player } } } = this;
    if (!bench) return;
    if (!player.seated || player.moving || Math.hypot(player.position.x - bench.x, player.position.z - bench.z) > 0.08) {
      if (player.seated) player.standUp();
      this.bench = undefined;
    }
  }

  async eat(quick: boolean) {
    if (!this.food || this.eating) return;
    const { g, town } = this.ctx;
    const { player } = g;
    this.eating = true;
    if (this.button) this.button.disabled = true;
    try {
      if (!quick && !player.seated) {
        let best: Seat | undefined;
        let nearest = 1.6;
        for (const bench of this.benches()) {
          const distance = Math.hypot(player.position.x - bench.x, player.position.z - bench.z);
          if (distance <= nearest && routeReaches(town.nav, player.position, bench, player.radius)) {
            best = bench;
            nearest = distance;
          }
        }
        if (best) {
          const speed = player.speed;
          try {
            if (await walkTo(player, best)) this.seatAt(best);
          } finally { player.speed = speed; }
        }
      }
      const duration = quick ? 0.5 : 0.9;
      do {
        player.emote("eat", duration);
        await this.delay(duration / 2);
        if (!this.food) return;
        town.summer.biteFood(player, ++this.bites);
        if (this.bites === 3) {
          this.food = null;
          this.button?.remove();
          this.button = undefined;
        }
        await this.delay(duration / 2);
      } while (quick && this.food);
      if (!this.food) g.hud.say("Yum!", "おいしい！");
    } finally {
      this.eating = false;
      if (this.button) this.button.disabled = false;
    }
  }

  dispose() {
    if (this.food) this.ctx.town.summer.carryFood(this.ctx.g.player, null);
    if (this.bench) this.ctx.g.player.standUp();
    this.bench = undefined;
    this.food = null;
    this.bites = 0;
    this.button?.remove();
    this.button = undefined;
  }
}
