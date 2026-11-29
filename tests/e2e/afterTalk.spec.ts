import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";

interface Api {
  game: Game;
  state(): { area: string | null; waiting: string };
}
type Talk = Game["afterTalkState"];
type Who = keyof Game["cast"];

const api = (page: Page) => page.evaluate(() => (window as unknown as { __ms?: Api }).__ms?.state());
const talkState = (page: Page) => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.afterTalkState);
const rewardEvents = (page: Page) => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith("reward:")));

async function townReady(page: Page) {
  await expect.poll(async () => {
    const s = await api(page);
    return s?.area === "town" && s.waiting === "place" && !(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.scripting));
  }, { timeout: 30_000 }).toBe(true);
}

/** Click a person on screen (they may be strolling): poll until they are pickable, then click. */
async function clickPerson(page: Page, who: Who) {
  const point = () => page.evaluate((id) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast[id as Who];
    for (const y of [1.0, 0.7, 1.3]) {
      const p = g.engine.toScreen(c.position.clone().setY(y * (c.look.scale ?? 1)));
      if (!p || p.x < 60 || p.x > innerWidth - 60 || p.y < 110 || p.y > innerHeight - 110) continue;
      const hit = g.engine.pick(p.x, p.y, [c.root]);
      if (hit) return p;
    }
    return null;
  }, who);
  await expect.poll(point, { timeout: 15_000, message: `HARNESS_PRECONDITION_FAILED: ${who} is not on screen` }).not.toBeNull();
  const p = (await point())!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await talkState(page)).npc, { timeout: 5_000 }).toBe(who);
}

/** Bring the player (and the follow camera) next to someone. */
async function standNear(page: Page, who: Who) {
  await page.evaluate((id) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast[id as Who];
    const nav = g.area === "town" ? g.town.nav : g.room.nav;
    const [x, z] = nav.nearestFree(c.position.x + 0.9, c.position.z + 1.3);
    g.player.stop();
    g.player.place(x, z);
  }, who);
  // Wait for the follow camera to stop gliding after the teleport, or the click lands where they were.
  let previous: { x: number; z: number } | null = null;
  await expect.poll(async () => {
    const current = await page.evaluate(() => {
      const p = (window as unknown as { __ms: Api }).__ms.game.engine.camPos;
      return { x: p.x, z: p.z };
    });
    const settled = previous !== null && Math.hypot(current.x - previous.x, current.z - previous.z) < 0.01;
    previous = current;
    return settled;
  }, { timeout: 10_000 }).toBe(true);
}

/** Advance lines; answer by tapping the card for `answer` (mic off). Ends when the talk ends. */
async function finish(page: Page, answer?: string) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const card = answer ? page.locator(".ask .say-card.tappable").filter({ hasText: new RegExp(`^${answer.replace(/[.?]/g, "\\$&")}`) }).first() : null;
  for (let i = 0; i < 60; i++) {
    const s: Talk = await talkState(page);
    if (s.phase === "idle") return;
    if (card && await card.isVisible().catch(() => false)) await card.click().catch(() => {});
    else if (await next.isVisible().catch(() => false)) await next.click().catch(() => {});
    // timed-mechanic: lines type out and the reward card holds ~2 s.
    await page.waitForTimeout(350);
  }
  throw new Error("conversation did not end");
}

test("people in town and in restored places talk; the host's reward comes once, is worn, saved, and New Game clears it", async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=1");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.locator(".dbg-head").click();
  await page.evaluate(() => { (window as unknown as { __ms: Api }).__ms.game.save.settings.mic = false; });
  await townReady(page);

  // Town: a stroller stops, talks, then strolls on.
  const strollers = (await talkState(page)).available as Who[];
  expect(strollers.length, "HARNESS_PRECONDITION_FAILED: restored town has strollers to talk to").toBeGreaterThan(0);
  expect(strollers).not.toContain("taro");
  const who = strollers.includes("yui") ? "yui" : strollers[0];
  await standNear(page, who);
  await clickPerson(page, who);
  await finish(page, who === "yui" ? "Yes, I do." : undefined);
  expect(await rewardEvents(page)).toEqual([]);
  await expect.poll(() => page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.game.cast[id as Who].moving, who),
    { timeout: 20_000, message: "the stroller walks on after the talk" }).toBe(true);

  // The restored store: Ms. Penny's challenge gives the player a pencil hat, once.
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.travelTo("store"))).toBe(true);
  await expect.poll(async () => (await talkState(page)).available.includes("penny"), { timeout: 30_000 }).toBe(true);
  await standNear(page, "penny");
  await clickPerson(page, "penny");
  await finish(page, "Yes, I do.");
  expect((await talkState(page)).earned).toEqual(["pencilHat"]);
  expect(await rewardEvents(page)).toEqual(["reward:pencilHat"]);
  await expect.poll(async () => (await talkState(page)).available.includes("penny"), { timeout: 10_000 }).toBe(true);
  await clickPerson(page, "penny");
  await finish(page, "Yes, I do.");
  expect(await rewardEvents(page)).toEqual(["reward:pencilHat"]);

  // Wardrobe: wear it; it is saved.
  await page.locator("[data-test=wardrobe]").click();
  await page.locator("[data-reward=pencilHat]").click();
  await expect(page.locator("[data-reward=pencilHat]")).toHaveAttribute("aria-pressed", "true");
  await page.reload(); // go=1 resumes the save straight into town
  await townReady(page);
  expect(await talkState(page)).toMatchObject({ earned: ["pencilHat"], worn: ["pencilHat"] });

  // New Game: everything from the old save goes, settings stay.
  await page.goto("/?e2e=1&speed=3");
  await page.click("[data-test=start]");
  await page.waitForSelector("[data-test=start]");
  const fresh = await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return { rewards: g.save.rewards, gym: g.save.gym.steps, store: g.save.store.steps, started: g.save.started, mic: g.save.settings.mic,
      window: g.town.windowBroken, onlooker: g.town.windowOnlookerVisible };
  });
  expect(fresh).toMatchObject({ rewards: { earned: [], worn: [] }, gym: [], store: [], started: false, mic: false, window: false, onlooker: false });
  expect(errors).toEqual([]);
});
