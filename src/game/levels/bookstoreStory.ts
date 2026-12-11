/**
 * The Bookstore's picture books. Each story keeps its own drawings and page arrangements;
 * each character is drawn once (recognised, strict) and reused on every
 * page it appears on; pages are arranged in the page editor. When the child says the book is
 * finished, Ms. Shiori gathers four children for Reading Time and reads the child's own 3D
 * book, turning each sheet by hand. Reading Time restores the Bookstore (once). The book
 * then stays on the display shelf: read it again, look through it, or change a page.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing, artToDrawing, CANVAS_LINE, type Art } from "../../draw/art.ts";
import type { StoryBook } from "../../objects/storyBook.ts";
import { openPageEditor } from "../../ui/storyPageEditor.ts";
import { bookstoreLayout, type BookstoreArea } from "../../world/areas/bookstore.ts";
import type { Spot } from "../../world/areas/room.ts";
import { Character } from "../../world/characters.ts";
import { animate, ease, wait } from "../../world/tween.ts";
import { CAST } from "../cast.ts";
import type { Game } from "../game.ts";
import { storyProgressDefaults, type StoryArtId, type StoryId } from "../postgame.ts";
import { BookBrowser } from "../story/browse.ts";
import { childStoryBook, spreadOf } from "../story/bookTextures.ts";
import { renderPictureBookCover, renderTitlePage, STORY_PAGE_SIZE } from "../story/compose.ts";
import { COMPLETE_ALPHABET } from "../alphabet/letters.ts";
import { defaultPage, type Story } from "../story/lostBalloon.ts";
import { STORIES, storyById } from "../story/registry.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { alphabetActivity, showAlphabetShelf } from "../alphabet/alphabetBook.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const L = bookstoreLayout;
const STAND = { x: L.readerStool.x, y: 0.8, z: L.readerStool.z + 0.58 };
const READ_VIEW = { pos: v(STAND.x + 0.1, 1.75, STAND.z + 1.6), look: v(STAND.x, 0.86, STAND.z - 0.25) };
const CIRCLE_VIEW = { pos: v(STAND.x - 0.2, 2.9, STAND.z + 4.4), look: v(STAND.x, 0.7, STAND.z + 0.6) };
const shelfBooks = new Map<StoryId, StoryBook>();
let kids: Character[] | null = null;
let readingNow = false;
let browsing: BookBrowser | null = null;
let readingBook: StoryBook | null = null;
let readingPage: number | null = null;
let birdFlight: number | null = null;
let selectedStory: StoryId | null = null;
let phase: "idle" | "chooser" | "illustrating" | "shelf" | "reading" | "browsing" | "next" = "idle";
let debugGame: Game | null = null;

function store(g: Game, story: Story) {
  return g.save.postgame.bookstore.stories[story.id] ??= storyProgressDefaults();
}
export function save(g: Game) {
  if (g.persist()) g.markDrawingSaved();
  else g.hud.say("We couldn't save. You can keep going!", "ほぞん できなかったよ。");
}

export function workSpot(area: BookstoreArea): Spot {
  const s = L.workSeat;
  return { id: "bookWork", hotspot: new THREE.Mesh(), marker: v(s.x, 1.3, s.z - 0.8), stand: { x: s.x + 0.7, z: s.z }, view: area.views.work };
}

/** Free decorations over the whole picture: saved in the drawing canvas's own frame so they stay where drawn. */
async function drawDeco(g: Game, area: BookstoreArea, current: Art | null): Promise<Art | null> {
  const out = await g.drawFree(workSpot(area), {
    title: "Decorate your page!", ja: "ページを かざろう！", say: "Decorate your page!",
    base: current ? artToDrawing(current) : undefined, editableBase: true, confirmCancel: async () => true
  });
  if (!out) return current;
  const r = g.draw.canvasRect;
  const art = artFromDrawing(out.drawing);
  // Re-anchor the cropped strokes into the full canvas frame.
  let minX = Infinity, minY = Infinity;
  for (const s of out.drawing.strokes) for (const [x, y] of s.points) { minX = Math.min(minX, x); minY = Math.min(minY, y); }
  const pad = Math.max(CANVAS_LINE, ...out.drawing.strokes.map((s) => s.width ?? CANVAS_LINE)) / 2 + 1;
  const ox = Math.round(minX - pad), oy = Math.round(minY - pad);
  return { ...art, w: Math.round(r.width), h: Math.round(r.height), strokes: art.strokes.map((s) => ({ ...s, p: s.p.map((n, k) => n + (k % 2 ? oy : ox)) })), fills: art.fills?.map((f) => ({ ...f, x: f.x + ox, y: f.y + oy })) };
}

