import { h } from "../../../ui/dom.ts";
import type { SlopeRunState } from "../api.ts";
import "./hud.css";

function label(en: string, ja: string) {
  return h("span", {}, en, h("span", { lang: "ja" }, ja));
}

function button(id: string, en: string, ja: string, action?: () => void) {
  return h("button", { type: "button", "data-test": "slope-" + id, onclick: action }, label(en, ja));
}

function stat(en: string, ja: string) {
  const value = h("strong");
  const el = h("div", { class: "slope-stat" }, label(en, ja), value);
  return { el, value };
}

const countdownLabels = [
  ["Go!", "いくよ！"], ["1", "いち"], ["2", "に"], ["3", "さん"]
] as const;

export class SlopeHud {
  private readonly listeners = new AbortController();
  private readonly keys = new Map<string, number>();
  private readonly pointers = new Map<number, number>();
  private readonly root = h("div", { class: "slope-run" });
  private readonly time = stat("Time", "タイム");
  private readonly gates = stat("Gates", "ゲート");
  private readonly place = stat("Place", "じゅんい");
  private readonly falls = stat("Falls", "ころんだ かいすう");
  private readonly left = button("left", "◀ Left", "ひだり");
  private readonly right = button("right", "Right ▶", "みぎ");
  private readonly beats = countdownLabels.map(([en, ja]) => label(en, ja));
  private readonly countdown = h("div", { class: "slope-countdown", role: "status" });
  private readonly skip: HTMLButtonElement;
  private readonly exit: HTMLButtonElement;
  private readonly done: HTMLButtonElement;
  private readonly title = h("h2", {}, label("You did it!", "やったね！"));
  private readonly panel: HTMLElement;
  private steering = false;

  constructor(ui: HTMLDivElement, exit: () => void, skip: () => void, done: () => void) {
    this.exit = button("exit", "Exit", "おわる", exit);
    this.skip = button("skip-lift", "Skip lift", "リフトを スキップ", skip);
    this.done = button("done", "OK", "いいよ", done);
    this.panel = h("section", { "data-test": "slope-hud" }, this.title,
      h("div", { class: "slope-stats" }, this.time.el, this.gates.el, this.place.el, this.falls.el),
      this.done);
    this.root.append(this.panel, this.exit, this.skip, this.countdown, this.left, this.right);
    this.root.hidden = true;
    ui.append(this.root);

    const options = { signal: this.listeners.signal };
    const key = (event: KeyboardEvent) => {
      const name = event.key.toLowerCase();
      const direction = name === "arrowleft" || name === "a" ? -1 : name === "arrowright" || name === "d" ? 1 : 0;
      if (!this.steering || !direction) return;
      if (event.type === "keyup") {
        this.keys.delete(name);
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      event.preventDefault();
      this.keys.set(name, direction);
    };
    window.addEventListener("keydown", key, options);
    window.addEventListener("keyup", key, options);
    window.addEventListener("blur", () => this.clearInput(), options);

    this.root.addEventListener("pointerdown", event => {
      if (!this.steering || event.button !== 0) return;
      const target = (event.target as Element).closest("button");
      if (target && target !== this.left && target !== this.right) return;
      const direction = target === this.left ? -1 : target === this.right ? 1 : event.clientX < window.innerWidth / 2 ? -1 : 1;
      event.preventDefault();
      this.root.setPointerCapture(event.pointerId);
      this.pointers.set(event.pointerId, direction);
    }, options);
    const release = (event: PointerEvent) => this.pointers.delete(event.pointerId);
    this.root.addEventListener("pointerup", release, options);
    this.root.addEventListener("pointercancel", release, options);
    this.root.addEventListener("lostpointercapture", release, options);
  }

  get steer() {
    let direction = 0;
    for (const key of this.keys.values()) direction += key;
    for (const pointer of this.pointers.values()) direction += pointer;
    return Math.sign(direction);
  }

  private clearInput() {
    this.keys.clear();
    this.pointers.clear();
  }

  update(state: SlopeRunState, time: number, place: number, countdown: number) {
    const finished = state.phase === "finished";
    const skiing = state.kind === "ski";
    this.steering = state.phase === "running" || state.phase === "fallen" || state.phase === "countdown";
    if (!this.steering) this.clearInput();
    if (this.root.dataset.phase !== state.phase) {
      this.root.hidden = false;
      this.root.dataset.phase = state.phase;
      this.panel.hidden = state.phase === "lift" || state.phase === "ready";
      this.exit.hidden = finished;
      this.left.hidden = this.right.hidden = !this.steering;
      this.countdown.hidden = state.phase !== "countdown";
      this.title.hidden = this.done.hidden = !finished;
      this.gates.el.hidden = !skiing;
      this.place.el.hidden = skiing;
      this.falls.el.hidden = !finished;
      if (finished) this.falls.value.textContent = String(state.falls);
    }
    const hideSkip = state.phase !== "lift" || state.lift < 2 / 12;
    if (this.skip.hidden !== hideSkip) this.skip.hidden = hideSkip;
    this.left.classList.toggle("pressed", state.steer < 0);
    this.right.classList.toggle("pressed", state.steer > 0);
    if (!this.countdown.hidden) {
      const beat = Math.max(0, Math.ceil(countdown));
      if (this.countdown.firstChild !== this.beats[beat]) this.countdown.replaceChildren(this.beats[beat]);
    }
    const seconds = time.toFixed(1) + " s";
    if (this.time.value.textContent !== seconds) this.time.value.textContent = seconds;
    const score = skiing ? this.gates : this.place;
    const value = skiing ? state.gates + "/" + state.gatesTotal : String(place);
    if (score.value.textContent !== value) score.value.textContent = value;
  }

  dispose() {
    this.listeners.abort();
    this.clearInput();
    this.root.remove();
  }
}
