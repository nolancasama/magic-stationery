import { expect, test, type Page } from "@playwright/test";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { defaultPage, lostBalloon } from "../../src/game/story/lostBalloon.ts";
import { doorInside } from "../../src/world/areas/room.ts";

type Api = typeof window.__ms & { game: Game; clickPlace(id: string): boolean; drawExample(w: string, c?: string): boolean; drawStrokes(d: unknown): void };
const precondition = (m: string) => `HARNESS_PRECONDITION_FAILED - ${m}`;
type StoryId = "lostBalloon.v1" | "hungryPanda.v1" | "catAndBird.v1";
type BookState = {
  selectedStory: StoryId | null; phase: string; reading: boolean; shelf: boolean; shelfStories: StoryId[]; kids: number;
  shelfBoxes: { id: StoryId; minX: number; maxX: number; minY: number; maxY: number }[];
  browsing: { spread: number; busy: boolean } | null;
};
const WORDS = ["rabbit", "balloon", "tree", "bird", "panda", "monkey", "banana", "cat"];
const COLOURS: Record<string, string> = { rabbit: "#8d6e63", balloon: "#e53935", tree: "#43a047", bird: "#1e88e5", panda: "#333333", monkey: "#8d6e63", banana: "#fdd835", cat: "#fb8c00" };
const STORIES = [
  ["lostBalloon.v1", "The Lost Balloon", "なくした ふうせん"],
  ["hungryPanda.v1", "The Hungry Panda", "はらぺこ パンダ"],
  ["catAndBird.v1", "The Cat and the Bird", "ねこと とり"]
] as const;

async function start(page: Page, keep = false, townCount?: string) {
  if (!keep) {
    const save = defaults();
    save.started = true;
    save.settings.mic = false;
    for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
    if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
    await page.addInitScript((save) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ms.save.v1", JSON.stringify(save)); sessionStorage.setItem("seeded", "1"); } }, save);
  }
  await page.goto("/?e2e=1&speed=4");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("town ready") }).toBe(true);
  // The town label over the Bookstore counts finished stories too (2026-12-07).
  if (townCount) await expect(page.locator(".place-label", { hasText: "Bookstore" }).locator(".prog")).toHaveText(`★ ${townCount}`);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).clickPlace("books"))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__ms.state().area), { timeout: 20_000 }).toBe("books");
}

const bookState = (page: Page) => page.evaluate(() => (window.__ms as unknown as { postgame: { book: { state(): BookState } } }).postgame.book.state());
const bookstore = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bookstore);
const bs = (page: Page, id: StoryId = "lostBalloon.v1") => page.evaluate((id) => {
  const store = (window.__ms as unknown as Api).game.save.postgame.bookstore;
  const story = store.stories[id];
  if (!story) throw new Error(`HARNESS_PRECONDITION_FAILED - ${id} has been selected`);
  return { ...story, restored: store.restored };
}, id);

