import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { artFromDrawing } from "../../../draw/art.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { judgeBuild } from "../../../speech/build.ts";
import { goldfishPhrase, PHRASES, summerFoodPhrase } from "../../../speech/phrases.ts";
import { judgeSpeech } from "../../../speech/match.ts";
import type { Character } from "../../../world/characters.ts";
import { stepTweens } from "../../../world/tween.ts";
import { FOOD_LABELS } from "../../food.ts";
import { allowedTravelSeasons, sanitizeSeasonsSave, seasonsDefaults } from "../../save.ts";
import { seedSummerStage, sunDrawing } from "../../testArt.ts";
import type { StoryContext } from "../types.ts";
import { summerFinale } from "./finale.ts";
import { favoriteFoodLabel, FAVORITE_FOOD_OPTIONS, favoriteStall, picnicStall, summerStalls } from "./food.ts";
import { fireworks, offerFinale, summer } from "./index.ts";
import { SummerLife } from "./life.ts";
import { SummerMeals } from "./meals.ts";
import { fireworkArt, fireworkKey, KEEPERS, nextSummerStage, REN, SORA, SUMMER_STAGES, summerAvailable,
  summerPresentation, summerStage, TAKA, type SummerStage } from "./progress.ts";
import { swimTarget } from "./swimmers.ts";

vi.mock("../../../game/toys/shopMenu.ts", () => ({ shopMenu: vi.fn() }));

const art = artFromDrawing(sunDrawing());
const view = { pos: new Vector3(), look: new Vector3() };
const seat = { x: 24, z: -8, look: { x: 25, z: -16 } };
const goldfishKeeper = { ...seat, x: 49, z: -14 };
const launchKeeper = { ...seat, x: 45, z: -12 };
const stallKeeper = [0, 1, 2].map((i) => ({ ...seat, x: 50, z: -8 - 4 * i }));
const mockCharacter = () => ({ root: { visible: true }, position: new Vector3(), radius: 0.3, stop: vi.fn(),
  standUp: vi.fn(), place: vi.fn(), sitAt: vi.fn(), setShirt: vi.fn(), faceTo: vi.fn(), emote: vi.fn(), lookTarget: null });