/** Draw a story character once (recognised): it then appears on every page that shows it. */
async function drawCharacter(g: Game, area: BookstoreArea, story: Story, id: StoryArtId): Promise<boolean> {
  const out = await g.drawFor(id, workSpot(area), { strict: true, allowCancel: true });
  if (!out) return false;
  store(g, story).art[id] = artFromDrawing(out.drawing);
  for (let i = 0; i < story.pages.length; i++) if (story.pages[i].items.some((it) => it.ref === id)) shelfBooks.get(story.id)?.setPageVersion(i, Date.now());
  save(g);
  return true;
}

/** Illustrate pages from `from`; returns true when the child says the book is finished. */
async function illustrate(g: Game, area: BookstoreArea, story: Story, from: number): Promise<boolean> {
  const bs = store(g, story);
  phase = "illustrating";
  let i = from;
  g.focus(area.views.work);
  while (i < story.pages.length) {
    const scene = story.pages[i];
    await g.say("shiori", scene.sentence, scene.guidance);
    if (scene.draw && !bs.art[scene.draw]) {
      if (!await drawCharacter(g, area, story, scene.draw)) return false;
    }
    if (!bs.pages[i].items.length) bs.pages[i] = { ...defaultPage(i, story), deco: bs.pages[i].deco };
    const result = await openPageEditor(story, i, bs, { container: g.ui, drawDeco: ({ deco }) => drawDeco(g, area, deco) });
    if (result === "cancel") { save(g); return false; }
    if (result === "back") { i = Math.max(0, i - 1); continue; }
    bs.pages[i].done = true;
    save(g);
    i++;
  }
  for (;;) {
    g.dialogue.hide();
    const choice = await shopMenu<"done" | "change">(g.ui, ["Is your book finished?", "えほんは できた？"], [
      { value: "done", test: "book-finished", label: ["Finished!", "できた！"] },
      { value: "change", test: "book-change", label: ["Change a Page", "ページを なおす"] }
    ], { cancel: ["Later", "あとで"] });
    if (!choice) return false;
    if (choice === "done") return true;
    if (!await changePage(g, area, story)) return false;
  }
}

/** Pick a page; redraw its picture (every page using it follows) or rearrange it. */
async function changePage(g: Game, area: BookstoreArea, story: Story, mode?: "redraw" | "arrange"): Promise<boolean> {
  const bs = store(g, story);
  const page = await shopMenu<number>(g.ui, ["Which page?", "どの ページ？"],
    story.pages.map((p, n) => ({ value: n, test: `book-page-${n + 1}`, label: [`${n + 1}: ${p.sentence}`, `${n + 1}ページ`] })),
    { cancel: ["Back", "もどる"] });
  if (page === null) return true;
  const id = story.pages[page].draw;
  if (id && mode !== "arrange") {
    const how = mode ?? await shopMenu<"redraw" | "arrange">(g.ui, [`Page ${page + 1}`, `${page + 1}ページ`], [
      { value: "redraw", test: "book-redraw", label: [`Draw the ${id} again`, "えを かきなおす"] },
      { value: "arrange", test: "book-arrange", label: ["Move and decorate", "うごかす・かざる"] }
    ], { cancel: ["Back", "もどる"] });
    if (!how) return true;
    if (how === "redraw" && !await drawCharacter(g, area, story, id)) return true;
  }
  await openPageEditor(story, page, bs, { container: g.ui, drawDeco: ({ deco }) => drawDeco(g, area, deco) });
  shelfBooks.get(story.id)?.setPageVersion(page, Date.now());
  showShelfBook(g, area);
  save(g);
  return true;
}

