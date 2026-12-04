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

type Bed = { bed: number; heads: number; visible: boolean; size: [number, number][] };
/** The flowers really standing in the beds: every head has a size a child can see. */
async function grownBeds(page: Page): Promise<number[]> {
  const beds = await page.evaluate(() => (window.__ms as unknown as { postgame: { flowers(): Bed[] } }).postgame.flowers());
  for (const b of beds) {
    expect(b.visible, `bed ${b.bed}`).toBe(true);
    expect(b.size.length, `bed ${b.bed}`).toBeGreaterThan(0);
    for (const [w, h] of b.size) expect(Math.min(w, h), `flower size in bed ${b.bed}`).toBeGreaterThan(0.1);
  }
  return beds.map((b) => b.bed).sort();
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
  // Visible at once: no reload, and still there after a visit to a building.
  expect(await grownBeds(page)).toEqual([0]);
  await page.evaluate(() => { const g = (window.__ms as unknown as Api).game; g.enterRoom("store", true); g.enterTown("store"); });
  expect(await grownBeds(page)).toEqual([0]);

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
  expect(await grownBeds(page)).toEqual([0, 1]);

  // The third bed gets a new design; the others keep theirs.
  await standAt(page, BEDS[2][0], BEDS[2][1] + 1.0);
  await page.keyboard.press("Space");
  await drive(page, { menu: "flower-new", draw: async () => { expect(await drawExample(page, "balloon", "#1e88e5")).toBe(true); } });
  const now = await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.flowers);
  expect(now.designs).toHaveLength(2);
  expect(now.beds.slice(0, 3)).toEqual([0, 0, 1]);
  expect(await grownBeds(page)).toEqual([0, 1, 2]);

  await startTown(page, true);
  l = await levels(page);
  expect([l.bed0, l.bed1, l.bed2, l.bed3]).toEqual([1, 1, 1, expect.closeTo(0.1, 2)]);
  expect(await grownBeds(page)).toEqual([0, 1, 2]);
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
  const bus = () => page.evaluate(() => (window.__ms as unknown as { postgame: { bus: { state(): { phase: string; exchange: string; visible: boolean; art: unknown; fit: { width: number; height: number; wheels: { x: number[] } } } } } }).postgame.bus.state());
  const savedArt = () => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus.art);
  expect((await bus()).phase).toBe("gone");
  expect(await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    return { passenger: g.save.postgame.bus.passenger, seated: g.cast.sato.seated, inTown: g.cast.sato.root.parent === g.town.scene };
  })).toEqual({ passenger: "bench", seated: true, inTown: true });

  // The bus on the road is this drawing, cut to its own proportions on two wheels.
  expect((await bus()).art).toEqual(await savedArt());
  expect((await bus()).fit.wheels.x).toHaveLength(2);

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

  // After a reload the same drawing drives in again, the same size.
  const before = await bus();
  await startTown(page, true);
  await page.evaluate(() => (window.__ms as unknown as { postgame: { bus: { soon(): void } } }).postgame.bus.soon());
  await expect.poll(async () => (await bus()).phase, { timeout: 20_000 }).toBe("arriving");
  expect((await bus()).art).toEqual(await savedArt());
  expect((await bus()).fit).toEqual(before.fit);
});
