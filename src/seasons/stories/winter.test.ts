import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { artFromDrawing } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import { seasonsDefaults } from "../save.ts";
import { mountainDrawing } from "../testArt.ts";
import type { SeasonsTown } from "../town.ts";
import type { StoryContext } from "./types.ts";
import { winterSki } from "./winter.ts";
import { winter } from "./winter/index.ts";
import { EMI, KAI, WINTER_ART, winterStart } from "./winter/progress.ts";
import { winterRun } from "./winter/runs.ts";

vi.mock("../../audio/audio.ts", () => ({ audio: { magic: vi.fn() } }));
vi.mock("./winter/runs.ts", () => ({ winterRun: vi.fn() }));

function fixture() {
  const save = seasonsDefaults(1);
  save.stories.autumn = { stage: "complete", done: true };
  const progress = save.stories.winter = { stage: "mountain", done: false, data: {} };
  const g = {
    player: { position: new Vector3(-43, 0, -15) },
    drawFor: vi.fn(async () => ({ drawing: mountainDrawing() }) as { drawing: ReturnType<typeof mountainDrawing> } | null),
    markDrawingSaved: vi.fn()
  };
  const town = {
    installWinterMountain: vi.fn(() => true), mountainView: vi.fn(),
    winter: { sync: vi.fn(), resort: {} }, rebuildNav: vi.fn(),
    nav: { nearestFree: (x: number, z: number) => [x, z] }
  };
  const resident = { root: { visible: true }, stop: vi.fn(), standUp: vi.fn(), place: vi.fn() };
  const ctx: StoryContext = {
    g: g as unknown as Game, town: town as unknown as SeasonsTown, save, season: "winter", weather: "cloud",
    progress, busy: false, resident: vi.fn(() => resident as unknown as ReturnType<StoryContext["resident"]>), say: vi.fn(async () => {}),
    ask: vi.fn<StoryContext["ask"]>(async spec => spec.options[0]), persist: vi.fn(),
    setStage: vi.fn(stage => { progress.stage = stage; }), complete: vi.fn(),
    requestWeather: vi.fn(async () => false), cinematic: vi.fn(async () => {}), scene: vi.fn(), setWeather: vi.fn()
  };
  winter.sync?.(ctx);
  return { ctx, g, town, save, progress };
}

describe("Kai's winter mountain and snow wishes", () => {
  it("keeps the legacy id but gives Kai only to the new story", () => {
    const { ctx } = fixture();
    expect(winterSki.id).toBe("winter-ski");
    expect(winterSki.available(ctx)).toBe(false);
    expect(winterSki.residents).toEqual([]);
    const kai = winter.residents.find(def => def.id === KAI)!;
    expect(kai.seasons).toEqual(["winter"]);
    expect(kai.look.extras).toContain("cap");
    expect(winter.marker(ctx)).toBe(KAI);
  });

  it("reuses an old mountain or skips to the resort after a completed winter-ski", () => {
    const { save } = fixture();
    save.stories.winter.stage = "start";
    expect(winterStart(save)).toBe("arrival");
    save.creations[WINTER_ART.mountain] = artFromDrawing(mountainDrawing());
    expect(winterStart(save)).toBe("snow");
    save.stories["winter-ski"] = { stage: "complete", done: true };
    expect(winterStart(save)).toBe("resort");
    save.stories.winter.stage = "sled";
    expect(winterStart(save)).toBe("sled");
  });

  it("asks for a specific redraw and leaves the mountain pending after cancellation", async () => {
    const f = fixture();
    f.town.installWinterMountain.mockReturnValue(false);
    f.g.drawFor.mockResolvedValueOnce({ drawing: mountainDrawing() }).mockResolvedValueOnce(null);
    await winter.run(f.ctx, KAI);
    expect(f.g.drawFor).toHaveBeenCalledTimes(2);
    expect(f.g.drawFor).toHaveBeenCalledWith("mountain", expect.objectContaining({ id: "seasons-winter-mountain" }),
      { strict: true, allowCancel: true });
    expect(f.ctx.ask).toHaveBeenLastCalledWith(expect.objectContaining({
      question: expect.objectContaining({ en: expect.stringContaining("Draw a wide mountain with a clear peak and a base!") })
    }));
    expect(f.save.creations[WINTER_ART.mountain]).toBeUndefined();
    expect(f.progress.stage).toBe("mountain");
    expect(f.g.markDrawingSaved).not.toHaveBeenCalled();
    expect(f.ctx.cinematic).not.toHaveBeenCalled();
  });

  it("persists the rising mountain and resumes the cancelled snowfall without redrawing", async () => {
    const f = fixture();
    await winter.run(f.ctx, KAI);
    const art = artFromDrawing(mountainDrawing());
    expect(f.town.installWinterMountain).toHaveBeenCalledWith(art, true);
    expect(f.save.creations[WINTER_ART.mountain]).toEqual(art);
    expect(f.g.markDrawingSaved).toHaveBeenCalledOnce();
    expect(f.ctx.cinematic).toHaveBeenCalledOnce();
    await winter.run(f.ctx, KAI);
    expect(f.ctx.requestWeather).toHaveBeenCalledWith("snowflake", expect.objectContaining({ who: "guest:kai" }));
    expect(f.progress.stage).toBe("snow");
    expect(f.g.drawFor).toHaveBeenCalledOnce();
    expect(f.ctx.complete).not.toHaveBeenCalled();
  });

  it("keeps a cancelled ski run pending and counts a finish with falls and a third-place sled race", async () => {
    const f = fixture();
    f.progress.stage = "ski";
    f.save.creations[WINTER_ART.skis] = artFromDrawing(mountainDrawing());
    f.save.creations[WINTER_ART.sled] = f.save.creations[WINTER_ART.skis];
    const result = { time: 55, gates: 2, gatesTotal: 6, falls: 3 };
    vi.mocked(winterRun).mockResolvedValueOnce({ ...result, finished: false })
      .mockResolvedValueOnce({ ...result, finished: true })
      .mockResolvedValueOnce({ ...result, finished: true, place: 3 });
    await winter.run(f.ctx, KAI);
    expect(f.progress.stage).toBe("ski");
    expect(f.progress.data).toMatchObject({ skisAsked: true, canSki: true });
    await winter.run(f.ctx, KAI);
    expect(f.progress.stage).toBe("sled");
    expect(f.progress.data).toMatchObject({ runs: 1, skied: true });
    await winter.run(f.ctx, EMI);
    expect(f.progress.stage).toBe("lodge");
    expect(f.progress.data).toMatchObject({ sledRaces: 1 });
    expect(vi.mocked(f.ctx.ask).mock.calls.map(([spec]) => spec.options[0])).toEqual(["yesICan", "letsGoSkiing", "letsGoSkiing", "letsGoSledding"]);
  });

  it("requires a finished meal before a lodge exit opens the festival", () => {
    const f = fixture();
    f.progress.stage = "lodge";
    winter.leaveLodge?.(f.ctx);
    expect(f.progress.stage).toBe("lodge");
    f.progress.data = { lodgeVisited: true };
    winter.leaveLodge?.(f.ctx);
    expect(f.progress.stage).toBe("festival");
  });
});