function ensureKids(): Character[] {
  kids ??= [CAST.ken.look, CAST.yui.look, { ...CAST.taro.look, shirt: "#7cb342" }, { ...CAST.yui.look, hair: "#6d4c41", shirt: "#ffb74d", hairStyle: "bob" as const }]
    .map((look) => new Character(look));
  return kids;
}

export function showShelfBook(g: Game, area: BookstoreArea) {
  for (const book of shelfBooks.values()) { book.root.removeFromParent(); book.dispose(); }
  shelfBooks.clear();
  for (const [index, story] of STORIES.entries()) {
    const progress = g.save.postgame.bookstore.stories[story.id];
    if (!progress?.finished) continue;
    const book = childStoryBook(progress, 0.2, story);
    shelfBooks.set(story.id, book);
    const root = book.root;
    root.name = `finished-book-${story.id}`;
    // Standing side by side on the display shelf, covers towards the room.
    root.position.copy(area.finishedBookSlot.position).add(v((index - 1) * 0.30 - 0.10, 0.14, 0.05));
    root.rotation.set(Math.PI / 2 - 0.18, 0, 0);
    area.scene.add(root);
  }
  showAlphabetShelf(g, area);
}

async function turn(book: StoryBook, reader: Character, sheet: number, forward = true, seconds = 1.15) {
  const target = new THREE.Vector3();
  const corner = { point: new THREE.Vector3(), normal: new THREE.Vector3() };
  const start = forward ? 0 : 1;
  // Reach for the corner first, then turn together with the page.
  book.handTarget(sheet, start, corner);
  const rest = reader.model.localToWorld(v(0.3, 0.55, 0.25));
  await animate(0.35, (k) => { reader.reachTarget = target.lerpVectors(rest, corner.point, ease.inOut(k)); });
  audio.flap();
  await animate(seconds, (k) => {
    const t = forward ? ease.inOut(k) : 1 - ease.inOut(k);
    book.setTurn(sheet, t);
    book.handTarget(sheet, t, corner);
    reader.reachTarget = target.copy(corner.point);
  });
  reader.reachTarget = null;
}

export interface ReadAloudPage {
  spread: number;
  en: string;
  ja?: string;
  /** A child's reaction after the line. */
  react?: { en: string; ja: string; emote: "surprised" | "point" };
  /** Played together with the line (the bird flying off the last page). */
  during?: () => Promise<unknown>;
}

