import type { StoryBook } from "../../objects/storyBook.ts";
import { h } from "../../ui/dom.ts";
import "./browse.css";

interface BookBrowserOptions {
  book: StoryBook;
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  /** Request a render if the host does not render continuously. */
  onChange?: () => void;
  onClose?: () => void;
  /** Optional controls for the settled spread, replaced when a turn starts. */
  pageControls?: (spread: number) => HTMLElement | null;
}

const TURN_MS = 900;
const COVER_MS = 680;
const ease = (t: number) => t * t * (3 - 2 * t);

/** Owns browser input and timing. The caller retains the book, scene, and renderer. */
export class BookBrowser {
  private readonly input = new AbortController();
  private readonly controls: HTMLElement;
  private readonly previous: HTMLButtonElement;
  private readonly following: HTMLButtonElement;
  private readonly exit: HTMLButtonElement;
  private readonly pageControls: HTMLElement | null;
  private readonly touchAction: string;
  private swipe: { id: number; x: number; y: number } | null = null;
  private frame = 0;
  private start = 0;
  private startProgress = 0;
  private motion: "open" | "next" | "prev" | "close" | null = null;
  private sheet = 0;
  private progress = 0;
  private closing = false;

  constructor(private readonly options: BookBrowserOptions) {
    const { container, canvas, book } = options;
    const { signal } = this.input;
    this.previous = h("button", { type: "button", "aria-label": "Previous spread", "data-test": "book-prev", onclick: () => this.prev() }, "◀");
    this.following = h("button", { type: "button", "aria-label": "Next spread", "data-test": "book-next", onclick: () => this.next() }, "▶");
    this.exit = h("button", { type: "button", "data-test": "book-close", onclick: () => this.close() }, "Close", h("span", { class: "ja", lang: "ja" }, "とじる"));
    this.controls = h("nav", { class: "story-book-controls", "aria-label": "Book controls" }, this.previous, this.following, this.exit);
    container.append(this.controls);
    this.pageControls = options.pageControls ? h("div", { class: "story-book-page-controls" }) : null;
    if (this.pageControls) container.append(this.pageControls);
    this.touchAction = canvas.style.touchAction;
    canvas.style.touchAction = "none";
    canvas.addEventListener("pointerdown", this.pointerDown, { signal });
    canvas.addEventListener("pointerup", this.pointerUp, { signal });
    canvas.addEventListener("pointercancel", this.clearSwipe, { signal });
    canvas.addEventListener("lostpointercapture", this.clearSwipe, { signal });
    window.addEventListener("keydown", this.keyDown, { signal });
    this.updateButtons();
    if (book.coverProgress < 1) this.begin("open");
  }

  get busy() { return this.motion !== null; }

  get state() {
    return {
      busy: this.busy, active: !this.input.signal.aborted, spread: this.options.book.spreadIndex,
      motion: this.motion, sheet: this.motion === "next" || this.motion === "prev" ? this.sheet : null,
      progress: this.progress
    } as const;
  }

  next() {
    const { book } = this.options;
    if (this.busy || this.input.signal.aborted || book.spreadIndex >= book.sheetCount) return;
    this.sheet = book.spreadIndex;
    this.begin("next");
  }

  prev() {
    const { book } = this.options;
    if (this.busy || this.input.signal.aborted || (book.turning === null && book.spreadIndex === 0)) return;
    this.sheet = book.turning ?? book.spreadIndex - 1;
    this.begin("prev");
  }

  close() {
    if (this.busy || this.input.signal.aborted) return;
    this.closing = true;
    this.continueClosing();
  }

  dispose() {
    if (this.input.signal.aborted) return;
    cancelAnimationFrame(this.frame);
    this.motion = null;
    const { canvas } = this.options;
    if (this.swipe && canvas.hasPointerCapture(this.swipe.id)) canvas.releasePointerCapture(this.swipe.id);
    this.swipe = null;
    this.input.abort();
    this.controls.remove();
    this.pageControls?.remove();
    canvas.style.touchAction = this.touchAction;
  }

  private continueClosing() {
    const { book } = this.options;
    if (book.turning !== null || book.spreadIndex > 0) {
      this.sheet = book.turning ?? book.spreadIndex - 1;
      this.begin("prev");
    } else this.begin("close");
  }

  private begin(motion: NonNullable<BookBrowser["motion"]>) {
    const { book } = this.options;
    this.motion = motion;
    this.start = performance.now();
    const t = book.turning === this.sheet ? book.turnProgress : null;
    this.startProgress = motion === "open" ? book.coverProgress : motion === "prev" ? 1 - (t ?? 1) : motion === "next" ? t ?? 0 : 0;
    this.progress = this.startProgress;
    this.updateButtons();
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly tick = (now: number) => {
    const { book, onChange, onClose } = this.options;
    const motion = this.motion;
    const duration = motion === "open" || motion === "close" ? COVER_MS : this.closing ? TURN_MS / 2 : TURN_MS;
    const elapsed = Math.min(1, Math.max(0, (now - this.start) / duration));
    this.progress = this.startProgress + (1 - this.startProgress) * ease(elapsed);
    if (motion === "open") book.openCover(this.progress);
    else if (motion === "close") book.closeCover(this.progress);
    else if (motion === "next" || motion === "prev") book.setTurn(this.sheet, motion === "next" ? this.progress : 1 - this.progress);
    if (elapsed < 1) this.frame = requestAnimationFrame(this.tick);
    else {
      this.progress = 1;
      this.motion = null;
      if (motion === "close") this.dispose();
      else if (this.closing) this.continueClosing();
      else this.updateButtons();
    }
    onChange?.();
    if (motion === "close" && elapsed === 1) onClose?.();
  };

  private updateButtons() {
    const { book } = this.options;
    this.previous.disabled = this.busy || (book.turning === null && book.spreadIndex === 0);
    this.following.disabled = this.busy || book.spreadIndex === book.sheetCount;
    this.exit.disabled = this.busy;
    if (this.pageControls) {
      const active = !this.busy && this.options.pageControls?.(book.spreadIndex);
      if (active) this.pageControls.replaceChildren(active);
      else this.pageControls.replaceChildren();
    }
  }

  private readonly keyDown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) return;
    if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]")) return;
    if (event.key === "ArrowLeft") this.prev();
    else if (event.key === "ArrowRight") this.next();
    else if (event.key === "Escape") this.close();
    else return;
    event.preventDefault();
  };

  private readonly pointerDown = (event: PointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || this.busy) return;
    this.swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    this.options.canvas.setPointerCapture(event.pointerId);
  };

  private readonly clearSwipe = (event: PointerEvent) => {
    if (this.swipe?.id === event.pointerId) this.swipe = null;
  };

  private readonly pointerUp = (event: PointerEvent) => {
    if (this.swipe?.id !== event.pointerId) return;
    const dx = event.clientX - this.swipe.x;
    const dy = event.clientY - this.swipe.y;
    this.swipe = null;
    if (Math.abs(dx) < 44 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    if (dx < 0) this.next();
    else this.prev();
  };
}
