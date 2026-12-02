import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";

interface Api {
  game: Game;
  state(): { area: string | null; waiting: string; townGuide: Game["townGuideState"] };
}

async function waitForTown(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const api = (window as unknown as { __ms?: Api }).__ms;
    return api?.state().area === "town" && api.state().waiting === "place" && !api.game.scripting;
  }), { timeout: 20_000 }).toBe(true);
}

async function nextLine(page: Page) {
  const next = page.locator("[data-test=next]");
  await expect(next).not.toHaveClass(/ghost/);
  await next.click();
}

async function clickTaro(page: Page, distance = 1.4) {
  // Bring the follow camera near the real NPC without invoking the talk handler.
  await page.evaluate((distance) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const p = g.cast.taro.position;
    const [x, z] = g.town.nav.nearestFree(p.x, p.z + distance);
    g.player.stop();
    g.player.place(x, z);
  }, distance);
  // Wait for follow-camera damping after teleporting, independently of Taro's walk.
  let previous: { x: number; z: number } | null = null;
  await expect.poll(async () => {
    const current = await page.evaluate(() => {
      const p = (window as unknown as { __ms: Api }).__ms.game.engine.camPos;
      return { x: p.x, z: p.z };
    });
    const settled = previous !== null && Math.hypot(current.x - previous.x, current.z - previous.z) < 0.02;
    previous = current;
    return settled;
  }).toBe(true);
  if (distance === 4) {
    // Reset the distance after camera settling, during which Taro may stroll.
    await page.evaluate(() => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      const p = g.cast.taro.position;
      for (const angle of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
        const x = p.x + Math.sin(angle) * 4, z = p.z + Math.cos(angle) * 4;
        if (g.town.nav.collides(x, z, g.player.radius)) continue;
        g.player.place(x, z);
        return;
      }
      throw new Error("No free distant approach spot for Taro");
    });
  }
  const point = () => page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const taro = g.cast.taro;
    for (const y of [0.7, 1, 1.3]) {
      const p = g.engine.toScreen(taro.position.clone().setY(y));
      if (!p || p.x < 50 || p.x > innerWidth - 50 || p.y < 100 || p.y > innerHeight - 100) continue;
      const hit = g.engine.pick(p.x, p.y, [...g.town.pickables, taro.root]);
      for (let object = hit?.object; object; object = object.parent ?? undefined) {
        if (object === taro.root) return p;
      }
    }
    return null;
  });
  // Taro keeps strolling: aim again until the pointer is really on him, not at where he was.
  let p: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    p = await point();
    if (!p) return "Taro is outside the follow camera";
    await page.mouse.move(p.x, p.y);
    return page.locator(".scene-canvas").evaluate((el) => new Promise<string>((done) =>
      requestAnimationFrame(() => requestAnimationFrame(() => done(getComputedStyle(el).cursor)))));
  }, { intervals: [50, 100] }).toBe("pointer");
  if (distance === 4) {
    const actualDistance = await page.evaluate(() => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      return g.player.position.distanceTo(g.cast.taro.position);
    });
    expect(actualDistance).toBeGreaterThan(3.5);
    expect(actualDistance).toBeLessThan(4.5);
  }
  await page.mouse.click(p!.x, p!.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state().townGuide.talk)).toBe("talking");
  const stopped = await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state().townGuide);
  expect(stopped.moving).toBe(false);
  await expect(page.locator(".dialogue")).not.toHaveClass(/hidden/, { timeout: 15_000 });
  const arrived = await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return { distance: g.player.position.distanceTo(g.cast.taro.position), position: g.townGuideState.position };
  });
  expect(arrived.position).toEqual(stopped.position);
  expect(arrived.distance).toBeLessThanOrEqual(1.6);
}

async function waitForWandering(page: Page) {
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state().townGuide.talk)).toBe("idle");
  const start = await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state().townGuide.position);
  await expect.poll(() => page.evaluate((start) => {
    const guide = (window as unknown as { __ms: Api }).__ms.state().townGuide;
    return guide.moving && Math.hypot(guide.position.x - start.x, guide.position.z - start.z) > 0.3;
  }, start), { timeout: 20_000 }).toBe(true);
}

test("Taro is available before the store and resumes strolling after his directions", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=1");
  await expect(page.locator(".dialogue .en")).toContainText("The town has been erased!");
  await nextLine(page);
  await expect(page.locator(".dialogue .en")).toContainText("Let's go to the Stationery Store!");
  await nextLine(page);
  await waitForTown(page);
  await page.locator(".dbg-head").click();
  await clickTaro(page, 4);
  await expect(page.locator(".dialogue .en")).toHaveText("Hi! Let's go to the stationery store!");
  await expect(page.locator(".dialogue .ja")).toHaveText("ぶんぼうぐやに いこう！");
  await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    g.hud.onTalkTaro?.();
    g.hud.onTalkTaro?.();
  });
  await nextLine(page);
  await expect(page.locator(".dialogue .en")).toHaveText("You need a magic pen!");
  await nextLine(page);
  await waitForWandering(page);
  await waitForTown(page);
  await clickTaro(page);
  await expect(page.locator(".dialogue .en")).toHaveText("Hi! Let's go to the stationery store!");
  // Exercise a scene transition while say() is waiting, without resolving placeWait.
  await page.evaluate(() => { (window as unknown as { __ms: Api }).__ms.game.enterRoom("store"); });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state().townGuide.talk)).toBe("idle");
  await expect(page.locator(".dialogue")).toHaveClass(/hidden/);
  expect(errors).toEqual([]);
});

