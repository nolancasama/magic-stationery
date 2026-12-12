/** Visibility policy for floating drawing guidance. The owner supplies the ink check
 * so layout and canvas reads happen only on input or the idle timer. */
export class DrawBubbleVisibility {
  private fade: ReturnType<typeof setTimeout> | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private drawing = false;
  private feedback = false;
  private open = false;
  private suppressed = false;

  constructor(private render: (visible: boolean, immediate: boolean) => void, private hasInk: () => boolean) {}

  start() {
    this.stop();
    this.open = true;
    this.suppressed = false;
    this.show();
    this.input(false);
  }

  show(feedback = false) {
    if (!this.open || this.drawing || (this.suppressed && !feedback)) return;
    this.feedback = feedback;
    clearTimeout(this.fade);
    clearTimeout(this.idle);
    this.render(true, false);
    if (!feedback) this.fade = setTimeout(() => this.render(false, false), 4000);
  }

  input(near: boolean) {
    if (!this.open) return;
    clearTimeout(this.idle);
    if (near) {
      clearTimeout(this.fade);
      this.feedback = false;
      this.suppressed = true;
      this.render(false, true);
    }
    this.idle = setTimeout(() => {
      if (!this.open || this.drawing || this.feedback || this.hasInk()) return;
      this.suppressed = false;
      this.show();
    }, 10000);
  }

  strokeStart() {
    if (!this.open) return;
    this.drawing = true;
    this.feedback = false;
    this.suppressed = true;
    clearTimeout(this.fade);
    clearTimeout(this.idle);
    this.render(false, true);
  }

  strokeEnd() {
    this.drawing = false;
    this.input(false);
  }

  stop() {
    this.open = false;
    this.drawing = false;
    this.feedback = false;
    clearTimeout(this.fade);
    clearTimeout(this.idle);
  }
}
