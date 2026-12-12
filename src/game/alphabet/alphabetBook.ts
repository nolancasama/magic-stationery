/**
 * My Alphabet Book (2026-12-11): four volumes (A–G, H–N, O–T, U–Z) and a golden A–Z book.
 * For each letter the child hears the letter name and its sound, picks one of three words,
 * says it, and draws it. Pages are saved at once; progress is derived from the pages.
 * Finished volumes stand on the Bookstore's upper display ledge and are read at Reading Time.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing, type Art } from "../../draw/art.ts";
import type { StoryBook } from "../../objects/storyBook.ts";
import { exampleFor } from "../../recognition/examples.ts";
import { glyphExample, judgeGlyph } from "../../recognition/glyphs.ts";
import { judge, judgeWord, POLICY, type Verdict } from "../../recognition/policy.ts";
import { hasMinimumInk } from "../../recognition/strokes.ts";
import type { TargetId } from "../../recognition/vocab.ts";
import { alphabetPhraseId } from "../../speech/phrases.ts";
import { audioKey, guardAudioButton } from "../../speech/audioGuard.ts";
import { tts } from "../../speech/tts.ts";
import { h } from "../../ui/dom.ts";
import { bookstoreLayout, type BookstoreArea } from "../../world/areas/bookstore.ts";
import { animate, ease } from "../../world/tween.ts";
import type { Game, GuidedDrawingTarget } from "../game.ts";
import { browseBook, readAloud, save, workSpot } from "../levels/bookstoreStory.ts";
import { childPictureBook, picturePageOf, pictureSpreadOf } from "../story/bookTextures.ts";
import { renderPictureBookCover, renderPictureBookPage, STORY_PAGE_SIZE, type PictureBookPage } from "../story/compose.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { ALPHABET_LETTERS, ALPHABET_VOLUMES, COMPLETE_ALPHABET, alphabetLetter, type AlphabetLetter, type AlphabetVolume, type AlphabetVolumeId, type LetterId, type WordPictureChoice } from "./letters.ts";
import { loadPhonics, playPhonics } from "./phonics.ts";
import { alphabetCompleteUnlocked, alphabetVolumeProgress, type AlphabetProgress } from "./progress.ts";
import "./alphabet.css";

const shelf = new Map<AlphabetVolumeId, StoryBook>();
let phase: "idle" | "volumes" | "card" | "say" | "draw" | "page" | "celebrate" | "shelf" = "idle";
let currentVolume: AlphabetVolumeId | null = null;
let currentLetter: LetterId | null = null;
let debugGame: Game | null = null;

function progressOf(g: Game): AlphabetProgress {
  return g.save.postgame.bookstore.alphabet;
}

const allVolumes = (g: Game) => alphabetCompleteUnlocked(progressOf(g)) ? [...ALPHABET_VOLUMES, COMPLETE_ALPHABET] : ALPHABET_VOLUMES;

function pageData(letter: AlphabetLetter, word: string, art: Art): PictureBookPage {
  const choice = letter.choices.find((c) => c.word === word) ?? letter.choices[0];
  return { heading: `${letter.upper} ${letter.lower}`, word: choice.word, highlight: choice.highlight, sentence: choice.sentence, art };
}

function pagesOf(g: Game, volume: AlphabetVolume) {
  const saved = progressOf(g).pages;
  return volume.pages.flatMap((letter) => {
    const page = saved[letter.id];
    return page ? [{ letter, page: pageData(letter, page.word, page.art) }] : [];
  });
}

function bookOf(g: Game, volume: AlphabetVolume, width: number): StoryBook {
  return childPictureBook(volume, pagesOf(g, volume).map((p) => p.page), width);
}

/** The finished volumes, and the golden book once unlocked, stand on the upper ledge. */
export function showAlphabetShelf(g: Game, area: BookstoreArea) {
  debugGame = g;
  for (const book of shelf.values()) { book.root.removeFromParent(); book.dispose(); }
  shelf.clear();
  const progress = progressOf(g);
  for (const [index, volume] of [...ALPHABET_VOLUMES, COMPLETE_ALPHABET].entries()) {
    if (!alphabetVolumeProgress(progress, volume).finished) continue;
    const book = bookOf(g, volume, 0.17);
    book.root.name = `alphabet-book-${volume.id}`;
    book.root.position.copy(bookstoreLayout.alphabetBookSlots[index]);
    book.root.rotation.set(Math.PI / 2 - 0.18, 0, 0);
    area.scene.add(book.root);
    shelf.set(volume.id, book);
  }
}

