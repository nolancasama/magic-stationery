import { expect, test, type Page } from "@playwright/test";
import type { Mesh } from "three";
import { artFromDrawing } from "../../src/draw/art.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { busDebug } from "../../src/game/town/bus.ts";
import { seasonsDefaults, type SeasonsSave } from "../../src/seasons/save.ts";
import { bareTreeDrawing, houseLayers, mountainDrawing, snowflakeDrawing } from "../../src/seasons/testArt.ts";
import { BUS_STOP } from "../../src/world/areas/townLayout.ts";

type Point = { x: number; y: number };
type SeasonsState = ReturnType<NonNullable<Game["seasons"]>["state"]>;
type TestWindow = Omit<Window, "__ms"> & {
  __ms: Omit<Window["__ms"], "state"> & {
    game: Game;
    state(): ReturnType<Window["__ms"]["state"]> & { seasons: SeasonsState | null };
    postgame: { bus: typeof busDebug };
  };
};

const READY_TIMEOUT = 60_000;
const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;
const ready = (message: string) => ({ timeout: READY_TIMEOUT, message: precondition(message) });
const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms?.state());
const bus = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.postgame.bus.state());
const hud = (page: Page) => page.locator("[data-test=seasons-hud]");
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

async function seed(page: Page, debug: boolean, expansion?: SeasonsSave) {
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
  // Keep the real scenic duration during evidence capture so the screenshot can catch a mid-journey frame.
  const speed = debug && !expansion && process.env.MS_SHOTS ? 1 : 3;
  await page.goto(`/?e2e=1&speed=${speed}${debug ? "&debug=1" : ""}${!debug || expansion ? "&scene=seasons" : ""}`);
}

async function continueTown(page: Page) {
  const start = page.locator("[data-test=continue]");
  await expect(start, precondition("Continue is available with the town fixture")).toBeVisible({ timeout: READY_TIMEOUT });
  await start.click();
  await expect.poll(async () => (await state(page))?.waiting, ready("the original town is ready for input")).toBe("place");
  expect((await state(page)).area).toBe("town");
}

async function atOriginalStop(page: Page) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x: BUS_STOP.x, z: 9.55 });
}

async function settledCamera(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.15 && engine.camLook.distanceTo(engine.goalLook) < 0.15;
  }), ready("the camera settles on the current view")).toBe(true);
}

async function anchor(page: Page, target: "star" | "stop", message: string) {
  let point: Point | null | undefined;
  const viewport = page.viewportSize()!;
  await expect.poll(async () => {
    point = (await state(page)).seasons?.[target];
    return !!point && point.x > 0 && point.y > 0 && point.x < viewport.width && point.y < viewport.height;
  }, ready(message)).toBe(true);
  return point!;
}

const dialogue = (page: Page) => page.locator(".dialogue:not(.hidden)");
async function nextLine(page: Page, line: string) {
  await expect(dialogue(page).locator(".en"), precondition(`dialogue reaches “${line}”`)).toContainText(line, { timeout: READY_TIMEOUT });
  const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
  await expect(next, precondition(`“${line}” is ready to continue`)).toBeVisible({ timeout: READY_TIMEOUT });
  await next.click();
}

async function question(page: Page, prompt: NonNullable<SeasonsState["prompt"]>, text: string) {
  await expect.poll(async () => (await state(page)).seasons?.prompt, ready(`the ${prompt} prompt is reached`)).toBe(prompt);
  await expect(page.locator(".ask:not(.hidden) .q"), precondition(`the ${prompt} prompt is visible`)).toContainText(text, { timeout: READY_TIMEOUT });
}

async function answer(page: Page, text: string) {
  expect(await page.evaluate((text) => (window as unknown as TestWindow).__ms.say(text), text)).toBe(true);
}

