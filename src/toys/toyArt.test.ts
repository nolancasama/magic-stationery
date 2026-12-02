import { describe, expect, it } from "vitest";
import { handleRows } from "./toyArt.ts";

describe("kendama handle drawing", () => {
  const box = { x: 10, y: 100, w: 38, h: 166 };

  it.each([["round", 250, 250], ["wide", 250, 90], ["flat line", 250, 11], ["tall", 60, 250], ["very tall", 11, 250]])("%s: big enough to see and inside the handle", (_, w, h) => {
    const rows = handleRows({ w, h }, box);
    // As wide as the handle, or as tall as it.
    expect(Math.max(rows[0].w / box.w, rows[0].h / box.h)).toBeCloseTo(1, 5);
    for (const r of rows) {
      expect(r.y).toBeGreaterThanOrEqual(box.y - 0.01);
      expect(r.y + r.h).toBeLessThanOrEqual(box.y + box.h + 0.01);
      expect(r.w / r.h).toBeCloseTo(w / h, 5);
    }
    // Never overlapping.
    for (let i = 1; i < rows.length; i++) expect(rows[i].y).toBeGreaterThanOrEqual(rows[i - 1].y + rows[i - 1].h);
  });

  it("repeats a round drawing down the handle, and draws a tall one once", () => {
    expect(handleRows({ w: 250, h: 250 }, box)).toHaveLength(4);
    expect(handleRows({ w: 50, h: 250 }, box)).toHaveLength(1);
  });
});
