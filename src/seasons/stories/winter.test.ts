import { Group, Vector3 } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import type { Character } from "../../world/characters.ts";
import { seasonOfMonth } from "../calendar.ts";
import { seasonsDefaults } from "../save.ts";
import { mountainDrawing } from "../testArt.ts";
import type { SeasonsTown } from "../town.ts";
import type { StoryContext, StoryProgress } from "./types.ts";
import { winterSki } from "./winter.ts";

vi.mock("../../audio/audio.ts", () => ({ audio: { magic: vi.fn() } }));

const contexts: StoryContext[] = [];
afterEach(() => {
  for (const ctx of contexts.splice(0)) winterSki.dispose?.(ctx);
  vi.clearAllMocks();
});

function fixture() {
  const save = seasonsDefaults(1);
  const progress: StoryProgress = { stage: "mountain", done: false };
  save.stories[winterSki.id] = progress;
  const view = { pos: new Vector3(0, 10, 20), look: new Vector3(0, 5, -30) };
  const position = new Vector3(-2, 0, -16.2);
  const model = new Group();
  const kai = {
    look: winterSki.residents[0].look, model, position, holdPosition: false,
    stop: vi.fn(), emote: vi.fn(), place: vi.fn((x: number, z: number) => position.set(x, 0, z))
  } as unknown as Character;
  const g = {
    player: { position: new Vector3(-2, 0, -14.5) },
    drawFor: vi.fn(async () => ({ drawing: mountainDrawing() }) as { drawing: ReturnType<typeof mountainDrawing> } | null),
    markDrawingSaved: vi.fn()
  };
  const town = { installWinterMountain: vi.fn(() => true), mountainView: vi.fn(() => view) };
  const ctx: StoryContext = {
    g: g as unknown as Game, town: town as unknown as SeasonsTown,
    save, season: "winter", weather: "sun", progress, busy: false,
    resident: vi.fn(() => kai), say: vi.fn(async () => {}),
    ask: vi.fn<StoryContext["ask"]>(async (spec) => spec.options[0]), persist: vi.fn(),
    setStage: vi.fn((stage) => { progress.stage = stage; }),
    complete: vi.fn(() => { progress.stage = "complete"; progress.done = true; }),
    requestWeather: vi.fn(async () => true), cinematic: vi.fn(async () => {}), scene: vi.fn(async () => {}), setWeather: vi.fn()
  };
  contexts.push(ctx);
  winterSki.sync?.(ctx);
  return { ctx, save, progress, kai, g, town, model, view };
}

