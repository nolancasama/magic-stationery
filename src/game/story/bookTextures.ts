/**
 * Page textures for the child's 3D storybook, drawn by the one page renderer (compose.ts)
 * from the saved page data, so the editor, preview, Reading Time and browsing always agree.
 */
import * as THREE from "three";
import { buildStoryBook, storyBookMapping, type BookPage, type StoryBook } from "../../objects/storyBook.ts";
import type { PostgameSave } from "../postgame.ts";
import { STORY_PAGE_SIZE, renderEndPage, renderPage, renderTitlePage } from "./compose.ts";
import { lostBalloon } from "./lostBalloon.ts";

type Bookstore = PostgameSave["bookstore"];
const size = { ...STORY_PAGE_SIZE, scale: 1 };

export function pageTexture(page: BookPage, store: Bookstore, cover = false): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d")!;
  if (typeof page === "number") renderPage(ctx, lostBalloon, page, store, size);
  else if (page === "end") renderEndPage(ctx, size);
  else if (page === "title") {
    renderTitlePage(ctx, lostBalloon, store, size);
    if (cover) {
      ctx.strokeStyle = "#36766a";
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
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** The child's book, `width` metres per page. */
export function childStoryBook(store: Bookstore, width: number): StoryBook {
  const { sheets } = storyBookMapping(lostBalloon.pages.length);
  return buildStoryBook({
    sheetCount: sheets.length, pageCount: lostBalloon.pages.length,
    size: { w: width, h: width * size.h / size.w },
    coverColor: "#36766a", coverTexture: pageTexture("title", store, true),
    pages: (page) => pageTexture(page, store)
  });
}

/** Which sheet to turn to reach the spread showing story page i (0-based), and that spread. */
export function spreadOf(i: number) {
  const { spreads } = storyBookMapping(lostBalloon.pages.length);
  return spreads.findIndex((s) => s.left === i || s.right === i);
}
