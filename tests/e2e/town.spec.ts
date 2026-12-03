import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { completePlace } from "../../src/game/debug.ts";
import { defaults, type ToySave } from "../../src/game/save.ts";
import { doorInsideX } from "../../src/world/areas/room.ts";

interface Api {
  game: Game;
  state(): { area: string | null; waiting: string; townGuide: Game["townGuideState"] };
  clickSlot(id: string): boolean;
  drawExample(word: "panda"): boolean;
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

const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;
const navShot = (page: Page, name: string) => page.screenshot({ path: `.ai/s2-shots/nav/${name}.png` });
const doorState = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.doorShortcutState);

async function setUpToyVisit(page: Page) {
  const save = defaults();
  save.started = true;
  save.settings.mic = false;
  completePlace(save, "store");
  await page.addInitScript((save) => localStorage.setItem("ms.save.v1", JSON.stringify(save)), save);
  await page.goto("/?e2e=1&debug=1&go=1&speed=3");
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api | undefined)?.state()), {
    timeout: 20_000, message: precondition("town is ready for travel")
  }).toMatchObject({ area: "town", waiting: "place" });
}

async function standAtEntrance(page: Page, place: "toys" | "store", offset: number) {
  await page.evaluate(({ place, offset }) => {
    const { game } = window.__ms as unknown as Api;
    const { door } = game.town.places[place];
    game.player.stop();
    game.player.place(door.x, door.z + offset);
  }, { place, offset });
  // The door shortcut reads the last frame's movement; let a frame pass so the teleport is not a "walk".
  await page.waitForFunction(() => {
    const move = (window.__ms as unknown as { game: { townMovement: { x: number; y: number } } }).game.townMovement;
    return move.x === 0 && move.y === 0;
  });
}

async function cameraSettled(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const { engine } = (window.__ms as unknown as Api).game;
    return engine.camPos.distanceTo(engine.goalPos);
  }), { message: precondition("camera reached its view") }).toBeLessThan(0.05);
}