/** Reading Time: the children gather and Ms. Shiori reads the child's own book aloud. */
export async function readAloud(g: Game, area: BookstoreArea, book: StoryBook, title: readonly [string, string],
  pages: readonly ReadAloudPage[], praise: readonly [string, string], after?: () => Promise<void>) {
  if (readingNow) { book.dispose(); return; }
  readingNow = true;
  phase = "reading";
  const reader = g.cast.shiori;
  const children = ensureKids();
  readingBook = book;
  try {
    await g.say("shiori", "It's reading time!", "よみきかせの じかんだよ！");
    g.focus(CIRCLE_VIEW);
    // Four children come in and sit on the cushions; the player takes the fifth.
    const door = area.door;
    await Promise.all(children.map(async (c, n) => {
      const seat = L.cushions[n < 2 ? n : n + 1];
      area.scene.add(c.root);
      g.addExtra(c);
      c.collide = null;
      c.setBase("idle");
      c.place(door.x - 0.4, door.z - n * 0.25, -Math.PI / 2);
      await wait(n * 0.35);
      await c.walkTo(seat.x, seat.z);
      c.place(seat.x, seat.z, 0);
      c.faceTo(L.readerStool.x, L.readerStool.z);
      c.setBase("sit");
      c.root.position.y = seat.y - 0.3;
    }));
    const mine = L.cushions[2];
    g.player.stop();
    g.player.place(mine.x, mine.z, 0);
    g.player.faceTo(L.readerStool.x, L.readerStool.z);
    g.player.setBase("sit");
    g.player.root.position.y = mine.y - 0.3;
    // Ms. Shiori sits behind the reading stand with the child's book.
    reader.stop();
    reader.collide = null;
    reader.place(L.readerStool.x, L.readerStool.z, 0);
    reader.faceTo(L.readerStool.x, L.readerStool.z + 2);
    reader.setBase("sit");
    reader.reachHand = "left";
    book.root.position.set(STAND.x, STAND.y, STAND.z);
    book.root.rotation.set(0.62, 0, 0);
    area.scene.add(book.root);
    g.focus(READ_VIEW);
    await animate(0.9, (k) => book.openCover(ease.inOut(k)));
    await g.say("shiori", title[0], title[1]);
    let shown = 0;
    for (const [i, page] of pages.entries()) {
      while (shown < page.spread) { await turn(book, reader, shown); shown++; }
      readingPage = i + 1;
      if (page.during) await Promise.all([g.say("shiori", page.en, page.ja), page.during()]);
      else await g.say("shiori", page.en, page.ja);
      if (page.react) {
        const c = children[i % children.length];
        c.emote(page.react.emote, 1.4);
        g.hud.say(page.react.en, page.react.ja, 1400);
        await wait(0.9);
      }
    }
    // Back to the title spread, then shut the book.
    for (let s = shown - 1; s >= 0; s--) await turn(book, reader, s, false, 0.4);
    await animate(0.8, (k) => book.closeCover(ease.inOut(k)));
    for (const c of children) c.emote("cheer", 1.6);
    audio.fanfare();
    g.hud.say("I like this book!", "この えほん だいすき！", 1800);
    await g.say("shiori", "What a wonderful book!", "すてきな えほんだね！");
    g.hud.say(praise[0], praise[1], 1800);
    await wait(1.2);
    await g.say("shiori", "Thank you!", "ありがとう！");
    await after?.();
  } finally {
    reader.reachTarget = null;
    reader.reachHand = "right";
    reader.setBase("idle");
    reader.place(L.ownerStation.x, L.ownerStation.z, 0);
    for (const c of children) { c.stop(); c.setBase("idle"); c.root.position.y = 0; g.removeExtra(c); }
    g.player.setBase("idle");
    g.player.root.position.y = 0;
    g.player.place(L.cushions[2].x, L.cushions[2].z + 0.6, 0);
    book.root.removeFromParent();
    book.dispose();
    readingBook = null;
    readingPage = null;
    readingNow = false;
    showShelfBook(g, area);
    // An open line would keep the door shortcut off.
    g.dialogue.hide();
    g.engine.setLensShift(0);
    g.focus(area.views.overview);
  }
}

async function readingTime(g: Game, area: BookstoreArea, story: Story) {
  if (readingNow) return;
  const last = story.pages.length - 1;
  const book = childStoryBook(store(g, story), 0.36, story);
  const pages = story.pages.map((scene, i): ReadAloudPage => ({
    spread: spreadOf(i, story), en: scene.sentence, ja: scene.guidance,
    react: story.id === "lostBalloon.v1" && i === 2 ? { en: "Oh no!", ja: "あっ！", emote: "surprised" }
      : i === 3 ? { en: "Look!", ja: "みて！", emote: "point" } : undefined,
    during: story.id === "catAndBird.v1" && i === last
      ? () => animate(2.5, (t) => { birdFlight = t; book.setBirdFlight(t); }).finally(() => { birdFlight = null; book.setBirdFlight(null); })
      : undefined
  }));
  await readAloud(g, area, book, [story.title, story.titleJa], pages, ["We love your story!", "おはなし だいすき！"], async () => {
    if (g.save.postgame.bookstore.restored) return;
    g.save.postgame.bookstore.restored = true;
    save(g);
    g.dialogue.hide();
    g.updateRoomHud();
    g.focus(area.views.overview);
    audio.magic();
    await area.restore();
    g.hud.say("The Bookstore is full of colour again!", "ほんやさんに いろが もどったよ！", 2600);
  });
}

