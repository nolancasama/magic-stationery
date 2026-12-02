import { audio } from "../audio/audio.ts";
import { REWARDS, type RewardId } from "../game/afterTalk.ts";
import { toggleReward, type SaveData } from "../game/save.ts";
import { designThumbnail } from "../graphics/designs.ts";
import { h } from "./dom.ts";
import "../graphics/designStudio.css";

export function normalizeBodyClothes(save: SaveData) {
  if (save.graphics.shirt !== null && save.rewards?.worn.includes("shopApron")) {
    save.rewards.worn = save.rewards.worn.filter((id) => id !== "shopApron");
  }
}

export function chooseShirt(save: SaveData, index: number | null) {
  if (index !== null && !save.graphics.designs.tshirt?.[index]) return;
  save.graphics.shirt = index;
  if (save.rewards?.worn.includes("shopApron")) {
    save.rewards.worn = save.rewards.worn.filter((id) => id !== "shopApron");
  }
}

export function toggleWardrobeReward(save: SaveData, id: RewardId) {
  toggleReward(save, id);
  if (id === "shopApron" && save.rewards?.worn.includes(id)) save.graphics.shirt = null;
}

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

  constructor(private parent: HTMLElement, private onToggle: (id: RewardId) => void, private onShirt: (index: number | null) => void) {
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

  sync(save: SaveData) {
    const { rewards, graphics } = save;
    const earned = rewards?.earned ?? [];
    const shirts = graphics.designs.tshirt ?? [];
    this.button.hidden = earned.length === 0 && shirts.length === 0;
    if (this.button.hidden) this.close();
    const active = this.list.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const focused = active?.dataset.reward;
    const focusedShirt = active?.dataset.shirt;
    this.list.replaceChildren(...earned.map((id) => {
      const { en, ja, icon } = REWARDS[id];
      const item = h("button", {
        type: "button", "data-reward": id, "aria-pressed": String(!!rewards?.worn.includes(id)),
        onclick: () => { audio.click(); this.onToggle(id); }
      }, h("span", { class: "reward-icon", "aria-hidden": "true" }, icon),
      h("span", {}, en, h("span", { class: "ja" }, ja)), h("span", { class: "worn-check", "aria-hidden": "true" }, "✓"));
      return item;
    }));
    if (shirts.length) {
      const item = (index: number | null, en: string, ja: string, icon: HTMLElement) => h("button", {
        type: "button", "data-shirt": index ?? "usual", "aria-label": en,
        "aria-pressed": String(graphics.shirt === index && (index !== null || !rewards?.worn.includes("shopApron"))),
        onclick: () => { audio.click(); this.onShirt(index); }
      }, icon, h("span", {}, en, h("span", { class: "ja" }, ja)), h("span", { class: "worn-check", "aria-hidden": "true" }, "✓"));
      this.list.append(
        h("h3", { class: "gfx-wardrobe-title" }, "My T-shirts", h("span", { class: "ja" }, "じぶんの Tシャツ")),
        item(null, "My usual clothes", "いつもの ふく", h("span", { class: "reward-icon", "aria-hidden": "true" }, "👕")),
        ...shirts.map((design, index) => item(index, `T-shirt ${index + 1}`, `Tシャツ ${index + 1}`, designThumbnail("tshirt", design)))
      );
    }
    if (focused) this.list.querySelector<HTMLElement>(`[data-reward="${focused}"]`)?.focus();
    if (focusedShirt) this.list.querySelector<HTMLElement>(`[data-shirt="${focusedShirt}"]`)?.focus();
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
