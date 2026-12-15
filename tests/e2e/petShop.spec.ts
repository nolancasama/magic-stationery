import { expect, test, type Page } from "@playwright/test";
import { artFromDrawing } from "../../src/draw/art.ts";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { PET_IDS, type PetId } from "../../src/game/pets.ts";
import { defaults } from "../../src/game/save.ts";
import { exampleFor } from "../../src/recognition/examples.ts";
import { petShopLayout } from "../../src/world/areas/petShop.ts";
import { PET_SHOP } from "../../src/world/areas/townLayout.ts";
import { answerSentence } from "./englishHelpers.ts";

type Api = typeof window.__ms & { game: Game; clickPlace(id: string): boolean; postgame: { pets(): { pets: { id: string; x: number; y: number; z: number; mode: string }[] } } };

async function startTown(page: Page, options: { cat?: boolean; pets?: PetId[]; keep?: boolean; fresh?: boolean } = {}) {
  if (!options.keep) {
    const save = defaults();
    save.started = true;
    save.settings.mic = false;
    // Past the narrator's first-town intro, still before the sports festival.
    if (options.fresh) save.store.steps.push("pen");
    if (!options.fresh) for (const place of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, place);
    if (!options.fresh && !save.gym.steps.includes("festival")) save.gym.steps.push("festival");
    for (const id of options.pets ?? []) save.postgame.pets[id] = { art: artFromDrawing(exampleFor(id)!), released: false };
    await page.addInitScript((seed) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("ms.save.v1", JSON.stringify(seed));
        sessionStorage.setItem("seeded", "1");
      }
    }, save);
  }
  await page.goto("/?e2e=1&speed=3");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => window.__ms?.state().area === "town" && window.__ms.state().waiting === "place" && !(window.__ms as Api).game.scripting), { timeout: 30_000 }).toBe(true);
}

async function stand(page: Page, point: { x: number; z: number }) {
  await page.evaluate(({ x, z }) => {
    const player = (window.__ms as Api).game.player;
    player.stop(); player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, point);
}

async function enter(page: Page, space = false) {
  if (space) {
    await stand(page, PET_SHOP.door);
    await expect(page.locator("[data-test=door-enter]")).toBeVisible();
    await page.keyboard.press("Space");
  } else expect(await page.evaluate(() => (window.__ms as Api).clickPlace("pets"))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__ms.state().area), { timeout: 20_000 }).toBe("pets");
}

/** Leave through the normal Town button, advancing any announcement, back to waiting for a place. */
async function leave(page: Page) {
  await page.locator("[data-test=town]").click();
  await expect.poll(async () => {
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await next.isVisible()) await next.click().catch(() => {});
    return page.evaluate(() => {
      const g = (window.__ms as Api).game;
      return g.area === "town" && g.waitingFor === "place" && !g.scripting;
    });
  }, { timeout: 30_000 }).toBe(true);
}

async function clickEnclosure(page: Page, id: PetId) {
  const point = await page.evaluate((id) => {
    const g = (window.__ms as Api).game;
    const v = g.petShop.enclosureSpots[id].hotspot.position.clone().project(g.engine.camera);
    return { x: (v.x + 1) * innerWidth / 2, y: (1 - v.y) * innerHeight / 2 };
  }, id);
  await page.mouse.click(point.x, point.y);
}

async function play(page: Page, until: () => Promise<boolean>, options: { answer?: "iLikeDogs" | "yesICan"; draw?: PetId; colour?: string } = {}) {
  await expect.poll(async () => {
    if (await until()) return true;
    const state = await page.evaluate(() => ({ ask: (window.__ms as Api).game.asker.open, draw: (window.__ms as Api).game.draw.isOpen }));
    if (state.ask) { await answerSentence(page, options.answer ?? "yesICan"); return false; }
    if (state.draw && options.draw) { expect(await page.evaluate(([id, colour]) => window.__ms.drawExample(id, colour), [options.draw, options.colour] as const)).toBe(true); return false; }
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 60_000, intervals: [200, 300] }).toBe(true);
}

const pet = (page: Page, id: PetId) => page.evaluate((id) => (window.__ms as Api).game.petShopActivity.state().pets[id], id);
const saved = (page: Page, id: PetId) => page.evaluate((id) => (window.__ms as Api).game.save.postgame.pets[id], id);
const cards = (page: Page, id: PetId) => page.evaluate((id) => {
  let count = 0;
  (window.__ms as Api).game.petShop.scene.traverse((o) => { if (o.name === id) count++; });
  return count;
}, id);
const idle = (page: Page) => page.evaluate(() => !(window.__ms as Api).game.scripting);