function coverCanvas(volume: AlphabetVolume) {
  const canvas = document.createElement("canvas");
  canvas.width = 116;
  canvas.height = 155;
  renderPictureBookCover(canvas.getContext("2d")!, volume, { ...STORY_PAGE_SIZE, scale: canvas.width / STORY_PAGE_SIZE.w });
  return canvas;
}

function pageCanvas(page: PictureBookPage, width = 300) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.round(width * STORY_PAGE_SIZE.h / STORY_PAGE_SIZE.w);
  renderPictureBookPage(canvas.getContext("2d")!, page, { ...STORY_PAGE_SIZE, scale: width / STORY_PAGE_SIZE.w });
  return canvas;
}

function speaker(test: string, label: string, key: string, onClick: () => Promise<void>) {
  const button = h("button", { type: "button", class: "abc-speaker", "data-test": test, "aria-label": `Listen: ${label}` }, "🔊 ", label);
  button.addEventListener("click", () => { audio.click(); void guardAudioButton(button, key, onClick); });
  return button;
}

function highlighted(choice: WordPictureChoice) {
  const [a, b] = choice.highlight;
  return h("span", { class: "abc-word" }, choice.word.slice(0, a), h("b", {}, choice.word.slice(a, b)), choice.word.slice(b));
}

function sayName(g: Game, letter: AlphabetLetter) { g.log(`abc:name:${letter.upper}`); return tts.speak(letter.upper); }
function sayWord(g: Game, word: string) { g.log(`abc:word:${word}`); return tts.speak(word); }
function saySentence(g: Game, sentence: string) { g.log(`abc:sentence:${sentence}`); return tts.speak(sentence); }
async function saySound(g: Game, letter: AlphabetLetter, clip?: Promise<HTMLAudioElement | undefined>) {
  g.log(`abc:sound:${letter.lower}`);
  await playPhonics(await (clip ?? loadPhonics(letter.soundAudio)));
}

/** The letter card: name, sound, three word choices. Resolves with the chosen word, or null for Stop. */
function letterCard(g: Game, letter: AlphabetLetter): Promise<WordPictureChoice | null> {
  phase = "card";
  const clip = loadPhonics(letter.soundAudio);
  const sound = speaker("abc-sound", `/${letter.lower}/`, `phonics:${letter.soundAudio}`, () => saySound(g, letter, clip));
  sound.hidden = true;
  void clip.then((ready) => { sound.hidden = !ready; });
  const choices = h("div", { class: "abc-choices" });
  const dialog = h("dialog", { class: "toy-menu abc-card", "data-test": `abc-card-${letter.id}` },
    h("div", { class: "abc-letter", "aria-label": `${letter.upper} ${letter.lower}` }, letter.upper, " ", letter.lower),
    h("div", { class: "abc-sounds" }, speaker("abc-name", letter.upper, audioKey(letter.upper), () => sayName(g, letter)), sound),
    h("h2", {}, "Choose a word!", h("span", { class: "ja" }, "ことばを えらぼう！")),
    choices);
  return new Promise((resolve) => {
    const finish = (choice: WordPictureChoice | null) => { dialog.close(); dialog.remove(); resolve(choice); };
    for (const choice of letter.choices) {
      const pick = h("button", { type: "button", class: "abc-choice", "data-test": `abc-word-${choice.word}` },
        h("span", { class: "abc-picture", "aria-hidden": "true" }, choice.picture), highlighted(choice), h("span", { class: "ja" }, choice.ja));
      pick.addEventListener("click", () => { audio.click(); finish(choice); });
      choices.append(h("div", { class: "abc-choice-card" }, pick, speaker(`abc-say-${choice.word}`, choice.word, audioKey(choice.word), () => sayWord(g, choice.word))));
    }
    const stop = h("button", { type: "button", class: "toy-menu-done", "data-test": "abc-stop" }, "Stop for now", h("span", { class: "ja" }, "きょうは おわり"));
    stop.addEventListener("click", () => { audio.click(); finish(null); });
    dialog.append(stop);
    dialog.addEventListener("keydown", (event) => event.stopPropagation());
    dialog.addEventListener("cancel", (event) => { event.preventDefault(); finish(null); });
    g.ui.append(dialog);
    dialog.showModal();
    // Letter name, then its sound: once on opening, again from the buttons.
    void (async () => {
      await guardAudioButton(undefined, audioKey(letter.upper), () => sayName(g, letter));
      await guardAudioButton(undefined, `phonics:${letter.soundAudio}`, () => saySound(g, letter, clip));
    })();
  });
}

