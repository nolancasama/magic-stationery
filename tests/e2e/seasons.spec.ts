import { expect, test, type Page } from "@playwright/test";
import type { BufferAttribute, Mesh, Points } from "three";
import { artFromDrawing } from "../../src/draw/art.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { busDebug } from "../../src/game/town/bus.ts";
import { HOUSE_LOTS } from "../../src/seasons/layout.ts";
import { seasonsDefaults, type SeasonsSave } from "../../src/seasons/save.ts";
import { ARRIVAL } from "../../src/seasons/layout.ts";
import { bareTreeDrawing, houseLayers, juiceDrawing, mountainDrawing, riceBallDrawing, sandwichDrawing, strawberryDrawing, snowflakeDrawing, sunDrawing, treeDrawing, windDrawing } from "../../src/seasons/testArt.ts";
import { BUS_STOP } from "../../src/world/areas/townLayout.ts";
import { answerSentence, sentenceChoice, sentenceOption } from "./englishHelpers.ts";
import { followsPlayer } from "../support/seasonsCamera.ts";

type SeasonsState = ReturnType<NonNullable<Game["seasons"]>["state"]>;
type TestWindow = Omit<Window, "__ms"> & {
  __ms: Omit<Window["__ms"], "state"> & {
    game: Game;
    state(): ReturnType<Window["__ms"]["state"]> & { seasons: SeasonsState | null };
    postgame: { bus: typeof busDebug };
  };
};
const READY_TIMEOUT = 60_000;
const ready = (message: string) => ({ timeout: READY_TIMEOUT, message: `HARNESS_PRECONDITION_FAILED - ${message}` });
const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state());
const bus = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.postgame.bus.state());
const hud = (page: Page) => page.locator("[data-test=seasons-hud]");
/** Evidence only: MS_SHOTS=<dir> saves rendered views for the visual review (functional assertions are unchanged). */
async function shot(page: Page, name: string) {
  const dir = process.env.MS_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/seasons-${name}.png` });
}
const BUS_ART = artFromDrawing({ strokes: [{ color: "#1565c0", width: 9,
  points: [[52, 55], [460, 55], [460, 282], [52, 282], [52, 55]] }] });
const STALE_SAVE = { v: 1, visited: true, firstJourneyDone: true, month: 8, weather: "sun", calendarUnlocked: true, missions: ["cal"] };

function seasonsRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/(?:\/assets\/seasons-[^/]+\.js|\/src\/seasons\/seasons\.ts)$/.test(path)) requests.push(path);
  });
  return requests;
}

async function seed(page: Page, debug: boolean, expansion?: SeasonsSave, direct = true) {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false, japanese: true });
  save.postgame.bus = { art: BUS_ART, chassis: null, restored: true, passenger: "bench" };
  await page.addInitScript(({ save, expansion }) => {
    if (sessionStorage.getItem("seasons-test-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(save));
    localStorage.setItem("ms.debug.seasons", "1");
    localStorage.setItem("ms.debug.seasons.month", "12");
    if (expansion) localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
    sessionStorage.setItem("seasons-test-seeded", "1");
  }, { save, expansion: debug ? expansion : STALE_SAVE });
  await page.goto(`/?e2e=1&speed=3${debug ? "&debug=1" : ""}${!debug || (expansion && direct) ? "&scene=seasons" : ""}`);
}

async function continueTown(page: Page) {
  await page.locator("[data-test=continue]").click();
  await expect.poll(async () => (await state(page))?.waiting, ready("original town accepts input")).toBe("place");
}
async function atOriginalStop(page: Page) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x: BUS_STOP.x, z: 9.55 });
}
async function settledCamera(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.15 && engine.camLook.distanceTo(engine.goalLook) < 0.15;
  }), ready("camera settles")).toBe(true);
}
const dialogue = (page: Page) => page.locator(".dialogue:not(.hidden)");
async function nextLine(page: Page, line: string) {
  await expect(dialogue(page).locator(".en"), ready(`the dialogue reaches “${line}”`).message).toContainText(line, { timeout: READY_TIMEOUT });
  const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
  await expect(next, ready("the dialogue can advance").message).toBeVisible({ timeout: READY_TIMEOUT });
  await next.click();
}
async function answer(page: Page, text: string) {
  await expect(page.locator(".ask:not(.hidden)"), ready("the speaking prompt is open").message).toBeVisible({ timeout: READY_TIMEOUT });
  expect(await page.evaluate((text) => (window as unknown as TestWindow).__ms.say(text), text)).toBe(true);
}
async function idle(page: Page, camera: "follow" | "townView" = "follow") {
  await expect.poll(async () => {
    const s = (await state(page)).seasons;
    return s?.stage === "town" && s.camera === camera && s.activity === null;
  }, ready("Seasons exploration resumes")).toBe(true);
}
const persistedSeasons = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "null") as SeasonsSave);

async function openCalTravel(page: Page) {
  await expect.poll(async () => !!(await state(page)).seasons?.cal, ready("Cal is in view")).toBe(true);
  await settledCamera(page);
  const cal = (await state(page)).seasons!.cal!;
  await page.mouse.click(cal.x, cal.y);
  await nextLine(page, "What month do you want to go to?");
}

test("a non-debug load ignores the stale flag, scene URL and save, and the regular bus visit still runs", async ({ page }) => {
  const requests = seasonsRequests(page);
  await seed(page, false);
  await continueTown(page);
  const initial = await bus(page);
  expect(initial).toMatchObject({ phase: "gone", visible: false, door: 0, art: BUS_ART });
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.cast.sato.seated)).toBe(true);

  await atOriginalStop(page);
  await page.evaluate(() => (window as unknown as TestWindow).__ms.postgame.bus.soon());
  await expect.poll(async () => (await bus(page)).phase, ready("the bus starts its ordinary return visit")).toBe("arriving");
  expect(await bus(page)).toMatchObject({ visible: true, purpose: "pick", art: BUS_ART });
  let exchange: Awaited<ReturnType<typeof bus>> | undefined;
  await expect.poll(async () => {
    exchange = await bus(page);
    return exchange.phase;
  }, ready("the regular bus reaches the passenger exchange")).toBe("exchange");
  expect(exchange).toMatchObject({ door: 1, visible: true });
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.save.postgame.bus.passenger),
    ready("Mr. Sato completes his usual boarding")).toBe("away");
  await expect.poll(async () => (await bus(page)).phase, ready("the ordinary bus visit ends")).toBe("gone");
  expect(await bus(page)).toMatchObject({ visible: false, door: 0, art: BUS_ART });

  expect((await state(page)).seasons).toBeNull();
  await expect(hud(page)).toHaveCount(0);
  await expect(page.locator("[data-test=seasons-town-view]")).toHaveCount(0);
  expect(await persistedSeasons(page)).toEqual(STALE_SAVE);
  expect(requests).toEqual([]);
});


test("snow tracks follow steps and the bus, fill in, and clear in spring", async ({ page }) => {
  test.setTimeout(180_000);
  const expansion = seasonsDefaults(12);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.weather = "snowflake";
  expansion.weatherDrawings.snowflake = artFromDrawing(snowflakeDrawing());
  // Enter by the real bus so the return journey can exercise its fitted wheels.
  await seed(page, true, expansion, false);
  await continueTown(page);
  await atOriginalStop(page);
  await expect.poll(async () => !!(await state(page)).seasons?.star, ready("the Seasons bus star appears")).toBe(true);
  const star = (await state(page)).seasons!.star!;
  await page.mouse.click(star.x, star.y);
  await idle(page);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0,
    ready("winter snow covers the ground")).toBeGreaterThan(0.6);
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(0, 5.5, Math.PI / 2);
  });
  await settledCamera(page);
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.player.walkTo(4, 5.5); });
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.player.position.x),
    ready("the player walks along the snowy road")).toBeGreaterThan(3.5);
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.player.moving),
    ready("the player finishes walking")).toBe(false);
  const prints = () => state(page).then((s) => s.seasons!.tracks!.recent.filter((p) =>
    p.kind === "foot" && p.x >= 0 && p.x <= 4.2 && Math.abs(p.z - 5.5) < 0.6));
  await expect.poll(async () => (await prints()).length, ready("footprints appear behind the player")).toBeGreaterThanOrEqual(3);
  const walked = await prints();
  for (let i = 1; i < walked.length; i++) {
    expect(walked[i].side).not.toBe(walked[i - 1].side);
    expect(walked[i].x).toBeGreaterThan(walked[i - 1].x);
    expect(Math.abs(walked[i].heading - Math.PI / 2)).toBeLessThan(0.4);
  }
  await shot(page, "footprints");
  const first = walked[0];
  await page.waitForTimeout(3000); // timed-mechanic: three seconds standing while snowfall fills older prints
  const standing = await prints();
  expect(standing.length).toBe(walked.length);
  const filled = standing.find((p) => p.x === first.x && p.z === first.z);
  expect(filled?.opacity).toBeLessThan(first.opacity);
  await shot(page, "footprints-filling");

  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.returnToOriginal(); });
  await expect.poll(async () => (await state(page)).seasons?.stage, ready("the return bus starts arriving")).toBe("boarding");
  await expect.poll(async () => (await state(page)).seasons?.tracks?.byKind.tyre ?? 0,
    ready("the moving bus leaves tyre tracks")).toBeGreaterThanOrEqual(4);
  const tyres = (await state(page)).seasons!.tracks!.recent.filter((p) => p.kind === "tyre");
  expect(new Set(tyres.map((p) => p.z.toFixed(2))).size).toBeGreaterThanOrEqual(2);
  await shot(page, "bus-tracks");
  await expect.poll(async () => (await state(page)).seasons?.stage, ready("the bus returns to the original town")).toBe("original");

  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.debugGo(); });
  await idle(page);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0,
    ready("snow covers the ground again on re-entry")).toBeGreaterThan(0.6);
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(0, 5.5, Math.PI / 2);
    void player.walkTo(3, 5.5);
  });
  await expect.poll(async () => (await state(page)).seasons?.tracks?.byKind.foot ?? 0,
    ready("winter footprints exist before the month change")).toBeGreaterThan(0);
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(4));
  await expect.poll(async () => (await state(page)).seasons?.tracks?.count,
    ready("spring clears the winter tracks")).toBe(0);
  expect((await state(page)).seasons?.season).toBe("spring");
});

test("bus entry, open calendar, resident wind request, speech chooser and reload keep the saves separate", async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page, true);
  await continueTown(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  await page.locator("[data-test=debug] .dbg-head").click();
  await atOriginalStop(page);
  await expect.poll(async () => !!(await state(page)).seasons?.star, ready("experimental bus star appears")).toBe(true);
  await shot(page, "bus-returned");
  const busStar = (await state(page)).seasons!.star!;
  await page.mouse.click(busStar.x, busStar.y);
  await nextLine(page, "Where do you want to go?");
  await answer(page, "I want to go to Four Seasons Town.");
  await nextLine(page, "Hello! Welcome to Four Seasons Town!");
  await nextLine(page, "What month is it?");
  await answer(page, "It's December.");
  await nextLine(page, "What season is it?");
  await answer(page, "It's summer.");
  await nextLine(page, "Winter is December, January and February. Try again!");
  await nextLine(page, "What season is it?");
  await answer(page, "It's winter.");
  await nextLine(page, "That's right! Let's go to December!");
  await idle(page);
  await settledCamera(page);
  expect((await state(page)).seasons).toMatchObject({ month: 12, visited: true, firstJourneyDone: true, camera: "follow" });
  const camera = await page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    const removed: string[] = [];
    engine.scene.traverse((object) => {
      if (/seasons-(?:mountain|house|tree)-(?:outline|sign)|sunny|weather-station/i.test(object.name)) removed.push(object.name);
    });
    return { up: engine.goalPos.y, back: engine.goalPos.z - engine.goalLook.z, distance: engine.goalPos.distanceTo(engine.goalLook), removed };
  });
  expect(camera.removed).toEqual([]);
  expect(camera.up).toBeCloseTo(13.6);
  expect(camera.back).toBeCloseTo(13.6);
  expect(camera.distance).toBeCloseTo(Math.hypot(13.6, 12.8));
  await expect(page.locator("[data-test=seasons-weather-btn]")).toBeDisabled();

  // The calendar works immediately, with no mission or unlock state.
  const cal = (await state(page)).seasons!.cal!;
  await page.mouse.click(cal.x, cal.y);
  await nextLine(page, "What month do you want to go to?");
  await answer(page, "I want to go to April.");
  await nextLine(page, "What season is it?");
  await answer(page, "It's spring.");
  await nextLine(page, "That's right! Let's go to April!");
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("month change uses a cinematic")).toBe("cinematic");
  await idle(page);
  expect((await persistedSeasons(page)).calendarUnlocked).toBe(false);
  await expect(hud(page)).toContainText("April");

  // Move near the waiting resident, then tap the projected request star.
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(4, -5.1);
  });
  await settledCamera(page);
  await expect.poll(async () => !!(await state(page)).seasons?.stories.find((s) => s.id === "wind-wish")?.star,
    ready("Nori's request star is in view")).toBe(true);
  const nori = (await state(page)).seasons!.stories.find((s) => s.id === "wind-wish")!.star!;
  await page.mouse.click(nori.x, nori.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen), ready("wind drawing opens")).toBe(true);
  await page.evaluate((drawing) => (window as unknown as TestWindow).__ms.drawStrokes(drawing), windDrawing());
  await answer(page, "I want a windy day.");
  await nextLine(page, "Look at the leaves! Thank you!");
  await idle(page);
  expect((await persistedSeasons(page)).weatherDrawings.wind).toBeTruthy();
  expect((await state(page)).seasons!.stories.find((s) => s.id === "wind-wish")).toMatchObject({ done: true, marker: null });
  await expect.poll(async () => (await state(page)).seasons?.town?.wind ?? 0, ready("wind eases in")).toBeGreaterThan(0.95);

  await page.locator("[data-test=seasons-weather-btn]").click();
  await expect(page.locator("[data-test=seasons-weather-sun]")).toHaveCount(0);
  await page.locator("[data-test=seasons-weather-wind]").click();
  await answer(page, "I want a windy day.");
  await idle(page);
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
  const saved = await persistedSeasons(page);
  await page.reload();
  // Reload in the original town then revisit by the existing bus recall.
  await continueTown(page);
  await page.locator("[data-test=debug] .dbg-head").click();
  await atOriginalStop(page);
  await expect.poll(async () => !!(await state(page)).seasons?.star, ready("return bus star appears")).toBe(true);
  const recall = (await state(page)).seasons!.star!;
  await page.mouse.click(recall.x, recall.y);
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ month: 4, weather: "wind", camera: "follow" });
  expect(await persistedSeasons(page)).toEqual(saved);
  await expect(page.locator("[data-test=seasons-weather-btn]")).toBeEnabled();
});

test("teacher settings govern Cal's travel and Town View returns after conversations and month changes", async ({ page }) => {
  test.setTimeout(180_000);
  const expansion = seasonsDefaults(12);
  expansion.teacher = { allowedSeasons: ["spring", "summer", "winter"], startingMonth: 4 };
  expansion.creations["winter-mountain"] = artFromDrawing(mountainDrawing());
  expansion.seasonal.winter = { weather: "snowflake", visited: true };
  expansion.weatherDrawings.snowflake = artFromDrawing(snowflakeDrawing());
  await seed(page, true, expansion);
  const debugHeader = page.locator(".dbg-head");
  await debugHeader.click();
  await nextLine(page, "Hello! Welcome to Four Seasons Town!");
  await nextLine(page, "What month is it?");
  await answerSentence(page, "itsApril");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsSpring");
  await nextLine(page, "That's right! Let's go to April!");
  await idle(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  expect((await state(page)).seasons).toMatchObject({ month: 4, season: "spring", weather: "sun" });

  await debugHeader.click();
  await page.locator("[data-test=seasons-allow-summer]").uncheck();
  await expect(page.locator("[data-test=seasons-starting-month]")).toHaveValue("4");
  expect((await persistedSeasons(page)).teacher).toEqual({ allowedSeasons: ["spring", "winter"], startingMonth: 4 });
  await debugHeader.click();

  const view = page.locator("[data-test=seasons-town-view]");
  await expect(view).toContainText("Town View");
  await expect(view).toContainText("まちを みる");
  await view.click();
  await idle(page, "townView");
  await settledCamera(page);
  await expect(view).toContainText("Return to Player");
  await expect(view).toContainText("もどる");
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await state(page)).seasons?.town?.mountain, ready("the saved mountain is built in spring"))
    .toMatchObject({ built: true, ok: true, rise: 1 });

  for (const [width, height] of [[1366, 768], [1280, 720], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    const framing = await page.evaluate(() => {
      const { engine } = (window as unknown as TestWindow).__ms.game;
      const { camera } = engine;
      const horizon = camera.getWorldDirection(camera.position.clone()).setY(0).normalize()
        .multiplyScalar(100).add(camera.position).project(camera);
      const mountain = engine.scene.getObjectByName("winter-mountain-landform") as Mesh;
      mountain.geometry.computeBoundingBox();
      const peak = mountain.geometry.boundingBox!.getCenter(camera.position.clone());
      peak.y = mountain.geometry.boundingBox!.max.y;
      mountain.localToWorld(peak).project(camera);
      return { skyFraction: (1 - horizon.y) / 2, mountainInFrame: Math.max(Math.abs(peak.x), Math.abs(peak.y), Math.abs(peak.z)) < 1 };
    });
    expect(framing.skyFraction).toBeGreaterThan(0.5);
    expect(framing.mountainInFrame).toBe(true);
    const bounds = await view.boundingBox();
    expect(bounds, ready("Town View control is visible")).not.toBeNull();
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
    expect(bounds!.width).toBeGreaterThanOrEqual(44);
    expect(bounds!.x).toBeGreaterThan(width / 2);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    for (const control of ["settings", "seasons-hud", "seasons-weather-btn"]) {
      const other = await page.locator(`[data-test=${control}]`).boundingBox();
      expect(other, ready(`${control} is visible`)).not.toBeNull();
      expect(bounds!.x >= other!.x + other!.width || other!.x >= bounds!.x + bounds!.width ||
        bounds!.y >= other!.y + other!.height || other!.y >= bounds!.y + bounds!.height).toBe(true);
    }
    if (width === 1366) await shot(page, "town-view-button-1366");
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await shot(page, "town-view-spring-sun");
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.canWalk)).toBe(false);

  await openCalTravel(page);
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("Cal takes over the camera")).toBe("conversation");
  await expect(sentenceOption(page, "wantToGoToJanuary"), ready("January appears in the tap fallback")).toBeVisible();
  await expect(sentenceChoice(page)).toHaveCount(6);
  await expect(sentenceChoice(page, "wantToGoToJuly")).toHaveCount(0);
  await answer(page, "I want to go to July.");
  await nextLine(page, "That season is closed today.");
  await idle(page, "townView");
  expect((await state(page)).seasons?.month).toBe(4);

  await openCalTravel(page);
  await expect(page.locator("[data-test=mic]")).toBeHidden();
  await answerSentence(page, "wantToGoToJanuary");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsSpring");
  await nextLine(page, "Winter is December, January and February. Try again!");
  await nextLine(page, "What season is it?");
  await expect(sentenceOption(page, "itsWinter"), ready("Cal offers the right answer after the correction")).toBeVisible();
  await expect(sentenceChoice(page)).toHaveCount(0);
  await answerSentence(page, "itsWinter");
  await nextLine(page, "That's right! Let's go to January!");
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("January's travel cinematic starts")).toBe("cinematic");
  await idle(page, "townView");
  await settledCamera(page);
  expect((await state(page)).seasons).toMatchObject({ month: 1, season: "winter", weather: "snowflake" });
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.mountainSnowParticles ?? 0,
    ready("snow particles reach the mountain in Town View")).toBeGreaterThan(0);
  const snowVersion = () => page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    const snow = engine.scene.getObjectByName("particles-mountain-snow") as Points;
    return (snow.geometry.getAttribute("position") as BufferAttribute).version;
  });
  const firstSnowFrame = await snowVersion();
  await expect.poll(snowVersion).toBeGreaterThan(firstSnowFrame);
  await shot(page, "town-view-winter-snow");
  await view.click();
  await idle(page);
  await settledCamera(page);
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.canWalk)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
});

test("legacy artwork still renders beside vacant lots and a saved weather drawing is available", async ({ page }) => {
  const expansion = seasonsDefaults(12);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.mountains[0] = artFromDrawing(mountainDrawing());
  // House layers share one page, as in the designer; cropping each one loses their alignment.
  const pageArt = (drawing: Drawing) => ({ w: 255, h: 255, lw: 9,
    strokes: drawing.strokes.map((stroke) => ({ c: stroke.color, p: stroke.points.flat() })) });
  expansion.houses[0] = { parts: Object.fromEntries(Object.entries(houseLayers()).map(([key, drawing]) => [key, pageArt(drawing)])), params: {} };
  expansion.trees[0].winter = artFromDrawing(bareTreeDrawing());
  expansion.weatherDrawings.sun = artFromDrawing(sunDrawing());
  await seed(page, true, expansion);
  await idle(page);
  const restored = (await state(page)).seasons!;
  expect(restored.town?.ridges[0].built).toBe(true);
  expect(restored.town?.houses[0].built).toBe(true);
  expect(restored.town?.trees[0].built).toBe(true);
  await page.locator("[data-test=debug] .dbg-head").click();
  await page.locator("[data-test=seasons-weather-btn]").click();
  await page.locator("[data-test=seasons-weather-sun]").click();
  await answer(page, "I want a sunny day.");
  await idle(page);
  expect((await state(page)).seasons?.weather).toBe("sun");
});

test.describe("optional residential lots", () => {
  test.use({ hasTouch: true });

  test("tap the sale sign, build and move in, keep the house through winter and cancel renovation", async ({ page }) => {
    test.setTimeout(240_000);
    const expansion = seasonsDefaults(4);
    expansion.visited = expansion.firstJourneyDone = true;
    expansion.weatherDrawings.snowflake = artFromDrawing(snowflakeDrawing());
    await seed(page, true, expansion);
    await idle(page);
    const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
    const plot = HOUSE_LOTS[0];
    const lot = async () => (await state(page)).seasons!.town!.houses[0];
    const designer = async () => (await state(page)).seasons!.houseDesigner;
    async function faceLot() {
      await page.evaluate(({ minX, maxX, maxZ }) => {
        const { player } = (window as unknown as TestWindow).__ms.game;
        player.stop(); player.place((minX + maxX) / 2, maxZ + 3.1);
      }, plot);
      // The follow goal is updated on the next frame after place(), so the previous
      // goal can still look settled immediately after teleporting the player.
      await expect.poll(async () => {
        const goal = await page.evaluate(() => {
          const { engine } = (window as unknown as TestWindow).__ms.game;
          return { x: engine.goalLook.x, z: engine.goalLook.z };
        });
        return followsPlayer(goal, { x: (plot.minX + plot.maxX) / 2, z: plot.maxZ + 3.1 });
      },
      ready("the follow camera targets the player at the lot")).toBe(true);
      await settledCamera(page);
      await expect.poll(async () => (await state(page)).seasons?.houseTargets[0], ready("the lot target is in view")).toBeTruthy();
      const target = (await state(page)).seasons!.houseTargets[0]!;
      if (!(await lot()).built) await expect.poll(() => page.evaluate(({ x, y }) => {
        const { engine } = (window as unknown as TestWindow).__ms.game;
        const root = engine.scene.getObjectByName("seasons-land-for-sale-0");
        return !!root && document.elementFromPoint(x, y) === engine.canvas && !!engine.pick(x, y, [root]);
      }, target), ready("the lot target reaches the sign on the scene canvas")).toBe(true);
      return target;
    }

    const sale = await faceLot();
    expect(await lot()).toMatchObject({ built: false, sign: true, resident: { phase: "waiting" } });
    expect(await page.evaluate(() => {
      const { engine } = (window as unknown as TestWindow).__ms.game;
      return { sign: engine.scene.getObjectByName("seasons-land-for-sale-0")?.visible,
        house: !!engine.scene.getObjectByName("seasons-house-0") };
    })).toEqual({ sign: true, house: false });
    await shot(page, "house-sale-lot");
    await page.touchscreen.tap(sale.x, sale.y);
    await expect.poll(async () => (await state(page)).seasons?.activity, ready("tapping the sale sign starts the approach")).toBe("house-lot-1");
    await expect(dialogue(page).locator(".en"), ready("the prospective resident speaks at the sign")).toContainText("I want a house.");
    await nextLine(page, "I want a house.");
    await expect(page.locator(".ask:not(.hidden)"), ready("the house request opens the Seasons speaking prompt"))
      .toContainText("Can you build a house?");
    await answer(page, "Let's build a house!");

    for (const [index, [part, drawing]] of Object.entries(houseLayers({ openRoof: true })).entries()) {
      await expect.poll(async () => (await designer())?.step, ready(`the ${part} drawing stage opens`)).toBe(part);
      await expect(page.locator("[data-test=draw-canvas]"), ready(`the ${part} canvas is ready`)).toBeVisible();
      expect((await designer())!.guideLayers).toBe(index);
      await shot(page, `house-${part}`);
      await page.evaluate((art) => (window as unknown as TestWindow).__ms.drawStrokes(art), drawing);
    }

    const preview = page.locator("[data-test=seasons-house-preview]");
    await expect(preview, ready("the open roof and other layers reach the 3D preview")).toBeVisible();
    const angle = (await designer())!.angle;
    await preview.press("ArrowRight");
    await expect.poll(async () => (await designer())?.angle).toBeGreaterThan(angle);
    await shot(page, "house-preview");
    await page.locator("[data-test=seasons-house-build]").click();
    await expect.poll(async () => (await lot()).built, ready("the confirmed model appears on the lot")).toBe(true);
    expect((await lot()).sign).toBe(false);
    const savedHouse = (await persistedSeasons(page)).houses[0];
    expect(savedHouse?.parts.roof).toBeTruthy();
    await expect.poll(async () => {
      const { door, resident } = await lot();
      return door > 0 && (resident.phase === "at-door" || resident.phase === "entering");
    }, { ...ready("the resident reaches the opening door"), intervals: [50] }).toBe(true);
    await shot(page, "house-resident-at-door");
    await expect.poll(async () => (await lot()).resident, ready("the resident completes both door crossings"))
      .toMatchObject({ entries: 1, exits: 1, phase: "outside" });
    await idle(page);
    expect(await lot()).toMatchObject({ built: true, rise: 1, snow: 0, glow: false, windowsOpen: true });
    await faceLot();
    await shot(page, "house-spring");

    await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(12));
    await expect(hud(page), ready("December is active")).toContainText("December");
    await page.locator("[data-test=seasons-weather-btn]").click();
    await page.locator("[data-test=seasons-weather-snowflake]").click();
    await answer(page, "I want snow.");
    await idle(page);
    await expect.poll(async () => (await lot()).snow, ready("snow is accumulating on the house")).toBeGreaterThanOrEqual(0.1875);
    expect(await lot()).toMatchObject({ built: true, sign: false, glow: true, windowsOpen: false });
    expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.engine.scene
      .getObjectByName("seasons-house-0")?.getObjectByName("house-roof-snow")?.visible)).toBe(true);
    await faceLot();
    await shot(page, "house-winter-glow");

    await page.reload();
    await idle(page);
    expect((await persistedSeasons(page)).houses[0]).toEqual(savedHouse);
    expect(await lot()).toMatchObject({ built: true, sign: false, glow: true });
    const built = await faceLot();
    await page.mouse.click(built.x, built.y);
    const change = page.locator("[data-test=seasons-house-change]");
    await expect(change, ready("approaching the built lot offers renovation")).toBeVisible();
    await change.click();
    await expect(preview, ready("renovation starts from the saved house")).toBeVisible();
    expect((await lot()).built).toBe(true);
    await page.locator("[data-test=toy-menu-done]").click();
    await idle(page);
    expect((await persistedSeasons(page)).houses[0]).toEqual(savedHouse);
    expect(await lot()).toMatchObject({ built: true, sign: false });
    expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
  });
});

test("January's skier creates a permanent mountain, then snow gradually covers town and melts in spring", async ({ page }) => {
  test.setTimeout(240_000);
  const expansion = seasonsDefaults(1);
  expansion.visited = expansion.firstJourneyDone = true;
  await seed(page, true, expansion);
  await idle(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(-2, -14.2);
  });
  await settledCamera(page);
  const winterStory = async () => (await state(page)).seasons!.stories.find((story) => story.id === "winter-ski")!;
  await expect.poll(async () => !!(await winterStory()).star, ready("Kai's waiting winter request is in view")).toBe(true);
  expect(await winterStory()).toMatchObject({ stage: "mountain", done: false, marker: "kai" });
  const kai = (await winterStory()).star!;
  await page.mouse.click(kai.x, kai.y);
  await expect(page.locator(".ask:not(.hidden)")).toContainText("I want to go skiing, but there is no mountain!", { timeout: READY_TIMEOUT });
  await answer(page, "Yes, let's!");
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen),
    ready("the skier's strict mountain drawing opens")).toBe(true);
  // Both drawings are also checked against the real recognition model in testArt.test.ts.
  await page.evaluate((drawing) => (window as unknown as TestWindow).__ms.drawStrokes(drawing), mountainDrawing());
  // The rise lasts under a second at speed=3: poll quickly and catch it part-way (it must animate, not appear).
  await expect.poll(async () => {
    const m = (await state(page)).seasons?.town?.mountain;
    return !!m && "ok" in m && m.built && m.ok && m.rise > 0 && m.rise < 1;
  }, { ...ready("the mountain is seen part-way through its rise"), intervals: [40] }).toBe(true);
  expect((await state(page)).seasons?.camera).toBe("cinematic");
  await page.waitForTimeout(1200); // evidence: the risen mountain in the skyline shot
  await shot(page, "mountain-rising");
  await expect(page.locator(".ask:not(.hidden)")).toContainText("A mountain! Thank you!", { timeout: READY_TIMEOUT });
  expect((await state(page)).seasons!.town!.mountain).toMatchObject({
    built: true, ok: true, rise: 1, height: expect.any(Number), width: expect.any(Number)
  });
  const mountain = (await state(page)).seasons!.town!.mountain;
  expect("height" in mountain && mountain.height).toBeGreaterThanOrEqual(16);
  expect("width" in mountain && mountain.width).toBeGreaterThanOrEqual(34);
  const mountainArt = (await persistedSeasons(page)).creations["winter-mountain"];
  expect(mountainArt).toBeTruthy();
  expect((await persistedSeasons(page)).mountains).toEqual([null, null, null]);
  await answer(page, "You're welcome!");
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen),
    ready("the snowflake drawing opens")).toBe(true);
  await page.evaluate((drawing) => (window as unknown as TestWindow).__ms.drawStrokes(drawing), snowflakeDrawing());
  await expect(page.locator(".ask:not(.hidden)")).toContainText("There is no snow. I want snow! I want to go skiing.", { timeout: READY_TIMEOUT });
  await answer(page, "I want snow.");
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("the snowy mountain cinematic starts")).toBe("cinematic");
  const firstSnow = (await state(page)).seasons!.weatherState!.snowCoverage;
  expect(firstSnow).toBeLessThan(0.9);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowParticles ?? 0,
    ready("snow falls over the town")).toBeGreaterThan(0);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.mountainSnowParticles ?? 0,
    ready("snow also falls over the mountain")).toBeGreaterThan(0);
  await expect(page.locator(".ask:not(.hidden)")).toContainText("Now I can ski! Thank you!", { timeout: READY_TIMEOUT });
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0,
    ready("snow accumulates gradually after it begins falling")).toBeGreaterThan(Math.max(0.5, firstSnow + 0.1));
  await shot(page, "snow");
  await answer(page, "You can ski in winter.");
  await idle(page);
  await settledCamera(page);
  await shot(page, "winter-follow");
  expect(await winterStory()).toMatchObject({ stage: "complete", done: true, marker: null });
  expect((await persistedSeasons(page)).weatherDrawings.snowflake).toBeTruthy();
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.engine.scene.getObjectByName("winter-skier-skis")?.visible)).toBe(true);
  const skier = await page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    const root = engine.scene.getObjectByName("seasons-resident-kai")!;
    return engine.toScreen(root.position.clone().setY(1.1))!;
  });
  expect(skier.x).toBeGreaterThan(0);
  expect(skier.x).toBeLessThan(1366);
  expect(skier.y).toBeGreaterThan(0);
  expect(skier.y).toBeLessThan(768);
  await page.mouse.click(skier.x, skier.y);
  await expect(page.locator(".ask:not(.hidden)")).toContainText("The ski area is coming soon!", { timeout: READY_TIMEOUT });
  await answer(page, "Yes, let's!");
  await idle(page);

  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(4));
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ month: 4, season: "spring", weather: "sun" });
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage,
    ready("spring melts the temporary snow cover")).toBe(0);
  expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  for (const month of [7, 10, 4]) {
    await page.evaluate((month) => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(month), month);
    expect((await state(page)).seasons!.town!.mountain).toMatchObject({ built: true, ok: true, rise: 1 });
    expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  }

  // Returning disposes the Seasons scene. Revisit must rebuild the same permanent creation.
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.returnToOriginal(); });
  await expect.poll(async () => (await state(page)).seasons?.stage, ready("return to the original town finishes")).toBe("original");
  await expect.poll(() => page.evaluate(() => {
    const game = (window as unknown as TestWindow).__ms.game;
    return game.canWalk && !game.seasons!.inputLocked;
  }), ready("the original town accepts a new visit")).toBe(true);
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.debugGo(); });
  await idle(page);
  expect((await state(page)).seasons!.town!.mountain).toMatchObject({ built: true, ok: true, rise: 1 });
  expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  expect((await state(page)).seasons?.stories.find((story) => story.id === "winter-ski")).toMatchObject({ done: true, marker: null });
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);

  await page.reload();
  await idle(page);
  expect((await state(page)).seasons!.town!.mountain).toMatchObject({ built: true, ok: true, rise: 1 });
  expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  expect((await state(page)).seasons).toMatchObject({ month: 4, season: "spring" });
});

test("the spring hanami family grows an avenue, shelters from rain and shares the child's picnic", async ({ page }) => {
  test.setTimeout(300_000);
  const expansion = seasonsDefaults(4);
  expansion.visited = expansion.firstJourneyDone = true;
  // Exercise the existing weather-art reuse branch during the scripted rain beat.
  expansion.weatherDrawings.sun = artFromDrawing(sunDrawing());
  await seed(page, true, expansion);
  await page.locator(".dbg-head").click();
  await idle(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  const seenLines: string[] = [];
  const story = async () => (await state(page)).seasons!.stories.find((entry) => entry.id === "hanami")!;

  async function clickRequest(marker: string) {
    await idle(page);
    await page.evaluate(() => {
      const { player } = (window as unknown as TestWindow).__ms.game;
      player.stop(); player.place(5.6, -10.2);
    });
    await settledCamera(page);
    await expect.poll(async () => (await story())?.marker, ready(`hanami request belongs to ${marker}`)).toBe(marker);
    await expect.poll(async () => !!(await story())?.star, ready("hanami request star is projected")).toBe(true);
    const star = (await story()).star!;
    await page.mouse.click(star.x, star.y);
  }

  // Drive the public dialogue/drawing surfaces, waiting on the next actual interaction.
  async function finishTurn(drawing: Drawing | null, spoken: string, stage: string, food?: number) {
    let drawn = false;
    for (let step = 0; step < 30; step++) {
      const interaction = async () => {
        const current = await state(page);
        const progress = (await persistedSeasons(page)).stories.hanami;
        if (current.seasons?.activity === null && progress.stage === stage &&
            (food === undefined || progress.data?.food === food)) return "done";
        if (await page.locator("[data-test=seasons-weather-reuse]").isVisible()) return "reuse";
        if (await page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen)) return "draw";
        if (await page.locator(".ask:not(.hidden)").isVisible()) return "ask";
        if (await dialogue(page).locator("[data-test=next]:not(.ghost)").isVisible()) return "next";
        return "waiting";
      };
      await expect.poll(interaction, ready("hanami reaches its next interaction")).not.toBe("waiting");
      const kind = await interaction();
      if (kind === "done") {
        expect(drawn).toBe(!!drawing);
        return;
      }
      if (kind === "reuse") await page.locator("[data-test=seasons-weather-reuse]").click();
      if (kind === "draw") {
        expect(drawing, "this turn must request the expected food or tree").not.toBeNull();
        expect(drawn, "the story only asks for one drawing per request").toBe(false);
        await page.evaluate((art) => (window as unknown as TestWindow).__ms.drawStrokes(art), drawing!);
        drawn = true;
        await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen),
          ready("the submitted hanami drawing finishes celebrating and closes")).toBe(false);
      }
      if (kind === "ask") {
        await answer(page, spoken);
        await expect(page.locator(".ask:not(.hidden)")).toBeHidden({ timeout: READY_TIMEOUT });
      }
      if (kind === "next") {
        const line = await dialogue(page).locator(".en").innerText();
        seenLines.push(line);
        if (line.includes("Oh no!")) await shot(page, "hanami-rain");
        if (line.includes("I want to see cherry blossoms")) await shot(page, "hanami-start");
        if (line.includes("Let's have a picnic!")) await shot(page, "hanami-picnic");
        await dialogue(page).locator("[data-test=next]:not(.ghost)").click();
      }
    }
    throw new Error("Hanami did not return to exploration within its interaction budget");
  }

  await clickRequest("hanami-child-a");
  await finishTurn(treeDrawing("#e91e63"), "I like cherry blossoms.", "rain");
  await settledCamera(page);
  await shot(page, "hanami-avenue");
  expect((await persistedSeasons(page)).creations["hanami-sakura"]).toBeTruthy();

  expect(await story()).toMatchObject({ stage: "rain", done: false, marker: "hanami-parent" });
  expect((await state(page)).seasons).toMatchObject({ month: 4, weather: "rain" });
  await page.evaluate(({ x, z }) => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(x, z);
  }, ARRIVAL);
  await openCalTravel(page);
  await answerSentence(page, "wantToGoToJanuary");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsWinter");
  await nextLine(page, "That's right! Let's go to January!");
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ month: 1, weather: "cloud" });
  expect(await story()).toMatchObject({ stage: "rain", done: false, marker: null });
  await openCalTravel(page);
  await answerSentence(page, "wantToGoToApril");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsSpring");
  await nextLine(page, "That's right! Let's go to April!");
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ month: 4, weather: "rain" });
  expect(await story()).toMatchObject({ stage: "rain", done: false, marker: "hanami-parent" });
  expect((await persistedSeasons(page)).seasonal).toMatchObject({
    spring: { weather: "rain", visited: true }, winter: { weather: "cloud", visited: true }
  });

  await clickRequest("hanami-parent");
  await finishTurn(null, "I want a sunny day.", "food", 0);
  expect((await state(page)).seasons?.weather).toBe("sun");

  const foods = [
    { resident: "hanami-child-a", id: "sandwich", drawing: sandwichDrawing() },
    { resident: "hanami-child-b", id: "strawberry", drawing: strawberryDrawing() },
    { resident: "hanami-parent", id: "juice", drawing: juiceDrawing() },
    { resident: "hanami-child-b", id: "rice-ball", drawing: riceBallDrawing() }
  ];
  for (const [index, food] of foods.entries()) {
    await clickRequest(food.resident);
    await finishTurn(food.drawing, "Here you are.", index === 3 ? "picnic" : "food", index === 3 ? undefined : index + 1);
    expect((await persistedSeasons(page)).creations[`hanami-${food.id}`]).toBeTruthy();
  }
  await clickRequest("hanami-parent");
  await finishTurn(null, "Yes, I do.", "complete");
  expect(await story()).toMatchObject({ stage: "complete", done: true, marker: null });
  await settledCamera(page);
  await shot(page, "hanami-after");
  for (const line of ["It's spring!", "I want to see cherry blossoms.", "I like cherry blossoms.",
    "Oh no! It's rainy. I want a sunny day!", "I'm hungry. I want a sandwich.", "I want strawberries.",
    "I'm thirsty. I want juice.", "I want a rice ball.", "Let's have a picnic!", "Thank you!",
    "I love spring!", "You can see cherry blossoms in spring."]) {
    expect(seenLines.some((seen) => seen.includes(line)), line).toBe(true);
  }
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
  const completed = await persistedSeasons(page);
  await page.reload();
  await idle(page);
  expect(await persistedSeasons(page)).toEqual(completed);
  expect(await story()).toMatchObject({ done: true, marker: null });
  expect(await page.evaluate(() => {
    const scene = (window as unknown as TestWindow).__ms.game.engine.scene;
    return !!scene.getObjectByName("seasons-hanami-avenue");
  })).toBe(true);
});
