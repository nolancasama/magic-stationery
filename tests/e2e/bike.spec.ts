import { expect, test, type Page } from "@playwright/test";
import { sampleBikeDesign } from "../../src/game/bike/samples.ts";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { BIKES } from "../../src/world/areas/townLayout.ts";

type Api = typeof window.__ms & { game: Game };
type BikeState = { riding: string | null; parked: boolean; facing: number; lastTest: { bumpiness: number; feedback: string } | null };
const precondition = (m: string) => `HARNESS_PRECONDITION_FAILED - ${m}`;

async function start(page: Page, festival: boolean, keep = false) {
  if (!keep) {
    const save = defaults();
    save.started = true;
    save.settings.mic = false;
    for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
    if (!festival) save.gym.steps = save.gym.steps.filter((s) => s !== "festival");
    else if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
    save.postgame.bike.design = festival ? sampleBikeDesign("oval") : null;
    await page.addInitScript((save) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ms.save.v1", JSON.stringify(save)); sessionStorage.setItem("seeded", "1"); } }, save);
  }
  await page.goto("/?e2e=1&speed=3");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("town ready") }).toBe(true);
}

const bike = (page: Page) => page.evaluate(() => (window.__ms as unknown as { postgame: { bike: { state(): BikeState } } }).postgame.bike.state());
const levels = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels);

async function standByBike(page: Page) {
  await page.evaluate(([x, z]) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x + 0.4, z + 0.9);
    (document.activeElement as HTMLElement | null)?.blur();
  }, [BIKES[0][0], BIKES[0][1]]);
}

/** Advance lines until `until` holds; click menu buttons on the way when asked. */
async function playUntil(page: Page, until: () => Promise<boolean>, click: string[] = [], timeout = 90_000) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect.poll(async () => {
    if (await until()) return true;
    for (const t of click) {
      const b = page.locator(`[data-test=${t}]`);
      if (await b.isVisible() && await b.isEnabled()) { await b.click().catch(() => {}); return false; }
    }
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout, intervals: [200, 300] }).toBe(true);
}

test("the bike is locked before the festival and only the first bike is grey", async ({ page }) => {
  await start(page, false);
  await standByBike(page);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBeNull();
  expect((await levels(page)).bike).toBeCloseTo(0.1);
});

test("oval wheels ride bumpier than round ones; Finish restores once; Hana rides the child's bike and parks it", async ({ page }) => {
  test.setTimeout(300_000);
  await start(page, true);
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await expect(page.locator("[data-test=town-spot]")).toContainText("Make a Bicycle!");
  await page.keyboard.press("Space");
  // The designer opens with the saved oval design: Test Ride.
  await playUntil(page, async () => (await bike(page)).lastTest !== null, ["bike-next", "bike-test-ride"]);
  const oval = (await bike(page)).lastTest!;
  expect(oval.feedback).toBe("It's bumpy!");
  // Finish: restored once.
  await playUntil(page, async () => (await levels(page)).bike === 1 && !(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active)), ["bike-finish"]);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bike.restored)).toBe(true);

  // Change to round wheels and ride again: smoother, measured by the same simulation.
  await page.evaluate((d) => { (window.__ms as unknown as Api).game.save.postgame.bike.design = d; }, sampleBikeDesign("circle"));
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await page.keyboard.press("Space");
  await playUntil(page, async () => (await bike(page)).lastTest?.feedback === "It's smooth!", ["bike-change", "bike-next", "bike-test-ride"]);
  const round = (await bike(page)).lastTest!;
  expect(round.bumpiness).toBeLessThan(oval.bumpiness / 3);
  await playUntil(page, async () => !(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active)), ["bike-finish"]);
  expect((await levels(page)).bike).toBe(1);

  // A town ride: the parked obstacle goes, one bike rides, and it comes back into its spot.
  await page.evaluate(() => (window.__ms as unknown as { postgame: { bike: { rideSoon(): void } } }).postgame.bike.rideSoon());
  await expect.poll(async () => (await bike(page)).riding, { timeout: 20_000 }).toBe("town");
  expect(await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    let n = 0;
    g.town.scene.traverse((o) => { if (o.name === "child-bike" || o.name === "test-bike") n++; });
    return { bikes: n, obstacle: g.town.nav.collides(-4.35, 4.65, 0.2) };
  })).toEqual({ bikes: 1, obstacle: false });
  await expect.poll(async () => (await bike(page)).riding, { timeout: 120_000 }).toBeNull();
  expect(await bike(page)).toMatchObject({ parked: true, facing: -1 });

  // Reload: the child's bike is still parked and coloured.
  await start(page, true, true);
  expect((await levels(page)).bike).toBe(1);
  expect((await bike(page)).parked).toBe(true);
});

test("an incomplete bicycle cannot be test-ridden", async ({ page }) => {
  await start(page, true);
  await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    g.save.postgame.bike.design!.front.art.strokes = [];
  });
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await page.keyboard.press("Space");
  await playUntil(page, () => page.locator("[data-test=bike-designer]").isVisible());
  for (let i = 0; i < 2; i++) await page.locator("[data-test=bike-next]").click();
  await expect(page.locator("[data-test=bike-test-ride]")).toBeDisabled();
  // The child is told what to fix.
  await expect(page.locator("[data-test=bike-problems]")).toContainText("front wheel");
});
