import { Group, Scene } from "three";
import { describe, expect, it, vi } from "vitest";
import type { Game } from "../../game/game.ts";
import { NavMap } from "../../world/nav.ts";
import type { Season } from "../calendar.ts";
import { seasonsDefaults } from "../save.ts";
import type { SeasonsTown } from "../town.ts";
import { StoryEngine } from "./engine.ts";
import type { Story, StoryContext, StoryEngineOptions } from "./types.ts";

vi.mock("../../ui/dialogue.ts", () => ({ registerGuestSpeaker: vi.fn(() => vi.fn()) }));
vi.mock("../../world/characters.ts", () => ({
  Character: class {
    root = new Group();
    model = new Group();
    position = this.root.position;
    radius = 0.28;
    speed = 1;
    holdPosition = false;
    moving = false;
    collide = null;
    router = null;
    place(x: number, z: number) { this.position.set(x, 0, z); }
    stop = vi.fn();
    update = vi.fn();
    go = vi.fn(async () => true);
  }
}));

function fixture(withExtraResident = false) {
  let season: Season = "spring";
  let save = seasonsDefaults(3);
  const scene = new Scene();
  const town = { scene, nav: new NavMap({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, []) } as unknown as SeasonsTown;
  const options: StoryEngineOptions = {
    g: {} as Game, town, save: () => save, season: () => season, weather: () => save.weather,
    say: vi.fn(async () => {}), ask: vi.fn(async () => "iWantRain" as const), persist: vi.fn(),
    requestWeather: vi.fn(async () => true), cinematic: vi.fn(async () => {}), scene: vi.fn(async () => {}), setWeather: vi.fn()
  };
  const contexts: StoryContext[] = [];
  const story: Story = {
    id: "wind-wish",
    residents: [{
      id: "test", name: "Test", home: { x: 0, z: 0 }, seasons: ["spring"], voice: { pitch: 1, rate: 1 },
      look: { skin: "#fff", hair: "#000", hairStyle: "short", shirt: "#ff0", legs: "#000", shoes: "#000" },
      request: { en: "A request", ja: "おねがい" }
    }],
    available: () => true,
    marker: (ctx) => ctx.progress.done ? null : "test",
    run: vi.fn(async (ctx) => { contexts.push(ctx); ctx.setStage("weather", { visited: true }); }),
    sync: vi.fn(), update: vi.fn(), dispose: vi.fn()
  };
  if (withExtraResident) story.residents = [...story.residents, { ...story.residents[0], id: "extra", name: "Extra" }];
  const engine = new StoryEngine([story], options);
  return { engine, options, story, contexts, scene, town,
    get save() { return save; }, setSave(value: typeof save) { save = value; },
    setSeason(value: Season) { season = value; }
  };
}

describe("Seasons resident story engine", () => {
  it("attaches seasonal residents, picks descendants and uses town collision/navigation", () => {
    const f = fixture();
    const resident = f.engine.resident("test");
    const child = new Group();
    resident.root.add(child);
    expect(f.engine.roots()).toEqual([resident.root]);
    expect(f.engine.hit(child)).toBe("test");
    expect(resident.collide?.(10, 10, 0.28)).toBe(true);
    expect(resident.router?.(0, 0, 1, 1)).toEqual(f.town.nav.route(0, 0, 1, 1));
    expect(f.engine.markerRequests()).toMatchObject([{ storyId: "wind-wish", residentId: "test", name: "Test" }]);
    f.setSeason("summer");
    f.engine.sync();
    expect(f.engine.roots()).toEqual([]);
    expect(f.engine.hit(child)).toBeNull();
    expect(f.engine.markerRequests()).toEqual([]);
    expect(f.engine.state()[0].marker).toBeNull();
    f.setSeason("spring");
    f.engine.sync();
    expect(f.engine.roots()).toEqual([resident.root]);
    f.engine.dispose();
    expect(f.scene.children).toEqual([]);
    expect(f.story.dispose).toHaveBeenCalledOnce();
  });

  it("persists stages and completion, and delegates guarded speech and weather to the expansion", async () => {
    const f = fixture();
    await f.engine.run("test");
    const ctx = f.contexts[0];
    expect(f.save.stories["wind-wish"]).toEqual({ stage: "weather", done: false, data: { visited: true } });
    expect(f.options.persist).toHaveBeenCalledOnce();
    const syncs = vi.mocked(f.story.sync!).mock.calls.length;
    f.story.available = (context) => !context.progress.done;
    await ctx.ask({ kind: "command", options: ["iWantRain"] });
    expect(f.options.ask).toHaveBeenCalledOnce();
    const request = { en: "I want rain." };
    expect(await ctx.requestWeather("rain", request)).toBe(true);
    expect(f.options.requestWeather).toHaveBeenCalledWith("rain", request);
    ctx.complete();
    expect(f.save.stories["wind-wish"].done).toBe(true);
    expect(f.engine.roots()).toEqual([]);
    expect(vi.mocked(f.story.sync!).mock.calls.length).toBeGreaterThan(syncs);
    expect(f.engine.markerRequests()).toEqual([]);
    const replacement = seasonsDefaults(12);
    f.setSave(replacement);
    expect(ctx.save).toBe(replacement);
    expect(ctx.progress).toEqual({ stage: "start", done: false });
    expect(f.engine.debugSetStage("wind-wish", "complete")).toBe(true);
    expect(f.engine.state()[0]).toMatchObject({ stage: "complete", done: true, marker: null });
    expect(f.engine.debugSetStage("unknown", "start")).toBe(false);
    f.engine.dispose();
  });

  it("keeps resident animation and persistent story life updating while an activity is busy", () => {
    const f = fixture();
    f.engine.update(1, true);
    expect(f.engine.resident("test").update).toHaveBeenCalledWith(1);
    expect(f.story.update).toHaveBeenCalledOnce();
    f.engine.dispose();
  });

  it("keeps a resident with a held position from starting a stroll", () => {
    const f = fixture();
    const resident = f.engine.resident("test");
    resident.holdPosition = true;
    f.engine.update(100);
    expect(resident.go).not.toHaveBeenCalled();
    expect(resident.update).toHaveBeenCalledWith(100);
    f.engine.dispose();
  });

  it("withholds the request and its debug marker while the resident is hidden", () => {
    const f = fixture();
    const resident = f.engine.resident("test");
    resident.root.visible = false;
    expect(f.engine.markerRequests()).toEqual([]);
    expect(f.engine.state()[0].marker).toBeNull();
    resident.root.visible = true;
    expect(f.engine.markerRequests()).toMatchObject([{ residentId: "test" }]);
    expect(f.engine.state()[0].marker).toBe("test");
    f.engine.dispose();
  });

  it("appends visible extra markers without duplicating the primary", () => {
    const f = fixture(true);
    f.story.extraMarkers = () => ["test", "extra"];
    expect(f.engine.markerRequests().map((marker) => marker.residentId)).toEqual(["test", "extra"]);
    expect(f.engine.state()[0].marker).toBe("test");
    f.engine.resident("extra").root.visible = false;
    expect(f.engine.markerRequests().map((marker) => marker.residentId)).toEqual(["test"]);
    f.engine.resident("extra").root.visible = true;
    f.story.residentActive = (_ctx, id) => id !== "extra";
    f.engine.sync();
    expect(f.engine.markerRequests().map((marker) => marker.residentId)).toEqual(["test"]);
    f.story.available = () => false;
    expect(f.engine.markerRequests()).toEqual([]);
    f.engine.dispose();
  });

  it("leaves strolling to story-owned routines and exposes the activity lock", async () => {
    const f = fixture();
    f.story.residents[0].stroll = false;
    await f.engine.run("test");
    f.engine.update(20, true);
    expect(f.contexts[0].busy).toBe(true);
    f.engine.update(20, false);
    expect(f.contexts[0].busy).toBe(false);
    expect(f.engine.resident("test").go).not.toHaveBeenCalled();
    f.engine.dispose();
  });
});
