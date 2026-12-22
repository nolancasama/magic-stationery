import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { PhraseId } from "../../src/speech/phrases.ts";
import type { AskSpec } from "../../src/ui/ask.ts";
import { placeWords } from "./englishHelpers.ts";

type EnglishWindow = typeof window & { __ms: { game: Game }; __englishAnswer?: PhraseId | null };

const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;
const roomReady = (page: Page) => expect.poll(() => page.evaluate(() =>
  (window as EnglishWindow).__ms?.game.area ?? null
), { timeout: 15_000, message: precondition("the store scene has loaded") }).toBe("store");

type Practice = { full: number; partial: number; none: number };
async function openStore(page: Page, mic: boolean, practice?: Practice, phrases: Partial<Record<PhraseId, Practice>> = {}) {
  const save = defaults();
  Object.assign(save.settings, { mic, music: false, sfx: false });
  await page.addInitScript((seed) => {
    // This spec simulates transcripts and only needs a recogniser to be available to the UI.
    if (seed.settings.mic) Object.defineProperty(window, "SpeechRecognition", { value: class {}, configurable: true });
    if (sessionStorage.getItem("english-fixture")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(seed));
    sessionStorage.setItem("english-fixture", "1");
  }, { ...save, english: { phrases: { ...phrases, ...(practice ? { doYouHavePen: practice } : {}) } } });
  await page.goto("/?e2e=1&scene=store");
  await roomReady(page);
  expect(await page.evaluate(() => (window as EnglishWindow).__ms.game.save.settings.mic),
    precondition("the requested microphone setting was loaded")).toBe(mic);
}

async function ask(page: Page, spec: AskSpec) {
  await page.evaluate((input) => {
    const w = window as EnglishWindow;
    w.__englishAnswer = null;
    void w.__ms.game.ask(input).then((id) => { w.__englishAnswer = id; });
  }, spec);
  await expect.poll(() => promptState(page), { message: precondition("the requested speaking prompt is open") })
    .toMatchObject({ options: spec.options });
}

function promptState(page: Page) {
  return page.evaluate(() => (window as EnglishWindow).__ms.game.asker.englishState());
}

const answer = (page: Page) => page.evaluate(() => (window as EnglishWindow).__englishAnswer);
const penPractice = (page: Page) => page.evaluate(() =>
  (window as EnglishWindow).__ms.game.save.english?.phrases.doYouHavePen
);

const askForPen: AskSpec = {
  kind: "command", options: ["doYouHavePen"], question: { who: "penny", en: "Can I help you?" }
};

