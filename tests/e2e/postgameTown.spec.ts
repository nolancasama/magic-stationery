import { expect, test, type Page } from "@playwright/test";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { BEDS, BUS_STOP } from "../../src/world/areas/townLayout.ts";

const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;
type Api = typeof window.__ms & { game: Game };

async function startTown(page: Page, keep = false) {
  if (!keep) {
    const save = defaults();
    save.started = true;
    save.settings.mic = false;
    for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
    if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
    await page.addInitScript((save) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ms.save.v1", JSON.stringify(save)); sessionStorage.setItem("seeded", "1"); } }, save);
  }
  await page.goto("/?e2e=1&speed=3");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("the town is ready") }).toBe(true);
}

async function standAt(page: Page, x: number, z: number) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x, z });
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt), { message: precondition(`a town prompt near ${x}, ${z}`) }).not.toBeNull();
}

/** Play the running activity: advance lines, tap the answer, draw when asked, pick menu items. */
async function drive(page: Page, o: { answer?: string; draw?: () => Promise<void>; menu?: string; timeout?: number } = {}) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  let drew = false;
  await expect.poll(async () => {
    const s = await page.evaluate(() => {
      const g = (window.__ms as unknown as Api).game;
      // In town the idle place wait stays set under an activity: ask the panels directly.
      const ask = !!document.querySelector(".ask:not(.hidden) .say-card");
      return { active: g.townSpotState.active, waiting: g.draw.isOpen ? "draw" : ask ? "ask" : "" };
    });
    if (!s.active) return true;
    if (o.menu && await page.locator(`[data-test=${o.menu}]`).isVisible()) { await page.locator(`[data-test=${o.menu}]`).click(); return false; }
    if (s.waiting === "draw" && o.draw && !drew) { drew = true; await o.draw(); return false; }
    if (s.waiting === "ask") {
      const cards = page.locator(".ask .say-card.tappable");
      const card = o.answer ? cards.filter({ hasText: o.answer }).first() : cards.first();
      if (await card.isVisible()) await card.click({ timeout: 800 }).catch(() => {});
      return false;
    }
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: o.timeout ?? 60_000, intervals: [200, 300] }).toBe(true);
}

const levels = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels);
const drawExample = (page: Page, word: string, color?: string) => page.evaluate(([w, c]) => (window.__ms as unknown as { drawExample(w: string, c?: string): boolean }).drawExample(w, c), [word, color] as const);

test("flowerbeds restore one at a time, reuse a flower, and keep after reload", async ({ page }) => {
  await startTown(page);
  await standAt(page, BEDS[0][0], 5.3);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Make Flowers!");
  await page.keyboard.press("Space");
  await drive(page, { draw: async () => { expect(await drawExample(page, "tree", "#e91e63")).toBe(true); } });
  let l = await levels(page);
  expect(l.bed0).toBe(1);
  for (const id of ["bed1", "bed2", "bed3", "bed4", "bed5", "catHouse", "busStop", "bike", "bookstore"] as const) expect(l[id], id).toBeCloseTo(0.1);
  expect(await page.evaluate(() => (window.__ms as unknown as { postgame: { flowers(): unknown } }).postgame.flowers())).toEqual([{ bed: 0, heads: expect.any(Number), visible: true }]);

  // The second bed offers the first flower again.
  await standAt(page, BEDS[1][0], 5.3);
  await page.keyboard.press("Space");
  await drive(page, { menu: "flower-reuse" });
  l = await levels(page);
  expect(l.bed1).toBe(1);
  expect(l.bed2).toBeCloseTo(0.1);
  const save = await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.flowers);
  expect(save.designs).toHaveLength(1);
  expect(save.beds.slice(0, 3)).toEqual([0, 0, null]);

  await startTown(page, true);
  l = await levels(page);
  expect([l.bed0, l.bed1, l.bed2]).toEqual([1, 1, expect.closeTo(0.1, 2)]);
  expect((await page.evaluate(() => (window.__ms as unknown as { postgame: { flowers(): { bed: number }[] } }).postgame.flowers())).map((b) => b.bed).sort()).toEqual([0, 1]);
});