/** Recognition for one word choice, using the forgiving (non-strict) path. */
function guidedTarget(g: Game, choice: WordPictureChoice): GuidedDrawingTarget {
  const t = choice.target;
  const base = { en: choice.word, ja: choice.ja, name: choice.drawPrompt.replace(/^Draw |!$/g, ""), promptJa: choice.drawPromptJa, reference: choice.picture };
  if (t === "free") {
    // No model class: the shared minimum-ink rule; the Finish-spam detector still applies.
    return { ...base, example: null, judge: (strokes) => hasMinimumInk(strokes, POLICY)
      ? { kind: "accept", how: "model", score: 0 }
      : { kind: "unclear", reason: "tooLittle", best: null, countsAsMiss: false } };
  }
  if (t.kind === "glyph") {
    const model = g.glyphs;
    return { ...base, example: glyphExample(t.id), judge: model && ((strokes): Verdict => {
      const v = judgeGlyph(model.recognize(strokes), t.id);
      if (v.kind === "accept") return { kind: "accept", how: "model", score: v.score };
      if (v.kind === "other") return { kind: "unclear", reason: "unsure", best: v.label, countsAsMiss: true };
      return { kind: "unclear", reason: v.reason === "tooLittle" ? "tooLittle" : "unsure", best: null, countsAsMiss: v.countsAsMiss };
    }) };
  }
  const model = g.recognizer;
  if (t.kind === "vocab") {
    const id = t.id as TargetId;
    return { ...base, example: exampleFor(id), judge: model && ((strokes) => judge(model.recognize(strokes), id)) };
  }
  const accepts: Record<string, number> = { [t.id]: 1 };
  for (const alias of t.kind === "model" ? t.aliases ?? [] : []) accepts[alias] = 1;
  const example = exampleFor(choice.word as TargetId) ?? exampleFor(t.id as TargetId);
  return { ...base, example, judge: model && ((strokes) => judgeWord(model.recognize(strokes), { accepts })) };
}

/** One letter: card, say the word, draw it, save, show and read the page. Returns false on Stop. */
async function letterPage(g: Game, area: BookstoreArea, letter: AlphabetLetter): Promise<boolean> {
  currentLetter = letter.id;
  g.focus(area.views.work);
  const choice = await letterCard(g, letter);
  if (!choice) return false;
  phase = "say";
  await g.ask({
    kind: "command", options: [alphabetPhraseId(choice.word)], model: true,
    question: { who: "shiori", en: `Can you say "${choice.word}"?`, ja: `「${choice.ja}」は えいごで？` },
    goal: { en: `Say "${choice.word}"!`, ja: `「${choice.word}」と いおう！` }
  });
  phase = "draw";
  const out = await g.drawFor(guidedTarget(g, choice), workSpot(area), { allowCancel: true });
  if (!out) return false;
  // The page is saved before anything else happens; an old page is replaced only now.
  const art = artFromDrawing(out.drawing);
  progressOf(g).pages[letter.id] = { word: choice.word, art };
  save(g);
  phase = "page";
  return true;
}

async function showPage(g: Game, letter: AlphabetLetter, last: boolean): Promise<"next" | "stop"> {
  const saved = progressOf(g).pages[letter.id]!;
  const page = pageData(letter, saved.word, saved.art);
  const preview = pageCanvas(page);
  preview.classList.add("abc-pop");
  preview.dataset.test = "abc-page";
  const menu = shopMenu<"next" | "stop">(g.ui, [page.sentence, `${letter.upper}の ページが できたよ！`],
    last ? [{ value: "next", test: "abc-next", label: ["Finish the book!", "えほんを しあげよう！"] }]
      : [{ value: "next", test: "abc-next", label: ["Next letter", "つぎの もじ"] }],
    { cancel: last ? false : ["Stop for now", "きょうは おわり"], preview });
  void saySentence(g, page.sentence);
  return await menu === "next" ? "next" : "stop";
}

