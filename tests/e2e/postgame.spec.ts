import { expect, test, type Page } from "@playwright/test";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { SPOT_IDS } from "../../src/game/postgame.ts";
import { defaults } from "../../src/game/save.ts";
import { doorInsideX } from "../../src/world/areas/room.ts";
import { BEDS, BIKES, BOOKSTORE, BUS_STOP } from "../../src/world/areas/townLayout.ts";

const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;
const townPrompt = "[data-test=town-spot]";
const doorPrompt = "[data-test=door-enter]";

type Api = typeof window.__ms & { game: Game; clickPlace: (id: "books") => boolean };

async function startTown(page: Page, festival: boolean) {
  const save = defaults();
  save.started = true;
  save.settings.mic = false;
  completePlace(save, "store");
  if (festival) save.gym.steps.push("festival");
  await page.addInitScript((save) => localStorage.setItem("ms.save.v1", JSON.stringify(save)), save);
  await page.goto("/?e2e=1&speed=3");
  await page.locator("[data-test=continue]").click();
  await waitForTown(page);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.gym.steps.includes("festival")),
    precondition("the save has the requested festival state")).toBe(festival);
}

async function waitForTown(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const api = window.__ms as unknown as Api | undefined;
    return api?.state().area === "town" && api.state().waiting === "place" && !api.game.scripting;
  }), { timeout: 20_000, message: precondition("the town is ready for input") }).toBe(true);
}

async function standInTown(page: Page, x: number, z: number) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x, z });
  await expect.poll(() => page.evaluate(({ x, z }) => {
    const { player, engine, town } = (window.__ms as unknown as Api).game;
    return !player.moving && !town.nav.collides(x, z, player.radius) &&
      Math.hypot(player.position.x - x, player.position.z - z) < 0.05 && engine.camPos.distanceTo(engine.goalPos) < 0.08;
  }, { x, z }), { message: precondition(`player is idle on the pavement at ${x}, ${z}`) }).toBe(true);
}

test("the festival locks the Bookstore and town activities", async ({ page }) => {
  await startTown(page, false);
  const { door } = BOOKSTORE;
  await standInTown(page, door.x, door.z + 0.5);
  await expect(page.locator(doorPrompt)).toBeHidden();
  await expect(page.locator(".place-label", { hasText: "Bookstore" })).toHaveCount(0);
  await page.keyboard.press("Space");
  expect(await page.evaluate(() => (window.__ms as unknown as Api).clickPlace("books"))).toBe(false);
  await waitForTown(page);

  for (const [x, z] of [[BEDS[0][0], 5.35], [BUS_STOP.x, 9.55], [BIKES[0][0], 5.4]]) {
    await standInTown(page, x, z);
    await expect(page.locator(townPrompt)).toBeHidden();
    expect(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState)).toEqual({ prompt: null, active: null });
  }
});

test("the festival opens town activities and Space enters and leaves the grey Bookstore", async ({ page }) => {
  await startTown(page, true);
  const colours = await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels);
  expect(Object.keys(colours).sort()).toEqual(SPOT_IDS.slice().sort());
  for (const id of SPOT_IDS) expect(colours[id], id).toBeCloseTo(0.1);

  await standInTown(page, BUS_STOP.x, 8);
  await expect(page.locator(townPrompt)).toBeHidden();
  expect(await page.evaluate(({ x }) => {
    const { player } = (window.__ms as unknown as Api).game;
    return player.go(x, 9.55);
  }, BUS_STOP), precondition("the player walked to the bus stop")).toBe(true);
  await expect.poll(() => page.evaluate(({ x }) => {
    const { player } = (window.__ms as unknown as Api).game;
    return !player.moving && Math.hypot(player.position.x - x, player.position.z - 9.55) < 0.18;
  }, BUS_STOP), { message: precondition("the player reached the bus stop approach") }).toBe(true);
  const prompt = page.locator(townPrompt);
  await expect(prompt.getByRole("button", { name: /Make a Bus!/ })).toBeVisible();
  await page.keyboard.press("Space");
  // The bus design opens; closing it changes nothing (unlocking never restores).
  await expect(page.locator(".draw-head .title")).toHaveText("Design your bus!");
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState)).toEqual({ prompt: "bus", active: null });
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels)).toEqual(colours);

  const { door } = BOOKSTORE;
  await standInTown(page, door.x, door.z + 0.5);
  await expect(page.locator(doorPrompt)).toContainText("Bookstore");
  await expect(page.locator(doorPrompt)).toBeVisible();
  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => window.__ms.state().area), { timeout: 15_000 }).toBe("books");
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel)).toBeCloseTo(0.1);
  for (const line of ["Welcome to the Bookstore!", "Let's make a picture book!"]) {
    await expect(page.locator(".dialogue:not(.hidden) .en")).toHaveText(line);
    const next = page.locator("[data-test=next]");
    await expect(next, precondition("the greeting is ready to advance")).not.toHaveClass(/ghost/);
    await next.click();
  }
  // The picture book starts; close its first drawing to walk freely (progress is kept for later).
  await expect.poll(async () => {
    if (await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen)) return true;
    const more = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await more.isVisible()) await more.click().catch(() => {});
    return false;
  }, { message: precondition("the first story drawing opens"), timeout: 20_000 }).toBe(true);
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => !(window.__ms as unknown as Api).game.scripting),
    { message: precondition("the Bookstore has returned to free walking") }).toBe(true);
  const inside = await page.evaluate(() => (window.__ms as unknown as Api).game.room.door);
  // The player starts at the door, where the game deliberately does not ask; step away first.
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z - 1.2);
  }, { x: doorInsideX(inside), z: inside.z });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x: doorInsideX(inside), z: inside.z });
  const leave = page.locator("[data-test=door-leave-shortcut]");
  await expect(leave, precondition("the inside door shortcut is visible")).toBeVisible();
  await page.keyboard.press("Space");
  await waitForTown(page);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels)).toEqual(colours);
});
