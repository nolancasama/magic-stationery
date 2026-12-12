import { audio } from "../audio/audio.ts";
import {
  diagnose, judgeBuild, sentenceTiles, sentenceWords, type BuildContext, type Correction, type CorrectionCategory
} from "../speech/build.ts";
import type { Phrase, PhraseId } from "../speech/phrases.ts";
import type { SupportUsed } from "../speech/support.ts";
import { h } from "./dom.ts";

interface BuilderOptions {
  target: Phrase;
  choices: readonly Phrase[];
  context: BuildContext;
  corrected: Set<CorrectionCategory>;
  japanese: boolean;
  listen(text: string, button: HTMLButtonElement): void;
  support(id: PhraseId, amount: SupportUsed): void;
  accept(id: PhraseId): void;
  onCorrection(open: boolean): void;
  highlightClock?(time: [number, number]): (() => void) | undefined;
}

/** A clock face for time practice away from the classroom clock. */
function clockFace([hour, minute]: [number, number]) {
  const clock = h("div", { class: "sentence-clock", role: "img", "aria-label": `${hour}:${String(minute).padStart(2, "0")}` });
  for (let n = 1; n <= 12; n++) {
    const angle = n * Math.PI / 6;
    clock.append(h("span", { style: { left: `${50 + 39 * Math.sin(angle)}%`, top: `${50 - 39 * Math.cos(angle)}%` } }, String(n)));
  }
  clock.append(
    h("i", { class: "short", style: { transform: `rotate(${hour * 30 + minute / 2}deg)` } }),
    h("i", { class: "long", style: { transform: `rotate(${minute * 6}deg)` } })
  );
  return clock;
}

export class SentenceBuilder {
  readonly el: HTMLDivElement;
  private readonly fields = h("fieldset", { class: "sentence-fields" });
  private readonly placedRow = h("div", { class: "sentence-placed", "data-test": "sentence-placed", "aria-label": "Your sentence", tabindex: -1 });
  private readonly bank = h("div", { class: "sentence-bank", "data-test": "sentence-bank", "aria-label": "Words to use" });
  private readonly wordControls = h("div", { class: "sentence-actions" });
  private readonly input = h("input", { type: "text", "aria-label": "Type my answer", "data-test": "sentence-input", autocomplete: "off", spellcheck: "false" });
  private readonly panel = h("div", { class: "sentence-correction", "data-test": "sentence-correction", role: "group", tabindex: -1, hidden: true });
  private readonly reminder = h("div", { class: "sentence-reminder", role: "status", hidden: true });
  private readonly tiles: string[];
  private readonly history: number[][] = [];
  private readonly toggle: HTMLButtonElement;
  private readonly listen: HTMLButtonElement;
  private readonly checkButton: HTMLButtonElement;
  private readonly undo: HTMLButtonElement;
  private readonly clear: HTMLButtonElement;
  private placed: number[] = [];
  private typing = false;
  private correction: CorrectionCategory | null = null;
  private releaseClock?: () => void;

  constructor(private options: BuilderOptions) {
    const { target } = options;
    this.tiles = sentenceTiles(target);
    options.support(target.id, "partial");
    this.toggle = this.button("", () => {
      this.typing = !this.typing;
      this.render();
      if (this.typing) this.input.focus();
    }, { "data-test": "sentence-type-toggle" });
    this.listen = this.button("🔊", (event) => options.listen(this.answer(), event.currentTarget as HTMLButtonElement), { "aria-label": "Listen to my answer" });
    this.checkButton = this.button("Check", () => this.check(), { class: "sentence-check", "data-test": "sentence-check" });
    this.undo = this.button("Undo", () => {
      this.placed = this.history.pop() ?? [];
      this.renderWords();
    });
    this.clear = this.button("Clear", () => this.change([]));
    this.input.addEventListener("input", () => this.updateActions());
    this.wordControls.append(this.undo, this.clear);
    this.fields.append(
      this.placedRow, this.bank, this.input,
      h("div", { class: "sentence-actions sentence-footer" }, this.wordControls, this.listen, this.toggle, this.checkButton)
    );
    this.el = h("div", { class: "sentence-builder", "data-test": "sentence-builder", "data-target": target.id }, this.panel, this.reminder, this.fields);
    this.render();
  }

  get state() {
    return {
      target: this.options.target.id,
      placed: this.placed.map((index) => this.tiles[index]),
      typing: this.typing,
      correction: this.correction
    };
  }

  dispose() {
    this.releaseClock?.();
    this.releaseClock = undefined;
  }

  private button(label: string, action: (event: MouseEvent) => void, props: Record<string, unknown> = {}) {
    return h("button", { type: "button", ...props, onclick: (event: MouseEvent) => { audio.click(); action(event); } }, label);
  }

  private answer(): string {
    if (this.typing) return this.input.value.trim();
    const text = this.state.placed.join(" ");
    const model = this.options.target.en;
    return text === sentenceWords(model).join(" ") ? model : text;
  }

  private updateActions() {
    this.undo.disabled = !this.history.length;
    this.clear.disabled = !this.placed.length;
    this.listen.disabled = this.checkButton.disabled = !this.answer();
  }

  private change(next: number[]) {
    if (this.correction) return;
    this.history.push(this.placed);
    this.placed = next;
    this.renderWords();
  }

  private move(i: number, by: number) {
    const next = this.placed.slice();
    const j = i + by;
    [next[i], next[j]] = [next[j], next[i]];
    this.change(next);
  }