function browseControls(g: Game, volume: AlphabetVolume) {
  const pages = pagesOf(g, volume);
  return (spread: number) => {
    const index = picturePageOf(spread);
    const entry = index === null ? undefined : pages[index];
    if (!entry) return null;
    const { letter, page } = entry;
    return h("div", { class: "abc-browse-buttons" },
      speaker("abc-browse-name", letter.upper, audioKey(letter.upper), () => sayName(g, letter)),
      speaker("abc-browse-sound", `/${letter.lower}/`, `phonics:${letter.soundAudio}`, () => saySound(g, letter)),
      speaker("abc-browse-word", page.word, audioKey(page.word), () => sayWord(g, page.word)),
      speaker("abc-browse-sentence", "Sentence", audioKey(page.sentence), () => saySentence(g, page.sentence)));
  };
}

async function readVolume(g: Game, area: BookstoreArea, volume: AlphabetVolume) {
  const book = bookOf(g, volume, 0.36);
  const pages = pagesOf(g, volume).map(({ page }, i) => ({ spread: pictureSpreadOf(i), en: page.sentence }));
  await readAloud(g, area, book, [`${volume.title}: ${volume.range}`, volume.titleJa], pages, ["We love your alphabet book!", "ABCの えほん だいすき！"]);
}

async function celebrate(g: Game, area: BookstoreArea, volume: AlphabetVolume) {
  phase = "celebrate";
  g.dialogue.hide();
  g.focus(area.views.display);
  audio.magic();
  showAlphabetShelf(g, area);
  const book = shelf.get(volume.id);
  if (book) {
    const y = book.root.position.y;
    await animate(0.6, (k) => { book.root.position.y = y + Math.sin(ease.inOut(k) * Math.PI) * 0.08; });
  }
  await g.say("shiori", `You finished ${volume.range}! It's on the shelf.`, `${volume.range}が できたね！ たなに ならべたよ。`);
}

/** Every page of a volume, from the first missing one. Returns true once the volume is finished. */
async function makeVolume(g: Game, area: BookstoreArea, volume: AlphabetVolume): Promise<boolean> {
  for (;;) {
    const letter = volume.pages.find((p) => !progressOf(g).pages[p.id]);
    if (!letter) return true;
    if (!await letterPage(g, area, letter)) return false;
    const last = !volume.pages.some((p) => !progressOf(g).pages[p.id]);
    if (await showPage(g, letter, last) === "stop") return false;
  }
}

async function changePage(g: Game, area: BookstoreArea, volume: AlphabetVolume) {
  const pick = await shopMenu<LetterId>(g.ui, ["Which page?", "どの ページ？"],
    volume.pages.map((letter) => ({ value: letter.id, test: `abc-change-${letter.id}`, label: [`${letter.upper}: ${progressOf(g).pages[letter.id]?.word ?? ""}`, `${letter.upper}の ページ`] as const })),
    { cancel: ["Back", "もどる"] });
  const letter = pick && alphabetLetter(pick);
  if (!letter) return;
  if (await letterPage(g, area, letter)) await showPage(g, letter, true);
  showAlphabetShelf(g, area);
}

async function finishedVolume(g: Game, area: BookstoreArea, volume: AlphabetVolume) {
  for (;;) {
    phase = "shelf";
    g.dialogue.hide();
    g.focus(area.views.display);
    const options = [
      { value: "read" as const, test: "abc-read", label: ["Read again", "もういちど よんで！"] as const },
      { value: "look" as const, test: "abc-look", label: ["Browse pages", "ページを みる"] as const },
      ...(volume.id === "a-z" ? [] : [{ value: "change" as const, test: "abc-change", label: ["Change a page", "ページを かきなおす"] as const }])
    ];
    const pick = await shopMenu(g.ui, [`${volume.title}: ${volume.range}`, volume.titleJa], options, { cancel: ["Choose another book", "べつの えほん"] });
    if (!pick) return;
    if (pick === "read") await readVolume(g, area, volume);
    else if (pick === "look") await browseBook(g, area, bookOf(g, volume, 0.36), browseControls(g, volume));
    else await changePage(g, area, volume);
  }
}