test("middle choices are optional, preserve movement, and leave map quick travel working", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=1");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Shop done (free middle)", exact: true }).click();
  await waitForTown(page);
  await page.locator(".dbg-head").click();
  await page.evaluate(() => { (window as unknown as { __ms: Api }).__ms.game.save.settings.mic = false; });
  await clickTaro(page);
  await expect(page.locator(".dialogue .en")).toHaveText("Where do you want to go?");
  await nextLine(page);
  const choices = page.locator("[data-test=guide-choices]");
  await expect(choices.locator("button[data-place]")).toHaveCount(3);
  await choices.locator('[data-place="zoo"]').click();
  await expect(page.locator("[data-test=objective]")).toContainText("Let's help the zoo!");
  await expect(page.locator(".dialogue .en")).toHaveText("Let's help the zoo!");
  await nextLine(page);
  await waitForWandering(page);

  await clickTaro(page);
  await expect(page.locator(".dialogue .en")).toHaveText("Where do you want to go?");
  await nextLine(page);
  await choices.getByRole("button", { name: /Bye!/ }).click();
  await waitForTown(page);
  await expect(choices).toHaveCount(0);
  await expect(page.locator("[data-test=objective]")).toContainText("Let's help the zoo!");

  // Put the player in the open street so movement is independent of Taro's position.
  const start = await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    g.player.place(-2, 7.6);
    return { x: g.player.position.x, z: g.player.position.z };
  });
  await page.keyboard.down("d");
  try {
    await expect.poll(() => page.evaluate((start) => {
      const p = (window as unknown as { __ms: Api }).__ms.game.player.position;
      return Math.hypot(p.x - start.x, p.z - start.z);
    }, start)).toBeGreaterThan(0.4);
  } finally {
    await page.keyboard.up("d");
  }
  await page.locator("[data-test=map]").click();
  await expect(page.locator("[data-test=map]")).toHaveAttribute("aria-pressed", "true");
  // Pick the actual building on the overview rather than resolving placeWait through the harness.
  await expect.poll(() => page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const p = g.engine.toScreen(g.town.places.store.hotspot.position);
    return p ? g.engine.pick(p.x, p.y, g.town.pickables)?.object.userData.place : null;
  })).toBe("store");
  const store = await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return g.engine.toScreen(g.town.places.store.hotspot.position);
  });
  if (!store) throw new Error("Store is outside the town map");
  await page.mouse.click(store.x, store.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state().area), { timeout: 15_000 }).toBe("store");
  expect(errors).toEqual([]);
});

test("a town ground click walks, but a building click enters directly", async ({ page }) => {
  await page.goto("/?e2e=1&debug=1&go=1&speed=1");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Shop done (free middle)", exact: true }).click();
  await waitForTown(page);
  await page.locator(".dbg-head").click();
  const ground = await page.evaluate(() => {
    const { game } = window.__ms as unknown as Api;
    const target = game.player.position.clone().set(-4, 0, 6);
    const point = game.engine.toScreen(target);
    return point && !game.townMap && !game.town.nav.collides(target.x, target.z, game.player.radius) &&
      !game.engine.pick(point.x, point.y, [...game.town.pickables, game.cast.taro.root]) &&
      game.engine.pick(point.x, point.y, [game.town.ground]) ? point : null;
  });
  expect(ground, "HARNESS_PRECONDITION_FAILED: ground click must land in the open street").not.toBeNull();
  await page.mouse.click(ground!.x, ground!.y);
  await expect.poll(() => page.evaluate(() => {
    const { game } = window.__ms as unknown as Api;
    return Math.hypot(game.player.position.x + 4, game.player.position.z - 6);
  })).toBeLessThan(0.2);
  const building = () => page.evaluate(() => {
    const { game } = window.__ms as unknown as Api;
    const { player, town, engine } = game;
    const { door, hotspot } = town.places.store;
    const point = engine.toScreen(hotspot.position);
    return point && !game.townMap && !player.moving && player.position.distanceTo(player.position.clone().set(door.x, 0, door.z)) > 3 &&
      engine.pick(point.x, point.y, [...town.pickables, game.cast.taro.root])?.object === hotspot ? point : null;
  });
  await expect.poll(building, { message: "HARNESS_PRECONDITION_FAILED: store hotspot must be visible and more than 3m away" }).not.toBeNull();
  const point = (await building())!;
  await page.evaluate(() => {
    const { game } = window.__ms as unknown as Api;
    game.engine.canvas.addEventListener("pointerdown", () => {
      const start = game.player.position.clone();
      const result = { moved: 0, enteredAt: 0 };
      const started = performance.now();
      const sample = () => {
        if (game.area === "town" && performance.now() - started < 1500) {
          result.moved = Math.max(result.moved, game.player.position.distanceTo(start));
          requestAnimationFrame(sample);
        } else if (game.events.includes("enter:store")) result.enteredAt = performance.now() - started;
      };
      Object.assign(window, { townEntry: result });
      requestAnimationFrame(sample);
    }, { once: true });
  });
  await page.mouse.click(point.x, point.y);
  const entry = () => page.evaluate(() => (window as unknown as { townEntry?: { enteredAt: number; moved: number } }).townEntry);
  await expect.poll(async () => (await entry())?.enteredAt ?? 0, { timeout: 1700 }).toBeGreaterThan(0);
  const result = (await entry())!;
  expect(result.enteredAt).toBeLessThan(1500);
  expect(result.moved).toBeLessThan(0.05);
});
