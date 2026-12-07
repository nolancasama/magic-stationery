/** Title screen: one click starts, continues or resets (2026-12-07). */
import { expect, test, type Page } from "@playwright/test";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults, type SaveData } from "../../src/game/save.ts";

type Api = typeof window.__ms & { game: Game };

/** Seed the save once per tab (reloads keep what the game wrote). */
async function seed(page: Page, save: SaveData | null) {
  await page.addInitScript((save) => {
    if (sessionStorage.getItem("seeded")) return;
    if (save) localStorage.setItem("ms.save.v1", JSON.stringify(save));
    else localStorage.removeItem("ms.save.v1");
    sessionStorage.setItem("seeded", "1");
  }, save);
  await page.goto("/?e2e=1&speed=3");
  await expect(page.locator("[data-test=start]")).toBeVisible();
}

const playing = (page: Page) => expect.poll(() => page.evaluate(() => {
  const a = window.__ms as unknown as Api | undefined;
  return !!a?.game.save.started && !document.querySelector(".title-screen");
}), { timeout: 30_000 }).toBe(true);

const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ms.save.v1") ?? "null") as SaveData | null);

async function newGameKeepsSettings(page: Page) {
  await expect(page.locator("[data-test=continue]")).toBeVisible();
  await expect(page.locator("[data-test=start]")).toContainText("New game");
  // A double click still resets once and starts once.
  await Promise.all([page.waitForEvent("domcontentloaded"), page.locator("[data-test=start]").dblclick()]);
  await playing(page);
  await expect(page.locator(".title-screen")).toHaveCount(0);
  const s = (await saved(page))!;
  expect(s.started).toBe(true);
  expect(s.store.steps).toEqual([]);
  expect(s.postgame.bookstore.restored).toBe(false);
  expect(s.settings).toMatchObject({ mic: false, music: false, japanese: false, slowVoice: true });
  expect(await page.evaluate(() => sessionStorage.getItem("ms-auto-start"))).toBeNull();
  // An ordinary reload afterwards shows the title again (the auto-start is used once).
  await page.reload();
  await expect(page.locator("[data-test=continue]")).toBeVisible();
}

const customSettings = (s: SaveData) => Object.assign(s.settings, { mic: false, music: false, japanese: false, slowVoice: true });

test("a fresh player starts with one click", async ({ page }) => {
  await seed(page, null);
  await expect(page.locator("[data-test=continue]")).toHaveCount(0);
  await expect(page.locator("[data-test=start]")).toContainText("Start!");
  await page.locator("[data-test=start]").dblclick();
  await playing(page);
  expect((await saved(page))!.started).toBe(true);
});

test("a started save with no finished steps can continue or start again in one click", async ({ page }) => {
  const s = defaults();
  s.started = true;
  customSettings(s);
  await seed(page, s);
  await page.locator("[data-test=continue]").click();
  await playing(page);
  await page.reload();
  await newGameKeepsSettings(page);
});

test("New Game over a partly played, finished and postgame save starts a new game in one click", async ({ page }) => {
  test.setTimeout(90_000);
  const partial = defaults();
  partial.started = true;
  partial.store.steps.push("pen", "pencils");
  customSettings(partial);
  await seed(page, partial);
  await newGameKeepsSettings(page);

  const postgame = defaults();
  postgame.started = true;
  for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(postgame, p);
  if (!postgame.gym.steps.includes("festival")) postgame.gym.steps.push("festival");
  postgame.postgame.bookstore.restored = true;
  customSettings(postgame);
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), postgame);
  await page.reload();
  await newGameKeepsSettings(page);
});
