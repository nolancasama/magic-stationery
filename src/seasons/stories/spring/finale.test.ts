import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { judgeSpeech } from "../../../speech/match.ts";
import { PHRASES } from "../../../speech/phrases.ts";
import { seasonsDefaults } from "../../save.ts";
import type { SceneCamera, StoryContext, StoryProgress } from "../types.ts";
import { picnic, spring } from "./index.ts";
import { springFinale } from "./finale.ts";
import { REN, type SpringLife } from "./life.ts";
import { animate, wait } from "../../../world/tween.ts";

vi.mock("../../../world/tween.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../world/tween.ts")>(),
  animate: vi.fn((_seconds: number, step: (t: number) => void) => {
    step(0);
    step(0.5);
    step(1);
    return Object.assign(Promise.resolve(), { cancel() {} });
  }),
  wait: vi.fn(async () => {})
}));

function fixture(answer: boolean, resume = false) {
  const save = seasonsDefaults(4);
  const progress: StoryProgress = save.stories.spring = {
    stage: "finale", done: false,
    data: { minigameCompleted: true, ...(resume ? { sunshine: true, summerAccepted: true } : {}) }
  };
  const events: string[] = [];
  const snapshots: Array<{ stage: string; month: number; data: unknown }> = [];
  const view = (x: number) => ({ pos: new Vector3(x, 3, 7), look: new Vector3() });
  const camera: SceneCamera = {
    set: vi.fn(), clean: (on) => { events.push(`clean:${on}`); }
  };
  const resident = { emote: vi.fn() };
  const setFinaleSun = vi.fn();
  const arriveInAugust = vi.fn(async (commit: () => void) => {
    events.push("August");
    save.month = 8;
    commit();
  });
  const ctx = {
    g: { seasons: { arriveInAugust }, hud: { say: vi.fn() } }, save, progress, resident: () => resident,
    town: { weather: { setFinaleSun }, spring: { finaleViews: () => ({ orbit: view, pull: (t: number) => view(t + 1) }), spots: () => ({ picnic: [] }) } },
    scene: async (run: (camera: SceneCamera) => Promise<void>) => { await run(camera); },
    say: vi.fn(async (_speaker: string, text: string) => { events.push(text); }),
    setWeather: (weather: string) => { events.push(weather); },
    requestWeather: vi.fn(async () => { events.push("sun drawing"); return true; }),
    setStage: (stage: string, data: typeof progress.data) => {
      progress.stage = stage;
      progress.data = data;
      snapshots.push({ stage, month: save.month, data });
    },
    complete: () => { progress.done = true; }
  } as unknown as StoryContext;
  const life = {
    sitForPicnic: vi.fn(),
    picnicLaid: () => true,
    arriveForPicnic: vi.fn(async () => {}),
    releasePlayer: vi.fn(),
    people: [resident],
    picnicPeople: [resident],
    cover: (open: boolean) => { events.push(`cover:${open}`); },
    keepPicnicSeats: () => { events.push("seats"); },
    walk: vi.fn(async () => {})
  } as unknown as SpringLife;
  const ui = {
    picnicLife: vi.fn(() => () => {}),
    offerSummer: vi.fn(async (_host: HTMLElement, commit: (yes: boolean) => void) => {
      events.push("offer");
      commit(answer);
      return answer;
    }),
    timeLapse: vi.fn(async (_ctx: StoryContext, _life: SpringLife, arrive: () => Promise<void>) => {
      events.push("time-lapse");
      await arrive();
    })
  };
  return { ctx, life, ui, events, snapshots, arriveInAugust, setFinaleSun };
}