test("a fresh game can enter the Pet Shop through its door", async ({ page }) => {
  await startTown(page, { fresh: true });
  expect(await page.evaluate(() => (window.__ms as Api).game.town.petShopOpen)).toBe(true);
  expect(await page.evaluate(() => (window.__ms as Api).game.town.places.pets.uniforms.uRestore.value)).toBeCloseTo(0.1);
  await enter(page, true);
  expect(await page.evaluate(() => {
    const g = (window.__ms as Api).game;
    return g.cast.neko.root.parent === g.petShop.scene;
  })).toBe(true);
  await play(page, async () => (await page.locator(".dialogue:not(.hidden) .en").textContent())?.includes("Welcome to the Pet Shop!") ?? false);
  await play(page, async () => (await page.locator(".dialogue:not(.hidden) .en").textContent())?.includes("Come back later!") ?? false);
  await expect(page.locator(".dialogue:not(.hidden)")).toContainText("うんどうかいの あとで また きてね！");
  await play(page, () => idle(page));
  for (const id of PET_IDS) {
    await clickEnclosure(page, id);
    expect(await page.evaluate(() => {
      const g = (window.__ms as Api).game;
      return { draw: g.draw.isOpen, ask: g.asker.open };
    })).toEqual({ draw: false, ask: false });
    expect(await saved(page, id)).toMatchObject({ art: null, released: false });
    expect(await pet(page, id)).toMatchObject({ inRoom: false, doorOpen: 0, walking: false });
  }
  await stand(page, petShopLayout.plots.dog.outside);
  await page.keyboard.press("Space");
  expect(await saved(page, "dog")).toMatchObject({ art: null, released: false });
  expect(await page.evaluate(() => (window.__ms as Api).game.petShopActivity.state().neko.level)).toBe(0);
});

test("draw pets, reject a scribble, and restore both enclosures after reload", async ({ page }) => {
  test.setTimeout(180_000);
  await startTown(page, { cat: true });
  await enter(page);
  await play(page, async () => (await page.locator(".dialogue:not(.hidden) .en").textContent())?.includes("What animal do you like?") ?? false);
  await play(page, () => page.evaluate(() => (window.__ms as Api).game.asker.open), { answer: "iLikeDogs" });
  await answerSentence(page, "iLikeDogs");
  await play(page, () => page.evaluate(() => (window.__ms as Api).game.draw.isOpen));
  const verdicts = await page.evaluate(() => window.__ms.state().events.filter((e) => e.startsWith("verdict:")).length);
  await page.evaluate(() => window.__ms.drawStrokes({ strokes: [{ color: "#212121", points: Array.from({ length: 24 }, (_, i) => [i * 10, (i % 2) * 180] as [number, number]) }] }));
  await expect.poll(() => page.evaluate(() => window.__ms.state().events.filter((e) => e.startsWith("verdict:")).length)).toBeGreaterThan(verdicts);
  expect(await page.evaluate(() => (window.__ms as Api).game.draw.isOpen)).toBe(true);
  expect((await saved(page, "dog")).art).toBeNull();
  await play(page, async () => !!(await saved(page, "dog")).art, { draw: "dog" });
  expect(await saved(page, "dog")).toMatchObject({ released: false });
  expect((await pet(page, "dog")).inRoom).toBe(true);
  await expect(page.locator(".hud-place .pips .count")).toContainText("1 / 4");
  await play(page, () => idle(page));
  await clickEnclosure(page, "bird");
  await play(page, async () => !!(await saved(page, "bird")).art, { draw: "bird" });
  await startTown(page, { keep: true });
  await enter(page, true);
  for (const id of ["dog", "bird"] as const) { expect((await pet(page, id)).inRoom).toBe(true); expect(await cards(page, id)).toBe(1); }
});

test("release by Space and click, including leaving mid-walk", async ({ page }) => {
  test.setTimeout(180_000);
  await startTown(page, { cat: true, pets: [...PET_IDS] });
  await enter(page);
  await play(page, () => idle(page));
  expect(await page.evaluate(() => (window.__ms as Api).game.petShopActivity.state().neko.level)).toBe(0);
  await stand(page, petShopLayout.plots.dog.outside);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Open cage");
  await page.keyboard.press("Space");
  await expect.poll(async () => (await pet(page, "dog")).walking).toBe(true);
  const positions: { x: number; z: number }[] = [];
  await expect.poll(async () => {
    const p = await page.evaluate(() => {
      const card = (window.__ms as Api).game.petShop.scene.getObjectByName("dog");
      return card ? { x: card.position.x, z: card.position.z } : null;
    });
    if (p) positions.push(p);
    return (await saved(page, "dog")).released;
  }, { timeout: 60_000, intervals: [100] }).toBe(true);
  expect(positions.length).toBeGreaterThan(3);
  expect(positions.some((p, i) => i > 0 && Math.hypot(p.x - positions[i - 1].x, p.z - positions[i - 1].z) > 0.01)).toBe(true);
  for (let i = 1; i < positions.length; i++) expect(Math.hypot(positions[i].x - positions[i - 1].x, positions[i].z - positions[i - 1].z)).toBeLessThan(0.5);
  expect((await pet(page, "dog")).doorOpen).toBe(1);
  await expect.poll(() => page.evaluate(() => (window.__ms as Api).game.petShopActivity.state().neko.level)).toBe(1);
  await stand(page, petShopLayout.plots.bird.outside);
  await expect(page.locator("[data-test=town-spot]")).toContainText("ケージをあける");
  await page.locator("[data-test=town-spot]").click();
  await expect.poll(async () => (await pet(page, "bird")).walking).toBe(true);
  // Leave mid-walk: the release still completes.
  await leave(page);
  expect((await saved(page, "bird")).released).toBe(true);
  await expect.poll(() => page.evaluate(() => (window.__ms as Api).postgame.pets().pets.filter((p) => p.id === "dog").length)).toBe(1);
  await expect.poll(() => page.evaluate(() => (window.__ms as Api).postgame.pets().pets.filter((p) => p.id === "bird").length)).toBe(1);
  await enter(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as Api).game.petShopActivity.state().neko.level)).toBe(2);
  for (const id of ["dog", "bird"] as const) expect(await pet(page, id)).toMatchObject({ inRoom: false, doorOpen: 1 });
  await play(page, () => idle(page));
  await clickEnclosure(page, "dog");
  await play(page, async () => (await page.locator(".dialogue:not(.hidden) .en").textContent())?.includes("in the town") ?? false);
  await startTown(page, { keep: true });
  await enter(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as Api).game.petShopActivity.state().neko.level)).toBe(2);
});

