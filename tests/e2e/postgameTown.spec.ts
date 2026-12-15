import { expect, test, type Page } from "@playwright/test";
import type { Drawing } from "../../src/draw/drawing.ts";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { busDebug } from "../../src/game/town/bus.ts";
import type { PhraseId } from "../../src/speech/phrases.ts";
import { BEDS, BUS_STOP } from "../../src/world/areas/townLayout.ts";
import { answerSentence } from "./englishHelpers.ts";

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

/** Play the running activity: advance lines, build the answer, draw when asked, pick menu items. */
async function drive(page: Page, o: { answer?: PhraseId; draw?: () => Promise<void>; menu?: string; timeout?: number } = {}) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  let drawn = false;
  await expect.poll(async () => {
    const s = await page.evaluate(() => {
      const g = (window.__ms as unknown as Api).game;
      // In town the idle place wait stays set under an activity: ask the panels directly.
      return { active: g.townSpotState.active, waiting: g.draw.isOpen ? "draw" : g.asker.open ? "ask" : "" };
    });
    if (!s.active) return true;
    if (o.menu && await page.locator(`[data-test=${o.menu}]`).isVisible()) { await page.locator(`[data-test=${o.menu}]`).click(); return false; }
    if (s.waiting === "draw" && o.draw && !drawn) {
      drawn = true;
      await o.draw();
      return false;
    }
    if (s.waiting === "ask") {
      await answerSentence(page, o.answer);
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

test("six flowerbeds keep distinct designs after reuse, changing a bed, and reload", async ({ page }) => {
  test.setTimeout(150_000);
  await startTown(page);
  const save = () => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.flowers);
  const prompt = page.locator("[data-test=town-spot]");
  const title = page.locator(".draw-head .title");
  const marker = page.locator('[data-test=map-secret-marker][data-discovery=flowers]');
  const toggleMap = () => page.locator("[data-test=map]").click();
  const colours = ["#e91e63", "#1e88e5", "#aa00ff", "#027a62", "#e65100", "#bd0847"];

  async function openBed(index: number) {
    const [x, z] = BEDS[index];
    const position = await page.evaluate(({ x, z }) => {
      const { player, town } = (window.__ms as unknown as Api).game;
      return [{ x, z: z + 1.0 }, { x, z: z - 1.0 }, { x: x + 1.4, z }, { x: x - 1.4, z }]
        .find((p) => !town.nav.collides(p.x, p.z, player.radius));
    }, { x, z });
    expect(position, precondition(`walkable approach to bed ${index}`)).toBeDefined();
    await standAt(page, position!.x, position!.z);
    await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt),
      { message: precondition(`the prompt belongs to bed ${index}`) }).toBe(`flowers${index}`);
    await expect(prompt, precondition("the flower prompt is visible")).toContainText("Make Flowers!");
    await page.keyboard.press("Space");
    await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
      { message: precondition(`bed ${index} is active`) }).toBe(`flowers${index}`);
  }

  const toast = page.locator(".toast");
  const substitutions: string[] = [];
  await page.exposeFunction("recordFlowerToast", (message: string) => {
    if (/newest saved flower|さいきんの おはな/.test(message)) substitutions.push(message);
  });
  await toast.evaluate((el) => {
    const record = (window as unknown as { recordFlowerToast(message: string): void }).recordFlowerToast;
    new MutationObserver(() => record(el.textContent ?? "")).observe(el, { childList: true });
  });

  async function draw(index: number) {
    await expect(title, precondition("the flower drawing is open")).toHaveText("Draw a flower!");
    const drawn = await page.evaluate(({ index, color }) => {
      const api = window.__ms as unknown as Api & { drawStrokes(drawing: Drawing): void };
      if (!api.game.draw.isOpen) return false;
      const points = Array.from({ length: 121 }, (_, n): [number, number] => {
        const angle = n * Math.PI / 60;
        const radius = 65 + 25 * Math.cos((index + 3) * angle);
        return [128 + radius * Math.cos(angle), 128 + radius * Math.sin(angle)];
      });
      api.drawStrokes({ strokes: [{ color, points }] });
      return true;
    }, { index, color: colours[index] });
    expect(drawn, precondition("the flower drawing was submitted")).toBe(true);
    await drive(page);
    expect((await save()).beds[index]).toBe(index);
  }

  await openBed(0);
  await draw(0);
  const first = await levels(page);
  expect(first.bed0).toBe(1);
  for (const id of ["bed1", "bed2", "bed3", "bed4", "bed5", "catHouse", "busStop", "bike", "bookstore"] as const) expect(first[id], id).toBeCloseTo(0.1);
  // Visible at once: no reload, and still there after a visit to a building.
  expect(await grownBeds(page)).toEqual([0]);
  await page.evaluate(() => { const g = (window.__ms as unknown as Api).game; g.enterRoom("store", true); g.enterTown("store"); });
  expect(await grownBeds(page)).toEqual([0]);

  await openBed(1);
  const reuse = page.locator("[data-test=flower-reuse]");
  await expect(reuse, precondition("the Flower Book offers the existing design")).toBeVisible();
  await reuse.click();
  await drive(page);
  expect((await save()).designs).toHaveLength(1);
  expect((await save()).beds.slice(0, 3)).toEqual([0, 0, null]);
  expect(await grownBeds(page)).toEqual([0, 1]);

  await toggleMap();
  await expect(page.locator("[data-test=map-secrets]"), precondition("the map journal is open")).toBeVisible();
  await expect(marker).toHaveText("✦");
  await expect(page.locator("[data-test=secret-flowers]")).toHaveAttribute("data-state", "started");
  await toggleMap();

  for (let i = 1; i < BEDS.length; i++) {
    await openBed(i);
    const make = page.locator("[data-test=flower-new]");
    await expect(make, precondition(`the Flower Book can draw design ${i + 1}`)).toBeVisible();
    await make.click();
    await draw(i);
  }
  const all = [0, 1, 2, 3, 4, 5];
  const planted = await save();
  expect(planted.beds).toEqual(all);
  expect(planted.designs.map((art) => art.strokes[0].c)).toEqual(colours);
  expect(await grownBeds(page)).toEqual(all);
  expect(substitutions).toEqual([]);

  await toggleMap();
  await expect(page.locator("[data-test=map-secrets]"), precondition("the map journal reopened after planting")).toBeVisible();
  await expect(page.locator("[data-test=secret-flowers]")).toHaveAttribute("data-state", "done");
  await expect(marker).toHaveCount(0);
  await startTown(page, true);
  expect(await save()).toEqual(planted);
  expect(await grownBeds(page)).toEqual(all);
  const restored = await levels(page);
  expect(all.map((i) => restored[`bed${i}` as keyof typeof restored])).toEqual(all.map(() => 1));
});

