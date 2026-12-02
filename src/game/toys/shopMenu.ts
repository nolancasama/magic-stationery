import { audio } from "../../audio/audio.ts";
import { h } from "../../ui/dom.ts";
import "./shopMenu.css";

export type Line = readonly [en: string, ja: string];

export interface ShopOption<T> {
  value: T;
  test: string;
  label: Line;
  picture?: HTMLCanvasElement;
  swatch?: string;
  current?: boolean;
}

function translation(ja: string) {
  return h("span", { class: "ja" }, ja);
}

export function shopButton(test: string, [en, ja]: Line) {
  return h("button", { type: "button", "data-test": test }, en, translation(ja));
}

export function shopMenu<T>(
  parent: HTMLElement,
  [en, ja]: Line,
  options: readonly ShopOption<T>[],
  config: { cancel?: Line; wrong?: (value: T) => Line | null } = {}
): Promise<T | null> {
  const details = h("div", { class: "toy-menu-options" });
  const feedback = h("div", { class: "toy-menu-feedback", role: "status", hidden: true });
  const dialog = h("dialog", { class: "toy-menu", "aria-labelledby": "toy-menu-title" },
    h("h2", { id: "toy-menu-title" }, en, translation(ja)), details, feedback);

  return new Promise((resolve) => {
    function finish(value: T | null) {
      dialog.close();
      dialog.remove();
      resolve(value);
    }
    for (const option of options) {
      const button = shopButton(option.test, option.label);
      if (option.picture) button.prepend(option.picture);
      if (option.swatch) button.prepend(h("span", { class: "toy-menu-swatch", style: { backgroundColor: option.swatch } }));
      if (option.current) button.classList.add("current");
      button.addEventListener("click", () => {
        audio.click();
        const hint = config.wrong?.(option.value);
        if (hint) {
          feedback.replaceChildren(hint[0], translation(hint[1]));
          feedback.hidden = false;
        } else finish(option.value);
      });
      details.append(button);
    }
    const done = shopButton("toy-menu-done", config.cancel ?? ["Done", "おわり"]);
    done.className = "toy-menu-done";
    done.addEventListener("click", () => {
      audio.click();
      finish(null);
    });
    dialog.append(done);
    dialog.addEventListener("cancel", (event) => {
      event.preventDefault();
      finish(null);
    });
    parent.append(dialog);
    dialog.showModal();
  });
}
