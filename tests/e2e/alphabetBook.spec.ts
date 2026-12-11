import { expect, test, type Page } from "@playwright/test";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { placeWords, sentenceBuilder } from "./englishHelpers.ts";

type Api = typeof window.__ms & { game: Game; clickPlace(id: string): boolean; drawExample(w: string, c?: string): boolean; drawStrokes(d: unknown, c?: string): void };
type Box = { id: string; minX: number; maxX: number; minY: number; maxY: number };
type AbcState = {
  phase: string; volume: string | null; letter: string | null; pages: Record<string, string>; volumes: Record<string, number>;
  completeUnlocked: boolean; completeCelebrated: boolean; shelf: string[]; shelfBoxes: Box[];
};
type BookState = { reading: boolean; readingPage: number | null; browsing: { spread: number; busy: boolean } | null };
const precondition = (m: string) => `HARNESS_PRECONDITION_FAILED - ${m}`;
const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
const FIRST_WORD: Record<string, string> = {
  A: "apple", B: "ball", C: "cat", D: "dog", E: "egg", F: "fish", G: "grapes", H: "hat", I: "insect", J: "juice", K: "kangaroo", L: "lion", M: "monkey",
  N: "nest", O: "octopus", P: "pig", Q: "queen", R: "rabbit", S: "sun", T: "tiger", U: "umbrella", V: "van", W: "watermelon", X: "box", Y: "yo-yo", Z: "zebra"
};
const SAMPLE_ART = { w: 120, h: 120, lw: 6, strokes: [{ c: "#3a3550", p: [20, 60, 60, 20, 100, 60, 60, 100, 20, 60] }] };
/** A closed loop with plenty of ink: enough for a word with no model class. */
const LOOP = { strokes: [{ color: "#3a3550", points: Array.from({ length: 33 }, (_, i) => [130 + 90 * Math.cos(i / 32 * Math.PI * 2), 130 + 80 * Math.sin(i / 32 * Math.PI * 2)]) }] };

const shot = (page: Page, name: string) => process.env.MS_SHOTS ? page.screenshot({ path: `${process.env.MS_SHOTS}/abc-${name}.png` }) : Promise.resolve();
const abc = (page: Page) => page.evaluate(() => (window.__ms as unknown as { postgame: { alphabet: { state(): AbcState } } }).postgame.alphabet.state());
const book = (page: Page) => page.evaluate(() => (window.__ms as unknown as { postgame: { book: { state(): BookState } } }).postgame.book.state());
const events = (page: Page) => page.evaluate(() => window.__ms.state().events);

async function start(page: Page, pages: readonly string[] = [], keep = false) {
  if (!keep) {
    const save = defaults();
    save.started = true;
    save.settings.mic = false;
    for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
    if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
    for (const id of pages) save.postgame.bookstore.alphabet.pages[id as "A"] = { word: FIRST_WORD[id], art: SAMPLE_ART };
    await page.addInitScript((save) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ms.save.v1", JSON.stringify(save)); sessionStorage.setItem("seeded", "1"); } }, save);
  }
  await page.goto("/?e2e=1&speed=4");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("town ready") }).toBe(true);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).clickPlace("books"))).toBe(true);
  await expect.poll(() => page.evaluate(() => window.__ms.state().area), { timeout: 20_000 }).toBe("books");
}

/** Click through Ms. Shiori's lines (and named buttons) until `until`. */
async function play(page: Page, until: () => Promise<boolean>, buttons: string[] = [], timeout = 90_000) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect.poll(async () => {
    if (await until()) return true;
    for (const t of buttons) {
      const b = page.locator(`[data-test="${t}"]`);
      if (await b.isVisible()) { await b.click().catch(() => {}); return false; }
    }
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout, intervals: [200, 300], message: precondition("the Bookstore reaches the requested state") }).toBe(true);
}

async function openVolume(page: Page, volume: string) {
  await play(page, () => page.locator(`[data-test=abc-volume-${volume}]`).isVisible(), ["book-alphabet"]);
  await page.locator(`[data-test=abc-volume-${volume}]`).click();
}

/** Say the word with the microphone off: the tap path places the word and checks it. */
async function sayByTap(page: Page, word: string) {
  await expect(sentenceBuilder(page), precondition(`the tap prompt for ${word} is open`)).toBeVisible({ timeout: 30_000 });
  await placeWords(page, [word]);
  await sentenceBuilder(page).locator("[data-test=sentence-check]").click();
}

async function drawWord(page: Page, word: string, example: boolean) {
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen), { timeout: 30_000, message: precondition(`the ${word} drawing is open`) }).toBe(true);
  await expect(page.locator(".draw-head .title")).toContainText(word);
  if (example) expect(await page.evaluate((w) => (window.__ms as unknown as Api).drawExample(w), word), precondition(`${word} has an example`)).toBe(true);
  else await page.evaluate((d) => (window.__ms as unknown as Api).drawStrokes(d), LOOP);
}