test("redrawing replaces the unreleased pet", async ({ page }) => {
  await startTown(page, { cat: true, pets: [...PET_IDS] });
  await enter(page);
  await play(page, () => idle(page));
  const before = (await saved(page, "dog")).art;
  await clickEnclosure(page, "dog");
  await page.locator("[data-test=pet-redraw-yes]").click();
  await play(page, async () => JSON.stringify((await saved(page, "dog")).art) !== JSON.stringify(before), { draw: "dog", colour: "#e53935" });
  expect(await cards(page, "dog")).toBe(1);
});

test("released pets step out, live and interact in town", async ({ page }) => {
  test.setTimeout(180_000);
  type PetsApi = { pets(): { pets: { id: string; x: number; y: number; z: number; mode: string }[]; interactions: { kind: string }[]; staging: unknown }; petsForce(kind: string): boolean };
  const town = () => page.evaluate(() => (window.__ms as unknown as { postgame: PetsApi }).postgame.pets());
  await startTown(page, { cat: true, pets: [...PET_IDS] });
  // Release the dog in the shop, then leave: it steps out of the street door and away from it.
  await enter(page);
  await play(page, () => idle(page));
  await stand(page, petShopLayout.plots.dog.outside);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Open cage");
  await page.keyboard.press("Space");
  await expect.poll(async () => (await saved(page, "dog")).released, { timeout: 60_000 }).toBe(true);
  await leave(page);
  const first = (await town()).pets.find((p) => p.id === "dog")!;
  expect(Math.hypot(first.x - PET_SHOP.door.x, first.z - PET_SHOP.door.z), "starts at the street door").toBeLessThan(1.5);
  await expect.poll(async () => {
    const d = (await town()).pets.find((p) => p.id === "dog")!;
    return Math.hypot(d.x - PET_SHOP.door.x, d.z - PET_SHOP.door.z);
  }, { timeout: 20_000 }).toBeGreaterThan(1.5);

  // All four in town: each kind keeps to its element, exactly one card each.
  await page.evaluate(() => {
    const g = (window.__ms as Api).game;
    for (const id of ["dog", "cat", "bird", "snake"] as const) g.save.postgame.pets[id].released = true;
    g.persist();
  });
  await startTown(page, { keep: true });
  const seen: Record<string, { high: boolean; low: boolean }> = {};
  await expect.poll(async () => {
    const s = await town();
    expect(s.pets.map((p) => p.id).sort()).toEqual(["bird", "cat", "dog", "snake"]);
    for (const p of s.pets) {
      const k = (seen[p.id] ??= { high: false, low: false });
      if (p.y > 0.5) k.high = true;
      if (p.y < 0.3) k.low = true;
    }
    return !!seen.bird?.high && !!seen.dog?.low && !!seen.snake?.low;
  }, { timeout: 30_000, intervals: [250] }).toBe(true);
  expect(seen.dog.high, "the dog stays on the ground").toBe(false);
  expect(seen.snake.high, "the snake stays on the ground").toBe(false);

  // Each interaction can be staged and then plays, with normal motion.
  for (const kind of ["dogChasesCat", "catStalksBird", "snakeSurprisesResident", "residentPetsDog"]) {
    await expect.poll(() => page.evaluate((k) => (window.__ms as unknown as { postgame: PetsApi }).postgame.petsForce(k), kind),
      { timeout: 30_000, intervals: [1000] }).toBe(true);
    await expect.poll(async () => (await town()).interactions.some((i) => i.kind === kind), { timeout: 30_000, message: `${kind} plays` }).toBe(true);
  }
});