  private render() {
    this.toggle.textContent = this.typing
      ? (this.options.japanese ? "Use word tiles / タイルで こたえる" : "Use word tiles")
      : (this.options.japanese ? "Type my answer / キーボードで こたえる" : "Type my answer");
    this.input.hidden = !this.typing;
    this.placedRow.hidden = this.bank.hidden = this.wordControls.hidden = this.typing;
    this.renderWords();
  }

  private renderWords() {
    const model = this.options.target.en.match(/[.!?]+$/)?.[0] ?? "";
    const complete = this.state.placed.join(" ") === sentenceWords(this.options.target.en).join(" ");
    this.placedRow.replaceChildren(...this.placed.map((index, i) => {
      const word = this.tiles[index];
      return h("span", { class: "sentence-tile-group" },
        this.button("←", (e) => { this.move(i, -1); this.focusTile(e, this.placedRow, index); }, { disabled: i === 0, "aria-label": `Move ${word} left` }),
        this.button(word, (e) => {
          this.change(this.placed.filter((tile) => tile !== index));
          this.focusTile(e, this.bank, index);
        }, { "data-tile": index, "data-word": word, "aria-label": `Remove ${word}` }),
        this.button("→", (e) => { this.move(i, 1); this.focusTile(e, this.placedRow, index); }, { disabled: i === this.placed.length - 1, "aria-label": `Move ${word} right` }),
        complete && i === this.placed.length - 1 && model ? h("span", { class: "sentence-punctuation" }, model) : null
      );
    }));
    this.bank.replaceChildren(...this.tiles.flatMap((word, i) =>
      this.placed.includes(i) ? [] : [this.button(word, (e) => {
        this.change([...this.placed, i]);
        if (!e.detail) (this.bank.querySelector("button") ?? this.checkButton).focus();
      }, { "data-tile": i, "data-word": word })]
    ));
    this.updateActions();
  }

  private focusTile(event: MouseEvent, row: HTMLElement, index: number) {
    if (!event.detail) row.querySelector<HTMLButtonElement>(`[data-tile="${index}"]`)?.focus();
  }

  private check() {
    if (this.correction) return;
    const { target, choices, context, accept, support } = this.options;
    const attempt = this.answer();
    const match = [target, ...choices.filter((option) => option.id !== target.id)]
      .find((option) => judgeBuild(option, attempt, context));
    if (match) {
      support(match.id, "partial");
      accept(match.id);
      return;
    }
    const feedback = diagnose(target, attempt, context);
    if (this.options.corrected.has(feedback.category)) this.prefix(feedback);
    else this.showCorrection(feedback);
  }

  private prefix(feedback: Correction) {
    const first = sentenceWords(this.options.target.en).slice(0, 2);
    this.reminder.textContent = `Start with “${first.join(" ")}”.` + (this.options.japanese ? `　${first.join(" ")} から はじめよう！` : "");
    this.reminder.hidden = false;
    if (this.typing) {
      const rest = sentenceWords(this.input.value);
      for (const word of first) {
        const found = rest.findIndex((part) => part.toLowerCase() === word.toLowerCase());
        if (found !== -1) rest.splice(found, 1);
      }
      this.input.value = [...first, ...rest].join(" ");
      this.updateActions();
    } else {
      const start: number[] = [];
      for (const word of first) start.push(this.tiles.findIndex((tile, index) => tile === word && !start.includes(index)));
      this.change([...start, ...this.placed.filter((tile) => !start.includes(tile))]);
    }
    this.el.setAttribute("data-short-hint", feedback.category);
  }

  private showCorrection(feedback: Correction) {
    const { japanese, target, listen, support, onCorrection, highlightClock } = this.options;
    this.options.corrected.add(feedback.category);
    this.correction = feedback.category;
    this.fields.disabled = true;
    this.reminder.hidden = true;
    this.el.removeAttribute("data-short-hint");
    onCorrection(true);
    if (judgeBuild(target, feedback.example, this.options.context)) support(target.id, "full");
    const words = sentenceWords(feedback.example);
    const opened = performance.now();
    let pointerStarted = false;
    const acknowledge = this.button(words[feedback.highlight], (event) => {
      if (!this.correction || event.timeStamp < opened || event.detail > 1) return;
      if (event.detail ? !pointerStarted : document.activeElement !== acknowledge) return;
      this.dispose();
      this.correction = null;
      this.panel.hidden = true;
      this.fields.disabled = false;
      onCorrection(false);
      (this.typing ? this.input : this.placedRow).focus();
    }, { "data-test": "sentence-acknowledge", class: "sentence-correct-word" });
    acknowledge.addEventListener("pointerdown", (event) => { pointerStarted = event.timeStamp >= opened; });
    this.panel.setAttribute("data-category", feedback.category);
    const time = feedback.category === "wrong-time" ? target.time : undefined;
    this.releaseClock = time ? highlightClock?.(time) : undefined;
    this.panel.replaceChildren(
      h("div", { class: "sentence-feedback-text" },
        h("div", {}, feedback.en),
        japanese ? h("div", { class: "ja" }, feedback.ja) : null,
        h("div", { class: "sentence-example" },
          ...words.map((word, index) => index === feedback.highlight ? acknowledge : h("span", {}, word)),
          this.button("🔊", (event) => listen(`${feedback.en} ${feedback.example}`, event.currentTarget as HTMLButtonElement), { "aria-label": "Listen to the example" })
        ),
        h("div", { class: "sentence-feedback-action" }, japanese ? "Tap the highlighted word. / いろの ついた ことばを タップ！" : "Tap the highlighted word.")
      )
    );
    if (time && !this.releaseClock) this.panel.append(clockFace(time));
    this.panel.hidden = false;
    this.panel.focus();
  }
}