/** Look through the book: the same 3D book, turned by the child. */
export async function browseBook(g: Game, area: BookstoreArea, book: StoryBook, pageControls?: (spread: number) => HTMLElement | null) {
  phase = "browsing";
  book.root.position.set(STAND.x, STAND.y, STAND.z);
  book.root.rotation.set(0.62, 0, 0);
  area.scene.add(book.root);
  g.focus(READ_VIEW);
  try {
    await new Promise<void>((done) => {
      // The browser opens the cover itself; Close turns back and shuts it, then hands back.
      const browser: BookBrowser = new BookBrowser({ book, container: g.ui, canvas: g.engine.renderer.domElement, pageControls, onClose: () => { browser.dispose(); done(); } });
      browsing = browser;
    });
  } finally {
    browsing = null;
    book.root.removeFromParent();
    book.dispose();
    g.focus(area.views.overview);
  }
}

function browse(g: Game, area: BookstoreArea, story: Story) {
  return browseBook(g, area, childStoryBook(store(g, story), 0.36, story));
}

export async function bookstoreActivity(g: Game, area: BookstoreArea): Promise<void> {
  debugGame = g;
  showShelfBook(g, area);
  try {
    for (;;) {
      g.dialogue.hide();
      g.focus(area.views.display);
      selectedStory = null;
      phase = "chooser";
      const alphabet = g.save.postgame.bookstore.alphabet;
      const letters = Object.keys(alphabet.pages).length;
      const alphabetCover = document.createElement("canvas");
      alphabetCover.width = 116;
      alphabetCover.height = 155;
      renderPictureBookCover(alphabetCover.getContext("2d")!, { ...COMPLETE_ALPHABET, title: "My Alphabet Book", titleJa: "ABCの えほん" },
        { ...STORY_PAGE_SIZE, scale: alphabetCover.width / STORY_PAGE_SIZE.w });
      const id = await shopMenu<StoryId | "alphabet">(g.ui, ["Choose a story", "おはなしを えらぼう"], [...STORIES.map((story) => {
        const progress = g.save.postgame.bookstore.stories[story.id];
        const started = !!progress && (Object.keys(progress.art).length > 0 || progress.pages.some((p) => p.done));
        const status = progress?.finished ? ["Finished", "できた！"] : started ? ["In progress", "つづきから"] : ["Start", "はじめる"];
        // Small cover canvases are menu artwork, never full-resolution page textures.
        const cover = document.createElement("canvas");
        cover.width = 116;
        cover.height = 155;
        renderTitlePage(cover.getContext("2d")!, story, progress ?? storyProgressDefaults(),
          { ...STORY_PAGE_SIZE, scale: cover.width / STORY_PAGE_SIZE.w });
        return { value: story.id, test: `book-story-${story.id}`, picture: cover, swatch: story.coverColor ?? "#36766a",
          label: [`${story.title} — ${status[0]}`, `${story.titleJa}　${status[1]}`] as const };
      }), { value: "alphabet" as const, test: "book-alphabet", picture: alphabetCover, swatch: COMPLETE_ALPHABET.coverColor,
        label: [`My Alphabet Book — ${letters}/26`, `ABCの えほん　${letters}/26`] as const }], { cancel: ["Back to the room", "へやに もどる"] });
      if (!id) return;
      if (id === "alphabet") {
        if (await alphabetActivity(g, area) === "room") return;
        continue;
      }
      selectedStory = id;
      const story = storyById(id);
      const bs = store(g, story);
      if (!bs.finished) {
        const from = bs.pages.findIndex((p) => !p.done);
        if (from <= 0 && !Object.keys(bs.art).length) await g.say("shiori", "This is our new picture book. Can you draw the pictures?", "えほんの えを かいてくれる？");
        else await g.say("shiori", "Let's finish your picture book!", "えほんの つづきを かこう！");
        // Stopping keeps the pages done so far and goes back to the chooser (another story, or Back to the room).
        if (!await illustrate(g, area, story, from < 0 ? story.pages.length : from)) continue;
        bs.finished = true;
        save(g);
        g.updateRoomHud();
        await readingTime(g, area, story);
        // The new book is on the shelf: make another one in the same visit, or walk about (2026-12-08).
        phase = "next";
        g.dialogue.hide();
        g.focus(area.views.display);
        const allDone = STORIES.every((s) => g.save.postgame.bookstore.stories[s.id]?.finished);
        const after = await shopMenu<"another" | "room">(g.ui, ["Your book is on the shelf!", "えほんが たなに ならんだよ！"], [
          { value: "another", test: "book-another", label: allDone ? ["Look at my books", "えほんを みる"] : ["Make another book!", "べつの えほんを つくろう！"] },
          { value: "room", test: "book-back-room", label: ["Back to the room", "へやに もどる"] }
        ], { cancel: false });
        if (after !== "another") return;
        continue;
      }
      for (;;) {
        phase = "shelf";
        g.dialogue.hide();
        g.focus(area.views.display);
        const pick = await shopMenu<"read" | "look" | "change" | "arrange">(g.ui, [story.title, story.titleJa], [
          { value: "read", test: "book-read", label: ["Read again", "もういちど よんで！"] },
          { value: "look", test: "book-look", label: ["Browse pages", "ページを みる"] },
          { value: "change", test: "book-change-page", label: ["Change an illustration", "えを かきなおす"] },
          { value: "arrange", test: "book-arrange", label: ["Rearrange decorations", "うごかす・かざる"] }
        ], { cancel: ["Choose another story", "べつの おはなし"] });
        if (!pick) break;
        if (pick === "read") await readingTime(g, area, story);
        else if (pick === "look") await browse(g, area, story);
        else { g.focus(area.views.work); await changePage(g, area, story, pick === "arrange" ? "arrange" : undefined); }
      }
    }
  } finally {
    phase = "idle";
    selectedStory = null;
    g.dialogue.hide();
    g.focus(area.views.overview);
  }
}

