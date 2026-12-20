/**
 * Plays Level 1 end to end through the real UI at Chromebook size.
 * Speech goes through the test hook (__ms.say -> the same matcher as the
 * microphone); drawings are real Quick, Draw! drawings put on the canvas,
 * then Finish is pressed and the real model judges them.
 */
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { PHRASES } from "../../src/speech/phrases.ts";
import { placeWords, sentenceBuilder, speechOptions } from "./englishHelpers.ts";

type Strokes = number[][][];
const FIX = JSON.parse(fs.readFileSync(new URL("../fixtures/drawings.json", import.meta.url), "utf8")) as Record<string, Strokes>;

declare global {
  interface Window {
    __ms: {
      state(): { area: string | null; waiting: string; steps: string[]; slots: string[]; model: number; events: string[]; dialogue: string | null; worldRestored: { done: number; total: number; percent: number }; stats: { calls: number } };
      say(text: string): boolean;
      clickSlot(id: string): boolean;
      clickPlace(): boolean;
      drawExample(word: string, color?: string): boolean;
      drawStrokes(d: { strokes: { color: string; points: [number, number][] }[] }, color?: string): void;
    };
  }
}

const RED = "#e53935";
const BLUE = "#1e88e5";

async function state(page: Page) {
  return page.evaluate(() => window.__ms.state());
}

async function drawFixture(page: Page, name: string, color = "#2f3a75") {
  const d = { strokes: FIX[name].map((s) => ({ color, points: s.map(([x, y]) => [x, y] as [number, number]) })) };
  await page.evaluate(([dd]) => window.__ms.drawStrokes(dd as never), [d]);
}

/** Answer whatever the game is waiting for, the way a student would. */
async function step(page: Page, opts: { surpriseFirst?: boolean; seen: Set<string> }) {
  const s = await state(page);
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  if (await page.locator("[data-test=complete-next]").isVisible()) {
    await page.click("[data-test=complete-next]");
    return;
  }
  if (s.waiting === "ask") {
    const q = (await page.locator(".ask .q").textContent()) ?? "";
    const options = await speechOptions(page);
    if (options.length === 1) {
      const text = PHRASES[options[0]].en;
      expect(await page.evaluate((t) => window.__ms.say(t), text)).toBe(true);
    } else {
      const yes = /pencil|eraser|notebook/i.test(q) && !/ruler|crayons|schoolbag/i.test(q);
      expect(await page.evaluate((t) => window.__ms.say(t), yes ? "yes I do" : "no I don't")).toBe(true);
    }
    return;
  }
  if (s.waiting.startsWith("slot:")) {
    const id = s.waiting.slice(5).split(",")[0];
    expect(await page.evaluate((i) => window.__ms.clickSlot(i), id)).toBe(true);
    return;
  }
  if (s.waiting === "draw") {
    // The target word is the highlighted span ("Draw a red <crayon>!").
    const word = ((await page.locator(".draw-head .title .word").textContent()) ?? "").trim();
    if (opts.surpriseFirst && word === "pencil" && !opts.seen.has("surprise")) {
      opts.seen.add("surprise");
      await drawFixture(page, "rabbit");
      return;
    }
    const obj = (await page.locator("[data-test=objective]").textContent()) ?? "";
    const color = /red/.test(obj) ? RED : /blue/.test(obj) ? BLUE : undefined;
    const key = word === "schoolbag" ? "backpack" : word;
    if (FIX[key]) await drawFixture(page, key, color);
    else expect(await page.evaluate(([w, c]) => window.__ms.drawExample(w as string, c as string | undefined), [word, color])).toBe(true);
    return;
  }
  if (await next.isVisible()) {
    await next.click({ timeout: 2000 }).catch(() => {});
    return;
  }
  await page.waitForTimeout(120);
}

async function playStore(page: Page, opts: { surpriseFirst?: boolean } = {}) {
  const seen = new Set<string>();
  const t0 = Date.now();
  for (;;) {
    const s = await state(page);
    if (s.steps.includes("taro") && !(await page.locator("[data-test=complete-next]").isVisible()) && s.waiting === "" && !s.dialogue) break;
    if (Date.now() - t0 > Number(process.env.MS_PLAY_LIMIT ?? 420_000)) throw new Error("stuck: " + JSON.stringify(s));
    await step(page, { ...opts, seen });
  }
}

async function start(page: Page, query = "") {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&speed=5" + query);
  await page.click("[data-test=start]");
  await expect.poll(async () => (await state(page)).model, { timeout: 15000 }).toBeGreaterThan(100);
  for (;;) {
    const s = await state(page);
    if (s.waiting === "place") break;
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await next.isVisible()) await next.click({ timeout: 2000 }).catch(() => {});
    else await page.waitForTimeout(100);
  }
  expect(await page.evaluate(() => window.__ms.clickPlace())).toBe(true);
  await expect.poll(async () => (await state(page)).area).toBe("store");
  return errors;
}