test("the missing cat: scribble refused, cat accepted, roof cat persists and the Pet Shop opens", async ({ page }) => {
  await startTown(page);
  await standAt(page, -13.9, 5.6);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Mrs. Neko");
  await page.keyboard.press("Space");
  let refused = false;
  await drive(page, {
    answer: "whatDoesItLookLike",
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
  // 2026-12-15: the cat lands on the Pet Shop's roof (the only building there) and the shop opens at once:
  // Mrs. Neko walks in, without the building being swapped.
  expect(await page.evaluate(() => (window.__ms as unknown as { postgame: { cat(): { petShop: boolean } | null } }).postgame.cat()?.petShop)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.town.petShopOpen), { timeout: 15_000 }).toBe(true);
  await expect.poll(() => page.evaluate(() => !(window.__ms as unknown as Api).game.cast.neko.root.parent), { timeout: 15_000 }).toBe(true);
  await expect(page.locator(".place-label", { hasText: "Pet Shop" })).toHaveCount(1);

  // On the next arrival the shop is still open: Neko is inside, her street spot is gone, and the one roof cat
  // sits on the shop roof.
  await startTown(page, true);
  expect((await levels(page)).catHouse).toBe(1);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.petShopOpen)).toBe(true);
  expect(await page.evaluate(() => (window.__ms as unknown as { postgame: { cat(): { petShop: boolean } | null } }).postgame.cat()?.petShop)).toBe(true);
  await page.evaluate(() => { const { player } = (window.__ms as unknown as Api).game; player.stop(); player.place(-13.9, 5.6); });
  await page.waitForTimeout(500); // a few frames for the prompt check (it never appears here now)
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).not.toBe("cat");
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
  const bus = () => page.evaluate(() => (window.__ms as unknown as { postgame: { bus: typeof busDebug } }).postgame.bus.state());
  const body = page.locator("[data-test=draw-canvas]");
  await expect(body, precondition("the bus drawing is open")).toBeVisible();
  // A plain bus body with a windscreen (a milk carton is too short for a door behind a front pillar, 2026-12-08).
  await page.evaluate(() => (window.__ms as unknown as { drawStrokes(d: unknown): void }).drawStrokes({ strokes: [
    { color: "#1e88e5", points: [[10, 120], [250, 120], [250, 230], [10, 230], [10, 120]] },
    { color: "#1565c0", points: [[18, 130], [44, 130], [44, 162], [18, 162], [18, 130]] }
  ] }));
  const driveBus = page.locator("[data-test=bus-drive]");
  await expect(driveBus, precondition("one body drawing reaches the preview")).toBeVisible();
  await expect(body).toBeHidden();
  expect(await bus()).toMatchObject({ designStage: "preview", previewOpen: true, visible: false });
  await driveBus.click();
  await drive(page, { timeout: 120_000 });
  expect((await levels(page)).busStop).toBe(1);
  const savedArt = () => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus.art);
  const firstVisit = await bus();
  expect(firstVisit).toMatchObject({ phase: "gone", chassis: null, defaultPlatform: false });
  expect(firstVisit.meshes).not.toContain("bus-default-platform");
  expect(await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    return { passenger: g.save.postgame.bus.passenger, seated: g.cast.sato.seated, inTown: g.cast.sato.root.parent === g.town.scene };
  })).toEqual({ passenger: "bench", seated: true, inTown: true });
  // 2026-12-06 seating anchor: his waist rests on the 0.46 m seat (not sunk in, not hovering), facing the road.
  await expect.poll(() => page.evaluate(() => {
    const c = (window.__ms as unknown as Api).game.cast.sato;
    return { bench: c.benchSeat, contact: Math.round(c.seatContactY * 100) / 100, facesRoad: Math.cos(c.heading) < -0.99 };
  }), { timeout: 5_000 }).toEqual({ bench: 0.46, contact: 0.47, facesRoad: true });

  // The bus on the road is this drawing, cut to its own proportions on two wheels.
  expect(firstVisit.art).toEqual(await savedArt());
  expect(firstVisit.fit?.wheels.x).toHaveLength(2);

  // A return visit: Mr. Sato boards.
  await page.evaluate(() => (window.__ms as unknown as { postgame: { bus: { soon(): void } } }).postgame.bus.soon());
  await expect.poll(async () => (await bus()).phase, { timeout: 20_000 }).not.toBe("gone");
  // He gets up from the seat (no bench left on him) before walking to the door.
  await expect.poll(() => page.evaluate(() => {
    const c = (window.__ms as unknown as Api).game.cast.sato;
    return c.root.parent === null || (c.benchSeat === null && !c.seated);
  }), { timeout: 60_000 }).toBe(true);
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
