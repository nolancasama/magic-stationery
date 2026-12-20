/**
 * Leaving any place early, coming back to it, and the two shops that open after the sports festival.
 * MS_SHOTS=<dir> saves the pictures for the visual review.
 */
import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { completePlace, presetSave } from "../../src/game/debug.ts";
import { defaults, type SaveData } from "../../src/game/save.ts";
import type { WordId } from "../../src/recognition/vocab.ts";
import type { PlaceId } from "../../src/world/areas/townLayout.ts";
import { doorInside } from "../../src/world/areas/room.ts";
import { PLACES as TOWN } from "../../src/world/areas/townLayout.ts";
import { DOOR, FRONT_FENCE_Z, GATE_GAP, type P2 } from "../../src/world/areas/zooLayout.ts";
import { answerSentence } from "./englishHelpers.ts";

interface Api {
  game: Game;
  clickSlot(id: string): boolean;
  drawExample(word: WordId): boolean;
  timing(): { active: boolean; sport: string | null };
}
type Harness = { __ms: Api };
const SETTINGS = { ...defaults().settings, mic: false, music: false, sfx: false };
const PLACES = ["store", "school", "zoo", "market", "gym", "toys", "graphics"] as const;

const read = (page: Page) => page.evaluate(() => {
  const g = (window as unknown as Harness).__ms.game;
  return {
    area: g.area, waiting: g.waitingFor, scripting: g.scripting, fade: (g as unknown as { fade: HTMLElement }).fade.style.opacity,
    store: g.save.store.steps.slice(), school: g.save.school.steps.slice(), gym: g.save.gym.steps.slice(),
    line: g.dialogue.el.classList.contains("hidden") ? null : g.dialogue.el.querySelector(".en")?.textContent ?? ""
  };
});
type State = Awaited<ReturnType<typeof read>>;

