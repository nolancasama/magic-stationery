import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { seasonsDefaults } from "../../save.ts";
import type { SceneCamera, StoryContext, StoryProgress } from "../types.ts";
import { residentArrival } from "./index.ts";
import type { SpringLife } from "./life.ts";

vi.mock("../../../world/tween.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../world/tween.ts")>(),
  wait: vi.fn(async () => {})
}));
vi.mock("./world.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("./world.ts")>(),
  walkTo: vi.fn(async () => true),
  moveTo: vi.fn((person: { placed?: boolean }) => { person.placed = true; })
}));

const seat = (x: number) => ({ x, z: 0, look: { x, z: 1 } });

/** A story context with just what the arrival touches; `gate` holds the bus mid-way when given. */
function fixture(data: Record<string, unknown> = {}, gate?: Promise<void>) {
  const save = seasonsDefaults(4);
  const progress: StoryProgress = save.stories.spring = { stage: "arrivals", done: false, data: { ...data } };
  const lines: string[] = [];
  const stages: string[] = [];
  const view = { pos: new Vector3(), look: new Vector3() };
  const camera: SceneCamera = { set: vi.fn(), clean: vi.fn() };
  let scenes = 0, locked = 0;
  const residents = [0, 1].map(() => ({ root: { visible: false }, placed: false }));
  const unload = vi.fn(async () => {
    expect(locked).toBe(1);
    await gate;
    residents.forEach((person) => { person.root.visible = true; });
  });
  const ctx = {
    g: { seasons: { unloadSpringResidents: unload }, dialogue: { hide: vi.fn() }, objective: vi.fn() },
    save, progress,
    town: {
      spring: { spots: () => ({ arrivals: [seat(1), seat(2)], riverbank: [seat(3), seat(4)] }),
        views: { panorama: view, river: view } },
      lots: { slots: [{ approach: { x: 5, z: 5 } }, { approach: { x: 7, z: 5 } }] }
    },
    scene: async (run: (camera: SceneCamera) => Promise<void>) => {
      scenes++;
      locked++;
      try { await run(camera); } finally { locked--; }
    },
    say: vi.fn(async (_who: string, en: string) => { expect(locked).toBe(1); lines.push(en); }),
    setStage: (stage: string, next?: Record<string, unknown>) => {
      if (stage !== progress.stage) stages.push(stage);
      progress.stage = stage;
      if (next) progress.data = next;
    },
    persist: vi.fn()
  } as unknown as StoryContext;
  const life = { residents, walk: vi.fn(async () => { expect(locked).toBe(1); }) } as unknown as SpringLife;
  return { ctx, life, progress, lines, stages, unload, residents, scenes: () => scenes, camera };
}

describe("resident arrival runs once (2026-12-13 fs8)", () => {
  it("joins concurrent callers: one bus, one admiration, one stage change, all inside one lock", async () => {
    let open!: () => void;
    const f = fixture({}, new Promise<void>((resolve) => { open = resolve; }));
    // The bridge test's call, then a tap on Haru while the bus is still coming.
    const first = residentArrival(f.ctx, f.life);
    const second = residentArrival(f.ctx, f.life);
    expect(second).toBe(first);
    open();
    await Promise.all([first, second]);
    expect(f.unload).toHaveBeenCalledTimes(1);
    expect(f.scenes()).toBe(1);
    expect(f.lines).toEqual(["It's beautiful!", "I like this river.", "I want to live here!"]);
    expect(f.stages).toEqual(["houses"]);
    expect(f.progress.data).toMatchObject({ arrivalBus: true, arrivalAdmired: true, residentsArrived: true });
  });

  it("does nothing once the residents have arrived (a late tap or callback)", async () => {
    const f = fixture();
    await residentArrival(f.ctx, f.life);
    await residentArrival(f.ctx, f.life);
    expect(f.unload).toHaveBeenCalledTimes(1);
    expect(f.lines).toHaveLength(3);
    expect(f.stages).toEqual(["houses"]);
  });

  it("uses the caller's scene when given one (the bridge crossing keeps its lock)", async () => {
    const f = fixture();
    const camera: SceneCamera = { set: vi.fn(), clean: vi.fn() };
    // Inside the caller's lock: say/walk assertions expect exactly one lock, so hold it here.
    await f.ctx.scene(async () => { await residentArrival(f.ctx, f.life, camera); });
    expect(f.scenes()).toBe(1);
    expect(camera.set).toHaveBeenCalled();
    expect(f.stages).toEqual(["houses"]);
  });

  it("resumes after a reload mid-arrival without a second bus", async () => {
    const f = fixture({ arrivalBus: true });
    await residentArrival(f.ctx, f.life);
    expect(f.unload).not.toHaveBeenCalled();
    expect(f.residents.every((person) => person.root.visible && person.placed)).toBe(true);
    expect(f.lines).toHaveLength(3);
    expect(f.stages).toEqual(["houses"]);
  });

  it("never repeats the admiration once said", async () => {
    const f = fixture({ arrivalBus: true, arrivalAdmired: true });
    await residentArrival(f.ctx, f.life);
    expect(f.lines).toEqual([]);
    expect(f.stages).toEqual(["houses"]);
  });

  it("does not move the story on if the stage changed while it ran", async () => {
    let open!: () => void;
    const f = fixture({}, new Promise<void>((resolve) => { open = resolve; }));
    const run = residentArrival(f.ctx, f.life);
    f.progress.stage = "sakura";
    open();
    await run;
    expect(f.stages).toEqual([]);
    expect(f.progress.stage).toBe("sakura");
  });
});