async function shot(page: Page, name: string) {
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/english-${name}.png` });
}

test("mic-off builds a sentence and keeps the attempt through corrective feedback", async ({ page }) => {
  await openStore(page, false);
  await ask(page, askForPen);
  await expect.poll(() => promptState(page)).toMatchObject({ mode: "tap", builder: { target: "doYouHavePen", placed: [], typing: false } });
  await expect(page.locator("[data-test=mic]")).toBeHidden();
  await expect(page.locator(".ask .say-card.tappable")).toHaveCount(0);
  await expect(page.locator("[data-test=sentence-input]")).toBeHidden();

  const wrongOrder = ["you", "Do", "have", "pen", "a"];
  await placeWords(page, wrongOrder);
  await expect.poll(() => promptState(page), { message: precondition("the tiles are placed in the wrong order") })
    .toMatchObject({ builder: { placed: wrongOrder, correction: null } });
  expect(await answer(page)).toBeNull();
  await shot(page, "builder-attempt");
  const check = page.locator("[data-test=sentence-check]");
  await expect(check, precondition("Check is available for the built attempt")).toBeEnabled();
  await check.click({ clickCount: 2 });

  const panel = page.locator("[data-test=sentence-correction]");
  await expect(panel).toBeVisible();
  await expect(panel).toHaveAttribute("data-category", "word-order");
  await expect(check).toBeDisabled();
  await shot(page, "correction-word-order");

  const question = await page.locator(".ask .q").boundingBox();
  if (!question) throw new Error(precondition("the question is visible for clicks outside the explanation"));
  await page.mouse.click(question.x + question.width / 2, question.y + question.height / 2, { clickCount: 3 });
  await expect(panel).toBeVisible();
  expect(await answer(page)).toBeNull();

  const correctWord = panel.locator("[data-test=sentence-acknowledge]");
  await expect(correctWord, precondition("the highlighted word is available to acknowledge")).toBeVisible();
  await correctWord.click();
  await expect(panel).toBeHidden();
  await expect.poll(() => promptState(page)).toMatchObject({ builder: { placed: wrongOrder, correction: null } });

  await check.click();
  const builder = page.locator("[data-test=sentence-builder]");
  await expect(builder).toHaveAttribute("data-short-hint", "word-order");
  await expect(panel).toBeHidden();
  await expect.poll(() => promptState(page)).toMatchObject({ builder: { placed: ["Do", "you", "have", "pen", "a"], correction: null } });

  const placed = page.locator("[data-test=sentence-placed]");
  await placed.locator('button[data-word="pen"]').click();
  await placed.locator('button[data-word="a"]').click();
  await placeWords(page, ["a", "pen"]);
  await expect.poll(() => promptState(page), { message: precondition("the sentence has been corrected") })
    .toMatchObject({ builder: { placed: ["Do", "you", "have", "a", "pen"] } });
  expect(await answer(page)).toBeNull();
  await check.click();
  await expect.poll(() => answer(page)).toBe("doYouHavePen");
  await expect.poll(() => promptState(page)).toBeNull();
});

test("the No preference builds its own answer and typing accepts an answer without punctuation", async ({ page }) => {
  await openStore(page, false);
  await ask(page, {
    kind: "choice", options: ["likeYes", "likeNo"], question: { who: "penny", en: "Do you like pens?" }
  });
  const meaning = page.locator("[data-test=sentence-meaning]");
  const no = meaning.locator('[data-choice="likeNo"]');
  await expect(no, precondition("No is available in the meaning step")).toBeVisible();
  expect((await no.textContent())?.trim()).toMatch(/^No\b/);
  await expect(page.locator("[data-test=sentence-builder]")).toBeHidden();
  await no.click();
  await expect.poll(() => promptState(page)).toMatchObject({ builder: { target: "likeNo", placed: [] } });
  expect(await answer(page)).toBeNull();
  await placeWords(page, ["No", "I", "don't"]);
  const check = page.locator("[data-test=sentence-check]");
  await expect(check, precondition("the assembled No answer can be checked")).toBeEnabled();
  await check.click();
  await expect.poll(() => answer(page)).toBe("likeNo");

  await ask(page, { kind: "command", options: ["hereYouAre"] });
  const toggle = page.locator("[data-test=sentence-type-toggle]");
  await expect(toggle, precondition("optional keyboard input is available")).toBeVisible();
  await toggle.click();
  await expect.poll(() => promptState(page)).toMatchObject({ builder: { typing: true } });
  const input = page.locator("[data-test=sentence-input]");
  await input.fill("Here you are");
  await shot(page, "typing");
  expect(await answer(page)).toBeNull();
  await check.click();
  await expect.poll(() => answer(page)).toBe("hereYouAre");
});

test("Remember starts with the goal, offers three hints, and saves the support used", async ({ page }) => {
  const seed = { full: 1, partial: 1, none: 0 };
  await openStore(page, true, seed);
  expect(await penPractice(page), precondition("two completions were loaded for the pen question")).toEqual(seed);
  await ask(page, askForPen);
  await expect.poll(() => promptState(page), { message: precondition("the browser recogniser is available for speaking mode") })
    .toMatchObject({ mode: "speech" });

  const support = page.locator("[data-test=speaking-support]");
  const hint = page.locator("[data-test=speaking-hint]");
  await expect(support).toHaveAttribute("data-level", "remember");
  await expect(support).toHaveAttribute("data-hint", "0");
  await expect(support).toContainText("Ask for a pen!");
  await expect(page.locator(".ask")).not.toContainText("Do you have a pen?");
  await expect(hint).toBeEnabled();
  await shot(page, "remember-goal");

  await hint.click();
  await expect(support).toHaveAttribute("data-hint", "1");
  await expect(support).toContainText(/Do you have.*_+/);
  await shot(page, "hint-1");
  await expect(page.locator(".ask")).not.toContainText("Do you have a pen?");
  await hint.click();
  await expect(support).toHaveAttribute("data-hint", "2");
  await expect(support).toContainText("Do you have a pen?");
  await hint.click();
  await expect(support).toHaveAttribute("data-hint", "3");

  // Feed the recogniser transcript through the existing hook. E2E mutes the native audio model.
  expect(await page.evaluate(() => window.__ms.say("Do you have a pen?"))).toBe(true);
  await expect.poll(() => answer(page)).toBe("doYouHavePen");
  await expect.poll(() => penPractice(page)).toEqual({ full: 2, partial: 1, none: 0 });

  await page.reload();
  await roomReady(page);
  await expect.poll(() => penPractice(page)).toEqual({ full: 2, partial: 1, none: 0 });
  await ask(page, askForPen);
  await expect(support).toHaveAttribute("data-level", "remember");
  await expect(support).toHaveAttribute("data-hint", "0");
  expect(await page.evaluate(() => window.__ms.say("Do you have a pen?"))).toBe(true);
  await expect.poll(() => answer(page)).toBe("doYouHavePen");
  await expect.poll(() => penPractice(page)).toEqual({ full: 2, partial: 1, none: 1 });
});

// 2026-12-22: whenever the whole sentence to say is on screen, it has exactly one 🔊 beside it
// (the model at any level or hint step, a goal line that quotes it, tap mode's hints).
test("a complete target sentence on screen always has one listen button", async ({ page }) => {
  const seen: Practice = { full: 1, partial: 0, none: 0 };
  await openStore(page, true, seen, { thisIsForYou: { full: 1, partial: 1, none: 1 } });
  const card = page.locator(".ask .say-card");
  const hint = page.locator("[data-test=speaking-hint]");

  // Practice level: a starter frame (no whole sentence) has no 🔊; hint 2 shows the sentence with one.
  await ask(page, askForPen);
  await expect(card).toHaveCount(1);
  await expect(card).not.toContainText("Do you have a pen?");
  await expect(card.locator(".listen")).toHaveCount(0);
  await hint.click();
  await hint.click();
  await expect(card).toContainText("Do you have a pen?");
  await expect(card.locator(".listen")).toHaveCount(1);
  await shot(page, "listen-practice-hint2");

  // Remember level: the goal "Say: This is for you." quotes the whole sentence, so it can be heard.
  await page.reload();
  await roomReady(page);
  await ask(page, { kind: "command", options: ["thisIsForYou"], question: { who: "penny", en: "Thank you!" } });
  await expect(card).toContainText("This is for you.");
  await expect(card.locator(".listen")).toHaveCount(1);
  await shot(page, "listen-remember-goal");
});

test("tap mode's full-sentence hint has one listen button", async ({ page }) => {
  await openStore(page, false);
  await ask(page, askForPen);
  await expect.poll(() => promptState(page)).toMatchObject({ mode: "tap" });
  const card = page.locator(".ask .say-card");
  const hint = page.locator("[data-test=speaking-hint]");
  await hint.click();
  await hint.click();
  await expect(card).toContainText("Do you have a pen?");
  await expect(card.locator(".listen")).toHaveCount(1);
  await shot(page, "listen-tap-hint2");
});
