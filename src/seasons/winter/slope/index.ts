import type { Game } from "../../../game/game.ts";
import type { SlopeRunOptions, SlopeRunResult, SlopeRunState } from "../api.ts";
import { SlopeHud } from "./hud.ts";
import { SlopeView } from "./view.ts";

const LIFT_SECONDS = 12;
const STEP = 1 / 60;
let active: Session | null = null;

export function activeSlopeRun(): SlopeRunState | null {
  return active?.state() ?? null;
}

export function finishActiveRun(): void {
  active?.finish();
}

class Session {
  private readonly view: SlopeView;
  private readonly hud: SlopeHud;
  private phase: SlopeRunState["phase"];
  private lift: number;
  private countdown = 3;
  private pending = 0;
  private closed = false;
  private resolve!: (result: SlopeRunResult) => void;
  private reject!: (error: unknown) => void;
  readonly result = new Promise<SlopeRunResult>((resolve, reject) => {
    this.resolve = resolve;
    this.reject = reject;
  });

  constructor(private readonly g: Game, private readonly opts: SlopeRunOptions) {
    this.view = new SlopeView(opts);
    this.phase = opts.kind === "ski" && opts.lift ? "lift" : "ready";
    this.lift = this.phase === "lift" ? 0 : 1;
    this.hud = new SlopeHud(g.ui, () => this.close(false), () => this.ready(), () => this.close(true));
  }

  state(): SlopeRunState {
    const { course, player, companions } = this.view.run;
    return {
      kind: this.opts.kind, level: this.opts.level, phase: this.phase, lift: this.lift,
      progress: player.z / course.length, lateral: player.lateral, steer: player.steer,
      speed: player.speed, gates: player.gates, gatesTotal: course.gates.length, falls: player.falls,
      racers: companions.map((r, i) => ({ id: this.opts.companions[i].id, progress: r.z / course.length }))
    };
  }

  private close(finished: boolean) {
    if (this.closed) return;
    this.closed = true;
    const { time, player, course, place } = this.view.run;
    this.resolve({
      finished, time, gates: player.gates, gatesTotal: course.gates.length, falls: player.falls,
      ...(course.sled ? { place } : {})
    });
  }

  finish() {
    if (this.closed || this.phase === "finished") return;
    this.view.run.finish();
    this.phase = "finished";
    this.lift = 1;
    this.countdown = 0;
    this.show(0);
  }

  private async ready() {
    this.phase = "ready";
    this.lift = 1;
    this.show(0);
    try {
      await this.opts.beforeStart?.();
      if (!this.closed && this.phase === "ready") this.phase = "countdown";
    } catch (error) {
      this.reject(error);
    }
  }

  private show(dt: number) {
    this.view.update(dt, this.phase, this.lift, this.countdown);
    this.view.focus(this.g.engine);
    this.hud.update(this.state(), this.view.run.time, this.view.run.place, this.countdown);
  }

  private update(dt: number) {
    const run = this.view.run;
    if (this.phase === "lift") {
      this.lift = Math.min(1, this.lift + dt / LIFT_SECONDS);
      if (this.lift === 1) void this.ready();
    } else if (this.phase === "countdown") {
      this.countdown -= dt;
      if (this.countdown <= -0.45) this.phase = "running";
    } else if (this.phase !== "ready") {
      this.pending += dt;
      while (this.pending >= STEP) {
        run.step(STEP, this.hud.steer);
        this.pending -= STEP;
      }
      this.phase = run.finished ? "finished" : run.player.fallen > 0 ? "fallen" : "running";
    }
    this.show(dt);
  }

  async play() {
    const { engine } = this.g;
    const previous = engine.scene;
    const position = engine.camera.position.clone();
    const target = engine.camera.getWorldDirection(position.clone()).add(position);
    let unsubscribe: (() => void) | undefined;
    try {
      await this.g.fadeTo(() => {
        engine.setScene(this.view.scene);
        unsubscribe = engine.onUpdate(dt => this.update(dt));
        if (this.phase === "ready") void this.ready();
        else this.show(0);
      });
      return await this.result;
    } finally {
      this.closed = true;
      this.hud.dispose();
      try {
        if (unsubscribe) {
          await this.g.fadeTo(() => {
            unsubscribe?.();
            engine.setScene(previous);
            engine.focus(position, target, true);
          });
        }
      } finally {
        this.view.dispose();
      }
    }
  }
}

export async function playSlopeRun(g: Game, opts: SlopeRunOptions): Promise<SlopeRunResult> {
  if (active) throw new Error("A slope run is already active");
  active = new Session(g, opts);
  try {
    return await active.play();
  } finally {
    active = null;
  }
}
