import { expect, type Page } from "@playwright/test";
import { sentenceWords } from "../../src/speech/build.ts";
import { PHRASES, type PhraseId } from "../../src/speech/phrases.ts";

const openAsk = (page: Page) => page.locator(".ask:not(.hidden)");
const precondition = (message: string) => `HARNESS_PRECONDITION_FAILED - ${message}`;

export function sentenceBuilder(page: Page, id?: PhraseId) {
  return openAsk(page).locator(`[data-test=sentence-builder]${id ? `[data-target="${id}"]` : ""}`);
}

export function sentenceChoice(page: Page, id?: PhraseId) {
  return openAsk(page).locator(`[data-test=sentence-meaning] button${id ? `[data-choice="${id}"]` : "[data-choice]"}`);
}

export function sentenceOption(page: Page, id?: PhraseId) {
  return sentenceBuilder(page, id).or(sentenceChoice(page, id)).filter({ visible: true }).first();
}

export async function placeWords(page: Page, words: readonly string[]) {
  const bank = sentenceBuilder(page).locator("[data-test=sentence-bank]");
  for (const word of words) {
    const tile = bank.locator(`button[data-word=${JSON.stringify(word)}]:enabled:visible`).first();
    await expect(tile, precondition(`the word ${word} is available`)).toBeVisible();
    await tile.click();
  }
}

/** Complete a builder through the same controls the child uses. */
export async function answerSentence(page: Page, id?: PhraseId) {
  await expect(sentenceOption(page, id), precondition(`the builder offers ${id ?? "an answer"}`)).toBeVisible();
  const builder = sentenceBuilder(page, id);
  if (!(await builder.isVisible())) await sentenceChoice(page, id).first().click();
  await expect(builder, precondition("the builder is open after choosing a meaning")).toBeVisible();
  const target = await builder.getAttribute("data-target") as PhraseId;
  expect(Object.hasOwn(PHRASES, target), precondition("the builder has a known phrase")).toBe(true);
  await placeWords(page, sentenceWords(PHRASES[target].en));
  const check = builder.locator("[data-test=sentence-check]");
  await expect(check, precondition("Check is available for the assembled sentence")).toBeEnabled();
  await check.click();
}

/** Get the canonical options for speech fixtures when a card displays a frame or goal. */
export async function speechOptions(page: Page): Promise<PhraseId[]> {
  const options = openAsk(page).locator("[data-phrase]");
  await expect(options.first(), precondition("the speech prompt has a phrase option")).toBeVisible();
  return options.evaluateAll((cards) => cards.map((card) => (card as HTMLElement).dataset.phrase as PhraseId));
}