describe("spring finale", () => {
  it("speaks the picnic question before asking, then answers Me too", async () => {
    const { ctx, life, events } = fixture(false);
    Object.assign(ctx.town.spring, { views: { postcard: {} } });
    ctx.cinematic = async (_views, _hold, action) => { await action?.(); };
    ctx.ask = vi.fn(async (spec) => { events.push(`ask:${spec.options[0]}`); return "likeYes" as const; });
    await picnic(ctx, life);
    const at = events.indexOf("Do you like cherry blossoms?");
    expect(events.slice(at, at + 3)).toEqual(["Do you like cherry blossoms?", "ask:likeYes", "Me too!"]);
  });
  it("goes automatically from the game's checkpoint to Ren's weather request, then offers summer without a marker", async () => {
    const { ctx, life, ui, events, arriveInAugust, snapshots, setFinaleSun } = fixture(false);
    vi.mocked(animate).mockClear();
    vi.mocked(wait).mockClear();
    expect(spring.marker(ctx)).toBeNull();
    await springFinale(ctx, life, ui);
    expect(events).toEqual([
      // 2026-12-15 §13: no umbrellas and no walk back to the blanket; only stray people are re-seated.
      "rain", "Oh no!", "It's rainy.", "I want a sunny day.", "Can you make it sunny?",
      "clean:false", "sun drawing", "sun", "seats", "Thank you!", "clean:true", "offer"
    ]);
    expect(life.walk).not.toHaveBeenCalled();
    expect(vi.mocked(animate).mock.calls.map(([seconds]) => seconds)).toEqual([7, 8]);
    expect(vi.mocked(wait).mock.calls.slice(-2)).toEqual([[3], [6]]);
    expect(snapshots.slice(1, 5).map(({ data }) => (data as { finaleBeat: string }).finaleBeat))
      .toEqual(["close", "pull", "hold", "offer"]);
    expect(ui.picnicLife).toHaveBeenLastCalledWith(ctx, life, true);
    expect(setFinaleSun).toHaveBeenCalledWith({ x: -32, y: 24, z: -100 }, 12);
    expect(setFinaleSun).toHaveBeenLastCalledWith(null);
    expect(ctx.requestWeather).toHaveBeenCalledWith("sun", {
      who: `guest:${REN}`, en: "Can you make it sunny?", ja: "はれに してくれる？", deferChange: true, answer: "letsMakeItSunny"
    });
    expect(ctx.progress).toMatchObject({ stage: "complete", done: true, data: { sunshine: true, summerAccepted: false } });
    expect(ctx.save.calendarUnlocked).toBe(true);
    expect(ctx.save.month).toBe(4);
    expect(arriveInAugust).not.toHaveBeenCalled();
    expect(spring.marker(ctx)).toBeNull();
  });

  it("saves Yes before the time-lapse, then completes spring at August arrival", async () => {
    const { ctx, life, ui, events, snapshots } = fixture(true);
    await springFinale(ctx, life, ui);
    expect(events.slice(-3)).toEqual(["offer", "time-lapse", "August"]);
    expect(snapshots.slice(-2)).toMatchObject([
      { stage: "finale", month: 4, data: { summerAccepted: true, springCompleted: true } },
      { stage: "complete", month: 8, data: { augustArrived: true } }
    ]);
    expect(ctx.progress.done).toBe(true);
    expect(ctx.save.calendarUnlocked).toBe(true);
  });

  it("resumes a saved Yes directly without asking or playing the rain again", async () => {
    const { ctx, life, ui, events } = fixture(true, true);
    await springFinale(ctx, life, ui);
    expect(events).toEqual(["clean:true", "time-lapse", "August"]);
    expect(ui.offerSummer).not.toHaveBeenCalled();
    expect(ctx.requestWeather).not.toHaveBeenCalled();
    expect(ctx.progress).toMatchObject({ stage: "complete", data: { augustArrived: true } });
  });

  it("recognises the full sunny reply and OK", () => {
    const options = [PHRASES.letsMakeItSunny, PHRASES.sunnyOkay];
    expect(judgeSpeech(["Let's make it sunny!"], options)).toMatchObject({ kind: "match", id: "letsMakeItSunny" });
    expect(judgeSpeech(["OK!"], options)).toMatchObject({ kind: "match", id: "sunnyOkay" });
  });
});