function fixture(stage: SummerStage, seeded = false) {
  const save = seasonsDefaults(8);
  save.stories.spring = { stage: "complete", done: true };
  const data = seeded ? seedSummerStage(save, stage) : undefined;
  save.stories.summer = { stage, done: stage === "complete", data };
  const world = {
    lakeBuilt: !!save.geography.lake,
    spots: () => ({ lakeShore: [seat], lakeSit: [seat], lakeWalk: [seat], swim: [seat, { ...seat, x: 26 }], entry: [seat, seat],
      stallKeeper, stallFront: [seat, seat, seat], festival: [seat], viewing: [seat], beach: seat, gate: seat,
      playerViewing: seat, festivalEntry: seat, goldfishKeeper, launchKeeper, benches: [seat] }),
    views: { lake: view, stalls: view, festival: view },
    fireworkViews: () => ({ crowd: () => view, pull: (t: number) => ({ pos: new Vector3(t, 0, 0), look: view.look }) }),
    fireworkSky: new Vector3(26, 15, -16), launchFirework: vi.fn(async () => {}),
    setStalls: vi.fn(), setSwimmer: vi.fn(), setRingDisplay: vi.fn(), setYukata: vi.fn(), carryFood: vi.fn(),
    setEvening: vi.fn(), setLanterns: vi.fn(), lakeDepth: () => 0.6, setGoldfish: vi.fn(),
    biteFood: vi.fn(), handFood: vi.fn(async () => {})
  };
  const residents = new Map<string, ReturnType<typeof mockCharacter>>();
  const resident = (id: string) => {
    if (!residents.has(id)) residents.set(id, mockCharacter());
    return residents.get(id)!;
  };
  const camera = { set: vi.fn(), clean: vi.fn() };
  const say = vi.fn<StoryContext["say"]>(async () => {}), drawFree = vi.fn(async () => ({ drawing: sunDrawing() }));
  const drawFor = vi.fn(async () => ({ drawing: sunDrawing() }));
  const ask = vi.fn(async () => "iLikePizza");
  const ctx = {
    save, season: "summer", get progress() { return save.stories.summer; }, resident, say, ask,
    town: { summer: world, lots: { slots: [] }, nav: { collides: () => false, clearLine: () => true,
      route: (_x: number, _z: number, x: number, z: number) => [[x, z]] } },
    g: { player: mockCharacter(), storage: null, drawFree, drawFor, markDrawingSaved: vi.fn(),
      canInteractInSeasons: true, hud: { say: vi.fn() } },
    persist: vi.fn(), setStage(next: string, data = save.stories.summer.data) { save.stories.summer = { stage: next, done: false, data }; },
    complete() { save.stories.summer = { ...save.stories.summer, stage: "complete", done: true }; },
    scene: async (run: (camera: unknown) => Promise<void>) => run(camera)
  } as unknown as StoryContext;
  return { ctx, world, camera, save, say, ask, drawFree, drawFor, resident };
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
    const swimmers = stage === "complete" ? (life.canOfferLake ? 1 : 2)
      : flags.lakeside && stage !== "fireworks" ? (stalls ? 1 : 2) : 0;
    expect(world.setSwimmer).toHaveBeenCalledTimes(swimmers);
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

  it("has a usable order phrase for every stall food and the shaved ice fallback", () => {
    for (const label of [...FOOD_LABELS, "kakigori"]) {
      const id = summerFoodPhrase(label);
      expect(id, label).toBeDefined();
      const phrase = PHRASES[id!];
      expect(phrase.ja).toContain("ください");
      expect(judgeSpeech([phrase.en], [phrase])).toMatchObject({ kind: "match", id });
      expect(judgeBuild(phrase, phrase.en)).toBe(true);
      const distractor = PHRASES[phrase.distractors![0]];
      expect(judgeSpeech([distractor.en], [phrase]).kind).toBe("none");
    }
    expect(summerFoodPhrase("?")).toBeUndefined();
  });

  it("accepts only the true goldfish count by speech and through the builder", () => {
    const counts = Array.from({ length: 8 }, (_, i) => PHRASES[goldfishPhrase(i + 1)]);
    for (const target of counts) {
      for (const spoken of counts) {
        const correct = target.id === spoken.id;
        expect(judgeSpeech([spoken.en], [target]).kind === "match").toBe(correct);
        expect(judgeBuild(target, spoken.en)).toBe(correct);
      }
    }
    expect(judgeSpeech(["two or three goldfish"], [counts[1]]).kind).toBe("none");
  });

  it("finishes the held food before taking the next order", async () => {
    const { ctx, world, say, ask } = fixture("matsuri", true);
    const meals = new SummerMeals(ctx, () => [], async () => {});
    meals.hold({ art, label: "strawberry" });
    await meals.order(KEEPERS[0], { art, label: "pizza" });
    expect(world.biteFood.mock.calls).toEqual([1, 2, 3].map((bite) => [ctx.g.player, bite]));
    expect(world.biteFood.mock.invocationCallOrder[2]).toBeLessThan(say.mock.invocationCallOrder[0]);
    expect(ask).toHaveBeenNthCalledWith(1, expect.objectContaining({ options: ["summerFood:pizza"], briefRetry: true }));
    expect(ask).toHaveBeenNthCalledWith(2, expect.objectContaining({ options: ["thankYou"] }));
    expect(world.handFood).toHaveBeenCalledTimes(1);
    expect(ctx.progress.data?.foodOrdered).toBe(true);
    expect(meals.state()).toEqual({ heldFood: "pizza", bites: 0, eating: false });
  });

  it("keeps all five keepers on their stations through both free-play lighting transitions", async () => {
    const { ctx, world, resident, save } = fixture("complete", true);
    save.geography.lake!.cols = 45;
    save.creations["summer-goldfish"] = art;
    const life = new SummerLife(ctx);
    vi.spyOn(life, "walk").mockResolvedValue(true);
    life.sync();
    expect(world.setGoldfish).toHaveBeenCalledWith(art);
    const ids = [...KEEPERS, SORA, TAKA], targets = [...stallKeeper, goldfishKeeper, launchKeeper];
    const expectStations = () => ids.forEach((id, i) => {
      const { x, z } = targets[i];
      expect(resident(id).place).toHaveBeenLastCalledWith(x, z, expect.any(Number));
      expect(resident(id)).toHaveProperty("holdPosition", true);
    });
    expectStations();
    expect(life.state()).toMatchObject({ night: false });
    for (const night of [true, false]) {
      const turn = life.toggleDayNight();
      stepTweens(1.5);
      expect(world.setEvening).toHaveBeenLastCalledWith(0.5);
      stepTweens(1.5);
      await turn;
      expect(world.setEvening).toHaveBeenLastCalledWith(Number(night));
      expect(life.state()).toMatchObject({ night, changingLight: false });
      expectStations();
    }
    life.dispose();
  });

  it("offers the show again after Not yet and advances only on Yes", async () => {
    const { ctx, save, say } = fixture("matsuri", true);
    vi.mocked(shopMenu).mockReset().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    expect(await offerFinale(ctx)).toBe(false);
    expect(summerStage(save.stories.summer)).toBe("matsuri");
    expect(say).toHaveBeenCalledWith(`guest:${REN}`, "Try the fireworks with Taka!", expect.any(String));
    expect(shopMenu).not.toHaveBeenCalled();
    save.stories.summer.data!.manualLaunches = 1;
    say.mockClear();
    expect(await offerFinale(ctx)).toBe(false);
    expect(summerStage(save.stories.summer)).toBe("matsuri");
    expect(say.mock.calls.map((call) => call[1])).toEqual(["Are you ready for the big fireworks?"]);
    say.mockClear();
    expect(await offerFinale(ctx)).toBe(true);
    expect(summerStage(save.stories.summer)).toBe("finale");
    expect(say.mock.calls.map((call) => call[1])).toEqual(["Are you ready for the big fireworks?", "Let's watch the fireworks!"]);
  });

  it("guides the first launch, then marks untried festival stations", () => {
    const { ctx, save, resident } = fixture("matsuri", true);
    summer.sync!(ctx);
    expect(summer.marker(ctx)).toBe(TAKA);
    expect(summer.request!(ctx)).toEqual({ en: "Launch your fireworks with Taka!", ja: "タカさんと はなびを あげよう！" });
    expect(summer.hint!(ctx)).toEqual({ en: "Meet Taka by the lake!", ja: "みずうみの そばで タカさんに あおう！" });
    expect(summer.extraMarkers!(ctx)).toEqual([]);
    save.stories.summer.data!.manualLaunches = 1;
    expect(summer.marker(ctx)).toBe(REN);
    expect(summer.request!(ctx)).toEqual({ en: "Try the food and the goldfish! Talk to Ren when you're ready.",
      ja: "たべものと きんぎょすくいを してみよう！ じゅんびが できたら レンと はなそう。" });
    expect(summer.extraMarkers!(ctx)).toEqual(expect.arrayContaining([SORA, KEEPERS[0]]));
    resident(SORA).root.visible = false;
    expect(summer.extraMarkers!(ctx)).toEqual([KEEPERS[0]]);
    resident(SORA).root.visible = true;
    save.stories.summer.data!.goldfishPlayed = true;
    expect(summer.extraMarkers!(ctx)).toEqual([KEEPERS[0]]);
    save.stories.summer.data!.foodOrdered = true;
    expect(summer.extraMarkers!(ctx)).toEqual([]);
    expect(summer.request!(ctx)?.en).toBe("Enjoy the festival! Talk to Ren when you're ready.");
    summer.dispose!(ctx);
  });

  it("keeps a swim target and the glide clear of other swimmers and of shallow water", () => {
    const from = { x: 0, z: 0 }, near = { x: 0, z: 2 }, across = { x: 3.5, z: 2 }, clear = { x: 0, z: -2 };
    const occupied = [{ x: 0, z: 2.9 }, { x: 1.8, z: 0 }];
    expect(swimTarget([near, clear], occupied)).toBe(clear);
    expect(swimTarget([near, across, clear], occupied, 0, { from, depth: () => 0.6 })).toBe(clear);
    expect(swimTarget([clear], occupied, 0, { from, depth: () => 0.49 })).toBeUndefined();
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
    const offer = vi.fn(async () => false);
    await summerFinale(ctx, async () => [person], play, cover, offer);
    expect(world.launchFirework.mock.calls.length).toBeGreaterThanOrEqual(6);
    expect(world.launchFirework).toHaveBeenCalledWith(save.creations[fireworkKey(1)], expect.objectContaining({ scale: expect.any(Number) }));
    expect(camera.clean).toHaveBeenCalledWith(true);
    expect(camera.set).toHaveBeenLastCalledWith(expect.objectContaining({ pos: new Vector3(1, 0, 0) }), true);
    expect(cover.fade.mock.calls).toEqual([[true], [false], [true], [false]]);
    expect(person.lookTarget).toBeNull();
    expect(say).not.toHaveBeenCalledWith("guest:house-lot-2", "Autumn stories are coming soon!", expect.any(String));
    expect(offer).toHaveBeenCalledWith(ctx);
    expect(save.stories.summer).toMatchObject({ stage: "complete", done: true });
  });
});
