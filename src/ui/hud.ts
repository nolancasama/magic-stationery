/** Place card with restoration pips, objective line, the ★ marker and buttons. */
import { h } from "./dom.ts";

const PEN_ICON = `<svg viewBox="0 0 40 40"><g transform="rotate(35 20 20)"><rect x="16" y="4" width="8" height="26" rx="3" fill="#fff"/><rect x="16" y="8" width="8" height="3" fill="#ffd54f"/><path d="M16 30 L24 30 L20 37Z" fill="#ffd54f"/></g><path d="M8 6 l2 4 4 1 -4 1 -2 4 -2-4 -4-1 4-1z" fill="#fff59d"/></svg>`;

export class Hud {
  readonly place: HTMLDivElement;
  private placeName: HTMLDivElement;
  private pips: HTMLDivElement;
  readonly objective: HTMLDivElement;
  readonly marker: HTMLDivElement;
  readonly pen: HTMLDivElement;
  readonly buttons: HTMLDivElement;
  readonly townBtn: HTMLButtonElement;
  /** In town: the map of the whole town (pick a place to go straight there). */
  readonly mapBtn: HTMLButtonElement;
  readonly settingsBtn: HTMLButtonElement;
  readonly soundBtn: HTMLButtonElement;
  readonly toast: HTMLDivElement;
  readonly doorBubble: HTMLDivElement;
  private readonly leaveShortcut: HTMLDivElement;
  private readonly townDoorPrompt: HTMLDivElement;
  private readonly townDoorName: HTMLDivElement;
  private readonly townSpotPrompt: HTMLDivElement;
  private readonly townSpotName: HTMLSpanElement;
  private readonly townSpotJapanese: HTMLSpanElement;
  private readonly talkBubble: HTMLDivElement;
  private readonly talkButton: HTMLButtonElement;
  private toastTimer = 0;

  constructor(parent: HTMLElement, private japanese: () => boolean) {
    this.placeName = h("div", { class: "name" });
    this.pips = h("div", { class: "pips" });
    this.place = h("div", { class: "hud-place" }, this.placeName, this.pips);
    this.objective = h("div", { class: "objective hidden", "data-test": "objective" });
    this.marker = h("div", { class: "marker hidden passthrough" }, "★");
    this.pen = h("div", { class: "pen-badge", html: `${PEN_ICON}<span>Magic Pen</span>` });
    this.pen.style.display = "none";
    this.townBtn = h("button", { class: "icon-btn", title: "Town", "aria-label": "Town", "data-test": "town" }, "🏠");
    this.mapBtn = h("button", { class: "icon-btn map-btn", title: "Map", "aria-label": "Town map", "aria-pressed": "false", "data-test": "map" }, "🗺️");
    this.mapBtn.style.display = "none";
    this.soundBtn = h("button", { class: "icon-btn", title: "Sound", "aria-label": "Sound" }, "🔊");
    this.settingsBtn = h("button", { class: "icon-btn", title: "Teacher settings", "aria-label": "Settings", "data-test": "settings" }, "⚙️");
    this.buttons = h("div", { class: "hud-buttons" }, this.mapBtn, this.townBtn, this.soundBtn, this.settingsBtn);
    this.toast = h("div", { class: "toast hidden" });
    this.leaveShortcut = h("div", { class: "door-shortcut", "data-test": "door-leave-shortcut", hidden: true },
      "Space — Leave", h("div", { class: "ja" }, "スペースキーで でる"));
    this.doorBubble = h("div", { class: "door-bubble", "data-test": "door-exit", hidden: true, role: "group", "aria-labelledby": "door-exit-question" },
      h("div", { id: "door-exit-question", "aria-live": "polite" }, "Do you want to leave?"),
      h("div", { class: "ja" }, "そとに でますか？"),
      h("div", { class: "door-bubble-buttons" },
        h("button", { type: "button", "data-test": "door-exit-yes", onclick: () => this.onDoorExit?.(true) }, "Yes"),
        h("button", { type: "button", "data-test": "door-exit-no", onclick: () => this.onDoorExit?.(false) }, "No")
      ),
      this.leaveShortcut
    );
    this.townDoorName = h("div", { class: "town-door-name" });
    this.townDoorPrompt = h("div", { class: "door-bubble town-door-prompt passthrough", "data-test": "door-enter", hidden: true },
      this.townDoorName, h("div", {}, "Space — Enter"), h("div", { class: "ja" }, "スペースキーで はいる"));
    this.townSpotName = h("span", { class: "town-door-name" });
    this.townSpotJapanese = h("span", { class: "ja" });
    this.townSpotPrompt = h("div", { class: "door-bubble town-door-prompt town-spot-prompt", "data-test": "town-spot", hidden: true },
      h("button", { type: "button", onclick: () => this.onTownSpot?.() }, this.townSpotName, this.townSpotJapanese),
      h("div", { class: "door-shortcut" }, "Space"));
    this.talkButton = h("button", { type: "button", onclick: () => {
      if (this.talkBubble.dataset.test === "talk-taro") this.onTalkTaro?.();
      else this.onTalkAmbient?.();
    } });
    this.talkBubble = h("div", { class: "door-bubble talk-bubble", hidden: true }, this.talkButton);
    this.approachBubble = h("div", { class: "approach-bubble", "data-test": "approach-bubble", hidden: true, "aria-hidden": "true" },
      h("span"), h("span"), h("span"));
    parent.append(this.place, this.objective, this.marker, this.pen, this.buttons, this.toast, this.doorBubble, this.talkBubble,
      this.approachBubble, this.townDoorPrompt, this.townSpotPrompt);
  }