async function shot(page: Page, name: string) {
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/${name}.png` });
}

async function start(page: Page, save: SaveData, speed = 5) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`/?e2e=1&speed=${speed}`);
  await page.evaluate((data) => localStorage.setItem("ms.save.v1", JSON.stringify(data)), save);
  await page.reload();
  await page.click("[data-test=continue]");
  await inTown(page);
  return errors;
}

async function inTown(page: Page) {
  await expect.poll(() => read(page), { timeout: 25_000, message: "the child is free in the town" })
    .toMatchObject({ area: "town", waiting: "place", scripting: false, fade: "0" });
}

async function enter(page: Page, place: PlaceId) {
  expect(await page.evaluate((id) => (window as unknown as Harness).__ms.game.travelTo(id), place), `${place} is open`).toBe(true);
  await expect.poll(async () => { const s = await read(page); return s.area === place && s.fade === "0"; }, { timeout: 25_000 }).toBe(true);
}

/** Play on as a student would until `done`; returns every line that was shown. */
async function playUntil(page: Page, label: string, done: (s: State) => boolean | Promise<boolean>, limit = 150_000) {
  const lines: string[] = [];
  await expect.poll(async () => {
    const s = await read(page);
    if (s.line && lines.at(-1) !== s.line) lines.push(s.line);
    if (await done(s)) return true;
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    const card = page.locator("[data-test=complete-next]");
    if (await card.isVisible()) await card.click();
    else if (s.waiting === "ask") await answerSentence(page);
    else if (s.waiting.startsWith("slot:")) {
      await page.evaluate((id) => (window as unknown as Harness).__ms.clickSlot(id), s.waiting.slice(5).split(",")[0]);
    } else if (s.waiting === "draw") {
      await page.evaluate(() => {
        const api = (window as unknown as Harness).__ms;
        const word = (api.game as unknown as { drawingWord: WordId | null }).drawingWord;
        if (word && api.game.draw.isOpen) api.drawExample(word);
      });
    } else if (await next.isVisible()) await next.click({ timeout: 1500 }).catch(() => {});
    return false;
  }, { timeout: limit, intervals: [80], message: `HARNESS_PRECONDITION_FAILED - reached ${label}` }).toBe(true);
  return lines;
}

/** Nothing of the visit is left behind: no bubble, prompt, drawing, held item or loose prop. */
async function expectClean(page: Page) {
  expect(await page.evaluate(() => {
    const g = (window as unknown as Harness).__ms.game;
    const inner = g as unknown as { props: Set<unknown>; unsaved: Set<string> };
    return {
      dialogue: !g.dialogue.el.classList.contains("hidden"), ask: g.asker.open, draw: g.draw.isOpen,
      props: inner.props.size, unsaved: inner.unsaved.size, cutaway: g.cutaway,
      modal: !!document.querySelector("[aria-modal=true]:not([hidden])"),
      scene: g.engine.scene === g.town.scene, player: g.player.root.parent === g.town.scene
    };
  })).toEqual({ dialogue: false, ask: false, draw: false, props: 0, unsaved: 0, cutaway: false, modal: false, scene: true, player: true });
}

async function standAtDoor(page: Page) {
  const inside = await page.evaluate(() => (window as unknown as Harness).__ms.game.room.door);
  await page.evaluate(({ x, z }) => {
    const { game } = (window as unknown as Harness).__ms;
    game.player.stop();
    game.player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, doorInside(inside));
  await expect(page.locator("[data-test=door-leave-shortcut]")).toBeVisible();
}

function openSave(...done: PlaceId[]): SaveData {
  const save = defaults();
  save.started = true;
  save.settings = SETTINGS;
  for (const place of done) completePlace(save, place as never);
  return save;
}

test("every place can be left from its first conversation with the Home button, and entered again", async ({ page }) => {
  test.setTimeout(300_000);
  const save = openSave("store");
  save.store = defaults().store; // the stationery store itself is unfinished too
  save.store.steps = ["pen"];
  const errors = await start(page, save, 3);
  for (const place of PLACES) {
    if (place === "school") {
      // The other places open once the store is done, the two shops after the festival.
      await page.evaluate(([store, gym]) => {
        const g = (window as unknown as Harness).__ms.game;
        Object.assign(g.save.store, store);
        Object.assign(g.save.gym, gym);
      }, [openSave("store").store, { ...defaults().gym }] as const);
    }
    if (place === "toys") await page.evaluate(() => { (window as unknown as Harness).__ms.game.save.gym.steps.push("festival"); });
    for (const visit of [1, 2]) {
      await enter(page, place);
      await expect.poll(async () => { const s = await read(page); return !!s.line || s.waiting !== ""; },
        { timeout: 20_000, message: `${place} has started (visit ${visit})` }).toBe(true);
      await page.locator("[data-test=town]").click();
      const go = page.locator("[data-test=leave-go]");
      if (await go.isVisible()) await go.click();
      await inTown(page);
      await expectClean(page);
    }
    // The old script really ended: nothing speaks or asks in the town afterwards.
    await page.waitForTimeout(700);
    expect(await read(page), place).toMatchObject({ area: "town", waiting: "place", scripting: false, line: null });
  }
  expect(errors).toEqual([]);
});

test("the gym can be left after soccer, asks while Ken is being helped, and goes on where it stopped", async ({ page }) => {
  test.setTimeout(300_000);
  const save = openSave("store");
  save.gym.steps = ["coach"];
  const errors = await start(page, save);
  await enter(page, "gym");
  // A visitor is here and his game is not saved yet: Home asks first, and Stay changes nothing.
  await playUntil(page, "Ken's invitation", (s) => s.line === "Let's play soccer!" || s.waiting === "ask");
  await page.locator("[data-test=town]").click();
  await expect(page.locator("[data-test=leave-stay]")).toBeVisible();
  await shot(page, "leave-confirm");
  await page.click("[data-test=leave-stay]");
  expect((await read(page)).area).toBe("gym");
  await page.locator("[data-test=town]").click();
  await page.click("[data-test=leave-go]");
  await inTown(page);
  await expectClean(page);
  expect((await read(page)).gym).toEqual(["coach"]);

  // Back again: the soccer ball that was drawn is still there, so nothing is drawn twice.
  await enter(page, "gym");
  let drew = false;
  let asked = false;
  await playUntil(page, "the outdoor game", async (s) => {
    drew ||= s.waiting === "draw";
    return page.evaluate(() => (window as unknown as Harness).__ms.game.cutaway);
  });
  expect(drew, "the saved ball is used").toBe(false);
  // The outdoor scene is not cut in half: a wish to leave waits for its end.
  await page.evaluate(() => { void (window as unknown as Harness).__ms.game.requestLeave(); });
  const go = page.locator("[data-test=leave-go]");
  if (await go.isVisible()) { asked = true; await go.click(); }
  expect(asked, "Ken is still being helped").toBe(true);
  expect(await page.evaluate(() => (window as unknown as Harness).__ms.game.cutaway)).toBe(true);
  await playUntil(page, "the exit after the scene", (s) => s.area === "town" && s.waiting === "place" && !s.scripting);
  await inTown(page);
  await expectClean(page);

  await enter(page, "gym");
  await playUntil(page, "soccer is done", (s) => s.gym.includes("soccer") && s.waiting.startsWith("slot:"));
  await standAtDoor(page);
  await shot(page, "gym-after-soccer-door");
  await page.keyboard.press("Space");
  await inTown(page);
  await expectClean(page);
  await shot(page, "gym-after-soccer-town");
  expect((await read(page)).gym).toEqual(["coach", "soccer"]);

  await page.reload();
  await page.click("[data-test=continue]");
  await inTown(page);
  await enter(page, "gym");
  const lines = await playUntil(page, "the next choice", (s) => s.waiting.startsWith("slot:"));
  expect(lines.join(" ")).not.toMatch(/Welcome|soccer/i);
  expect((await read(page)).waiting).not.toContain("soccerBalls");
  await expect(page.locator("[data-test=door-exit]"), "no leave question before the child walks to the door").toBeHidden();
  await shot(page, "gym-returned");
  expect(errors).toEqual([]);
});

test("leaving during a baseball pitch cancels the cutaway without completing baseball", async ({ page }) => {
  test.setTimeout(180_000);
  const save = openSave("store");
  save.gym.steps = ["coach", "soccer", "basketball", "tennis"];
  const errors = await start(page, save);
  await enter(page, "gym");
  await playUntil(page, "an incoming baseball pitch", () => page.evaluate(() => {
    const timing = (window as unknown as Harness).__ms.timing();
    return timing.active && timing.sport === "baseball";
  }));
  await page.evaluate(() => { void (window as unknown as Harness).__ms.game.requestLeave(); });
  const go = page.locator("[data-test=leave-go]");
  await expect(go, "HARNESS_PRECONDITION_FAILED - the unfinished baseball visit asks before leaving").toBeVisible();
  await go.click();
  await inTown(page);
  await expectClean(page);
  expect((await read(page)).gym).not.toContain("baseball");
  expect(await page.evaluate(() => (window as unknown as Harness).__ms.timing().active)).toBe(false);
  await expect(page.locator(".timing-meter")).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("the classroom keeps its desks and chairs when the child leaves, and a drawing can be stopped", async ({ page }) => {
  test.setTimeout(240_000);
  const save = openSave("store");
  save.school.steps = ["arrive"];
  const errors = await start(page, save);
  await enter(page, "school");
  await playUntil(page, "the first drawing", (s) => s.waiting === "draw");
  // Closing the page with ink on it asks; keeping it keeps the ink.
  await expect(page.locator("[data-test=draw-canvas]")).toBeVisible();
  const box = (await page.locator("[data-test=draw-canvas]").boundingBox())!;
  await page.mouse.move(box.x + 200, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 320, box.y + 220, { steps: 6 });
  await page.mouse.up();
  const strokes = () => page.evaluate(() => (window as unknown as Harness).__ms.game.draw.drawing.strokes.length);
  expect(await strokes()).toBe(1);
  await page.click("[data-test=draw-close]");
  await page.click("[data-test=draw-keep]");
  expect(await strokes()).toBe(1);
  await page.click("[data-test=draw-close]");
  await page.click("[data-test=draw-stop]");
  await expect.poll(() => page.evaluate(() => (window as unknown as Harness).__ms.game.draw.isOpen)).toBe(false);
  await page.locator("[data-test=town]").click();
  const go = page.locator("[data-test=leave-go]");
  if (await go.isVisible()) await go.click();
  await inTown(page);
  await expectClean(page);

  await enter(page, "school");
  await playUntil(page, "the desks and chairs", (s) => s.school.includes("desks") && s.waiting.startsWith("slot:"));
  await standAtDoor(page);
  await shot(page, "classroom-partial-door");
  await page.keyboard.press("Space");
  await inTown(page);
  await expectClean(page);
  await enter(page, "school");
  const lines = await playUntil(page, "the next choice", (s) => s.waiting.startsWith("slot:"));
  expect(lines.join(" ")).not.toMatch(/Good morning|desk|chair/i);
  expect(await page.evaluate(() => Object.keys((window as unknown as Harness).__ms.game.save.school.slots).sort())).toEqual(["chairs", "desks"]);
  await expect(page.locator("[data-test=door-exit]"), "no leave question before the child walks to the door").toBeHidden();
  await shot(page, "classroom-returned");
  expect(errors).toEqual([]);
});

test("the festival is the ending, then the Toy Store, the Graphics Shop and the Pet Shop open", async ({ page }) => {
  test.setTimeout(300_000);
  const errors = await start(page, presetSave("festival", SETTINGS));
  const travel = (id: PlaceId) => page.evaluate((place) => (window as unknown as Harness).__ms.game.travelTo(place), id);
  for (const id of ["toys", "graphics"] as const) expect(await travel(id), `${id} waits for the festival`).toBe(false);
  expect((await read(page)).area).toBe("town");
  await enter(page, "gym");
  await playUntil(page, "the festival", (s) => s.gym.includes("festival") && !s.scripting && s.waiting === "");
  await page.locator("[data-test=town]").click();
  const card = page.locator("[data-test=unlock-card]");
  const lines = await playUntil(page, "the new shops", () => card.isVisible());
  expect(lines.filter((l) => l)).toEqual(expect.arrayContaining([
    "Wonderful! You saved Magic Town!", "But wait! Three more shops need your help!", "The Toy Store, Graphics Shop and Pet Shop are now open!"
  ]));
  await expect(card).toContainText("Toy Store");
  await expect(card).toContainText("Graphics Shop");
  await expect(card).toContainText("Pet Shop");
  await page.waitForTimeout(600); // the map camera glides into place behind the card
  await shot(page, "unlock-card");
  expect((await read(page)).area, "the child is not taken anywhere").toBe("town");
  await page.click("[data-test=unlock-next]");
  await inTown(page);
  await page.waitForTimeout(600);
  await shot(page, "unlock-map");
  for (const id of ["toys", "graphics"] as const) {
    await enter(page, id);
    await expect.poll(async () => !!(await read(page)).line).toBe(true);
    await page.locator("[data-test=town]").click();
    const go = page.locator("[data-test=leave-go]");
    if (await go.isVisible()) await go.click();
    await inTown(page);
    await expect(card, "the announcement comes once").toBeHidden();
  }
  expect(errors).toEqual([]);
});

test("the Toy Store pinwheel stands still until the shop is restored, then turns, also after a reload", async ({ page }) => {
  const pinwheel = () => page.evaluate(() => (window as unknown as Harness).__ms.game.town.pinwheelState);
  const frame = async (name: string) => {
    await page.evaluate(() => {
      const { game } = (window as unknown as Harness).__ms;
      const o = game.town.places.toys.group.position;
      game.setTownMap(true);
      game.engine.focus({ x: o.x + 4, y: 5.4, z: 7 }, { x: o.x + 1.4, y: 4.1, z: 0.68 + o.z }, true);
    });
    await page.waitForTimeout(500);
    await shot(page, name);
  };
  const partial = presetSave("done", SETTINGS);
  completePlace(partial, "toys");
  partial.toys.steps = partial.toys.steps.filter((step) => step !== "plush");
  const errors = await start(page, partial, 1);
  const before = await pinwheel();
  expect(before).toMatchObject({ on: false, speed: 0 });
  await frame("pinwheel-still");
  expect((await pinwheel()).angle).toBe(before.angle);

  const full = presetSave("done", SETTINGS);
  completePlace(full, "toys");
  // Seed before the page's own code runs again, so the old game cannot write over it.
  await page.evaluate((data) => localStorage.setItem("ms.save.v1", JSON.stringify(data)), full);
  for (const round of [1, 2]) {
    await page.reload();
    await page.click("[data-test=continue]");
    await inTown(page);
    await expect.poll(async () => (await pinwheel()).speed, { timeout: 10_000, message: `up to speed (load ${round})` }).toBeGreaterThan(1.7);
    const a = (await pinwheel()).angle;
    await page.waitForTimeout(300); // it turns with time
    expect((await pinwheel()).angle).not.toBe(a);
    await frame(`pinwheel-turning-${round}`);
    await page.waitForTimeout(400);
    await shot(page, `pinwheel-turning-${round}b`);
  }
  // Both poles that stood before the bakery are gone; the wire runs on.
  await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    game.engine.focus({ x: -18.6, y: 3.0, z: 11.2 }, { x: -18.6, y: 1.9, z: 3 }, true);
  });
  await page.waitForTimeout(500);
  await shot(page, "bakery");
  expect(errors).toEqual([]);
});

test("the zoo's open entrance: no question on arrival, walk in and back with the keys, return in follow mode", async ({ page }) => {
  const errors = await start(page, openSave("store", "school", "zoo"), 1);
  const passages = await page.evaluateHandle((fenceZ) => {
    type Passage = { start: P2 | null; previous: P2 | null; crossingX: number | null };
    const samples: Record<"entering" | "exiting", Passage> = {
      entering: { start: null, previous: null, crossingX: null },
      exiting: { start: null, previous: null, crossingX: null }
    };
    const { game } = (window as unknown as Harness).__ms;
    const sample = () => {
      const phase = game.area === "zoo" ? game.zoo.gatePassage : null;
      if (phase) {
        const { x, z } = game.player.position;
        const trace = samples[phase];
        trace.start ??= { x, z };
        const previous = trace.previous;
        if (trace.crossingX === null && previous && (previous.z > fenceZ) !== (z > fenceZ)) {
          const fraction = (fenceZ - previous.z) / (z - previous.z);
          trace.crossingX = previous.x + fraction * (x - previous.x);
        }
        trace.previous = { x, z };
      }
      if (samples.exiting.crossingX === null) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return samples;
  }, FRONT_FENCE_Z);
  expect(await page.evaluate(() => (window.__ms as unknown as { clickPlace(id: string): boolean }).clickPlace("zoo"))).toBe(true);
  const at = () => page.evaluate(() => {
    const { x, z } = (window as unknown as Harness).__ms.game.player.position;
    return { x, z };
  });
  await expect.poll(() => page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.area === "zoo" && game.zoo.gatePassage === null && game.canWalk;
  }), {
    timeout: 20_000, message: "HARNESS_PRECONDITION_FAILED - zoo entry finished and keyboard movement is available"
  }).toBe(true);
  await expect.poll(async () => (await read(page)).fade, {
    message: "HARNESS_PRECONDITION_FAILED - the zoo transition has cleared"
  }).toBe("0");
  expect(await page.evaluate(() => (window as unknown as Harness).__ms.game.zooCameraMode)).toBe("follow");
  const inside = doorInside(DOOR);
  const entry = await at();
  expect(entry.x).toBeCloseTo(DOOR.x, 1);
  expect(entry.z).toBeGreaterThan(inside.z - 0.35);
  expect(entry.z).toBeLessThan(FRONT_FENCE_Z);
  // Let the door HUD update on a frame with the transition cleared.
  await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  await expect(page.locator("[data-test=door-exit]")).toBeHidden();

  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  const walk = async (key: string, done: (p: { x: number; z: number }) => boolean) => {
    await page.keyboard.down(key);
    try {
      await expect.poll(async () => done(await at()), { timeout: 15_000, intervals: [50] }).toBe(true);
    } finally {
      await page.keyboard.up(key);
    }
  };
  await walk("w", (p) => p.z < inside.z - 2);
  await expect(page.locator("[data-test=door-exit]")).toBeHidden();
  await walk("s", (p) => p.z > inside.z - 0.45);
  await expect(page.locator("[data-test=door-leave-shortcut]")).toBeVisible();
  await page.keyboard.press("Space");
  await expect.poll(async () => (await read(page)).area, { timeout: 20_000 }).toBe("town");
  const { entering, exiting } = await passages.jsonValue();
  await passages.dispose();
  expect(entering.start, "HARNESS_PRECONDITION_FAILED - the entrance animation was observed").not.toBeNull();
  expect(exiting.start, "HARNESS_PRECONDITION_FAILED - Space triggered the gate exit animation").not.toBeNull();
  expect(entering.start!.z).toBeGreaterThan(FRONT_FENCE_Z);
  expect(exiting.start!.z).toBeLessThan(FRONT_FENCE_Z);
  for (const [action, passage] of [["entering", entering], ["exiting", exiting]] as const) {
    expect(passage.crossingX, `the player crosses the fence line when ${action}`).not.toBeNull();
    expect(passage.crossingX).toBeGreaterThan(GATE_GAP.minX);
    expect(passage.crossingX).toBeLessThan(GATE_GAP.maxX);
  }
  const out = await at();
  expect(Math.hypot(out.x - TOWN.zoo.door.x, out.z - TOWN.zoo.door.z), "outside the town's zoo gate").toBeLessThan(1.2);
  await expect.poll(async () => (await read(page)).waiting, {
    timeout: 20_000, message: "HARNESS_PRECONDITION_FAILED - town is ready after the zoo gate exit"
  }).toBe("place");
  expect(await page.evaluate(() => (window.__ms as unknown as { clickPlace(id: string): boolean }).clickPlace("zoo"))).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.area === "zoo" && game.zoo.gatePassage === null && game.canWalk && game.waitingFor === "slot:";
  }), {
    timeout: 20_000, message: "HARNESS_PRECONDITION_FAILED - returning through the open zoo entrance reached free roam"
  }).toBe(true);
  expect(await page.evaluate(() => (window as unknown as Harness).__ms.game.zooCameraMode)).toBe("follow");
  expect(errors).toEqual([]);
});