/** Debug/test surface. */
export const bookDebug = {
  state: () => ({ selectedStory, phase,
    stories: Object.fromEntries(Object.entries(debugGame?.save.postgame.bookstore.stories ?? {}).map(([id, progress]) =>
      [id, { finished: progress.finished, art: Object.keys(progress.art), pages: progress.pages.map((p) => ({ done: p.done })) }])),
    restored: debugGame?.save.postgame.bookstore.restored ?? false,
    shelfStories: [...shelfBooks].filter(([, book]) => !!book.root.parent).map(([id]) => id),
    shelfBoxes: [...shelfBooks].filter(([, book]) => !!book.root.parent).map(([id, book]) => {
      // Visible meshes only: the closed book keeps hidden sheets for opening.
      const box = new THREE.Box3();
      book.root.updateWorldMatrix(true, true);
      book.root.traverseVisible((o) => {
        const geometry = (o as THREE.Mesh).isMesh ? (o as THREE.Mesh).geometry : null;
        if (!geometry) return;
        geometry.computeBoundingBox();
        box.union(geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld));
      });
      return { id, minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y };
    }),
    reading: readingNow, readingPage, birdFlight, shelf: [...shelfBooks.values()].some((book) => !!book.root.parent), kids: kids?.filter((k) => k.root.parent).length ?? 0, browsing: browsing?.state ?? null,
    turn: readingBook ? { sheet: readingBook.turning, t: readingBook.turnProgress, spread: readingBook.spreadIndex, cover: readingBook.coverProgress } : null })
};
