import { audio } from "../audio/audio.ts";
import { CRAYONS, type Crayon } from "../draw/drawing.ts";
import type { Game } from "../game/game.ts";
import { PRODUCT_KINDS, type Design, type ProductKind } from "../game/save.ts";
import { PRODUCT_COLOURS } from "../objects/products.ts";
import { h } from "../ui/dom.ts";
import { designThumbnail, isOrderDesign, PRODUCT_NAMES, type DesignTarget } from "./designs.ts";
import "./designStudio.css";

type Label = [string, string];
type Choice<T> = { value: T; label: Label; thumbnail?: HTMLImageElement; primary?: boolean };

function picker(g: Game, title: Label) {
  const hint = h("p", { class: "gfx-picker-hint", role: "status" });
  const choices = h("div", { class: "gfx-choices" });
  const card = h("section", { class: "card gfx-picker-card", role: "dialog", "aria-modal": "true", "aria-label": title[0] },
    h("h2", {}, title[0], h("span", { class: "ja" }, title[1])), choices, hint);
  const root = h("div", { class: "gfx-picker", "data-test": "graphics-picker" }, card);
  g.ui.append(root);
  return { root, choices, hint };
}

function button(label: Label, onClick: () => void, options: { aria?: string; primary?: boolean; thumbnail?: HTMLElement } = {}) {
  return h("button", {
    type: "button", class: "gfx-choice" + (options.primary ? " gfx-choice-primary" : ""), "aria-label": options.aria ?? label[0],
    onclick: () => { audio.click(); onClick(); }
  }, options.thumbnail, label[0], h("span", { class: "ja" }, label[1]));
}

export function graphicChoice<T>(g: Game, title: Label, options: Choice<T>[]): Promise<T> {
  const { root, choices } = picker(g, title);
  return new Promise((resolve) => {
    choices.append(...options.map(({ label, value, primary, thumbnail }) => button(label, () => {
      root.remove();
      resolve(value);
    }, { primary, thumbnail })));
    choices.querySelector("button")?.focus();
  });
}

const CANCEL: Choice<null> = { value: null, label: ["Cancel", "やめる"] };

export async function chooseProduct(g: Game) {
  return graphicChoice<ProductKind | null>(g, ["Free Design", "じゆうに デザイン"], [
    ...PRODUCT_KINDS.map((kind) => ({ value: kind, label: PRODUCT_NAMES[kind] })), CANCEL
  ]);
}

export function chooseColour(g: Game, kind: ProductKind, wanted?: Crayon): Promise<string | null> {
  const { root, choices, hint } = picker(g, ["Choose a colour", "いろを えらぼう"]);
  const palette = wanted
    ? CRAYONS.filter((c) => c.id !== "ink")
    : [{ id: "natural", en: "Natural", ja: "もとの いろ", hex: PRODUCT_COLOURS[kind] }, ...CRAYONS.filter((c) => c.id !== "ink")];
  return new Promise((resolve) => {
    const finish = (colour: string | null) => {
      root.remove();
      resolve(colour);
    };
    for (const colour of palette) {
      const swatch = button([colour.en, colour.ja], () => {
        if (wanted && colour.id !== wanted.id) {
          hint.replaceChildren(`Try ${wanted.en}, please!`, h("span", { class: "ja" }, `${wanted.ja}を えらんでね！`));
          choices.querySelector(`[data-colour="${wanted.id}"]`)?.classList.add("wanted");
          return;
        }
        finish(colour.hex);
      }, { thumbnail: h("span", { class: "gfx-colour-chip", style: { backgroundColor: colour.hex } }) });
      swatch.dataset.colour = colour.id;
      swatch.classList.add("gfx-choice-swatch");
      choices.append(swatch);
    }
    if (!wanted) choices.append(button(CANCEL.label, () => finish(null)));
    choices.querySelector("button")?.focus();
  });
}

type MenuAction = { action: "new" | "back" } | { action: "edit" | "show" | "wear"; index: number };

/** `worn`: the T-shirt design the player has on (T-shirts get a Wear button per design). */
export function productMenu(g: Game, kind: ProductKind, designs: Design[], shown: number, worn: number | null = null): Promise<MenuAction> {
  const { root, choices } = picker(g, PRODUCT_NAMES[kind]);
  const list = h("div", { class: "gfx-design-list" });
  choices.before(list);
  return new Promise((resolve) => {
    const select = (action: MenuAction) => {
      root.remove();
      resolve(action);
    };
    designs.forEach((design, index) => {
      const number = index + 1;
      const name = isOrderDesign(designs, index) ? "Order design" : `Design ${number}`;
      const show = button(index === shown ? ["Showing", "てんじちゅう"] : ["Show", "てんじする"],
        () => select({ action: "show", index }), { aria: `Show Design ${number}` });
      show.setAttribute("aria-pressed", String(index === shown));
      const actions = h("div", { class: "gfx-design-actions" },
        button(["Edit", "かきなおす"], () => select({ action: "edit", index }), { aria: `Edit Design ${number}` }), show);
      if (kind === "tshirt") {
        const wear = button(index === worn ? ["Wearing", "きている"] : ["Wear it", "きる"],
          () => select({ action: "wear", index }), { aria: `Wear Design ${number}` });
        wear.setAttribute("aria-pressed", String(index === worn));
        actions.append(wear);
      }
      list.append(h("div", { class: "gfx-design" }, designThumbnail(kind, design), name, actions));
    });
    choices.append(button(["New Design", "あたらしく つくる"], () => select({ action: "new" }), { primary: true }),
      button(["Back", "もどる"], () => select({ action: "back" })));
    choices.querySelector("button")?.focus();
  });
}

export async function pickReplacement(g: Game, kind: ProductKind, designs: Design[]): Promise<number | null> {
  return graphicChoice<number | null>(g, ["Which design should we replace?", "どの デザインと いれかえる？"], [
    ...designs.map((d, index): Choice<number> => ({
      value: index, label: [`Replace Design ${index + 1}`, isOrderDesign(designs, index) ? "おきゃくさんの デザイン" : `デザイン ${index + 1}`],
      thumbnail: designThumbnail(kind, d)
    })),
    CANCEL
  ]);
}

export async function confirmTarget(g: Game, designs: Design[], index: number): Promise<DesignTarget | null> {
  if (!isOrderDesign(designs, index)) return { index };
  const confirmed = await graphicChoice(g, ["Replace the customer's order design?", "おきゃくさんの デザインを いれかえる？"], [
    { value: true, label: ["Replace Order Design", "いれかえる"] },
    { value: false, label: CANCEL.label, primary: true }
  ]);
  return confirmed ? { index, confirmedOrder: true } : null;
}