async function chooseStory(page: Page, id: StoryId) {
  const card = page.locator(`[data-test="book-story-${id}"]`);
  await play(page, () => card.isVisible(), { timeout: 30_000 });
  for (const [story, en, ja] of STORIES) {
    const option = page.locator(`[data-test="book-story-${story}"]`);
    await expect(option, precondition(`the chooser offers ${en}`)).toBeVisible();
    await expect(option).toContainText(en);
    await expect(option).toContainText(ja);
    await expect(option.locator("canvas"), precondition(`${en} has a cover`)).toHaveCount(1);
  }
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/book-chooser-${id}.png` });
  await card.click();
  await expect.poll(async () => (await bookState(page)).selectedStory,
    { message: precondition(`${id} is selected`) }).toBe(id);
}

/** Play the Bookstore until `until`: lines, drawings (each story word), page editor Next, named buttons. */
async function play(page: Page, until: () => Promise<boolean>, o: { buttons?: string[]; editor?: "next" | "cancel"; scribbleFirst?: boolean; timeout?: number } = {}) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  let scribbled = !o.scribbleFirst;
  await expect.poll(async () => {
    if (await until()) return true;
    if (await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen)) {
      const title = (await page.locator(".draw-head .title").textContent()) ?? "";
      const word = WORDS.find((w) => title.toLowerCase().includes(w));
      if (word && !scribbled) {
        scribbled = true;
        const verdictCount = await page.evaluate(() => window.__ms.state().events.filter((e) => e.startsWith("verdict:")).length);
        await page.evaluate(() => (window.__ms as unknown as Api).drawStrokes({ strokes: [{ color: "#333333", points: Array.from({ length: 24 }, (_, i) => [i * 10, (i % 2) * 180]) }] }));
        await expect.poll(() => page.evaluate(() => window.__ms.state().events.filter((e) => e.startsWith("verdict:")).length),
          { message: precondition("the scribble has been judged") }).toBeGreaterThan(verdictCount);
        expect(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen), "a scribble is refused").toBe(true);
        return false;
      }
      if (word) await page.evaluate(([w, c]) => (window.__ms as unknown as Api).drawExample(w, c), [word, COLOURS[word]] as const);
      return false;
    }
    const editor = page.locator(`[data-test=story-page-${o.editor ?? "next"}]`);
    if (await editor.isVisible()) { await editor.click().catch(() => {}); return false; }
    for (const t of o.buttons ?? []) {
      const b = page.locator(`[data-test=${t}]`);
      if (await b.isVisible()) { await b.click().catch(() => {}); return false; }
    }
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: o.timeout ?? 120_000, intervals: [200, 300], message: precondition("the Bookstore reaches the requested interaction state") }).toBe(true);
}

/** Walk-out as a child does it: at the door, Space. */
async function leaveByDoor(page: Page) {
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).state().waiting !== "ask" && !(window.__ms as unknown as Api).game.asker.open), { timeout: 20_000 }).toBe(true);
  const door = await page.evaluate(() => (window.__ms as unknown as Api).game.room.door);
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, doorInside(door));
  // Ms. Shiori may still have a line to say.
  await play(page, () => page.locator("[data-test=door-leave-shortcut]").isVisible(), { timeout: 30_000 });
  await page.keyboard.press("Space");
  await expect.poll(() => page.evaluate(() => window.__ms.state().area), { timeout: 20_000 }).toBe("town");
}

/** The room card counts finished stories and the completed alphabet book. */
const hudCount = (page: Page) => page.locator(".hud-place .pips .count");

test("illustrate, leave and resume, Reading Time restores once, browse and redraw after reload", async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel)).toBeCloseTo(0.1);
  await chooseStory(page, "lostBalloon.v1");

  // Pages 1 and 2 (the rabbit drawn once after a refused scribble, then the balloon).
  await play(page, async () => (await bs(page)).pages[1].done, { scribbleFirst: true });
  let s = await bs(page);
  expect(Object.keys(s.art).sort()).toEqual(["balloon", "rabbit"]);
  expect(s.pages[1].items.map((i) => i.ref).sort()).toEqual(["balloon", "rabbit"]);
  // Stop on page 3 (back to the chooser, still in the shop) and come back later.
  await play(page, () => page.locator('[data-test="book-story-lostBalloon.v1"]').isVisible(), { editor: "cancel" });
  await expect(page.locator('[data-test="book-story-lostBalloon.v1"]')).toContainText(/in progress/i);
  await start(page, true);
  await play(page, () => page.locator('[data-test="book-story-lostBalloon.v1"]').isVisible(), { timeout: 30_000 });
  await expect(page.locator('[data-test="book-story-lostBalloon.v1"]')).toContainText(/in progress/i);
  await chooseStory(page, "lostBalloon.v1");
  s = await bs(page);
  expect(s.pages.map((p) => p.done)).toEqual([true, true, false, false, false]);

  // Finish the book; Reading Time runs to the end; restoration happens once.
  await play(page, async () => (await bs(page)).restored, { buttons: ["book-finished"], timeout: 240_000 });
  s = await bs(page);
  expect(s.finished).toBe(true);
  expect(Object.keys(s.art).sort()).toEqual(["balloon", "bird", "rabbit", "tree"]);
  expect(s.pages.every((p) => p.done)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel), { timeout: 20_000 }).toBe(1);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as { postgame: { book: { state(): { reading: boolean; shelf: boolean; kids: number } } } }).postgame.book.state()), { timeout: 20_000 })
    .toEqual(expect.objectContaining({ reading: false, shelf: true, kids: 0 }));
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels.bookstore)).toBeCloseTo(0.1); // the town updates on return
  await play(page, () => page.locator("[data-test=book-back-room]").isVisible(), { timeout: 30_000 });
  await page.locator("[data-test=book-back-room]").click();

  // Out through the door, the first time after finishing: the town announces it and then lets go.
  await leaveByDoor(page);
  await expect(page.locator(".dialogue:not(.hidden) .en")).toContainText("The Bookstore is back in colour!", { timeout: 20_000 });
  await play(page, () => page.evaluate(() => {
    const a = window.__ms as unknown as Api;
    return a.state().waiting === "place" && !a.game.scripting && a.game.dialogue.el.classList.contains("hidden");
  }));
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels.bookstore)).toBe(1);
  const at = () => page.evaluate(() => { const { x, z } = (window.__ms as unknown as Api).game.player.position; return { x, z }; });
  const moved = (from: { x: number; z: number }) => expect.poll(async () => { const p = await at(); return Math.hypot(p.x - from.x, p.z - from.z); }, { timeout: 10_000 }).toBeGreaterThan(0.6);
  // WASD.
  let from = await at();
  await page.keyboard.down("s");
  await page.waitForTimeout(700); // timed-mechanic: hold the movement key long enough to measure walking.
  await page.keyboard.up("s");
  await moved(from);
  // Clicking the ground.
  from = await at();
  const spot = await page.evaluate(() => {
    const { engine, player } = (window.__ms as unknown as Api).game;
    return engine.toScreen(player.position.clone().setX(player.position.x - 2).setY(0));
  });
  await page.mouse.click(spot!.x, spot!.y);
  await moved(from);
  // The map, and another building and back.
  await page.locator("[data-test=map]").click();
  await expect(page.locator("[data-test=map]")).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-test=map]").click();
  expect(await page.evaluate(() => (window.__ms as unknown as Api).clickPlace("market"))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__ms.state().area), { timeout: 20_000 }).toBe("market");
  // The finished book was saved.
  expect(await page.evaluate(() => {
    const b = JSON.parse(localStorage.getItem("ms.save.v1")!).postgame.bookstore;
    return { finished: b.stories["lostBalloon.v1"].finished, restored: b.restored, drawings: Object.keys(b.stories["lostBalloon.v1"].art).length };
  })).toEqual({ finished: true, restored: true, drawings: 4 });
  expect(errors).toEqual([]);

  // Reload: the book is on the shelf; look through it forwards and back.
  await start(page, true);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel)).toBe(1);
  await chooseStory(page, "lostBalloon.v1");
  await play(page, () => page.locator("[data-test=book-look]").isVisible());
  await page.locator("[data-test=book-look]").click();
  const spread = () => page.evaluate(() => (window.__ms as unknown as { postgame: { book: { state(): { browsing: { spread: number; busy: boolean } | null } } } }).postgame.book.state().browsing);
  await expect.poll(async () => (await spread())?.busy, { timeout: 10_000 }).toBe(false);
  for (const [button, want] of [["book-next", 1], ["book-next", 2], ["book-prev", 1]] as const) {
    await page.locator(`[data-test=${button}]`).click();
    await expect.poll(async () => { const b = await spread(); return b && !b.busy ? b.spread : -1; }, { timeout: 10_000 }).toBe(want);
  }
  await page.locator("[data-test=book-close]").click();
  await expect.poll(spread, { timeout: 15_000 }).toBeNull();

  // Redraw the rabbit: one new drawing, used by every rabbit page; still restored.
  const before = JSON.stringify((await bs(page)).art.rabbit);
  COLOURS.rabbit = "#e91e63"; // a pink rabbit this time
  await play(page, async () => JSON.stringify((await bs(page)).art.rabbit) !== before && !(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen)),
    { buttons: ["book-change-page", "book-page-1", "book-redraw"] });
  s = await bs(page);
  expect(s.restored).toBe(true);
  expect(s.pages[0].items.some((i) => i.ref === "rabbit") && s.pages[1].items.some((i) => i.ref === "rabbit")).toBe(true);
  expect(errors).toEqual([]);
});

test("choose either new story independently; two Reading Times leave two books and restore only once", async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const restoreCalls = () => page.evaluate(() => Number(localStorage.getItem("book-test-restore-calls") ?? 0));
  const countRestorations = () => page.evaluate(() => {
    const area = (window.__ms as unknown as Api).game.bookstore;
    const restore = area.restore.bind(area);
    area.restore = async () => {
      localStorage.setItem("book-test-restore-calls", String(Number(localStorage.getItem("book-test-restore-calls") ?? 0) + 1));
      await restore();
    };
  });
  async function finish(id: StoryId) {
    await chooseStory(page, id);
    await play(page, async () => (await bookState(page)).reading, { buttons: ["book-finished"], timeout: 180_000 });
    expect((await bs(page, id)).finished, precondition(`${id} is finished before Reading Time`)).toBe(true);
    await play(page, async () => (await bookstore(page)).restored && !(await bookState(page)).reading,
      { timeout: 180_000 });
    await expect.poll(async () => (await bookState(page)).shelfStories,
      { message: precondition(`${id} is displayed after Reading Time`) }).toContain(id);
  }

  await start(page, false, "0 / 4");
  expect((await bookstore(page)).restored, precondition("the Bookstore starts grey")).toBe(false);
  await expect(hudCount(page)).toHaveText("0 / 4");
  await countRestorations();
  await finish("hungryPanda.v1");
  await expect(hudCount(page)).toHaveText("1 / 4");
  expect(Object.keys((await bs(page, "hungryPanda.v1")).art).sort()).toEqual(["banana", "monkey", "panda"]);
  expect(await restoreCalls()).toBe(1);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel)).toBe(1);

  // Re-enter independently: the second story is available despite the first book being complete.
  await start(page, true, "1 / 4");
  expect((await bookstore(page)).restored, precondition("the first Reading Time's restoration survived reload")).toBe(true);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel)).toBe(1);
  await expect(hudCount(page), "1 / 4 straight after reload").toHaveText("1 / 4");
  await countRestorations();
  await play(page, () => page.locator('[data-test="book-story-hungryPanda.v1"]').isVisible(), { timeout: 30_000 });
  await expect(page.locator('[data-test="book-story-hungryPanda.v1"]')).toContainText(/finished/i);
  await finish("catAndBird.v1");
  expect(Object.keys((await bs(page, "catAndBird.v1")).art).sort()).toEqual(["bird", "cat", "tree"]);
  expect(await restoreCalls()).toBe(1);
  await expect(hudCount(page)).toHaveText("2 / 4");
  expect((await bookState(page)).shelfStories.slice().sort()).toEqual(["catAndBird.v1", "hungryPanda.v1"]);
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/book-shelf-two.png` });
  const saved = await bookstore(page);
  expect(saved.stories["hungryPanda.v1"]?.finished).toBe(true);
  expect(saved.stories["catAndBird.v1"]?.finished).toBe(true);
  expect(errors).toEqual([]);
});

