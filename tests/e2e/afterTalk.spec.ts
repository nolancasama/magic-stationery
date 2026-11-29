import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";

interface Api {
  game: Game;
  state(): { area: string | null; waiting: string };
}
type Talk = Game["afterTalkState"];

const talkState = (page: Page) => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.afterTalkState);

async function enterRestoredStore(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const api = (window as unknown as { __ms?: Api }).__ms;
    return api?.state().area === "town" && api.state().waiting === "place" && !api.game.scripting;
  }), { timeout: 20_000 }).toBe(true);
  // Quick travel runs the level script, which brings the store's shoppers back.
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.travelTo("store"))).toBe(true);
  // The restored store's opening walk is scripted; talks open once it ends and shoppers stroll.
  const gates = () => page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game as unknown as Record<string, unknown> & Game;
    return JSON.stringify({
      area: g.area, place: (g as unknown as { place: string }).place, scripting: g.scripting, inLevelRoom: g["inLevelRoom"],
      fade: (g["fade"] as HTMLElement).style.opacity, dialogueHidden: (g.dialogue.el as HTMLElement).classList.contains("hidden"),
      ambient: [...(g["ambient"] as Map<string, unknown>).keys()], steps: g.save.store.steps,
      parents: Object.fromEntries(Object.entries(g.cast).map(([id, c]) => [id, c.root.parent === g.room?.scene ? "room" : c.root.parent ? "other" : "none"]))
    });
  });
  try {
    await expect.poll(async () => (await talkState(page)).available.length, { timeout: 30_000 }).toBeGreaterThan(0);
  } catch {
    throw new Error(`HARNESS_PRECONDITION_FAILED: no talkable shopper in the restored store ${await gates()}`);
  }
}

/** Stand next to the first talkable shopper and press the talk bubble. */
async function talk(page: Page) {
  // The talker farthest from the door: standing by the door opens the "leave?" bubble instead.
  const id = await page.evaluate((ids) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const d = g.room.door;
    const far = (who: string) => g.cast[who as keyof Game["cast"]].position.distanceTo(g.player.position.clone().set(d.x, 0, d.z));
    return [...ids].sort((a, b) => far(b) - far(a))[0];
  }, (await talkState(page)).available);
  await page.evaluate((who) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast[who as keyof Game["cast"]];
    c.stop();
    const [x, z] = g.room.nav.nearestFree(c.position.x + 1.0, c.position.z + 0.4);
    g.player.stop();
    g.player.place(x, z);
  }, id);
  const bubble = page.locator(".talk-bubble:not([hidden]) button");
  await expect(bubble, "HARNESS_PRECONDITION_FAILED: talk bubble did not appear next to the shopper").toBeVisible({ timeout: 10_000 });
  await bubble.click();
  await expect.poll(async () => (await talkState(page)).phase).not.toBe("idle");
  return id;
}

/** Advance lines; answer the question by tapping the right card (mic off). Ends when the talk ends. */
async function finish(page: Page, answer: string) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const card = page.locator(".ask .say-card.tappable").filter({ hasText: new RegExp(`^${answer.replace(/[.?]/g, "\\$&")}`) }).first();
  for (let i = 0; i < 40; i++) {
    const s: Talk = await talkState(page);
    if (s.phase === "idle") return;
    if (await card.isVisible().catch(() => false)) await card.click().catch(() => {});
    else if (await next.isVisible().catch(() => false)) await next.click().catch(() => {});
    // timed-mechanic: lines type out and the reward card holds 2.4 s.
    await page.waitForTimeout(400);
  }
  throw new Error("after-talk did not end");
}

test("restored places: talk to a shopper, earn the reward once, keep it after reload, wear it", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=1");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Shop done (free middle)", exact: true }).click();
  await page.locator(".dbg-head").click();
  await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    g.save.settings.mic = false;
  });
  await enterRestoredStore(page);

  // First talk: the store's first exchange is a question; a right answer unlocks the badge.
  // The store's exchanges in order: "Do you have a pencil?" then "Do you have a pen?".
  await talk(page);
  await finish(page, "Yes, I do. Here you are.");
  let s = await talkState(page);
  expect(s.earned).toEqual(["pencilBadge"]);
  const rewards = () => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith("reward:")));
  expect(await rewards()).toEqual(["reward:pencilBadge"]);

  // Talking again never unlocks a second reward.
  await expect.poll(async () => (await talkState(page)).available.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await talk(page);
  await finish(page, "Yes, I do.");
  s = await talkState(page);
  expect(s.earned).toEqual(["pencilBadge"]);
  expect(await rewards()).toEqual(["reward:pencilBadge"]);

  // The reward is saved; the wardrobe toggles wearing it and that is saved too.
  await page.reload(); // go=1 resumes the save straight into town
  await expect.poll(() => page.evaluate(() => (window as unknown as { __ms?: Api }).__ms?.state().area), { timeout: 20_000 }).toBe("town");
  s = await talkState(page);
  expect(s.earned).toEqual(["pencilBadge"]);
  await page.locator("[data-test=wardrobe]").click();
  const item = page.locator("[data-reward=pencilBadge]");
  await expect(item).toHaveAttribute("aria-pressed", "false");
  await item.click();
  await expect(page.locator("[data-reward=pencilBadge]")).toHaveAttribute("aria-pressed", "true");
  expect((await talkState(page)).worn).toEqual(["pencilBadge"]);
  await page.reload(); // go=1 resumes the save straight into town
  await expect.poll(async () => (await talkState(page)).worn, { timeout: 20_000 }).toEqual(["pencilBadge"]);
  expect(errors).toEqual([]);
});
