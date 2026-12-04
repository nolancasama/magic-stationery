import { describe, expect, it } from "vitest";
import { postgameDefaults, type Placement } from "../postgame.ts";
import { STORY_PAGE_SIZE, clampPlacement, pageHasArt, pageItems, pictureArea, placementRect, textBand } from "./compose.ts";
import { defaultPage, lostBalloon } from "./lostBalloon.ts";

describe("storybook picture layout", () => {
  const { w, h } = STORY_PAGE_SIZE;
  const area = pictureArea(w, h);
  const item: Placement = { ref: "rabbit", x: 0.4, y: 0.6, s: 0.3 };

  it("maps centre and height to pixels relative to the picture", () => {
    const aspect = 0.6;
    const rect = placementRect(item, aspect, area);
    expect(rect.w / rect.h).toBeCloseTo(aspect);
    expect(rect.h).toBeCloseTo(area.h * item.s);
    expect(rect.x + rect.w / 2).toBeCloseTo(area.x + area.w * item.x);
    expect(rect.y + rect.h / 2).toBeCloseTo(area.y + area.h * item.y);
  });

  it.each([0.01, 0.5, 1, 2, 100])("preserves aspect %s when dragging and enlarging past picture bounds", (aspect) => {
    const oversized = { ...item, x: -4, y: 5, s: 7 };
    const rect = placementRect(oversized, aspect, area);
    expect(rect.w / rect.h).toBeCloseTo(aspect);
    expect(rect.x).toBeCloseTo(area.x);
    expect(rect.y + rect.h).toBeCloseTo(area.y + area.h);
    expect(rect.w).toBeLessThanOrEqual(area.w + 1e-9);
    expect(rect.y + rect.h).toBeLessThan(textBand(w, h).y);
    const stored = clampPlacement(oversized, aspect, area);
    const reloaded = placementRect(stored, aspect, area);
    expect(reloaded.x).toBeCloseTo(rect.x);
    expect(reloaded.y).toBeCloseTo(rect.y);
    expect(reloaded.w).toBeCloseTo(rect.w);
    expect(reloaded.h).toBeCloseTo(rect.h);
  });

  it("scales layout with the page at a given aspect ratio", () => {
    const full = placementRect(item, 0.75, area);
    const half = placementRect(item, 0.75, pictureArea(w / 2, h / 2));
    expect(half).toEqual({ x: full.x / 2, y: full.y / 2, w: full.w / 2, h: full.h / 2 });
  });
});

describe("The Lost Balloon", () => {
  it("keeps the five fixed sentences, drawing order, and independent default placements", () => {
    expect(lostBalloon.pages.map((page) => page.sentence)).toEqual([
      "This is a rabbit.",
      "The rabbit has a balloon.",
      "Oh no! The balloon is in a tree!",
      "A bird can fly!",
      "The bird helps the rabbit. Thank you!"
    ]);
    expect(lostBalloon.pages.map((page) => page.draw)).toEqual(["rabbit", "balloon", "tree", "bird", null]);
    const page = defaultPage(2);
    expect(page.items.map((item) => item.ref)).toEqual(["tree", "balloon"]);
    expect(page.items[1].y).toBeLessThan(page.items[0].y);
    page.items[0].x = 0;
    expect(defaultPage(2).items[0].x).not.toBe(0);
  });

  it("keeps saved placements, fills missing ones, and checks reused art", () => {
    const save = postgameDefaults().bookstore;
    const art = { w: 8, h: 8, lw: 3, strokes: [{ c: "#f00000", p: [4, 4] }] };
    save.art.tree = art;
    const placedTree: Placement = { ref: "tree", x: 0.51, y: 0.5, s: 0.72 };
    save.pages[2].items = [placedTree];
    expect(pageItems(lostBalloon, 2, save)).toEqual([placedTree, defaultPage(2).items[1]]);
    expect(pageHasArt(lostBalloon, 2, save)).toBe(false);
    save.art.balloon = art;
    expect(pageHasArt(lostBalloon, 2, save)).toBe(true);
  });
});
