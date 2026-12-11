import { renderArt, type Art } from "../../draw/art.ts";
import type { Placement, StoryProgress, StoryArtId } from "../postgame.ts";
import type { Story } from "./lostBalloon.ts";

export const STORY_PAGE_SIZE = { w: 512, h: 683 } as const;
const PAPER = "#fffaf0";
const INK = "#2f365b";
const FONT = '"Arial Rounded MT Bold", "Nunito", "Segoe UI", sans-serif';
const FONT_JA = '"Hiragino Maru Gothic ProN", "Noto Sans CJK JP", Meiryo, sans-serif';

type Bookstore = StoryProgress;
export interface Rect { x: number; y: number; w: number; h: number }
export interface PageRenderSize { w: number; h: number; scale: number }
export interface PictureBookPage {
  heading: string;
  word: string;
  highlight: readonly [number, number];
  sentence: string;
  art: Art;
}
export interface PictureBookCover {
  title: string;
  titleJa: string;
  range: string;
  coverColor: string;
}

export function pictureArea(w: number, h: number): Rect {
  return { x: 0.05 * w, y: 0.04 * h, w: 0.9 * w, h: 0.68 * h };
}

export function textBand(w: number, h: number): Rect {
  return { x: 0.08 * w, y: 0.76 * h, w: 0.84 * w, h: 0.20 * h };
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

/** The saved centre and height are relative to the picture, independent of canvas size. */
export function placementRect(item: Readonly<Placement>, aspect: number, area: Rect): Rect {
  const h = Math.min(Math.max(item.s, 0.08) * area.h, area.h, area.w / aspect);
  const w = h * aspect;
  return {
    x: area.x + clamp(item.x * area.w - w / 2, 0, area.w - w),
    y: area.y + clamp(item.y * area.h - h / 2, 0, area.h - h),
    w,
    h
  };
}

export function clampPlacement(item: Readonly<Placement>, aspect: number, area: Rect): Placement {
  const rect = placementRect(item, aspect, area);
  return {
    ref: item.ref,
    x: (rect.x - area.x + rect.w / 2) / area.w,
    y: (rect.y - area.y + rect.h / 2) / area.h,
    s: rect.h / area.h
  };
}

const guideAspects: Record<StoryArtId, number> = {
  rabbit: 0.8, balloon: 0.53, tree: 0.92, bird: 1.35,
  panda: 0.9, monkey: 0.85, banana: 1.35, cat: 0.8
};

export function illustrationAspect(ref: StoryArtId, save: Bookstore): number {
  const art = save.art[ref];
  return art ? art.w / art.h : guideAspects[ref];
}

export function pageHasArt(story: Story, i: number, save: Bookstore): boolean {
  return story.pages[i].items.every(({ ref }) => Boolean(save.art[ref]?.strokes.length));
}

export function pageItems(story: Story, i: number, save: Bookstore): readonly Readonly<Placement>[] {
  const stored = save.pages[i]?.items;
  return story.pages[i].items.map((item) => stored?.find(({ ref }) => ref === item.ref) ?? item);
}

// A drag changes placement only. Rasterize each immutable drawing once per rendering style.
const drawings = new WeakMap<Art, HTMLCanvasElement>();
const decorations = new WeakMap<Art, HTMLCanvasElement>();

function drawInk(ctx: CanvasRenderingContext2D, art: Art, rect: Rect, deco = false) {
  const cache = deco ? decorations : drawings;
  let canvas = cache.get(art);
  if (!canvas) {
    canvas = renderArt(art, deco ? 512 : 384, { autoFill: !deco }).canvas;
    cache.set(art, canvas);
  }
  ctx.drawImage(canvas, rect.x, rect.y, rect.w, rect.h);
}

function paper(ctx: CanvasRenderingContext2D, { w, h, scale }: PageRenderSize) {
  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
}

/** Choose a balanced break when the sentence won't fit on one line at reading size. */
function centeredText(ctx: CanvasRenderingContext2D, sentence: string, area: Rect, fontSize: number) {
  ctx.font = `750 ${fontSize}px ${FONT}`;
  const words = sentence.split(" ");
  let lines = [sentence];
  if (ctx.measureText(sentence).width > area.w) {
    let bestWidth = Infinity;
    for (let i = 1; i < words.length; i++) {
      const top = words.slice(0, i).join(" ");
      const bottom = words.slice(i).join(" ");
      const width = Math.max(ctx.measureText(top).width, ctx.measureText(bottom).width);
      if (width < bestWidth) {
        bestWidth = width;
        lines = [top, bottom];
      }
    }
  }
  for (let i = 0; i < lines.length; i++) {
    const lineOffset = (i - (lines.length - 1) / 2) * fontSize * 1.23;
    ctx.fillText(lines[i], area.x + area.w / 2, area.y + area.h / 2 + lineOffset, area.w);
  }
}

function pictureBackground(ctx: CanvasRenderingContext2D, area: Rect, scene: Story["pages"][number]) {
  const { sky, grass, horizon } = scene.background;
  ctx.fillStyle = sky;
  ctx.fillRect(area.x, area.y, area.w, area.h);
  const grassY = area.y + area.h * horizon;
  ctx.fillStyle = grass;
  ctx.fillRect(area.x, grassY, area.w, area.h * (1 - horizon));
  ctx.fillStyle = "#ffffff70";
  for (const [x, y, wide] of [[0.20, 0.17, 0.10], [0.83, 0.26, 0.09]]) {
    ctx.beginPath();
    ctx.ellipse(area.x + x * area.w, area.y + y * area.h, wide * area.w, 0.028 * area.h, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The live editor opts in to guides. Preview and printing use the same clean page. */
export function renderPage(ctx: CanvasRenderingContext2D, story: Story, i: number, save: Bookstore,
  size: PageRenderSize & { editor?: boolean; birdFlight?: number | null }) {
  const { w, h, editor } = size;
  const scene = story.pages[i];
  const area = pictureArea(w, h);
  paper(ctx, size);
  ctx.save();
  ctx.beginPath();
  ctx.rect(area.x, area.y, area.w, area.h);
  ctx.clip();
  pictureBackground(ctx, area, scene);
  for (const item of pageItems(story, i, save)) {
    const rect = placementRect(item, illustrationAspect(item.ref, save), area);
    const art = save.art[item.ref];
    if (art?.strokes.length) {
      // Move the saved ink itself, within the page's picture clipping region.
      const flight = item.ref === "bird" && size.birdFlight != null ? size.birdFlight : 0;
      const lift = Math.sin(Math.PI * flight);
      const dx = Math.sin(2 * Math.PI * flight) * area.w * 0.12;
      const dy = -lift * Math.min(area.h * 0.24, rect.y - area.y);
      ctx.save();
      ctx.translate(rect.x + rect.w / 2 + dx, rect.y + rect.h / 2 + dy);
      ctx.rotate(Math.sin(4 * Math.PI * flight) * 0.10);
      drawInk(ctx, art, { x: -rect.w / 2, y: -rect.h / 2, w: rect.w, h: rect.h });
      ctx.restore();
    }
    else if (editor) {
      ctx.save();
      ctx.strokeStyle = "#454d7775";
      ctx.fillStyle = "#454d77";
      ctx.setLineDash([w * 0.014, w * 0.01]);
      ctx.lineWidth = w * 0.004;
      ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
      ctx.font = `700 ${w * 0.049}px ${FONT}`;
      ctx.fillText(item.ref, rect.x + rect.w / 2, rect.y + rect.h / 2, rect.w * 0.84);
      ctx.restore();
    }
  }
  const deco = save.pages[i]?.deco;
  if (deco) {
    const fit = Math.min(area.w / deco.w, area.h / deco.h);
    const dw = deco.w * fit;
    const dh = deco.h * fit;
    drawInk(ctx, deco, { x: area.x + (area.w - dw) / 2, y: area.y + (area.h - dh) / 2, w: dw, h: dh }, true);
  }
  ctx.restore();
  ctx.fillStyle = INK;
  centeredText(ctx, scene.sentence, textBand(w, h), Math.min(w * 0.084, h * 0.068));
  ctx.restore();
}

export function renderTitlePage(ctx: CanvasRenderingContext2D, story: Story, save: Bookstore, size: PageRenderSize, name?: string) {
  const { w, h } = size;
  paper(ctx, size);
  ctx.fillStyle = "#e4edf9";
  ctx.beginPath();
  ctx.ellipse(w / 2, h * 0.59, w * 0.32, h * 0.20, 0, 0, Math.PI * 2);
  ctx.fill();
  const heroRef = story.pages[0].items[0]?.ref;
  const hero = heroRef ? save.art[heroRef] : undefined;
  if (heroRef && hero?.strokes.length) {
    const rect = placementRect({ ref: heroRef, x: 0.5, y: 0.5, s: 0.95 }, hero.w / hero.h,
      { x: w * 0.22, y: h * 0.41, w: w * 0.56, h: h * 0.36 });
    drawInk(ctx, hero, rect);
  }
  ctx.fillStyle = INK;
  centeredText(ctx, story.title, { x: w * 0.09, y: h * 0.08, w: w * 0.82, h: h * 0.20 }, w * 0.11);
  ctx.font = `600 ${w * 0.047}px ${FONT_JA}`;
  ctx.fillText(story.titleJa, w / 2, h * 0.32, w * 0.82);
  ctx.font = `600 ${w * 0.058}px ${FONT}`;
  // No name is stored: without one the page says whose book it is instead of a bare "by".
  ctx.fillText(name?.trim() ? `by ${name.trim()}` : "My Picture Book", w / 2, h * 0.86, w * 0.82);
  ctx.restore();
}

export function renderEndPage(ctx: CanvasRenderingContext2D, size: PageRenderSize) {
  const { w, h } = size;
  paper(ctx, size);
  ctx.fillStyle = "#f5e4ef";
  ctx.beginPath();
  ctx.ellipse(w / 2, h / 2, w * 0.39, h * 0.21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = INK;
  centeredText(ctx, "The End", { x: w * 0.12, y: h * 0.35, w: w * 0.76, h: h * 0.22 }, w * 0.135);
  ctx.font = `600 ${w * 0.052}px ${FONT_JA}`;
  ctx.fillText("おしまい", w / 2, h * 0.58);
  ctx.restore();
}

export function renderPictureBookPage(ctx: CanvasRenderingContext2D, page: PictureBookPage, size: PageRenderSize) {
  const { w, h } = size;
  paper(ctx, size);
  ctx.font = `800 ${w * 0.17}px ${FONT}`;
  ctx.fillText(page.heading, w / 2, h * 0.115, w * 0.84);

  const frame = { x: w * 0.09, y: h * 0.22, w: w * 0.82, h: h * 0.5 };
  ctx.fillStyle = "#fffefd";
  ctx.strokeStyle = "#ded2b4";
  ctx.lineWidth = w * 0.003;
  ctx.beginPath();
  ctx.roundRect(frame.x, frame.y, frame.w, frame.h, w * 0.045);
  ctx.fill();
  ctx.stroke();
  const fit = Math.min(frame.w * 0.88 / page.art.w, frame.h * 0.88 / page.art.h);
  const aw = page.art.w * fit;
  const ah = page.art.h * fit;
  drawInk(ctx, page.art, { x: frame.x + (frame.w - aw) / 2, y: frame.y + (frame.h - ah) / 2, w: aw, h: ah });

  const [start, end] = page.highlight;
  const wordParts = [page.word.slice(0, start), page.word.slice(start, end), page.word.slice(end)];
  ctx.save();
  ctx.font = `800 ${w * 0.118}px ${FONT}`;
  const widths = wordParts.map((part) => ctx.measureText(part).width);
  const wordWidth = widths[0] + widths[1] + widths[2];
  ctx.textAlign = "left";
  ctx.translate(w / 2, h * 0.795);
  ctx.scale(Math.min(1, frame.w / wordWidth), 1);
  let left = -wordWidth / 2;
  for (const [index, part] of wordParts.entries()) {
    ctx.fillStyle = index === 1 ? "#b43b27" : INK;
    ctx.fillText(part, left, 0);
    left += widths[index];
  }
  ctx.restore();
  ctx.fillStyle = INK;
  centeredText(ctx, page.sentence, { x: w * 0.08, y: h * 0.86, w: w * 0.84, h: h * 0.10 }, w * 0.062);
  ctx.restore();
}

export function renderPictureBookCover(ctx: CanvasRenderingContext2D, cover: PictureBookCover, size: PageRenderSize) {
  const { w, h } = size;
  paper(ctx, size);
  ctx.fillStyle = cover.coverColor;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = "#fff7d5";
  ctx.lineWidth = w * 0.008;
  ctx.strokeRect(w * 0.059, h * 0.038, w * 0.882, h * 0.924);
  ctx.fillStyle = PAPER;
  ctx.beginPath();
  ctx.roundRect(w * 0.105, h * 0.17, w * 0.79, h * 0.66, w * 0.045);
  ctx.fill();
  ctx.fillStyle = INK;
  centeredText(ctx, cover.title, { x: w * 0.15, y: h * 0.23, w: w * 0.70, h: h * 0.19 }, w * 0.085);
  ctx.font = `650 ${w * 0.042}px ${FONT_JA}`;
  ctx.fillText(cover.titleJa, w / 2, h * 0.48, w * 0.7);
  ctx.font = `800 ${w * 0.22}px ${FONT}`;
  ctx.fillText(cover.range, w / 2, h * 0.666, w * 0.7);
  ctx.restore();
}
