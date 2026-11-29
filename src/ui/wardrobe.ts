import { audio } from "../audio/audio.ts";
import { REWARDS, type RewardId } from "../game/afterTalk.ts";
import type { SaveData } from "../game/save.ts";
import { h } from "./dom.ts";

export class Wardrobe {
  readonly button = h("button", {
    type: "button", class: "icon-btn", title: "Wardrobe / きがえ", "aria-label": "Wardrobe",
    "aria-expanded": "false", "aria-controls": "wardrobe", "data-test": "wardrobe", hidden: true
  }, "👕");
  private readonly list = h("div", { class: "wardrobe-list" });
  private readonly panel = h("section", {
    id: "wardrobe", class: "card wardrobe-panel", "aria-labelledby": "wardrobe-title", hidden: true
  }, h("div", { class: "wardrobe-heading" },
    h("h2", { id: "wardrobe-title" }, "Wardrobe", h("span", { class: "ja" }, "きがえ")),
    h("button", { type: "button", "aria-label": "Close wardrobe", onclick: () => this.close(true) }, "×")), this.list);
  private card: HTMLElement | null = null;

  constructor(private parent: HTMLElement, private onToggle: (id: RewardId) => void) {
    parent.append(this.panel);
    this.button.addEventListener("click", () => {
      audio.click();
      if (this.panel.hidden) {
        this.panel.hidden = false;
        this.button.setAttribute("aria-expanded", "true");
      } else this.close();
    });
    this.panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.close(true);
    });
  }

  close(focus = false) {
    this.panel.hidden = true;
    this.button.setAttribute("aria-expanded", "false");
    if (focus) this.button.focus();
  }

  sync(rewards: SaveData["rewards"]) {
    const earned = rewards?.earned ?? [];
    this.button.hidden = earned.length === 0;
    if (this.button.hidden) this.close();
    const focused = this.list.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.reward : undefined;
    this.list.replaceChildren(...earned.map((id) => {
      const { en, ja, icon } = REWARDS[id];
      const item = h("button", {
        type: "button", "data-reward": id, "aria-pressed": String(!!rewards?.worn.includes(id)),
        onclick: () => { audio.click(); this.onToggle(id); }
      }, h("span", { class: "reward-icon", "aria-hidden": "true" }, icon),
      h("span", {}, en, h("span", { class: "ja" }, ja)), h("span", { class: "worn-check", "aria-hidden": "true" }, "✓"));
      return item;
    }));
    if (focused) this.list.querySelector<HTMLElement>(`[data-reward="${focused}"]`)?.focus();
  }

  showReward(id: RewardId | null) {
    this.card?.remove();
    this.card = null;
    if (!id) return;
    const { en, ja, icon } = REWARDS[id];
    this.card = h("div", { class: "card reward-card passthrough", "data-test": "reward-card", role: "status" },
      h("span", { class: "reward-icon", "aria-hidden": "true" }, icon),
      h("div", {}, `You got ${id === "animalEars" ? "" : /^[aeiou]/i.test(en) ? "an " : "a "}${en.toLowerCase()}!`, h("span", { class: "ja" }, `${ja}を ゲットしたよ！`)));
    this.parent.append(this.card);
  }
}
