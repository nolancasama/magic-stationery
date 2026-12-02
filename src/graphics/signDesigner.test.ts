import { describe, expect, it } from "vitest";
import { artFromDrawing } from "../draw/art.ts";
import { SIGN_NAME_MAX } from "../game/save.ts";
import { letterCells, signLines } from "./signArt.ts";
import {
  clampSignLayout, cleanSignName, cropSignInk, finishSignLetters, freeSignArt, reusableLetter, reuseSignLetter, signLetterBoxes
} from "./signDesigner.ts";

const sketch = { strokes: [{ color: "#2f3a75", points: [[30, 40], [70, 80]] as [number, number][] }] };

describe("sign names", () => {
  it("preserves free English text, digits, spaces and supported punctuation", () => {
    expect(cleanSignName("Pop 17.,!?&'-")).toBe("Pop 17.,!?&'-");
    expect(cleanSignName("A🎨rあt<_> Shop")).toBe("Art Shop");
    expect(cleanSignName("X".repeat(40))).toHaveLength(SIGN_NAME_MAX);
  });

  it("gives writable letters boxes, leaves gaps, and uses font punctuation automatically", () => {
    const name = "Po P?9";
    expect(signLetterBoxes(name).map((letter) => letter.kind)).toEqual([
      "pending", "pending", "space", "pending", "magic", "pending"
    ]);
  });

  it("reuses the original artwork and adds magic only to boxes still pending", () => {
    const name = "POP ART";
    const boxes = signLetterBoxes(name);
    const p = { kind: "handwritten" as const, art: artFromDrawing(sketch) };
    const o = { kind: "handwritten" as const, art: artFromDrawing(sketch) };
    boxes[0] = p;
    boxes[1] = o;
    expect(reusableLetter(name, boxes, 2)).toBe(0);
    expect(reusableLetter(name, boxes, 4)).toBe(-1);
    const finished = finishSignLetters(reuseSignLetter(boxes, 0, 2));
    expect(finished[0]).toBe(p);
    expect(finished[1]).toBe(o);
    expect(finished[2]).toBe(p);
    expect(finished.map((b) => b.kind)).toEqual([
      "handwritten", "handwritten", "handwritten", "space", "magic", "magic", "magic"
    ]);
    expect(signLetterBoxes("PIP ART", name, finished)[1]).toEqual({ kind: "pending" });
  });
});

describe("sign ink and layout", () => {
  it("records crop placement in the original sign coordinates including thick ink", () => {
    const drawing = { strokes: [{ ...sketch.strokes[0], width: 20 }] };
    const crop = cropSignInk(drawing, 200, 100)!;
    expect(crop.at).toEqual({ x: 19 / 200, y: 29 / 100, w: 62 / 200, h: 62 / 100 });
    expect(crop.art.strokes[0].p).toEqual([11, 11, 51, 51]);
    expect(crop.art.strokes[0].w).toBe(20);
    expect(freeSignArt(crop, 200, 100)?.strokes[0].p).toEqual([30, 40, 70, 80]);
  });

  it("clips the crop at the board edges while keeping its artwork in place", () => {
    const drawing = { strokes: [{ ...sketch.strokes[0], width: 20, points: [[1, 1]] as [number, number][] }] };
    const crop = cropSignInk(drawing, 200, 100)!;
    expect(crop.at).toEqual({ x: 0, y: 0, w: 12 / 200, h: 12 / 100 });
    expect(crop.art.strokes[0].p).toEqual([1, 1]);
    expect(cropSignInk({ strokes: [] }, 200, 100)).toBeNull();
  });

  it("wraps a long name and keeps moved, enlarged lettering on the board", () => {
    const name = "ABCDEFGHIJKLMNOPQRST";
    expect(signLines(name, true)).toEqual([{ start: 0, text: "ABCDEFGHIJ" }, { start: 10, text: "KLMNOPQRST" }]);
    expect(signLines("ART SHOP", true)).toEqual([{ start: 0, text: "ART" }, { start: 4, text: "SHOP" }]);
    const layout = clampSignLayout(name, "letters", { x: -4, y: 10, s: 10 });
    const cells = letterCells({ name, layout });
    expect(layout.s).toBeGreaterThan(1);
    expect(new Set(cells.map((cell) => cell.y)).size).toBe(2);
    for (const { x, y, w, h } of cells) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(1);
      expect(y + h).toBeLessThanOrEqual(1);
    }
    const shrunk = clampSignLayout(name, "typed", { x: 0.5, y: 0.5, s: 0.01 });
    expect(letterCells({ name, layout: shrunk })[0].h).toBeCloseTo(0.3);
  });
});
