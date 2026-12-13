import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { artFromDrawing } from "../../../draw/art.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { PHRASES } from "../../../speech/phrases.ts";
import { judgeSpeech } from "../../../speech/match.ts";
import type { Character } from "../../../world/characters.ts";
import { allowedTravelSeasons, sanitizeSeasonsSave, seasonsDefaults } from "../../save.ts";
import { seedSummerStage, sunDrawing } from "../../testArt.ts";
import type { StoryContext } from "../types.ts";
import { summerFinale } from "./finale.ts";
import { favoriteFoodLabel, FAVORITE_FOOD_OPTIONS, favoriteStall, picnicStall, summerStalls } from "./food.ts";
import { fireworks } from "./index.ts";
import { SummerLife } from "./life.ts";
import { fireworkArt, fireworkKey, nextSummerStage, SUMMER_STAGES, summerAvailable, summerPresentation, summerStage, type SummerStage } from "./progress.ts";

vi.mock("../../../game/toys/shopMenu.ts", () => ({ shopMenu: vi.fn() }));

const art = artFromDrawing(sunDrawing());
const view = { pos: new Vector3(), look: new Vector3() };
const seat = { x: 24, z: -8, look: { x: 25, z: -16 } };
const mockCharacter = () => ({ root: { visible: true }, position: new Vector3(), radius: 0.3, stop: vi.fn(),
  standUp: vi.fn(), place: vi.fn(), sitAt: vi.fn(), setShirt: vi.fn(), faceTo: vi.fn(), emote: vi.fn(), lookTarget: null });

function fixture(stage: SummerStage, seeded = false) {
  const save = seasonsDefaults(8);
  save.stories.spring = { stage: "complete", done: true };
  const data = seeded ? seedSummerStage(save, stage) : undefined;
  save.stories.summer = { stage, done: stage === "complete", data };
  const world = {
    lakeBuilt: !!save.geography.lake,
    spots: () => ({ lakeShore: [seat], lakeSit: [seat], lakeWalk: [seat], swim: [seat, seat], entry: [seat, seat],
      stallKeeper: [seat, seat, seat], stallFront: [seat, seat, seat], festival: [seat], viewing: [seat],
      playerViewing: seat, festivalEntry: seat }),
    views: { lake: view, stalls: view, festival: view },
    fireworkViews: () => ({ crowd: () => view, pull: (t: number) => ({ pos: new Vector3(t, 0, 0), look: view.look }) }),
    fireworkSky: new Vector3(26, 15, -16), launchFirework: vi.fn(async () => {}),
    setStalls: vi.fn(), setSwimmer: vi.fn(), setRingDisplay: vi.fn(), setYukata: vi.fn(), carryFood: vi.fn(),
    setEvening: vi.fn(), setLanterns: vi.fn()
  };
  const residents = new Map<string, ReturnType<typeof mockCharacter>>();
  const resident = (id: string) => {
    if (!residents.has(id)) residents.set(id, mockCharacter());
    return residents.get(id)!;
  };
  const camera = { set: vi.fn(), clean: vi.fn() };
  const say = vi.fn(async () => {}), drawFree = vi.fn(async () => ({ drawing: sunDrawing() }));
  const drawFor = vi.fn(async () => ({ drawing: sunDrawing() }));
  const ask = vi.fn(async () => "iLikePizza");
  const ctx = {
    save, season: "summer", get progress() { return save.stories.summer; }, resident, say, ask,
    town: { summer: world, lots: { slots: [] }, nav: { collides: () => false, clearLine: () => true,
      route: (_x: number, _z: number, x: number, z: number) => [[x, z]] } },
    g: { player: mockCharacter(), storage: null, drawFree, drawFor, markDrawingSaved: vi.fn() },
    persist: vi.fn(), setStage(next: string, data = save.stories.summer.data) { save.stories.summer = { stage: next, done: false, data }; },
    complete() { save.stories.summer = { ...save.stories.summer, stage: "complete", done: true }; },
    scene: async (run: (camera: unknown) => Promise<void>) => run(camera)
  } as unknown as StoryContext;
  return { ctx, world, camera, save, say, ask, drawFree, drawFor };
}

