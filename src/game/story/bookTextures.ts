/**
 * Page textures for the child's 3D storybook, drawn by the one page renderer (compose.ts)
 * from the saved page data, so the editor, preview, Reading Time and browsing always agree.
 */
import * as THREE from "three";
import { buildStoryBook, storyBookMapping, type BookPage, type StoryBook } from "../../objects/storyBook.ts";
import type { StoryProgress } from "../postgame.ts";
import { STORY_PAGE_SIZE, renderEndPage, renderPage, renderPictureBookCover, renderPictureBookPage, renderTitlePage, type PictureBookCover, type PictureBookPage } from "./compose.ts";
import { lostBalloon, type Story } from "./lostBalloon.ts";

type Bookstore = StoryProgress;
const size = { ...STORY_PAGE_SIZE, scale: 1 };

export function pageTexture(page: BookPage, store: Bookstore, cover = false, story: Story = lostBalloon): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d")!;
  if (typeof page === "number") renderPage(ctx, story, page, store, size);
  else if (page === "end") renderEndPage(ctx, size);
  else if (page === "title") {
    renderTitlePage(ctx, story, store, size);
    if (cover) {
      ctx.strokeStyle = story.coverColor ?? "#36766a";
      ctx.lineWidth = 15;
      ctx.strokeRect(7.5, 7.5, size.w - 15, size.h - 15);
    }
  } else {
    ctx.fillStyle = "#e0eee0";
    ctx.fillRect(0, 0, size.w, size.h);
    ctx.strokeStyle = "#789b83";
    ctx.lineWidth = 3;
    ctx.strokeRect(26, 26, size.w - 52, size.h - 52);
  }
  return pageCanvasTexture(canvas);
}

function pageCanvasTexture(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export interface ChildStoryBook extends StoryBook {
  /** Brief page-space flight of the child's saved bird. Null restores the still page. */
  setBirdFlight(progress: number | null): void;
}

/** The child's book, `width` metres per page. Closed shelf books allocate only their cover. */
export function childStoryBook(store: Bookstore, width: number, story: Story = lostBalloon): ChildStoryBook {
  const { sheets } = storyBookMapping(story.pages.length);
  let finalTexture: THREE.CanvasTexture | null = null;
  let birdFlight: number | null = null;
  function paintFlight(texture: THREE.CanvasTexture) {
    const canvas = texture.image as HTMLCanvasElement;
    renderPage(canvas.getContext("2d")!, story, story.pages.length - 1, store, { ...size, birdFlight });
    texture.needsUpdate = true;
  }
  const book = buildStoryBook({
    sheetCount: sheets.length, pageCount: story.pages.length,
    size: { w: width, h: width * size.h / size.w },
    coverColor: story.coverColor ?? "#36766a", coverTexture: pageTexture("title", store, true, story),
    pages: (page) => {
      const texture = pageTexture(page, store, false, story);
      if (story.id === "catAndBird.v1" && page === story.pages.length - 1) {
        finalTexture = texture;
        texture.addEventListener("dispose", () => { if (finalTexture === texture) finalTexture = null; });
        if (birdFlight !== null) paintFlight(texture);
      }
      return texture;
    }
  });
  return Object.assign(book, {
    setBirdFlight(progress: number | null) {
      if (story.id !== "catAndBird.v1") return;
      // 60 positions over the 2.5-second scene: update one existing texture at ~24 fps.
      const next = progress === null ? null : Math.round(THREE.MathUtils.clamp(progress, 0, 1) * 60) / 60;
      if (birdFlight === next) return;
      birdFlight = next;
      if (finalTexture) paintFlight(finalTexture);
    }
  });
}

/** Which sheet to turn to reach the spread showing story page i (0-based), and that spread. */
export function spreadOf(i: number, story: Story = lostBalloon) {
  const { spreads } = storyBookMapping(story.pages.length);
  return spreads.findIndex((s) => s.left === i || s.right === i);
}

export const pictureSpreadOf = (page: number) => page + 1;
export const picturePageOf = (spread: number) => spread === 0 ? null : spread - 1;

/** A single word picture page per turn, with a title spread before the first word. */
export function childPictureBook(cover: PictureBookCover, pages: readonly PictureBookPage[], width: number): StoryBook {
  function paint(face: BookPage) {
    if (face === "insideFront" || face === "insideBack" || (typeof face === "number" && face % 2 !== 0)) return null;
    const canvas = document.createElement("canvas");
    canvas.width = size.w;
    canvas.height = size.h;
    const ctx = canvas.getContext("2d")!;
    if (face === "title") renderPictureBookCover(ctx, cover, size);
    else if (face === "end") renderEndPage(ctx, size);
    else renderPictureBookPage(ctx, pages[face / 2], size);
    return pageCanvasTexture(canvas);
  }

  // Even-numbered faces contain the word pictures. Right-hand faces stay clear until The End.
  return buildStoryBook({
    sheetCount: pages.length, pageCount: pages.length * 2 - 1,
    size: { w: width, h: width * size.h / size.w },
    coverColor: cover.coverColor, coverTexture: paint("title")!, pages: paint
  });
}
