import { expect, test, type Page } from "@playwright/test";
import { completePlace, presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { SPOT_IDS } from "../../src/game/postgame.ts";
import { defaults } from "../../src/game/save.ts";
import { doorInside } from "../../src/world/areas/room.ts";
import { BEDS, BIKES, BOOKSTORE, BUS_STOP } from "../../src/world/areas/townLayout.ts";
import { answerSentence, sentenceOption } from "./englishHelpers.ts";

const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;
const townPrompt = "[data-test=town-spot]";
const doorPrompt = "[data-test=door-enter]";
const mapButton = "[data-test=map]";
const journal = "[data-test=map-secrets]";
const markers = "[data-test=map-secret-marker]";
const hint = "[data-test=festival-secrets-hint]";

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
  await page.locator(mapButton).click();
  await expect(page.locator(mapButton), precondition("the pre-festival map is open")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(journal)).toBeHidden();
  await expect(page.locator(markers)).toHaveCount(0);
  await expect(page.locator(hint)).toHaveCount(0);
  await page.locator(mapButton).click();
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
  await page.locator(mapButton).click();
  await expect(page.locator(journal), precondition("the post-festival map is open")).toBeVisible();
  // Six since 2026-12-15 (the missing-cat spot was removed); seven since 2026-12-20: the Pet Shop is
  // one of the shared bonus shops (Toy Store, Graphics Shop, Pet Shop) and is listed with them.
  await expect(page.locator(markers)).toHaveCount(7);
  await expect(page.locator("[data-test=secret-books]")).toHaveAttribute("data-state", "not-started");
  await expect(page.locator(hint)).toHaveCount(0);
  await page.locator(mapButton).click();
  const colours = await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels);
  expect(Object.keys(colours).sort()).toEqual(SPOT_IDS.slice().sort());
  // The Pet Shop (catHouse spot) is restored with the festival itself since 2026-12-15; the rest wait for their activity.
  for (const id of SPOT_IDS) expect(colours[id], id).toBeCloseTo(id === "catHouse" ? 1 : 0.1);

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
  const firstStory = page.locator('[data-test="book-story-lostBalloon.v1"]');
  await expect(firstStory, precondition("the story chooser is ready")).toBeVisible();
  for (const id of ["lostBalloon.v1", "hungryPanda.v1", "catAndBird.v1"]) {
    await expect(page.locator(`[data-test="book-story-${id}"]`), precondition(`${id} is independently available`)).toBeVisible();
  }
  await firstStory.click();
  // The picture book starts; close its first drawing to walk freely (progress is kept for later).
  await expect.poll(async () => {
    if (await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen)) return true;
    const more = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await more.isVisible()) await more.click().catch(() => {});
    return false;
  }, { message: precondition("the first story drawing opens"), timeout: 20_000 }).toBe(true);
  await page.locator("[data-test=draw-close]").click();
  // Stopping a story goes back to the chooser (2026-12-08); its "Back to the room" closes the activity.
  await expect(firstStory, precondition("stopping returns to the story chooser")).toBeVisible({ timeout: 20_000 });
  await expect(firstStory).toContainText(/in progress|start/i);
  await page.locator("[data-test=toy-menu-done]").click();
  await expect.poll(() => page.evaluate(() => !(window.__ms as unknown as Api).game.scripting),
    { message: precondition("the Bookstore has returned to free walking") }).toBe(true);
  const inside = await page.evaluate(() => (window.__ms as unknown as Api).game.room.door);
  // The player starts at the door, where the game deliberately does not ask; step away first.
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z - 1.2);
  }, doorInside(inside));
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, doorInside(inside));
  const leave = page.locator("[data-test=door-leave-shortcut]");
  await expect(leave, precondition("the inside door shortcut is visible")).toBeVisible();
  await page.keyboard.press("Space");
  await waitForTown(page);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels)).toEqual(colours);
});

test("the discovery hint appears once in the festival unlock card", async ({ page }) => {
  test.setTimeout(180_000);
  const save = presetSave("festival", { ...defaults().settings, mic: false });
  await page.addInitScript((seed) => {
    if (!sessionStorage.getItem("festival-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(seed));
      sessionStorage.setItem("festival-seeded", "1");
    }
  }, save);
  await page.goto("/?e2e=1&speed=5");
  await page.locator("[data-test=continue]").click();
  await waitForTown(page);
  const festivalDone = () => page.evaluate(() => (window.__ms as unknown as Api).game.save.gym.steps.includes("festival"));
  expect(await festivalDone(), precondition("the festival has yet to start")).toBe(false);
  await expect(page.locator(hint)).toHaveCount(0);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.travelTo("gym")),
    precondition("the festival-ready gym is open")).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__ms.state().area),
    { message: precondition("the player arrived at the gym"), timeout: 20_000 }).toBe("gym");

  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const complete = page.locator("[data-test=complete-next]");
  const answer = sentenceOption(page);
  const home = page.locator("[data-test=town]");
  const card = page.locator("[data-test=unlock-card]");
  let left = false;
  await expect.poll(async () => {
    if (await card.isVisible()) return true;
    if (await complete.isVisible()) await complete.click();
    else if (await answer.isVisible()) await answerSentence(page);
    else if (await next.isVisible()) await next.click();
    else if (!left && await page.evaluate(() => {
      const { game } = window.__ms as unknown as Api;
      return game.area === "gym" && !game.scripting && game.save.gym.steps.includes("festival");
    })) {
      await home.click();
      left = true;
    }
    return false;
  }, { message: precondition("the festival ends and opens its unlock card"), timeout: 120_000, intervals: [150, 300] }).toBe(true);
  expect(await festivalDone(), precondition("the festival completion is recorded")).toBe(true);
  await expect(page.locator(hint)).toHaveCount(1);
  await expect(page.locator(hint)).toContainText("Magic Town still has secrets! Look around and see what else you can create!");
  await expect(page.locator(hint)).toContainText("まちには まだ ひみつが あるよ！ さがしてみよう！");
  await page.locator("[data-test=unlock-next]").click();
  await waitForTown(page);
  await expect(page.locator(journal)).toBeVisible();
  await expect(page.locator(hint)).toHaveCount(0);
  await page.reload();
  await page.locator("[data-test=continue]").click();
  await waitForTown(page);
  expect(await festivalDone(), precondition("the saved festival survived reload")).toBe(true);
  await page.locator(mapButton).click();
  await expect(page.locator(journal), precondition("the journal is visible after reload")).toBeVisible();
  await expect(page.locator(hint)).toHaveCount(0);
});