test("all three stories in one visit: Make another book after each Reading Time, back out and resume, restore once", async ({ page }) => {
  test.setTimeout(900_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shots = process.env.MS_SHOTS;
  const card = (id: StoryId) => page.locator(`[data-test="book-story-${id}"]`);
  const another = page.locator("[data-test=book-another]");
  const scripting = () => page.evaluate(() => (window.__ms as unknown as Api).game.scripting);
  const area = () => page.evaluate(() => window.__ms.state().area);
  await page.addInitScript(() => localStorage.removeItem("book-test-restore-calls"));
  await start(page, false, "0 / 4");
  await expect(hudCount(page)).toHaveText("0 / 4");
  await page.evaluate(() => {
    const room = (window.__ms as unknown as Api).game.bookstore;
    const restore = room.restore.bind(room);
    room.restore = async () => {
      localStorage.setItem("book-test-restore-calls", String(Number(localStorage.getItem("book-test-restore-calls") ?? 0) + 1));
      await restore();
    };
  });
  const restoreCalls = () => page.evaluate(() => Number(localStorage.getItem("book-test-restore-calls") ?? 0));

  /** Illustrate from the chooser to the end of Reading Time; the "what next" menu is then open. */
  async function finishHere(id: StoryId, count: string, chosen = false) {
    if (!chosen) await chooseStory(page, id);
    await play(page, async () => (await bookState(page)).reading, { buttons: ["book-finished"], timeout: 240_000 });
    await play(page, () => another.isVisible(), { timeout: 240_000 });
    const state = await bookState(page);
    expect(state).toEqual(expect.objectContaining({ phase: "next", reading: false, kids: 0, browsing: null }));
    expect(state.shelfStories).toContain(id);
    expect(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen), "no drawing panel left open").toBe(false);
    // The counter moves on at once, in the same visit.
    await expect(hudCount(page)).toHaveText(count);
    await expect(page.locator("[data-test=book-back-room]")).toContainText("Back to the room");
    await expect(page.locator("[data-test=book-back-room]")).toContainText("へやに もどる");
    expect(await area()).toBe("books");
  }
  async function makeAnother() {
    await expect(another).toContainText("Make another book!");
    await expect(another).toContainText("べつの えほんを つくろう！");
    await another.click();
    await expect(card("lostBalloon.v1"), "Make another book! returns to the chooser").toBeVisible({ timeout: 20_000 });
    expect((await bookState(page)).phase).toBe("chooser");
  }

  // 1. The first story; the Bookstore is restored by its Reading Time.
  await finishHere("lostBalloon.v1", "1 / 4");
  expect(await restoreCalls()).toBe(1);
  if (shots) await page.screenshot({ path: `${shots}/book-next-menu.png` });
  await makeAnother();
  await expect(card("lostBalloon.v1")).toContainText(/finished/i);
  await expect(card("hungryPanda.v1")).toContainText(/start/i);
  await expect(card("catAndBird.v1")).toContainText(/start/i);

  // 2. Start the third story, back out on its second page: the chooser keeps its progress.
  await chooseStory(page, "catAndBird.v1");
  await play(page, async () => (await bs(page, "catAndBird.v1")).pages[0].done);
  await play(page, () => card("catAndBird.v1").isVisible(), { editor: "cancel" });
  await expect(card("catAndBird.v1")).toContainText(/in progress/i);
  const partial = await bs(page, "catAndBird.v1");
  expect(partial.pages[0].done).toBe(true);
  expect(partial.finished).toBe(false);
  expect(await area()).toBe("books");

  // 3. Another story straight away; no second restoration.
  await finishHere("hungryPanda.v1", "2 / 4");
  expect(await restoreCalls()).toBe(1);
  await makeAnother();
  await expect(card("hungryPanda.v1")).toContainText(/finished/i);

  // 4. Resume the half-made story where it was left and finish it.
  await chooseStory(page, "catAndBird.v1");
  const resumed = await bs(page, "catAndBird.v1");
  expect(resumed.pages[0].done, "resuming keeps the finished page").toBe(true);
  expect(resumed.art).toEqual(partial.art);
  await finishHere("catAndBird.v1", "3 / 4", true);
  expect(await restoreCalls(), "the Bookstore was restored exactly once").toBe(1);

  // All three books stand on the shelf without overlapping.
  const shelf = (await bookState(page)).shelfBoxes.slice().sort((a, b) => a.minX - b.minX);
  expect(shelf.map((b) => b.id).sort()).toEqual(["catAndBird.v1", "hungryPanda.v1", "lostBalloon.v1"]);
  if (shots) {
    // The menu sits over the shelf: hide it for the photo only.
    await page.addStyleTag({ content: "dialog.toy-menu { visibility: hidden !important; }" }).then(async (tag) => {
      await page.waitForTimeout(400); // timed-mechanic: let the display camera settle for the photo.
      await page.screenshot({ path: `${shots}/book-shelf-three.png` });
      await tag.evaluate((el) => (el as HTMLElement).remove());
    });
  }
  for (let i = 1; i < shelf.length; i++) expect(shelf[i].minX, `${shelf[i].id} clear of ${shelf[i - 1].id}`).toBeGreaterThan(shelf[i - 1].maxX);

  // 5. Browse an earlier book, back to the chooser, then back to the room.
  await expect(another).toContainText("Look at my books");
  await another.click();
  await chooseStory(page, "lostBalloon.v1");
  await play(page, () => page.locator("[data-test=book-look]").isVisible());
  await page.locator("[data-test=book-look]").click();
  const browsing = async () => (await bookState(page)).browsing;
  await expect.poll(async () => (await browsing())?.busy, { timeout: 10_000 }).toBe(false);
  await page.locator("[data-test=book-next]").click();
  await expect.poll(async () => { const b = await browsing(); return b && !b.busy ? b.spread : -1; }, { timeout: 10_000 }).toBe(1);
  await page.locator("[data-test=book-close]").click();
  await expect.poll(browsing, { timeout: 15_000 }).toBeNull();
  await page.locator("[data-test=toy-menu-done]").click(); // "Choose another story"
  await expect(card("hungryPanda.v1")).toBeVisible();
  for (const [id] of STORIES) await expect(card(id)).toContainText(/finished/i);
  if (shots) await page.screenshot({ path: `${shots}/book-chooser-all-finished.png` });
  await page.locator("[data-test=toy-menu-done]").click(); // "Back to the room"
  await expect.poll(scripting, { timeout: 20_000, message: "Back to the room hands the room back" }).toBe(false);
  expect((await bookState(page)).phase).toBe("idle");
  expect((await bookState(page)).shelfStories.length).toBe(3);

  // 6. Walk about the room, then leave normally.
  const at = () => page.evaluate(() => { const { x, z } = (window.__ms as unknown as Api).game.player.position; return { x, z }; });
  const from = await at();
  await page.keyboard.down("a");
  await page.waitForTimeout(700); // timed-mechanic: hold the movement key long enough to measure walking.
  await page.keyboard.up("a");
  await expect.poll(async () => { const p = await at(); return Math.hypot(p.x - from.x, p.z - from.z); }, { timeout: 10_000 }).toBeGreaterThan(0.4);
  await leaveByDoor(page);
  expect(errors).toEqual([]);

  // 7. Reload: all three stay finished.
  await start(page, true, "3 / 4");
  await expect(hudCount(page)).toHaveText("3 / 4");
  const saved = await bookstore(page);
  for (const [id] of STORIES) expect(saved.stories[id]?.finished, `${id} saved finished`).toBe(true);
  expect(saved.restored).toBe(true);
  await play(page, () => card("catAndBird.v1").isVisible(), { timeout: 30_000 });
  for (const [id] of STORIES) await expect(card(id)).toContainText(/finished/i);
  expect((await bookState(page)).shelfStories.length).toBe(3);
});

