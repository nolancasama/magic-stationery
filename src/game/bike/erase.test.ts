import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { sanitizeArt } from "../../draw/art.ts";
import { wheelOutline } from "./contour.ts";
import { eraseArt } from "./erase.ts";
import { sampleBikeDesign } from "./samples.ts";
import { validate } from "./validate.ts";

const line = (p = [0, 50, 100, 50]): Art => ({ w: 800, h: 420, lw: 4, strokes: [{ c: "#123456", p }] });

describe("bicycle eraser", () => {
  it("cuts the middle of a two-point segment at the exact swept capsule boundary", () => {
    const art = line();
    const out = eraseArt(art, [{ x: 50, y: 20 }, { x: 50, y: 80 }], 8);
    expect(out.strokes.map((s) => s.p)).toEqual([[0, 50, 40, 50], [60, 50, 100, 50]]);
    expect(art.strokes[0].p).toEqual([0, 50, 100, 50]);
  });

  it("interpolates circular end caps and merges overlapping path capsules", () => {
    const out = eraseArt(line(), [{ x: 40, y: 56 }, { x: 60, y: 56 }, { x: 60, y: 56 }], 8);
    expect(out.strokes[0].p).toEqual([0, 50, 32, 50]);
    expect(out.strokes[1].p).toEqual([68, 50, 100, 50]);
  });

  it("returns untouched art by identity, including tiny strokes and dots", () => {
    const art = line([0, 0, 0.1, 0]);
    art.strokes.push({ c: "#abcdef", p: [10, 10] });
    expect(eraseArt(art, [{ x: 300, y: 300 }], 40)).toBe(art);
    expect(eraseArt(art, [], 40)).toBe(art);
  });

  it("keeps colour, width, dimensions, fills, order and untouched geometry", () => {
    const art = line();
    art.strokes[0].w = 8;
    const other = { c: "#fedcba", p: [0, 150, 100, 150] };
    art.strokes.push(other);
    art.fills = [{ x: 10, y: 10, c: "#abcdef" }];
    const out = eraseArt(art, [{ x: 50, y: 50 }], 6);
    expect(out.strokes).toEqual([
      { c: "#123456", w: 8, p: [0, 50, 40, 50] },
      { c: "#123456", w: 8, p: [60, 50, 100, 50] }, other
    ]);
    expect(out.strokes[2]).toBe(other);
    expect(out.fills).toBe(art.fills);
    expect([out.w, out.h, out.lw]).toEqual([800, 420, 4]);
  });

  it("removes dots when their ink touches the path", () => {
    const art = line([20, 20]);
    expect(eraseArt(art, [{ x: 30, y: 20 }], 8).strokes).toEqual([]);
    expect(eraseArt(art, [{ x: 30.1, y: 20 }], 8)).toBe(art);
  });

  it("drops only new subpixel specks and keeps short visible fragments", () => {
    const out = eraseArt(line(), [{ x: 10.1, y: 50 }], 8);
    expect(out.strokes).toHaveLength(1);
    expect(out.strokes[0].p[0]).toBeCloseTo(20.1);
    expect(out.strokes[0].p.slice(1)).toEqual([50, 100, 50]);
    expect(eraseArt(line(), [{ x: 12, y: 50 }], 8).strokes[0].p).toEqual([0, 50, 2, 50]);
  });

  it("keeps the longest 200 fragments in their original order at the save cap", () => {
    const art = line();
    art.strokes = Array.from({ length: 200 }, (_, i) => ({ c: "#123456", p: [0, i * 2, 100 + i, i * 2] }));
    const out = eraseArt(art, [{ x: 10, y: 0 }, { x: 10, y: 398 }], 2);
    expect(out.strokes).toHaveLength(200);
    for (const stroke of out.strokes) expect(stroke.p[0]).toBeCloseTo(14);
    expect(out.strokes.map((s) => s.p[1])).toEqual(art.strokes.map((s) => s.p[1]));
    expect(sanitizeArt(out)?.strokes).toEqual(out.strokes);
  });

  it("keeps all fragment points within the saved 4000-number limit", () => {
    const art = line(Array.from({ length: 2000 }, (_, i) => [i / 10, 50]).flat());
    const out = eraseArt(art, [{ x: 0, y: 50 }], 0);
    expect(out.strokes.every((s) => s.p.length <= 4000)).toBe(true);
    expect(sanitizeArt(out)?.strokes).toEqual(out.strokes);
  });

  it("opens a circle wheel and accepts the child's redrawn gap", () => {
    const wheel = sampleBikeDesign().rear.art;
    expect(wheelOutline(wheel).ok).toBe(true);
    const out = eraseArt(wheel, [{ x: 175, y: 172 }], 24);
    expect(wheelOutline(out)).toMatchObject({ ok: false, reason: "open" });
    const gap = [...out.strokes[0].p.slice(-2), ...wheel.strokes[0].p.slice(69 * 2, 76 * 2), ...out.strokes[1].p.slice(0, 2)];
    const repaired = { ...out, strokes: [...out.strokes, { ...wheel.strokes[0], p: gap }] };
    expect(wheelOutline(repaired).ok).toBe(true);
  });

  it("reports a frame split after a cut through its connecting ink", () => {
    const design = sampleBikeDesign();
    expect(validate(design).status).toBe("complete");
    design.frame = eraseArt(design.frame, [{ x: 400, y: 0 }, { x: 400, y: 420 }], 24);
    expect(validate(design).problems).toContainEqual(expect.objectContaining({ code: "frameSplit", severity: "incomplete" }));
  });
});