test("the missing cat: scribble refused, cat accepted, roof cat and coloured house persist", async ({ page }) => {
  await startTown(page);
  await standAt(page, -13.9, 5.6);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Mrs. Neko");
  await page.keyboard.press("Space");
  let refused = false;
  await drive(page, {
    answer: "What does it look like?",
    draw: async () => {
      // A scribble first: the panel must stay open with feedback.
      await page.evaluate(() => {
        const zig = { strokes: [{ color: "#212121", points: Array.from({ length: 30 }, (_, i) => [i * 8, (i % 2) * 200] as [number, number]) }] };
        (window.__ms as unknown as { drawStrokes(d: unknown): void }).drawStrokes(zig);
      });
      await page.waitForTimeout(1500); // the feedback shake; the panel must still be open after it
      expect(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen)).toBe(true);
      refused = await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.cat.art === null);
      expect(await drawExample(page, "cat", "#212121")).toBe(true);
    }
  });
  expect(refused, "the scribble was not accepted").toBe(true);
  const l = await levels(page);
  expect(l.catHouse).toBe(1);
  for (const id of ["bed0", "busStop", "bike", "bookstore"] as const) expect(l[id], id).toBeCloseTo(0.1);
  const cat = await page.evaluate(() => (window.__ms as unknown as { postgame: { cat(): { x: number; y: number; z: number; roof: number } | null } }).postgame.cat());
  expect(cat).not.toBeNull();
  expect(cat!.z).toBeGreaterThan(2.7);
  expect(Math.abs(cat!.y - cat!.roof)).toBeLessThan(0.05);

  await startTown(page, true);
  expect((await levels(page)).catHouse).toBe(1);
  await standAt(page, -13.9, 5.6);
  await page.keyboard.press("Space");
  await drive(page, { answer: "It's on the roof!" });
  expect(await page.evaluate(() => {
    let n = 0;
    (window.__ms as unknown as Api).game.town.scene.traverse((o) => { if (o.name === "roof-cat") n++; });
    return n;
  })).toBe(1);
});

test("the bus: first arrival restores the stop, a return visit boards Mr. Sato, leaving town mid-visit is clean", async ({ page }) => {
  test.setTimeout(240_000);
  await startTown(page);
  await standAt(page, BUS_STOP.x, 9.55);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Make a Bus!");
  await page.keyboard.press("Space");
  await drive(page, { draw: async () => { expect(await drawExample(page, "milk", "#1e88e5")).toBe(true); }, timeout: 120_000 });
  expect((await levels(page)).busStop).toBe(1);
  const bus = () => page.evaluate(() => (window.__ms as unknown as { postgame: { bus: { state(): { phase: string; exchange: string; visible: boolean } } } }).postgame.bus.state());
  expect((await bus()).phase).toBe("gone");
  expect(await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    return { passenger: g.save.postgame.bus.passenger, seated: g.cast.sato.seated, inTown: g.cast.sato.root.parent === g.town.scene };
  })).toEqual({ passenger: "bench", seated: true, inTown: true });

  // A return visit: Mr. Sato boards.
  await page.evaluate(() => (window.__ms as unknown as { postgame: { bus: { soon(): void } } }).postgame.bus.soon());
  await expect.poll(async () => (await bus()).phase, { timeout: 20_000 }).not.toBe("gone");
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus.passenger), { timeout: 60_000 }).toBe("away");
  await expect.poll(async () => (await bus()).phase, { timeout: 60_000 }).toBe("gone");

  // Leave town in the middle of the next visit (he comes back): nothing half-finished remains.
  await page.evaluate(() => (window.__ms as unknown as { postgame: { bus: { soon(): void } } }).postgame.bus.soon());
  await expect.poll(async () => (await bus()).phase, { timeout: 20_000 }).toBe("arriving");
  await page.evaluate(() => (window.__ms as unknown as Api).game.enterRoom("books", true));
  expect(await bus()).toMatchObject({ phase: "gone", visible: false });
  await page.evaluate(() => (window.__ms as unknown as Api).game.enterTown("books"));
  const after = await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    let buses = 0;
    g.town.scene.traverse((o) => { if (o.name === "drawn-bus" && o.visible) buses++; });
    return { buses, sato: g.cast.sato.root.parent === g.town.scene, passenger: g.save.postgame.bus.passenger };
  });
  expect(after.buses).toBe(0);
  expect(after.sato).toBe(after.passenger === "bench");
});