describe("summer checkpoints", () => {
  it("follows the accepted story order and defaults legacy saves to arrival", () => {
    expect(SUMMER_STAGES.map(nextSummerStage)).toEqual([...SUMMER_STAGES.slice(1), "complete"]);
    const old = sanitizeSeasonsSave({ v: 1, month: 8, stories: { spring: { stage: "complete", done: true } } });
    expect(summerStage(old.stories.summer)).toBe("arrival");
    expect(summerAvailable("summer", old)).toBe(true);
    expect(summerAvailable("spring", old)).toBe(false);
    expect(summerAvailable("summer", seasonsDefaults(8))).toBe(false);
    expect(allowedTravelSeasons(old)).toEqual(["spring", "summer"]);
    old.stories.summer = { stage: "complete", done: false };
    expect(allowedTravelSeasons(sanitizeSeasonsSave(old))).toEqual(["spring", "summer", "autumn"]);
    old.stories.summer = { stage: "unknown", done: true };
    expect(sanitizeSeasonsSave(old).stories.summer).toEqual({ stage: "arrival", done: false });
  });

  it.each(SUMMER_STAGES)("restores the %s scenery and outfits from the save", (stage) => {
    const { ctx, world, save } = fixture(stage, true);
    const flags = summerPresentation(stage);
    const life = new SummerLife(ctx);
    life.sync();
    const stalls = flags.stalls && stage !== "festival";
    expect(world.setStalls).toHaveBeenLastCalledWith(stalls ? summerStalls(save) : null, flags.open);
    expect(world.setLanterns).toHaveBeenLastCalledWith(stalls);
    expect(world.setEvening).toHaveBeenLastCalledWith(Number(flags.evening));
    expect(world.setRingDisplay).toHaveBeenLastCalledWith(save.creations["summer-ring"] ?? null);
    expect(world.setSwimmer).toHaveBeenCalledTimes(flags.lakeside ? (stage === "fireworks" ? 1 : 2) : 0);
    if (flags.evening) {
      expect(world.setYukata).toHaveBeenCalledTimes(7);
      expect(world.setYukata).toHaveBeenLastCalledWith(ctx.g.player, expect.objectContaining({ art: save.creations["summer-yukata"] }));
    }
    life.dispose();
  });

  it("maps spoken food choices and never redraws a saved first stall", async () => {
    for (const option of FAVORITE_FOOD_OPTIONS) {
      expect(favoriteFoodLabel(option)).toBeTruthy();
      expect(judgeSpeech([PHRASES[option].en], FAVORITE_FOOD_OPTIONS.map((id) => PHRASES[id]))).toMatchObject({ kind: "match", id: option });
    }
    const { ctx, save, ask, drawFor } = fixture("food");
    expect(await favoriteStall(ctx)).toBe(true);
    expect(summerStalls(save)[0]).toEqual({ art, label: "pizza" });
    const reloaded = sanitizeSeasonsSave(save);
    save.creations = reloaded.creations;
    save.stories = reloaded.stories;
    expect(await favoriteStall(ctx)).toBe(true);
    expect(ask).toHaveBeenCalledTimes(1);
    expect(drawFor).toHaveBeenCalledTimes(1);
  });

  it("uses picnic food, then strawberries, then kakigori for the last stall", () => {
    const { save } = fixture("stalls");
    expect(picnicStall(save)).toEqual({ art: null, label: "kakigori" });
    save.creations["spring-strawberry"] = art;
    expect(picnicStall(save)).toEqual({ art, label: "strawberry" });
    save.creations["spring-food"] = art;
    save.stories.spring.data = { foodLabel: "donut" };
    expect(picnicStall(save)).toEqual({ art, label: "donut" });
  });

  it.each([1, 2, 3])("saves %i fireworks without repeating drawings after reload", async (count) => {
    const { ctx, save, drawFree } = fixture("fireworks");
    const more = vi.mocked(shopMenu).mockReset();
    for (let i = 1; i < count; i++) more.mockResolvedValueOnce(true);
    more.mockResolvedValue(false);
    expect(await fireworks(ctx)).toBe(true);
    expect(fireworkArt(save)).toHaveLength(count);
    Object.assign(save, sanitizeSeasonsSave(save));
    expect(await fireworks(ctx)).toBe(true);
    expect(drawFree).toHaveBeenCalledTimes(count);
    expect(more).toHaveBeenCalledTimes(Math.min(count, 2));
  });

  it("plays every design, finishes the camera pull and unlocks autumn", async () => {
    const { ctx, save, world, camera, say } = fixture("finale");
    save.creations[fireworkKey(0)] = art;
    save.creations[fireworkKey(1)] = { ...art, lw: art.lw + 1 };
    const person = mockCharacter() as unknown as Character;
    const play = (_seconds: number, frame: (t: number, dt: number) => void) => Object.assign((async () => {
      for (let i = 0; i <= 100; i++) {
        frame(i / 100, 0.435);
        await Promise.resolve();
      }
    })(), { cancel() {} });
    const cover = { fade: vi.fn(() => Object.assign(Promise.resolve(), { cancel() {} })), remove: vi.fn() };
    await summerFinale(ctx, async () => [person], play, cover);
    expect(world.launchFirework.mock.calls.length).toBeGreaterThanOrEqual(6);
    expect(world.launchFirework).toHaveBeenCalledWith(save.creations[fireworkKey(1)], expect.objectContaining({ scale: expect.any(Number) }));
    expect(camera.clean).toHaveBeenCalledWith(true);
    expect(camera.set).toHaveBeenLastCalledWith(expect.objectContaining({ pos: new Vector3(1, 0, 0) }), true);
    expect(cover.fade.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(person.lookTarget).toBeNull();
    expect(say).toHaveBeenCalledWith("guest:house-lot-2", "Autumn stories are coming soon!", expect.any(String));
    expect(save.stories.summer).toMatchObject({ stage: "complete", done: true });
  });
});