async function shot(page: Page, name: string) {
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/${name}.png` });
}

async function arrivalShot(page: Page) {
  if (!process.env.MS_SHOTS) return;
  await expect.poll(() => page.evaluate(() => {
    const { __ms } = window as unknown as TestWindow;
    if (__ms.state().seasons?.stage !== "arrival") return false;
    const fade = Array.from(__ms.game.ui.children).find((child) =>
      child instanceof HTMLElement && child.classList.contains("passthrough") && child.style.transitionProperty === "opacity");
    return !!fade && Number(getComputedStyle(fade).opacity) < 0.03;
  }), ready("the wide arrival shot clears the scene fade")).toBe(true);
  await shot(page, "arrival-wide");
}

async function lotsShot(page: Page) {
  if (!process.env.MS_SHOTS) return;
  const clip = await page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    const points: Point[] = [];
    for (let lot = 0; lot < 4; lot++) {
      for (const name of [`seasons-house-outline-${lot}`, `seasons-house-sign-${lot}`]) {
        engine.scene.getObjectByName(name)?.traverse((object) => {
          const geometry = (object as Mesh).geometry;
          if (!geometry) return;
          geometry.computeBoundingBox();
          const bounds = geometry.boundingBox;
          if (!bounds) return;
          for (const x of [bounds.min.x, bounds.max.x]) {
            for (const y of [bounds.min.y, bounds.max.y]) {
              for (const z of [bounds.min.z, bounds.max.z]) {
                const screen = engine.toScreen(object.localToWorld(object.position.clone().set(x, y, z)));
                if (screen) points.push(screen);
              }
            }
          }
        });
      }
    }
    if (points.length === 0) return null;
    const left = Math.max(0, Math.floor(Math.min(...points.map((p) => p.x)) - 20));
    const right = Math.min(window.innerWidth, Math.ceil(Math.max(...points.map((p) => p.x)) + 20));
    const top = Math.max(0, Math.floor(Math.min(...points.map((p) => p.y)) - 20));
    const bottom = Math.min(window.innerHeight, Math.ceil(Math.max(...points.map((p) => p.y)) + 20));
    return right > left && bottom > top ? { x: left, y: top, width: right - left, height: bottom - top } : null;
  });
  expect(clip, precondition("house outlines and creator signs are in the wide camera for evidence")).not.toBeNull();
  await page.screenshot({ path: `${process.env.MS_SHOTS}/lots.png`, clip: clip! });
}

const persistedSeasons = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "null") as SeasonsSave);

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
  expect(await persistedSeasons(page)).toEqual(STALE_SAVE);
  expect(requests).toEqual([]);
});

test("the experimental bus, first Cal lesson and return preserve each town's progress", async ({ page }) => {
  const requests = seasonsRequests(page);
  await seed(page, true);
  await continueTown(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  await page.locator("[data-test=debug] .dbg-head").click();
  await atOriginalStop(page);
  const hint = page.locator(".toast:not(.hidden)");
  await expect(hint, precondition("the bus hint appears near the restored stop"))
    .toContainText("Take the bus to Four Seasons Town!", { timeout: READY_TIMEOUT });
  await settledCamera(page);
  await expect(hint, precondition("the bus hint is visible with the settled town camera")).toBeVisible();
  const stacking = await hint.evaluate((banner) => {
    const z = (el: Element) => Number.parseInt(getComputedStyle(el).zIndex, 10) || 0;
    return { aboveLabels: Array.from(document.querySelectorAll(".place-label")).every((label) => z(banner) > z(label)) };
  });
  expect(stacking).toEqual({ aboveLabels: true });
  await shot(page, "bus-hint-above-labels");
  await anchor(page, "star", "the experimental star is in view over the finished bus visit");
  expect(await bus(page)).toMatchObject({ visible: true, art: BUS_ART });
  const doorAngle = await page.evaluate(() => {
    const scene = (window as unknown as TestWindow).__ms.game.town.scene;
    return scene.getObjectByName("drawn-bus")?.getObjectByName("bus-door-leaf")?.rotation.y;
  });
  expect(doorAngle, precondition("the parked drawing bus has a door leaf")).toBeDefined();
  expect(Math.abs(doorAngle!)).toBeCloseTo(Math.PI / 2);
  await shot(page, "bus-star");
  const star = await anchor(page, "star", "the bus star can receive the click");
  await page.mouse.click(star.x, star.y);
  await nextLine(page, "Where do you want to go?");
  await question(page, "destination", "Where do you want to go?");
  if (process.env.MS_SHOTS) await settledCamera(page);
  await shot(page, "driver-question");
  await answer(page, "I want to go to Four Seasons Town.");

  await expect.poll(async () => {
    const s = await state(page);
    return s.area === "seasonsTravel" && s.seasons?.stage === "travel" && s.seasons.travelProgress >= 0.35 && s.seasons.travelProgress <= 0.75;
  }, ready("the scenic trip reaches its middle section")).toBe(true);
  expect(await page.evaluate(() => !!(window as unknown as TestWindow).__ms.game.engine.scene.getObjectByName("drawn-bus")?.getObjectByName("bus-body"))).toBe(true);
  await shot(page, "travel-midway");

  await expect.poll(async () => (await state(page)).area, ready("the bus arrives in Four Seasons Town")).toBe("seasons");
  expect(requests.length, "the gated adventure requests its lazy runtime").toBeGreaterThan(0);
  await expect(hud(page), precondition("the seasons HUD is mounted on arrival")).toBeVisible({ timeout: READY_TIMEOUT });
  expect((await state(page)).seasons).toMatchObject({ month: 12, visited: true, firstJourneyDone: true });
  await arrivalShot(page);
  await nextLine(page, "Hello! Welcome to Four Seasons Town!");
  await nextLine(page, "What month is it?");
  await question(page, "month", "What month is it?");
  expect((await state(page)).seasons?.camera).toBe("conversation");
  if (process.env.MS_SHOTS) await settledCamera(page);
  await shot(page, "cal-closeup");
  await answer(page, "It's December.");
  await nextLine(page, "What season is it?");
  await question(page, "season", "What season is it?");
  await answer(page, "It's summer.");
  await expect(dialogue(page).locator(".ja"), precondition("Cal's wrong-season explanation appears in Japanese")).toContainText("12がつは ふゆだよ。", { timeout: READY_TIMEOUT });
  await nextLine(page, "Winter is December, January and February. Try again!");
  await nextLine(page, "What season is it?");
  await question(page, "season", "What season is it?");
  await answer(page, "It's winter.");
  await nextLine(page, "That's right! Let's make winter!");
  await nextLine(page, "Go see Sunny at the weather station!");

  await expect.poll(async () => {
    const expansion = (await state(page)).seasons;
    return expansion?.stage === "town" && expansion.prompt === null && expansion.camera === "wide" && !!expansion.defaultDrawCalls;
  }, ready("Cal finishes and the wide town view renders")).toBe(true);
  await settledCamera(page);
  const completed = (await state(page)).seasons!;
  expect(completed).toMatchObject({ month: 12, missions: ["cal"], calendarUnlocked: false });
  expect(completed.skyFraction).toBeGreaterThanOrEqual(0.30);
  expect(completed.skyFraction).toBeLessThanOrEqual(0.40);
  expect(completed.defaultDrawCalls).toBeLessThanOrEqual(180);
  console.log(`[Four Seasons Town default draw calls] ${completed.defaultDrawCalls}`);
  await expect(hud(page)).toContainText(/12\s+December\s*·\s*Winter\s*·\s*☀/);
  await lotsShot(page);
  if (process.env.MS_SHOTS) await hud(page).screenshot({ path: `${process.env.MS_SHOTS}/hud.png` });

  const save = await persistedSeasons(page);
  expect(save).toMatchObject({ v: 1, month: 12, visited: true, firstJourneyDone: true, missions: ["cal"], calendarUnlocked: false });
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
  const stop = await anchor(page, "stop", "the Seasons Town return stop is available");
  await page.mouse.click(stop.x, stop.y);
  await expect.poll(async () => (await state(page)).area, ready("the return bus reaches the original town")).toBe("town");
  await expect(hud(page)).toBeHidden();
  expect(await bus(page)).toMatchObject({ art: BUS_ART });

  await page.reload();
  await continueTown(page);
  expect(await persistedSeasons(page)).toEqual(save);
  expect(await bus(page)).toMatchObject({ art: BUS_ART });
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.save.postgame.bus.restored)).toBe(true);

  await page.locator("[data-test=debug] .dbg-head").click();
  await atOriginalStop(page);
  await settledCamera(page);
  const recall = await anchor(page, "star", "the original bus stop can recall the bus on reload");
  await page.mouse.click(recall.x, recall.y);
  await expect.poll(async () => (await state(page)).area, ready("a single recall reaches Four Seasons Town again")).toBe("seasons");
  await anchor(page, "stop", "the revisit reaches free exploration without repeating Cal's lesson");
  expect((await state(page)).seasons).toMatchObject({ month: 12, firstJourneyDone: true, missions: ["cal"] });
  expect(await persistedSeasons(page)).toEqual(save);
});

/** Inject a drawing into the open draw panel (0-255 page, same scale for every layer) and press Finish. */
async function drawWhenOpen(page: Page, drawing: Drawing, what: string) {
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen), ready(`the ${what} drawing opens`)).toBe(true);
  await page.evaluate((d) => (window as unknown as { __ms: { drawStrokes(d: Drawing): void } }).__ms.drawStrokes(d), drawing);
}

async function clickStar(page: Page, what: string) {
  await settledCamera(page);
  const star = await anchor(page, "star", `the ${what} star is in view`);
  await page.mouse.click(star.x, star.y);
}

async function activityDone(page: Page, what: string) {
  await expect.poll(async () => {
    const s = (await state(page)).seasons;
    return s?.activity === null && s.stage === "town" && !s.panorama;
  }, ready(`the ${what} activity ends`)).toBe(true);
}

test("the first season's missions build the weather, a mountain, a house and a tree, then the calendar changes the season", async ({ page }) => {
  test.setTimeout(420_000);
  const expansion = { ...seasonsDefaults(12), visited: true, firstJourneyDone: true, missions: ["cal" as const] };
  await seed(page, true, expansion);
  await expect.poll(async () => (await state(page))?.seasons?.stage, ready("the debug entry reaches Four Seasons Town")).toBe("town");
  await activityDone(page, "arrival");

  // Weather: Sunny, the snowflake drawing, snow particles, then "How's the weather?".
  await clickStar(page, "Sunny");
  await nextLine(page, "Hi! I'm Sunny the Weather Robot!");
  if (process.env.MS_SHOTS) await settledCamera(page);
  await shot(page, "sunny-talk");
  await nextLine(page, "Draw the weather, and I'll make it real!");
  await page.locator("[data-test=seasons-weather-snowflake]").click();
  await drawWhenOpen(page, snowflakeDrawing(), "snowflake");
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowParticles ?? 0, ready("snow begins to fall")).toBeGreaterThan(20);
  await shot(page, "snow-falling");
  await nextLine(page, "How's the weather?");
  await expect(page.locator(".ask:not(.hidden) .q"), precondition("Sunny's question is open")).toContainText("How's the weather?", { timeout: READY_TIMEOUT });
  await answer(page, "It's snowy.");
  await nextLine(page, "That's right! Thank you!");
  await activityDone(page, "weather");
  expect((await state(page)).seasons).toMatchObject({ weather: "snowflake", missions: ["cal", "weather"] });
  await expect(hud(page)).toContainText("❄️");
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0, ready("snow starts to cover the town")).toBeGreaterThan(0.05);

  // Mountain: the first ridge's outline becomes the child's mountain.
  await clickStar(page, "mountain");
  await drawWhenOpen(page, mountainDrawing(), "mountain");
  await activityDone(page, "mountain");
  const afterMountain = (await state(page)).seasons!;
  expect(afterMountain.town?.ridges[0]).toMatchObject({ built: true, outline: false });
  expect(afterMountain.missions).toContain("mountain");
  await shot(page, "mountain-drawn");

  // House: four layers on one page, the 3D preview, then Build it!
  await clickStar(page, "house lot");
  const layers = houseLayers();
  for (const step of ["walls", "roof", "door", "windows"] as const) {
    await expect.poll(async () => (await state(page)).seasons?.house?.step, ready(`the house designer reaches ${step}`)).toBe(step);
    if (step === "door") await shot(page, "house-designer-door");
    await drawWhenOpen(page, layers[step], `house ${step}`);
  }
  await expect(page.locator("[data-test=seasons-house-preview]"), precondition("the 3D house preview opens")).toBeVisible({ timeout: READY_TIMEOUT });
  await shot(page, "house-preview");
  await page.locator("[data-test=seasons-house-build]").click();
  await activityDone(page, "house");
  const houseState = (await state(page)).seasons!;
  const builtLot = houseState.town!.houses.findIndex((house) => house.built);
  expect(builtLot).toBeGreaterThanOrEqual(0);
  expect(houseState.town!.houses[builtLot].outline).toBe(false);
  const front = houseState.town!.houses[builtLot].navFront!;
  await page.evaluate(([x, , z]) => (window as unknown as TestWindow).__ms.game.player.place(x, z + 0.3), front);
  await expect.poll(async () => (await state(page)).seasons?.town?.houses[builtLot].door ?? 0, ready("the door opens when the child walks up")).toBeGreaterThan(0.6);
  await shot(page, "house-door-open");

  // Winter tree: bare branches are accepted without a leaf colour; finishing the season unlocks the calendar.
  await clickStar(page, "tree");
  await drawWhenOpen(page, bareTreeDrawing(), "winter tree");
  await nextLine(page, "Wow! You made this season beautiful!");
  await nextLine(page, "Now you can visit any month. Talk to me!");
  await activityDone(page, "tree");
  const winter = (await state(page)).seasons!;
  expect(winter).toMatchObject({ calendarUnlocked: true, season: "winter" });
  expect(winter.town?.trees.some((tree) => tree.built)).toBe(true);
  await settledCamera(page);
  await shot(page, "winter-wide");

  // Calendar travel: April is spring; the winter tree waits for winter, the mountain turns green, the sky clears.
  await clickStar(page, "Cal");
  await nextLine(page, "What month is it?");
  await question(page, "month", "What month is it?");
  await answer(page, "It's April.");
  await nextLine(page, "What season is it?");
  await question(page, "season", "What season is it?");
  await answer(page, "It's spring.");
  await nextLine(page, "That's right! Let's go to April!");
  await expect.poll(async () => (await state(page)).seasons?.panorama, ready("the season change pans across the town")).toBe(true);
  await activityDone(page, "season change");
  const spring = (await state(page)).seasons!;
  expect(spring).toMatchObject({ month: 4, season: "spring", weather: "sun" });
  expect(spring.town?.ridges[0]).toMatchObject({ built: true, season: "spring" });
  expect(spring.town?.trees.every((tree) => !tree.built)).toBe(true);
  await expect(hud(page)).toContainText(/4\s+April\s*·\s*Spring/);
  await settledCamera(page);
  await shot(page, "spring-wide");

  // Reload: every drawing and the month come back without redrawing.
  const saved = await persistedSeasons(page);
  expect(saved.mountains[0]).not.toBeNull();
  expect(saved.houses[builtLot]?.parts.walls).toBeTruthy();
  expect(Object.keys(saved.trees.find((tree) => tree.winter) ?? {})).toContain("winter");
  await page.reload();
  await expect.poll(async () => (await state(page))?.seasons?.stage, ready("the reload returns to Four Seasons Town")).toBe("town");
  const reloaded = (await state(page)).seasons!;
  expect(reloaded).toMatchObject({ month: 4, calendarUnlocked: true });
  expect(reloaded.town?.houses[builtLot].built).toBe(true);
  expect(reloaded.town?.ridges[0].built).toBe(true);
});