  private readonly approachBubble: HTMLDivElement;

  /** "…" over someone the player clicked and is walking up to talk to (null hides it). */
  setApproachBubble(p: { x: number; y: number } | null) {
    this.approachBubble.hidden = !p;
    if (!p) return;
    this.approachBubble.style.left = p.x + "px";
    this.approachBubble.style.top = p.y + "px";
  }

  onDoorExit: ((yes: boolean) => void) | null = null;
  onTalkTaro: (() => void) | null = null;
  onTalkAmbient: (() => void) | null = null;
  onTownSpot: (() => void) | null = null;

  setTalkBubble(p: { x: number; y: number } | null, name?: string) {
    this.talkBubble.hidden = !p;
    if (!p) return;
    const key = name ?? "";
    if (this.talkBubble.dataset.name !== key) {
      this.talkBubble.dataset.name = key;
      this.talkBubble.dataset.test = name ? "talk-ambient" : "talk-taro";
      this.talkButton.replaceChildren(`Talk to ${name ?? "Taro"}`, h("span", { class: "ja" }, name ? "はなす" : "タロウと はなす"));
    }
    this.talkBubble.style.setProperty("--door-x", p.x + "px");
    this.talkBubble.style.top = p.y + "px";
  }

  showMap(on: boolean) {
    this.mapBtn.style.display = on ? "" : "none";
  }

  setMapOn(on: boolean) {
    this.mapBtn.setAttribute("aria-pressed", String(on));
    this.mapBtn.classList.toggle("on", on);
  }

  setDoorBubble(p: { x: number; y: number } | null, shortcut = false) {
    this.doorBubble.hidden = !p;
    this.leaveShortcut.hidden = !shortcut;
    if (!p) return;
    this.doorBubble.style.setProperty("--door-x", p.x + "px");
    this.doorBubble.style.top = p.y + "px";
  }

  setTownDoorPrompt(p: { x: number; y: number } | null, name = "") {
    this.townDoorPrompt.hidden = !p;
    if (!p) return;
    if (this.townDoorName.textContent !== name) this.townDoorName.textContent = name;
    this.townDoorPrompt.style.setProperty("--door-x", p.x + "px");
    this.townDoorPrompt.style.top = p.y + "px";
  }

  setTownSpotPrompt(p: { x: number; y: number } | null, words?: { en: string; ja: string }) {
    this.townSpotPrompt.hidden = !p;
    if (!p || !words) return;
    if (this.townSpotName.textContent !== words.en) this.townSpotName.textContent = words.en;
    if (this.townSpotJapanese.textContent !== words.ja) this.townSpotJapanese.textContent = words.ja;
    this.townSpotPrompt.style.setProperty("--door-x", p.x + "px");
    this.townSpotPrompt.style.top = p.y + "px";
  }

  setPlace(en: string, ja: string, done: number, total: number) {
    this.placeName.innerHTML = `${en}${this.japanese() ? `<span class="ja">${ja}</span>` : ""}`;
    this.pips.innerHTML = "";
    for (let i = 0; i < total; i++) this.pips.appendChild(h("div", { class: "pip" + (i < done ? " on" : "") }));
    this.pips.appendChild(h("span", { class: "count" }, `${done} / ${total}`));
    this.pips.style.display = total ? "" : "none";
  }

  setObjective(en: string | null, ja = "") {
    if (!en) {
      this.objective.classList.add("hidden");
      return;
    }
    // English on top, Japanese underneath, both centred beside the star.
    this.objective.innerHTML = `<span class="star">★</span><span class="text"><span class="en">${en}</span>${ja && this.japanese() ? `<span class="ja">${ja}</span>` : ""}</span>`;
    this.objective.classList.remove("hidden");
  }

  /** Place the ★ over a screen point (null hides it). */
  setMarker(p: { x: number; y: number } | null) {
    if (!p) {
      this.marker.classList.add("hidden");
      return;
    }
    this.marker.classList.remove("hidden");
    this.marker.style.left = p.x + "px";
    this.marker.style.top = p.y + "px";
  }

  showPen(on: boolean) {
    this.pen.style.display = on ? "" : "none";
  }

  say(en: string, ja = "", ms = 2600) {
    this.toast.innerHTML = `${en}${ja && this.japanese() ? `<span class="ja">${ja}</span>` : ""}`;
    this.toast.classList.remove("hidden");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.add("hidden"), ms);
  }

  setVisible(on: boolean) {
    for (const el of [this.place, this.buttons]) el.style.display = on ? "" : "none";
  }
}