async function finishReading(page: Page, pages: number) {
  await play(page, async () => (await book(page)).reading, [], 60_000);
  await play(page, async () => (await book(page)).readingPage === Math.min(2, pages), [], 120_000);
  await shot(page, "reading");
  await play(page, async () => !(await book(page)).reading, [], 180_000);
}

function apart(boxes: Box[]) {
  for (const [i, a] of boxes.entries()) for (const b of boxes.slice(i + 1)) {
    expect(a.maxX <= b.minX + 0.005 || b.maxX <= a.minX + 0.005, `${a.id} and ${b.id} stand apart`).toBe(true);
  }
}

test("alphabet volume A–G: hear, choose, say, draw, resume, finish, read and browse", async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await play(page, () => page.locator("[data-test=book-alphabet]").isVisible());
  await expect(page.locator("[data-test=book-alphabet]")).toContainText("0/26");
  for (const id of ["lostBalloon.v1", "hungryPanda.v1", "catAndBird.v1"]) await expect(page.locator(`[data-test="book-story-${id}"]`)).toBeVisible();
  await page.locator("[data-test=book-alphabet]").click();
  await expect(page.locator("[data-test=abc-volume-a-g]")).toContainText("0/7");
  await expect(page.locator("[data-test=abc-volume-a-z]")).toHaveCount(0);
  await page.locator("[data-test=abc-volume-a-g]").click();

  // Letter A: big card, name and sound buttons, three illustrated words with the letter highlighted.
  const card = page.locator("[data-test=abc-card-A]");
  await play(page, () => card.isVisible());
  await expect(card.locator(".abc-letter")).toHaveText("A a");
  await expect(card.locator("[data-test=abc-name]")).toBeVisible();
  await expect(card.locator("[data-test=abc-sound]"), "the /a/ clip loads").toBeVisible({ timeout: 10_000 });
  for (const w of ["apple", "alligator", "ant"]) {
    await expect(card.locator(`[data-test=abc-word-${w}] .abc-word b`)).toHaveText("a");
    await expect(card.locator(`[data-test=abc-say-${w}]`)).toBeVisible();
  }
  for (const box of await card.locator("button").evaluateAll((bs) => bs.map((b) => b.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(44);
  await shot(page, "letter-card");
  await card.locator("[data-test=abc-name]").click();
  await card.locator("[data-test=abc-sound]").click();
  await card.locator("[data-test=abc-say-apple]").click();
  await expect.poll(async () => (await events(page)).filter((e) => e.startsWith("abc:"))).toEqual(expect.arrayContaining(["abc:name:A", "abc:sound:a", "abc:word:apple"]));
  await card.locator("[data-test=abc-word-apple]").click();

  await sayByTap(page, "apple");
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.draw.isOpen), { timeout: 30_000 }).toBe(true);
  await shot(page, "draw-prompt");
  await drawWord(page, "apple", true);
  await play(page, () => page.locator("[data-test=abc-page]").isVisible());
  expect((await abc(page)).pages).toEqual({ A: "apple" });
  await expect(page.locator(".toy-menu h2")).toContainText("A is for apple.");
  await expect.poll(async () => (await events(page)).includes("abc:sentence:A is for apple.")).toBe(true);
  await shot(page, "finished-page");
  await page.locator("[data-test=abc-next]").click();
  await play(page, () => page.locator("[data-test=abc-card-B]").isVisible());

  // Reload mid-volume: the page is kept and the volume resumes at B.
  await page.reload();
  await start(page, [], true);
  await openVolume(page, "a-g");
  await play(page, () => page.locator("[data-test=abc-card-B]").isVisible());
  expect((await abc(page)).pages).toEqual({ A: "apple" });

  // Fill B–F with the test hook, then make G (a word with no model class) by hand.
  await page.evaluate(() => (window.__ms as unknown as { postgame: { alphabet: { fill(l: string[]): void } } }).postgame.alphabet.fill(["B", "C", "D", "E", "F"]));
  await page.locator("[data-test=abc-stop]").click();
  await openVolume(page, "a-g");
  const g = page.locator("[data-test=abc-card-G]");
  await play(page, () => g.isVisible());
  await g.locator("[data-test=abc-word-goat]").click();
  await sayByTap(page, "goat");
  await drawWord(page, "goat", false);
  await play(page, () => page.locator("[data-test=abc-next]").isVisible());
  await expect(page.locator("[data-test=abc-next]")).toContainText("Finish the book!");
  await page.locator("[data-test=abc-next]").click();

  // Celebration, the shelf, then Reading Time with the child's pages.
  await play(page, async () => (await abc(page)).shelf.includes("a-g"), [], 60_000);
  await finishReading(page, 7);
  await play(page, () => page.locator("[data-test=abc-volume-a-g]").isVisible());
  await expect(page.locator("[data-test=abc-volume-a-g]")).toContainText("7/7");
  const state = await abc(page);
  expect(state.volumes["a-g"]).toBe(7);
  expect(state.completeUnlocked).toBe(false);
  await shot(page, "shelf");

  // Browse with the four sound buttons on a page.
  await page.locator("[data-test=abc-volume-a-g]").click();
  await play(page, () => page.locator("[data-test=abc-look]").isVisible());
  await page.locator("[data-test=abc-look]").click();
  await expect.poll(async () => (await book(page)).browsing?.busy === false, { timeout: 20_000 }).toBe(true);
  await page.locator("[data-test=book-next]").click();
  await expect(page.locator("[data-test=abc-browse-name]")).toBeVisible({ timeout: 20_000 });
  for (const t of ["name", "sound", "word", "sentence"]) await page.locator(`[data-test=abc-browse-${t}]`).click();
  await expect.poll(async () => (await events(page)).filter((e) => e.startsWith("abc:")).slice(-4))
    .toEqual(["abc:name:A", "abc:sound:a", "abc:word:apple", "abc:sentence:A is for apple."]);
  await shot(page, "browse");
  await page.locator("[data-test=book-next]").click();
  await expect.poll(async () => (await book(page)).browsing?.spread, { timeout: 20_000 }).toBe(2);
  await page.locator("[data-test=book-prev]").click();
  await expect.poll(async () => (await book(page)).browsing?.spread, { timeout: 20_000 }).toBe(1);
  await page.locator("[data-test=book-close]").click();
  await expect.poll(async () => (await book(page)).browsing, { timeout: 20_000 }).toBeNull();
  expect(errors).toEqual([]);
});