test("Space enters an unlocked door, and one finished toy survives leaving by Space and Home", async ({ page }) => {
  test.setTimeout(120_000);
  await setUpToyVisit(page);
  const prompt = page.locator("[data-test=door-enter]");
  await standAtEntrance(page, "store", 0.8);
  await expect(prompt, precondition("Stationery Store entrance is framed")).toBeVisible();
  await expect(prompt).toContainText("Stationery Store");
  await cameraSettled(page);
  await navShot(page, "store-space-enter");

  await standAtEntrance(page, "toys", 0.8);
  await expect.poll(async () => (await doorState(page)).entrance).toBe("toys");
  await expect(prompt).toContainText("Space — Enter");
  await expect(prompt).toContainText("スペースキーで はいる");
  await cameraSettled(page);
  await navShot(page, "toys-space-enter");

  await standAtEntrance(page, "toys", 1.4);
  await expect.poll(async () => (await doorState(page)).entrance).toBe("toys");
  await standAtEntrance(page, "toys", 1.8);
  await expect(prompt).toBeHidden();
  await standAtEntrance(page, "toys", 1.4);
  await expect(prompt).toBeHidden();
  await standAtEntrance(page, "toys", 0.8);
  await expect(prompt).toBeVisible();
  await page.keyboard.down("d");
  try {
    await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.player.moving), {
      intervals: [20], message: precondition("the player is walking past the door")
    }).toBe(true);
    await expect(prompt, precondition("the prompt is still up during the pass")).toBeVisible();
    await page.keyboard.press("Space");
    expect(await page.evaluate(() => (window.__ms as unknown as Api).state().waiting)).toBe("place");
  } finally {
    await page.keyboard.up("d");
  }
  await standAtEntrance(page, "toys", 0.8);
  await expect(prompt).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new KeyboardEvent("keydown", { code: "Space", key: " ", repeat: true })));
  expect(await page.evaluate(() => (window.__ms as unknown as Api).state().waiting)).toBe("place");
  await page.keyboard.press("Space");

  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const intro = page.locator(".dialogue:not(.hidden) .en").filter({ hasText: "Hello! Welcome to my toy store!" });
  await expect(intro, precondition("initial entry played Tomo's introduction")).toBeVisible({ timeout: 15_000 });
  await expect(next).toBeVisible();
  await page.keyboard.press("Space");
  await expect(page.locator(".dialogue:not(.hidden) .en")).toHaveText("Oh no! My toys are missing!");

  const choosing = () => page.evaluate(() => {
    const { game } = window.__ms as unknown as Api;
    return game.area === "toys" && !game.scripting && game.waitingFor.startsWith("slot:") &&
      game.waitingFor.split(/[,:]/).includes("plush");
  });
  await expect.poll(async () => {
    if (await choosing()) return true;
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 20_000, message: precondition("all first-order displays are available") }).toBe(true);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).clickSlot("plush"))).toBe(true);

  const stage = page.locator("[data-test=toy-stage]");
  const done = stage.locator("[data-test=toy-done]");
  const finishDrawing = page.locator("[data-test=draw-finish]");
  const draw = page.locator(".draw-head .title .word");
  const answer = (phrases: string[]) => page.locator(phrases.map((phrase) =>
    `.ask:not(.hidden) .say-card.tappable[data-phrase="${phrase}"]`).join(", "));
  const orderAnswer = answer(["whatAnimalDoYouWant", "yesItCan", "jump"]);
  await expect.poll(async () => {
    if (await stage.getByText("Well done!", { exact: false }).isVisible()) return true;
    if (await orderAnswer.isVisible()) await orderAnswer.click();
    else if (await finishDrawing.isVisible() && await page.evaluate(() => (window.__ms as unknown as Api).game.waitingFor === "draw")) {
      await expect(draw).toHaveText("panda");
      expect(await page.evaluate(() => (window.__ms as unknown as Api).drawExample("panda"))).toBe(true);
    } else if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 40_000, message: precondition("the plush was drawn and its three commands completed") }).toBe(true);
  await done.click();
  const handoffAnswer = answer(["hereYouAre", "youreWelcome"]);
  await expect.poll(async () => {
    if (await choosing()) return true;
    if (await handoffAnswer.isVisible()) await handoffAnswer.click();
    else if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 20_000, message: precondition("the customer took the plush and the shop returned to idle") }).toBe(true);
  const persistedToys = () => page.evaluate(() => JSON.parse(localStorage.getItem("ms.save.v1") ?? "{}").toys as ToySave);
  const completed = await persistedToys();
  expect(completed.steps).toEqual(["toyIntro", "plush"]);
  expect(completed.designs.plush).toHaveLength(1);

  const inside = await page.evaluate(() => (window.__ms as unknown as Api).game.room.door);
  await page.evaluate(({ x, z }) => {
    const { game } = window.__ms as unknown as Api;
    game.player.stop();
    game.player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x: doorInsideX(inside), z: inside.z });
  const leave = page.locator("[data-test=door-leave-shortcut]");
  await expect(leave, precondition("inside door bubble is open")).toBeVisible();
  await expect(leave).toContainText("Space — Leave");
  await expect(leave).toContainText("スペースキーで でる");
  await cameraSettled(page);
  await navShot(page, "toys-space-leave");
  await page.keyboard.press("Space");
  await waitForTown(page);

  for (const visit of [1, 2]) {
    await expect(prompt, precondition(`outside the Toy Store before revisit ${visit}`)).toBeVisible();
    await page.keyboard.press("Space");
    // Intro waits for input. Reaching the chooser without advancing lines proves it was skipped.
    await expect.poll(choosing, { timeout: 15_000 }).toBe(true);
    expect(await persistedToys()).toEqual(completed);
    expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.toys)).toEqual(completed);
    if (visit === 1) {
      await page.locator("[data-test=town]").click();
      await waitForTown(page);
      await page.locator("[data-test=town]").blur();
    }
  }
});

test("capture the Toy Store roof pinwheel from the street, at an angle, and on the map", async ({ page }) => {
  await setUpToyVisit(page);
  const map = page.locator("[data-test=map]");
  await map.click();
  await expect(map, precondition("the town map is open")).toHaveAttribute("aria-pressed", "true");
  await cameraSettled(page);
  await navShot(page, "roof-pinwheel-map");

  // Keep the map's static camera while framing the same roof from two street-side angles.
  for (const [name, x, y, z] of [["street", 1.4, 1.65, 8], ["angled", 5, 6, 7]] as const) {
    await page.evaluate(({ x, y, z }) => {
      const { game } = window.__ms as unknown as Api;
      const origin = game.town.places.toys.group.position;
      game.engine.focus({ x: origin.x + x, y, z: origin.z + z },
        { x: origin.x + 1.4, y: 4.1, z: origin.z + 0.68 }, true);
    }, { x, y, z });
    await cameraSettled(page);
    await navShot(page, `roof-pinwheel-${name}`);
  }
});
