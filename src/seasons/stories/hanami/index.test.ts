import { Group, Scene, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { artFromDrawing } from "../../../draw/art.ts";
import type { Drawing } from "../../../draw/drawing.ts";
import type { Game } from "../../../game/game.ts";
import type { Character } from "../../../world/characters.ts";
import type { Season } from "../../calendar.ts";
import type { SeasonsSave, Weather } from "../../save.ts";
import type { SeasonsTown } from "../../town.ts";
import type { StoryContext, StoryProgress } from "../types.ts";
import { FAMILY_IDS, FOOD } from "./flow.ts";
import { hanami } from "./index.ts";

const mocks = vi.hoisted(() => ({
  menu: vi.fn(),
  scenery: { sync: vi.fn(), grow: vi.fn(), update: vi.fn(), dispose: vi.fn(), umbrella: vi.fn() }
}));
vi.mock("../../../game/toys/shopMenu.ts", () => ({ shopMenu: mocks.menu }));
vi.mock("../../../game/town/common.ts", () => ({ townDrawSpot: vi.fn(() => ({})) }));
vi.mock("./scenery.ts", () => ({ HanamiScenery: class {
  sync = mocks.scenery.sync;
  grow = mocks.scenery.grow;
  update = mocks.scenery.update;
  dispose = mocks.scenery.dispose;
  umbrella = mocks.scenery.umbrella;
} }));

const drawing = (color = "#e91e63"): Drawing => ({ strokes: [
  { color, points: [[30, 180], [120, 40], [210, 180], [30, 180]] }
] });

const contexts: StoryContext[] = [];
function fixture(stage = "start", food = 0) {
  const progress: StoryProgress = { stage, done: false, data: { food } };
  const save = { creations: {} } as SeasonsSave;
  const state: { season: Season; weather: Weather; busy: boolean } = { season: "spring", weather: "sun", busy: false };
  const people = FAMILY_IDS.map(() => ({
    hand: new Group(), holdPosition: false, emptyHand: vi.fn(), stop: vi.fn(), standUp: vi.fn(),
    setBase: vi.fn(), go: vi.fn(async () => true), faceTo: vi.fn(), sitAt: vi.fn(), emote: vi.fn()
  }));
  const g = { ui: {}, drawFor: vi.fn(async () => ({ drawing: drawing() })),
    drawFree: vi.fn(async () => ({ drawing: drawing() })), markDrawingSaved: vi.fn(),
    player: { position: new Vector3(5.6, 0, -4) }, engine: { camPos: new Vector3(5.6, 13.6, 7) } };
  const ctx: StoryContext = {
    g: g as unknown as Game, town: { scene: new Scene() } as SeasonsTown, save, progress,
    get season() { return state.season; }, get weather() { return state.weather; }, get busy() { return state.busy; },
    resident: (id) => people[FAMILY_IDS.indexOf(id as typeof FAMILY_IDS[number])] as unknown as Character,
    say: vi.fn(async () => {}), ask: vi.fn(async () => "hereYouAre" as const),
    setStage: vi.fn((next, data) => { progress.stage = next; progress.data = data; }),
    complete: vi.fn(() => { progress.done = true; }), persist: vi.fn(),
    requestWeather: vi.fn(async () => { state.weather = "sun"; return true; }),
    cinematic: vi.fn(async () => {}), scene: vi.fn(async () => {}), setWeather: vi.fn((kind) => { state.weather = kind; })
  };
  contexts.push(ctx);
  mocks.scenery.umbrella.mockImplementation(() => new Group());
  return { ctx, progress, save, state, people, g, run: () => hanami.run(ctx, hanami.marker(ctx)!) };
}

afterEach(() => {
  contexts.splice(0).forEach((ctx) => hanami.dispose!(ctx));
  vi.resetAllMocks();
});

describe("hanami resident story", () => {
  it("initializes the spring request on the child and keeps distinct named spring residents", () => {
    const f = fixture();
    hanami.sync!(f.ctx);
    expect(f.progress.stage).toBe("blossoms");
    expect(hanami.marker(f.ctx)).toBe(FAMILY_IDS[1]);
    expect(f.people.every((person) => person.setBase.mock.calls.some(([pose]) => pose === "sad"))).toBe(true);
    expect(new Set(hanami.residents.map((resident) => resident.name)).size).toBe(3);
    expect(new Set(hanami.residents.map((resident) => resident.look.shirt)).size).toBe(3);
    expect(hanami.residents.every((resident) => resident.seasons?.join() === "spring")).toBe(true);
    f.state.season = "summer";
    expect(hanami.marker(f.ctx)).toBeNull();
  });

  it("checks spring colours after strict recognition, retries with a hint, and saves only the accepted tree", async () => {
    const f = fixture("blossoms");
    f.g.drawFor.mockResolvedValueOnce({ drawing: drawing("#008800") });
    await f.run();
    expect(f.g.drawFor).toHaveBeenCalledTimes(2);
    expect(f.g.drawFor).toHaveBeenCalledWith("tree", expect.anything(), expect.objectContaining({ strict: true, allowCancel: true }));
    expect(f.ctx.say).toHaveBeenCalledWith("guest:hanami-child-a", "Use pink or white for the cherry blossoms!", expect.any(String));
    expect(f.save.creations["hanami-sakura"]).toEqual(artFromDrawing(drawing()));
    expect(f.ctx.persist).toHaveBeenCalledOnce();
    expect(mocks.scenery.grow).toHaveBeenCalledOnce();
    expect(f.ctx.cinematic).toHaveBeenCalledWith(expect.any(Array), 2);
    expect(f.progress.stage).toBe("rain");
  });

  it("keeps the blossom request waiting when drawing is cancelled", async () => {
    const f = fixture("blossoms");
    f.g.drawFor.mockResolvedValueOnce(null as unknown as { drawing: Drawing });
    await f.run();
    expect(f.progress.stage).toBe("blossoms");
    expect(f.save.creations).toEqual({});
    expect(mocks.scenery.grow).not.toHaveBeenCalled();
  });

  it("reuses the saved tree without drawing again", async () => {
    const f = fixture("blossoms");
    f.save.creations["hanami-sakura"] = artFromDrawing(drawing());
    mocks.menu.mockResolvedValueOnce("reuse");
    await f.run();
    expect(mocks.menu).toHaveBeenCalledOnce();
    expect(f.g.drawFor).not.toHaveBeenCalled();
    expect(f.progress.stage).toBe("rain");
  });

  it("leaves the rain stage resumable on cancellation, then returns the family after the sunny wish", async () => {
    const f = fixture("rain");
    vi.mocked(f.ctx.requestWeather).mockResolvedValueOnce(false);
    await f.run();
    expect(f.progress.stage).toBe("rain");
    expect(f.ctx.setWeather).toHaveBeenCalledWith("rain");
    expect(f.ctx.requestWeather).toHaveBeenCalledWith("sun", expect.objectContaining({ who: "guest:hanami-parent" }));
    expect(f.people.every((person) => person.hand.children.length === 1)).toBe(true);
    await f.run();
    expect(f.progress).toMatchObject({ stage: "food", data: { food: 0 } });
    expect(f.people.every((person) => person.emptyHand.mock.calls.length > 0 && person.go.mock.calls.length >= 2)).toBe(true);
  });

  it.each(FOOD.map((request, index) => ({ ...request, index })))
    ("confirms $id through story speech, saves it, and advances its own marker turn", async ({ id, resident, line, index }) => {
      const f = fixture("food", index);
      expect(hanami.marker(f.ctx)).toBe(resident);
      await f.run();
      expect(f.ctx.ask).toHaveBeenCalledWith(expect.objectContaining({ options: ["hereYouAre"], question: expect.objectContaining({ en: line, who: `guest:${resident}` }) }));
      expect(f.save.creations[`hanami-${id}`]).toEqual(artFromDrawing(drawing()));
      expect(f.ctx.persist).toHaveBeenCalledOnce();
      if (id === "rice-ball") expect(f.g.drawFree).toHaveBeenCalledOnce();
      else expect(f.g.drawFor).toHaveBeenCalledWith(id, expect.anything(), { strict: true, allowCancel: true });
      if (index === 3) expect(f.progress.stage).toBe("picnic");
      else {
        expect(f.progress).toMatchObject({ stage: "food", data: { food: index + 1 } });
        expect(hanami.marker(f.ctx)).toBe(FOOD[index + 1].resident);
      }
    });

  it.each([0, 1, 2, 3])("does not skip food turn %i on cancellation", async (index) => {
    const f = fixture("food", index);
    f.g.drawFor.mockResolvedValueOnce(null as unknown as { drawing: Drawing });
    f.g.drawFree.mockResolvedValueOnce(null as unknown as { drawing: Drawing });
    await f.run();
    expect(f.progress).toMatchObject({ stage: "food", data: { food: index } });
    expect(f.save.creations).toEqual({});
    expect(f.ctx.persist).not.toHaveBeenCalled();
  });

  it("passes a closed-shape validator to the rice-ball drawing panel", async () => {
    const f = fixture("food", 3);
    await f.run();
    const calls = f.g.drawFree.mock.calls as unknown as [unknown, { validate(drawing: Drawing): unknown }][];
    const validate = calls[0][1].validate;
    expect(validate(drawing())).toBeNull();
    expect(validate({ strokes: [{ color: "#000000", points: [[20, 20], [100, 100], [180, 20]] }] }))
      .toMatchObject({ en: "Draw a big, closed round or triangular rice ball!" });
  });

  it("offers saved food reuse and allows cancellation without consuming the turn", async () => {
    const f = fixture("food");
    const art = artFromDrawing(drawing());
    f.save.creations["hanami-sandwich"] = art;
    mocks.menu.mockResolvedValueOnce(null).mockResolvedValueOnce("reuse");
    await f.run();
    expect(f.progress.data).toEqual({ food: 0 });
    await f.run();
    expect(f.progress.data).toEqual({ food: 1 });
    expect(f.save.creations["hanami-sandwich"]).toBe(art);
    expect(f.g.drawFor).not.toHaveBeenCalled();
  });

  it("seats the family, asks the picnic answer through ctx.ask, and completes after the cinematic", async () => {
    const f = fixture("picnic");
    await f.run();
    expect(f.people.every((person) => person.sitAt.mock.calls.some((args) => args[4] === 0))).toBe(true);
    expect(f.ctx.ask).toHaveBeenCalledWith(expect.objectContaining({ options: ["likeYes"], question: expect.objectContaining({ en: "Do you like cherry blossoms?" }) }));
    expect(f.ctx.say).toHaveBeenCalledWith("guest:hanami-parent", "You can see cherry blossoms in spring.", expect.any(String));
    expect(f.ctx.cinematic).toHaveBeenCalledWith(expect.any(Array), 2);
    expect(f.ctx.complete).toHaveBeenCalledOnce();
    expect(hanami.marker(f.ctx)).toBeNull();
  });

  it("keeps scenery synced across seasons and rain, resumes idle life, and disposes owned resources", async () => {
    const f = fixture("picnic");
    f.progress.done = true;
    hanami.sync!(f.ctx);
    expect(mocks.scenery.sync).toHaveBeenLastCalledWith(f.save.creations, "spring", true);
    f.people.forEach((person) => person.emote.mockClear());
    f.state.busy = true;
    hanami.update!(f.ctx, 20);
    expect(f.people.every((person) => person.emote.mock.calls.length === 0)).toBe(true);
    f.state.busy = false;
    hanami.update!(f.ctx, 5);
    expect(f.people[1].emote).toHaveBeenCalled();
    hanami.update!(f.ctx, 5);
    hanami.update!(f.ctx, 5);
    await Promise.resolve(); await Promise.resolve();
    expect(f.people[0].go).toHaveBeenCalled();
    f.state.weather = "rain";
    hanami.sync!(f.ctx);
    expect(mocks.scenery.sync).toHaveBeenLastCalledWith(f.save.creations, "spring", false);
    expect(f.people.every((person) => person.hand.children.length > 0)).toBe(true);
    f.state.season = "summer";
    hanami.sync!(f.ctx);
    expect(mocks.scenery.sync).toHaveBeenLastCalledWith(f.save.creations, "summer", false);
    await hanami.run(f.ctx, FAMILY_IDS[0]);
    expect(f.ctx.say).toHaveBeenLastCalledWith("guest:hanami-parent", "Let's have a picnic on a sunny day!", expect.any(String));
    hanami.dispose!(f.ctx);
    expect(mocks.scenery.dispose).toHaveBeenCalledOnce();
    expect(f.people.every((person) => person.stop.mock.calls.length > 0 && person.emptyHand.mock.calls.length > 0)).toBe(true);
  });
});
