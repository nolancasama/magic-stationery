import { beforeEach, describe, expect, it, vi } from "vitest";
import { seasonsDefaults } from "../../save.ts";
import type { SceneCamera, StoryContext, StoryProgress } from "../types.ts";
import { hungryFood } from "./food.ts";
import { picnicSequence, spring } from "./index.ts";
import type { SpringLife } from "./life.ts";
import { runEatingGame } from "../../minigame/index.ts";
import { layPicnic } from "./picnicSetup.ts";
import { picnicComplete } from "./finale.ts";

vi.mock("./food.ts", () => ({ hungryFood: vi.fn(async () => true) }));
vi.mock("../../minigame/index.ts", () => ({ runEatingGame: vi.fn(async () => ({ best: 8, score: 5 })) }));
vi.mock("./picnicSetup.ts", () => ({ layPicnic: vi.fn(async () => {}) }));
vi.mock("./finale.ts", async (original) => ({ ...await original<typeof import("./finale.ts")>(), picnicComplete: vi.fn(async () => {}) }));

function fixture(stage = "hungry") {
  const save = seasonsDefaults(4);
  const progress: StoryProgress = save.stories.spring = { stage, done: false, data: { foodLabel: "apple" } };
  const events: string[] = [], stages: string[] = [], lines: string[] = [];
  let locked = false, activityLocks = 0;
  const camera: SceneCamera = { set: vi.fn(), clean: vi.fn() };
  const player = { standUp: vi.fn(() => events.push("stand")), emote: vi.fn() };
  const ctx = {
    save, progress,
    g: { player, ui: {}, objective: vi.fn(), dialogue: { hide: vi.fn() } },
    scene: vi.fn(async (run: (camera: SceneCamera) => Promise<void>) => {
      expect(locked).toBe(true);
      await run(camera);
    }),
    say: vi.fn(async (_who: string, en: string) => {
      expect(locked).toBe(true);
      lines.push(en);
    }),
    ask: vi.fn(async () => {
      expect(locked).toBe(true);
      return "likeYes";
    }),
    setStage: (next: string, data?: Record<string, unknown>) => {
      expect(locked).toBe(true);
      stages.push(next);
      progress.stage = next;
      if (data) progress.data = data;
    }
  } as unknown as StoryContext;
  const life = {
    arriveForPicnic: vi.fn(async () => { expect(locked).toBe(true); events.push("arrive"); }),
    sitForPicnic: vi.fn(() => events.push("seat")),
    picnicLaid: vi.fn(() => progress.stage !== "picnic" || !!progress.data?.picnicLaid),
    picnicPeople: [player]
  } as unknown as SpringLife;
  vi.mocked(layPicnic).mockImplementation(async (c) => { events.push("lay"); c.progress.data = { ...c.progress.data, picnicLaid: true }; });
  vi.mocked(picnicComplete).mockImplementation(async () => { events.push("complete"); });
  const activity = async (run: () => Promise<void>) => {
    activityLocks++;
    locked = true;
    try { await run(); } finally { locked = false; }
  };
  return { ctx, life, progress, stages, lines, events, activity, activityLocks: () => activityLocks };
}

beforeEach(() => vi.clearAllMocks());

describe("spring food, picnic and game form one activity", () => {
  it("advances in order under one activity lock, keeping the picnic question and seating after the game", async () => {
    const f = fixture();
    await f.activity(() => picnicSequence(f.ctx, f.life));
    expect(f.activityLocks()).toBe(1);
    expect(f.stages).toEqual(["picnic", "minigame", "finale"]);
    expect(f.ctx.g.objective).toHaveBeenCalledExactlyOnceWith(null);
    expect(f.lines).toContain("Do you like cherry blossoms?");
    // 2026-12-15 second pass: proposed once by the sakura, never again after the food or at the blanket.
    expect(f.lines).not.toContain("Let's have a picnic!");
    expect(f.ctx.ask).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ options: ["likeYes"] }));
    // §2 the blanket is laid once before the dialogue; §3 the child stays seated through the game, then the
    // "Picnic Complete!" beat plays before the finale.
    expect(f.events).toEqual(["lay", "arrive", "seat", "complete", "seat"]);
    expect(f.progress.data).toMatchObject({ picnicLaid: true });
    expect(f.progress.data).toMatchObject({ foodLabel: "apple", best: 8, lastScore: 5, minigameCompleted: true });
    expect(runEatingGame).toHaveBeenCalledTimes(1);
  });

  it("keeps the hungry request when drawing is cancelled or rejected, and permits retry", async () => {
    vi.mocked(hungryFood).mockResolvedValueOnce(false);
    const f = fixture();
    await f.activity(() => picnicSequence(f.ctx, f.life));
    expect(f.progress.stage).toBe("hungry");
    expect(f.stages).toEqual([]);
    expect(f.life.arriveForPicnic).not.toHaveBeenCalled();
    expect(runEatingGame).not.toHaveBeenCalled();
    await f.activity(() => picnicSequence(f.ctx, f.life));
    expect(f.stages).toEqual(["picnic", "minigame", "finale"]);
  });

  it("joins concurrent callbacks throughout the picnic and ignores late callbacks", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const f = fixture();
    vi.mocked(f.life.arriveForPicnic).mockImplementationOnce(async () => { await gate; });
    await f.activity(async () => {
      const first = picnicSequence(f.ctx, f.life);
      // The food has finished; a second callback arrives during the saved picnic checkpoint.
      await vi.waitFor(() => expect(f.progress.stage).toBe("picnic"));
      expect(spring.marker(f.ctx)).toBeNull();
      const second = picnicSequence(f.ctx, f.life);
      expect(second).toBe(first);
      release();
      await Promise.all([first, second]);
      await picnicSequence(f.ctx, f.life);
    });
    expect(hungryFood).toHaveBeenCalledTimes(1);
    expect(f.life.arriveForPicnic).toHaveBeenCalledTimes(1);
    expect(runEatingGame).toHaveBeenCalledTimes(1);
    expect(f.stages).toEqual(["picnic", "minigame", "finale"]);
  });

  it.each(["picnic", "minigame"])("resumes an old %s checkpoint exactly once", async (stage) => {
    const f = fixture(stage);
    await f.activity(() => picnicSequence(f.ctx, f.life));
    await f.activity(() => picnicSequence(f.ctx, f.life));
    expect(hungryFood).not.toHaveBeenCalled();
    expect(f.life.arriveForPicnic).toHaveBeenCalledTimes(stage === "picnic" ? 1 : 0);
    expect(runEatingGame).toHaveBeenCalledTimes(1);
    expect(f.stages).toEqual(stage === "picnic" ? ["minigame", "finale"] : ["finale"]);
  });
});