describe("Kai's winter mountain and snow wishes", () => {
  it("asks for a specific redraw after a rejected solid and leaves the wish pending if the redraw is cancelled", async () => {
    const f = fixture();
    f.town.installWinterMountain.mockReturnValue(false);
    f.g.drawFor.mockResolvedValueOnce({ drawing: mountainDrawing() }).mockResolvedValueOnce(null);
    await winterSki.run(f.ctx, "kai");
    expect(f.g.drawFor).toHaveBeenCalledTimes(2);
    expect(f.g.drawFor.mock.calls[0]).toEqual([
      "mountain", expect.objectContaining({ id: "seasons-winter-mountain" }), { strict: true, allowCancel: true }
    ]);
    expect(f.ctx.ask).toHaveBeenLastCalledWith(expect.objectContaining({
      question: expect.objectContaining({ en: expect.stringContaining("Draw a wide mountain with a clear peak and a base!") })
    }));
    expect(f.save.creations["winter-mountain"]).toBeUndefined();
    expect(f.progress).toEqual({ stage: "mountain", done: false });
    expect(f.g.markDrawingSaved).not.toHaveBeenCalled();
    expect(f.ctx.cinematic).not.toHaveBeenCalled();
    expect(f.ctx.requestWeather).not.toHaveBeenCalled();
    expect(f.ctx.complete).not.toHaveBeenCalled();
    expect(audio.magic).not.toHaveBeenCalled();
    expect(winterSki.marker(f.ctx)).toBe("kai");
  });

  it("saves the accepted solid, asks for snow, and completes after the child's winter skiing reply", async () => {
    const f = fixture();
    await winterSki.run(f.ctx, "kai");
    const art = artFromDrawing(mountainDrawing());
    expect(f.town.installWinterMountain).toHaveBeenCalledWith(art, true);
    expect(f.save.creations["winter-mountain"]).toEqual(art);
    expect(f.ctx.persist).toHaveBeenCalledOnce();
    expect(f.g.markDrawingSaved).toHaveBeenCalledOnce();
    expect(audio.magic).toHaveBeenCalledOnce();
    expect(vi.mocked(f.ctx.ask).mock.calls.map(([spec]) => spec.options)).toEqual([
      ["letsYes"], ["youreWelcome"], ["youCanSkiInWinter"]
    ]);
    expect(f.ctx.requestWeather).toHaveBeenCalledWith("snowflake", expect.objectContaining({
      who: "guest:kai", en: "There is no snow. I want snow! I want to go skiing."
    }));
    expect(f.ctx.cinematic).toHaveBeenCalledTimes(2);
    expect(f.ctx.cinematic).toHaveBeenLastCalledWith([f.view], 8);
    expect(f.progress).toEqual({ stage: "complete", done: true });
    expect(winterSki.marker(f.ctx)).toBeNull();
    winterSki.sync?.(f.ctx);
    expect(f.model.getObjectByName("winter-skier-skis")?.visible).toBe(true);
    expect(f.kai.position.toArray()).toEqual([0, 0, -16.2]);
    expect(f.kai.holdPosition).toBe(true);
  });

  it("retains the permanent mountain when the snow request is cancelled and resumes without redrawing", async () => {
    const f = fixture();
    vi.mocked(f.ctx.requestWeather).mockResolvedValueOnce(false);
    await winterSki.run(f.ctx, "kai");
    const art = f.save.creations["winter-mountain"];
    expect(art).toBeDefined();
    expect(f.progress).toEqual({ stage: "snow", done: false });
    expect(f.ctx.complete).not.toHaveBeenCalled();
    expect(f.ctx.cinematic).toHaveBeenCalledOnce();
    expect(f.model.getObjectByName("winter-skier-skis")?.visible).toBe(false);
    f.g.drawFor.mockClear();
    f.town.installWinterMountain.mockClear();
    await winterSki.run(f.ctx, "kai");
    expect(f.g.drawFor).not.toHaveBeenCalled();
    expect(f.town.installWinterMountain).not.toHaveBeenCalled();
    expect(f.save.creations["winter-mountain"]).toBe(art);
    expect(f.ctx.requestWeather).toHaveBeenCalledTimes(2);
    expect(f.progress.done).toBe(true);
  });

  it("offers only the deferred ski-area conversation after completion", async () => {
    const f = fixture();
    f.save.creations["winter-mountain"] = artFromDrawing(mountainDrawing());
    f.progress.done = true;
    f.progress.stage = "complete";
    winterSki.sync?.(f.ctx);
    await winterSki.run(f.ctx, "kai");
    expect(f.ctx.ask).toHaveBeenCalledOnce();
    expect(f.ctx.ask).toHaveBeenCalledWith(expect.objectContaining({
      options: ["letsYes"], question: expect.objectContaining({ en: "The ski area is coming soon!" })
    }));
    expect(f.g.drawFor).not.toHaveBeenCalled();
    expect(f.ctx.requestWeather).not.toHaveBeenCalled();
    expect(f.ctx.cinematic).not.toHaveBeenCalled();
    expect(f.ctx.complete).not.toHaveBeenCalled();
    expect(f.ctx.say).toHaveBeenCalledWith("guest:kai", "The ski area is coming soon!", "スキーじょうは もうすぐ できるよ！");
  });

  it("registers Kai only for December to February with a hat and a request marker", () => {
    const def = winterSki.residents[0];
    expect(def.seasons).toEqual(["winter"]);
    expect([12, 1, 2].map((month) => seasonOfMonth(month as 12 | 1 | 2))).toEqual(["winter", "winter", "winter"]);
    expect(def.look.extras).toContain("cap");
    expect(def.look.extraColor).toBeTruthy();
    const f = fixture();
    expect(f.model.getObjectByName("winter-skier-scarf")).toBeDefined();
    expect(f.model.getObjectByName("winter-skier-skis")?.visible).toBe(false);
    expect(winterSki.marker(f.ctx)).toBe(def.id);
  });
});
