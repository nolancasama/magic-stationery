import { describe, expect, it } from "vitest";
import { artFromDrawing } from "../draw/art.ts";
import { SIGN_NAME_MAX } from "../game/save.ts";
import { fitSignText, letterCells, signLines } from "./signArt.ts";
import {
  cleanSignName, cropSignInk, finishSignLetters, freeSignArt, reusableLetter, reuseSignLetter, signLetterBoxes, strokeNear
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

  it("keeps the legacy layout for a long name on two lines", () => {
    const name = "ABCDEFGHIJKLMNOPQRST";
    expect(signLines(name, true)).toEqual([{ start: 0, text: "ABCDEFGHIJ" }, { start: 10, text: "KLMNOPQRST" }]);
    expect(signLines("ART SHOP", true)).toEqual([{ start: 0, text: "ART" }, { start: 4, text: "SHOP" }]);
    const cells = letterCells({ name, layout: { x: 0.5, y: 0.5, s: 1 } });
    expect(new Set(cells.map((cell) => cell.y)).size).toBe(2);
    for (const { x, y, w, h } of cells) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(x + w).toBeLessThanOrEqual(1);
      expect(y + h).toBeLessThanOrEqual(1);
    }
  });

  it("detects an eraser touching the middle of a drawn segment", () => {
    expect(strokeNear(sketch.strokes[0], [50, 60], 2)).toBe(true);
    expect(strokeNear(sketch.strokes[0], [50, 85], 2)).toBe(false);
  });
});

describe("Fill Sign", () => {
  const measure = (text: string) => ({
    left: 0.02,
    right: [...text].reduce((width, char) => width + (char === " " ? 0.28 : 0.7), 0) - 0.02,
    ascent: 0.68,
    descent: 0.04
  });
  const fit = (name: string) => fitSignText(name, 800, 226, measure)!;

  it("fills the width with a short one-line name", () => {
    const short = fit("ART SHOP");
    expect(short.lines.map((l) => l.text)).toEqual(["ART SHOP"]);
    expect(short.width).toBeGreaterThan(720);
    expect(short.fontSize).toBeGreaterThan(125);
  });

  it("chooses a two-line word break when it gives a long name larger type", () => {
    const long = fit("MATSUBARA SHOP");
    expect(long.lines.map((l) => l.text)).toEqual(["MATSUBARA", "SHOP"]);
    expect(long.fontSize).toBeGreaterThan(800 * 0.91 / 9.38);
    expect(long.fontSize).toBeLessThan(fit("ART SHOP").fontSize);
  });

  it.each(["A", "MATSUBARA SHOP", "AB C DEFGHIJKLMN", "ABCDEFGHIJKLMNOPQRST"])("keeps %s inside the canvas", (name) => {
    const fitted = fit(name);
    expect(fitted.width).toBeLessThanOrEqual(800 * 0.91 + 1e-8);
    expect(fitted.height).toBeLessThanOrEqual(226 * 0.8 + 1e-8);
    for (const line of fitted.lines) {
      const ink = measure(line.text);
      expect(line.x - ink.left).toBeGreaterThanOrEqual(0);
      expect(line.y - ink.ascent).toBeGreaterThanOrEqual(0);
      expect((line.x + ink.right) * fitted.fontSize).toBeLessThanOrEqual(fitted.width + 1e-8);
      expect((line.y + ink.descent) * fitted.fontSize).toBeLessThanOrEqual(fitted.height + 1e-8);
    }
  });
});