test("Level 1 can be completed by speaking, with a funny surprise on the way", async ({ page }) => {
  const errors = await start(page);
  const initialWorld = (await state(page)).worldRestored;
  expect(initialWorld.done, "HARNESS_PRECONDITION_FAILED - store play starts with no completed objectives").toBe(0);
  await playStore(page, { surpriseFirst: true });
  const s = await state(page);
  expect(s.worldRestored.percent).toBeGreaterThan(initialWorld.percent);
  await expect(page.locator("[data-test=world-restored] .world-restored-percent")).toHaveText(`${s.worldRestored.percent}%`);
  expect(s.steps).toEqual(["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"]);
  expect(s.slots.sort()).toEqual(["books", "crayons", "erasers", "notebooks", "pencilCup", "rulers", "schoolbags", "scissors"]);
  // 2026-11-23: +7 calls since the player character is really in the shop (before the
  // room refactor it stayed in the town scene and was invisible inside the shop).
  expect(s.stats.calls).toBeLessThan(140);
  expect(errors).toEqual([]);
  // The rabbit appeared and played, but did not complete the pencil task.
  const events = await page.evaluate(() => (window.__ms as unknown as { game: { events: string[] } }).game.events);
  expect(events).toContain("verdict:pencil:surprise:rabbit");
  // Progress survives a reload.
  await page.reload();
  await page.waitForSelector("[data-test=continue]");
  const after = await state(page);
  expect(after.steps.length).toBe(7);
  expect(after.worldRestored).toEqual(s.worldRestored);
  await expect(page.locator("[data-test=world-restored] .world-restored-percent")).toHaveText(`${s.worldRestored.percent}%`);
  // The player's own drawings were saved, and the shop is rebuilt from them (not from premade models).
  await page.click("[data-test=continue]");
  const shown = await page.evaluate(() => {
    const g = (window.__ms as unknown as { game: { save: { store: { slots: Record<string, { arts?: unknown[] }> } }; enterStore(): void; store: { slots: Record<string, { items: { art?: unknown }[] }> } } }).game;
    g.enterStore();
    return Object.entries(g.store.slots).map(([id, s]) => ({ id, saved: g.save.store.slots[id]?.arts?.length ?? 0, items: s.items.length, drawings: s.items.filter((m) => m.art).length }));
  });
  for (const s of shown) {
    expect(s.saved, s.id).toBeGreaterThan(0);
    expect(s.drawings, s.id).toBe(s.items);
  }
});

test("the first store request works with the microphone switched off", async ({ page }) => {
  await page.goto("/?e2e=1");
  await page.evaluate(() => localStorage.setItem("ms.save.v1", JSON.stringify({ v: 1, started: false, store: { steps: [], slots: {} }, settings: { mic: false, help: "normal", japanese: true, slowVoice: false, music: true, sfx: true, touchpadPen: false } })));
  const errors = await start(page);
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const builder = sentenceBuilder(page, "doYouHavePen");
  await expect.poll(async () => {
    if (await builder.isVisible()) return true;
    if (await next.isVisible()) await next.click({ timeout: 2000 }).catch(() => {});
    return false;
  }, { timeout: 90_000, message: "HARNESS_PRECONDITION_FAILED - Penny's first sentence builder is open" }).toBe(true);
  const words = await builder.locator("[data-test=sentence-bank] button[data-word]").evaluateAll((tiles) =>
    tiles.map((tile) => (tile as HTMLElement).dataset.word!));
  const target = ["Do", "you", "have", "a", "pen"];
  const distractor = words.find((word) => !target.some((correct) => correct.toLowerCase() === word.toLowerCase()));
  expect(distractor, "HARNESS_PRECONDITION_FAILED - the bank contains a distractor").toBeDefined();
  await placeWords(page, [...target.slice(0, -1), distractor!]);
  const check = builder.locator("[data-test=sentence-check]");
  await expect(check, "HARNESS_PRECONDITION_FAILED - the distractor sentence can be checked").toBeEnabled();
  await check.click();
  const correction = page.locator(".ask:not(.hidden) [data-test=sentence-correction]");
  await expect(correction).toBeVisible();
  expect((await state(page)).waiting).toBe("ask");
  await correction.locator("[data-test=sentence-acknowledge]").click();
  await builder.locator(`[data-test=sentence-placed] button[data-word=${JSON.stringify(distractor)}]`).click();
  await placeWords(page, ["pen"]);
  await expect(check, "HARNESS_PRECONDITION_FAILED - the revised sentence can be checked").toBeEnabled();
  await check.click();
  await expect.poll(async () => {
    if ((await state(page)).steps.includes("pen")) return true;
    if (await next.isVisible()) await next.click({ timeout: 2000 }).catch(() => {});
    return false;
  }, { timeout: 60_000 }).toBe(true);
  expect(errors).toEqual([]);
});