/** The alphabet part of the Bookstore. "room" ends the Bookstore activity; "back" returns to the story chooser. */
export async function alphabetActivity(g: Game, area: BookstoreArea): Promise<"back" | "room"> {
  debugGame = g;
  try {
    for (;;) {
      phase = "volumes";
      currentVolume = null;
      currentLetter = null;
      g.dialogue.hide();
      g.focus(area.views.display);
      const progress = progressOf(g);
      const id = await shopMenu<AlphabetVolumeId>(g.ui, ["My Alphabet Book", "ABCの えほん"], allVolumes(g).map((volume) => {
        const { done, total, finished } = alphabetVolumeProgress(progress, volume);
        const status = finished ? ["Finished", "できた！"] : done ? ["In progress", "つづきから"] : ["Start", "はじめる"];
        return { value: volume.id, test: `abc-volume-${volume.id}`, picture: coverCanvas(volume), swatch: volume.coverColor,
          label: [`${volume.range} ${done}/${total} — ${status[0]}`, status[1]] as const };
      }), { cancel: ["Back", "もどる"] });
      if (!id) return "back";
      const volume = allVolumes(g).find((v) => v.id === id)!;
      currentVolume = volume.id;
      if (!alphabetVolumeProgress(progressOf(g), volume).finished) {
        const started = alphabetVolumeProgress(progressOf(g), volume).done > 0;
        await g.say("shiori", started ? "Let's keep going!" : `Let's make the ${volume.range} book!`, started ? "つづきを つくろう！" : `${volume.range}の えほんを つくろう！`);
        if (!await makeVolume(g, area, volume)) continue;
        await celebrate(g, area, volume);
        await readVolume(g, area, volume);
        if (alphabetCompleteUnlocked(progressOf(g)) && !progressOf(g).completeCelebrated) {
          progressOf(g).completeCelebrated = true;
          save(g);
          showAlphabetShelf(g, area);
          audio.fanfare();
          g.focus(area.views.display);
          await g.say("shiori", "You made the whole alphabet! Here is your golden book.", "ABCが ぜんぶ できたね！ きんいろの えほんだよ。");
        }
        continue;
      }
      await finishedVolume(g, area, volume);
    }
  } finally {
    phase = "idle";
    currentVolume = null;
    currentLetter = null;
  }
}

/** Debug/test surface (window.__ms.state().postgame.alphabet and window.__ms.alphabet). */
export const alphabetDebug = {
  state: () => {
    const progress = debugGame ? progressOf(debugGame) : null;
    return {
      phase, volume: currentVolume, letter: currentLetter,
      pages: Object.fromEntries(Object.entries(progress?.pages ?? {}).map(([id, p]) => [id, p!.word])),
      volumes: Object.fromEntries(ALPHABET_VOLUMES.map((v) => [v.id, progress ? alphabetVolumeProgress(progress, v).done : 0])),
      completeUnlocked: !!progress && alphabetCompleteUnlocked(progress),
      completeCelebrated: progress?.completeCelebrated ?? false,
      shelf: [...shelf].filter(([, book]) => !!book.root.parent).map(([id]) => id),
      shelfBoxes: [...shelf].filter(([, book]) => !!book.root.parent).map(([id, book]) => {
        const box = new THREE.Box3();
        book.root.updateWorldMatrix(true, true);
        book.root.traverseVisible((o) => {
          const geometry = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null;
          if (!geometry) return;
          geometry.computeBoundingBox();
          box.union(geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld));
        });
        return { id, minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y };
      })
    };
  },
  /** Fill letters with their first word and a small sample drawing (tests need not draw 26 pictures). */
  fill(letters: readonly string[]) {
    if (!debugGame) return;
    const art: Art = { w: 120, h: 120, lw: 6, strokes: [{ c: "#3a3550", p: [20, 60, 60, 20, 100, 60, 60, 100, 20, 60] }] };
    for (const id of letters) {
      const letter = alphabetLetter(id.toUpperCase());
      if (letter) progressOf(debugGame).pages[letter.id] = { word: letter.choices[0].word, art };
    }
    save(debugGame);
  },
  letters: () => ALPHABET_LETTERS.map((l) => l.id)
};
