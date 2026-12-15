import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { seasonsDefaults } from "../../save.ts";
import type { SceneCamera, StoryContext, StoryProgress } from "../types.ts";
import { residentArrival } from "./index.ts";
import { doorwayView, plotsView, riversideView } from "./direct.ts";
import type { SpringLife } from "./life.ts";

vi.mock("../../../world/tween.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../world/tween.ts")>(),
  wait: vi.fn(async () => {})
}));
vi.mock("./world.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("./world.ts")>(),
  walkTo: vi.fn(async (person: { events?: string[] }) => { person.events?.push("walk"); return true; }),
  moveTo: vi.fn((person: { placed?: boolean; events: string[] }) => { person.placed = true; person.events.push("moveTo"); })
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
  const events: string[] = [];
  const residents = [0, 1].map(() => ({ root: { visible: false }, placed: false, events,
    radius: 0.3, position: new Vector3(), stop: vi.fn(), faceTo: vi.fn(), emote: vi.fn() }));
  const door = { x: 10, y: 1, z: 10 }, heading = 0.6;
  const unload = vi.fn(async (_people: unknown, _seats: unknown, director: {
    approaching?: (door: { x: number; y: number; z: number }, heading: number) => void;
    stopped: (door: { x: number; y: number; z: number }, heading: number) => void;
    unloaded: () => Promise<void>;
    cleared?: () => void;
  }) => {
    expect(locked).toBe(1);
    await gate;
    // 2026-12-15: the arrival no longer moves the child as the bus approaches (the hook is optional, unused).
    expect(director.approaching).toBeUndefined();
    events.push("stopped");
    director.stopped(door, heading);
    residents.forEach((person) => { person.root.visible = true; });
    events.push("unloaded");
    await director.unloaded();
    // The bus closes up and drives off; the residents may only start across once it has cleared the road.
    events.push("cleared");
    director.cleared?.();
    events.push("gone");
  });
  const ctx = {
    g: { seasons: { unloadSpringResidents: unload }, dialogue: { hide: vi.fn() }, objective: vi.fn(),
      player: { radius: 0.3, go: vi.fn(async () => true), stop: vi.fn(), faceTo: vi.fn() } },
    save, progress,
    town: {
      spring: { spots: () => ({ arrivals: [seat(1), seat(2)], riverbank: [seat(3), seat(4)] }),
        views: { panorama: view, river: view }, setSigns: vi.fn() },
      nav: { collides: () => false, route: (_x: number, _z: number, x: number, z: number) => [[x, z]],
        clearLine: () => true },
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
  return { ctx, life, progress, lines, stages, unload, residents, events, door, heading, scenes: () => scenes, camera };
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

  it("cuts to the doorway, riverside and plots before placing the residents", async () => {
    const f = fixture();
    await residentArrival(f.ctx, f.life);
    // 2026-12-15 second pass: nobody walks while the bus is parked (they used to walk through it); they cross once
    // it has cleared, and the riverside placement (moveTo) comes only after the bus has gone.
    expect(f.events.slice(0, 3)).toEqual(["stopped", "unloaded", "cleared"]);
    expect(f.events.indexOf("walk")).toBeGreaterThan(f.events.indexOf("cleared"));
    expect(f.events.indexOf("moveTo")).toBeGreaterThan(f.events.indexOf("gone"));
    expect(f.events.filter((event) => event === "moveTo")).toHaveLength(4);
    expect(f.camera.set).toHaveBeenCalledWith(doorwayView(f.door, f.heading), true);
    expect(f.camera.set).toHaveBeenCalledWith(riversideView([seat(3), seat(4)]), true);
    expect(f.camera.set).toHaveBeenCalledWith(plotsView([
      { x: 5 - 0.94, z: 5 + 0.42 }, { x: 7 - 0.94, z: 5 + 0.42 }
    ]), true);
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