test("a legacy finished Lost Balloon save migrates to one finished, readable shelf book", async ({ page }) => {
  test.setTimeout(180_000);
  const seed = defaults();
  seed.started = true;
  seed.settings.mic = false;
  for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(seed, p);
  if (!seed.gym.steps.includes("festival")) seed.gym.steps.push("festival");
  // This is deliberately the pre-migration shape, not a new-schema debug preset.
  const art = Object.fromEntries(["rabbit", "balloon", "tree", "bird"].map((id, n) => [id, {
    w: 100, h: 100, lw: 6,
    strokes: [{ c: ["#8d6e63", "#e53935", "#43a047", "#1e88e5"][n], p: [10, 80, 50, 10, 90, 80, 10, 80] }]
  }]));
  const legacy = { story: "lostBalloon.v1", art, pages: lostBalloon.pages.map((_, i) => ({ ...defaultPage(i), done: true })), finished: true, restored: true };
  const raw = { ...seed, postgame: { ...seed.postgame, bookstore: legacy } };
  await page.addInitScript((save) => {
    if (!sessionStorage.getItem("legacy-book-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(save));
      sessionStorage.setItem("legacy-book-seeded", "1");
    }
  }, raw);
  await start(page, true, "1 / 4");
  const migrated = await bookstore(page);
  expect(migrated.restored).toBe(true);
  expect(Object.keys(migrated.stories)).toEqual(["lostBalloon.v1"]);
  expect(migrated.stories["lostBalloon.v1"]?.finished).toBe(true);
  expect(migrated.stories["lostBalloon.v1"]?.art).toEqual(art);
  await expect(hudCount(page), "a legacy finished book counts as 1 / 4").toHaveText("1 / 4");
  await chooseStory(page, "lostBalloon.v1");
  await play(page, () => page.locator("[data-test=book-read]").isVisible(), { timeout: 30_000 });
  expect((await bookState(page)).shelfStories, precondition("the migrated book is on the shelf")).toEqual(["lostBalloon.v1"]);
  await page.locator("[data-test=book-read]").click();
  await play(page, async () => (await bookState(page)).reading, { timeout: 30_000 });
  await play(page, async () => !(await bookState(page)).reading, { timeout: 120_000 });
  expect((await bookstore(page)).restored).toBe(true);
  expect((await bookState(page)).shelfStories).toEqual(["lostBalloon.v1"]);
  await expect(hudCount(page), "re-reading never adds to the count").toHaveText("1 / 4");
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.bookstore.restoreLevel)).toBe(1);
});