test.describe("touch", () => {
  test.use({ hasTouch: true });

  test("the last volume unlocks the golden A–Z book once, and it can be browsed", async ({ page }) => {
    test.setTimeout(360_000);
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await start(page, LETTERS.filter((l) => l !== "Z"));
    await play(page, () => page.locator("[data-test=book-alphabet]").isVisible());
    await page.locator("[data-test=book-alphabet]").tap();
    await expect(page.locator("[data-test=abc-volume-u-z]")).toContainText("5/6");
    await page.locator("[data-test=abc-volume-u-z]").tap();
    const z = page.locator("[data-test=abc-card-Z]");
    await play(page, () => z.isVisible());
    await z.locator("[data-test=abc-word-zoo]").tap();
    await sayByTap(page, "zoo");
    await drawWord(page, "zoo", false);
    await play(page, () => page.locator("[data-test=abc-next]").isVisible());
    await page.locator("[data-test=abc-next]").tap();
    await finishReading(page, 6);
    await play(page, async () => (await abc(page)).completeCelebrated, [], 60_000);
    await play(page, () => page.locator("[data-test=abc-volume-a-z]").isVisible());
    const state = await abc(page);
    expect(state.completeUnlocked).toBe(true);
    expect(state.shelf.sort()).toEqual(["a-g", "a-z", "h-n", "o-t", "u-z"]);
    apart(state.shelfBoxes);
    // The upper ledge stands above the story books' slots on the lower ledge.
    for (const b of state.shelfBoxes) expect(b.minY, `${b.id} stands on the upper ledge`).toBeGreaterThan(1.7);
    await shot(page, "golden-shelf");
    await shot(page, "golden-cover");

    await page.locator("[data-test=abc-volume-a-z]").tap();
    await play(page, () => page.locator("[data-test=abc-look]").isVisible());
    await expect(page.locator("[data-test=abc-change]")).toHaveCount(0);
    await page.locator("[data-test=abc-look]").tap();
    await expect.poll(async () => (await book(page)).browsing?.busy === false, { timeout: 20_000 }).toBe(true);
    await page.locator("[data-test=book-next]").tap();
    await expect(page.locator("[data-test=abc-browse-word]")).toContainText("apple", { timeout: 20_000 });
    await page.locator("[data-test=book-close]").tap();
    await expect.poll(async () => (await book(page)).browsing, { timeout: 20_000 }).toBeNull();

    // Reload: still unlocked, and the celebration is not repeated.
    await page.reload();
    await start(page, [], true);
    await play(page, () => page.locator("[data-test=book-alphabet]").isVisible());
    expect((await abc(page)).completeCelebrated).toBe(true);
    await expect(page.locator("[data-test=book-alphabet]")).toContainText("26/26");
    expect(errors).toEqual([]);
  });
});
