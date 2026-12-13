import { describe, expect, it } from "vitest";
import { YUKATA_TEMPLATE, type YukataDesign } from "./api.ts";
import { clipStroke, isPaintPoint, stampStrokes, YukataDraft, type YukataMotif } from "./yukataArt.ts";

const c = "#ffffff";

describe("yukata art", () => {
  it("turns every rotated motif into ink clipped to the supplied box", () => {
    const box = { x: 90, y: 90, w: 20, h: 20 };
    const motifs: YukataMotif[] = ["dots", "star", "flower", "wave", "stripe", "heart"];
    for (const motif of motifs) {
      const strokes = stampStrokes(motif, 100, 100, c, 0.18, [box]);
      expect(strokes.length, motif).toBeGreaterThan(0);
      for (const stroke of strokes) {
        expect(stroke.c).toBe(c);
        for (let i = 0; i < stroke.p.length; i += 2) {
          expect(isPaintPoint(stroke.p[i], stroke.p[i + 1], [box]), motif).toBe(true);
        }
      }
    }
    expect(stampStrokes("star", 80, 100, c, 0, [box])).toEqual([]);
  });

  it("splits a brush across the obi and clips the top and hem in template coordinates", () => {
    expect(clipStroke({ c, p: [240, 10, 240, 590], w: 17 })).toEqual([
      { c, p: [240, 60, 240, 249.99], w: 17 },
      { c, p: [240, 314.01, 240, 580], w: 17 }
    ]);
    expect(clipStroke({ c, p: [240, 280] })).toEqual([]);
    expect(clipStroke({ c, p: [20, 210, 460, 210] })).toEqual([{ c, p: [40, 210, 440, 210] }]);
    expect(clipStroke({ c, p: [20, 265, 460, 265] })).toEqual([
      { c, p: [40, 265, 149.99, 265] }, { c, p: [330.01, 265, 440, 265] }
    ]);
  });

  it("keeps a revision in template coordinates and undoes a full stamp or split brush together", () => {
    const initial: YukataDesign = {
      v: 1, base: "#ed93b4", obi: "#8758a9",
      art: { w: YUKATA_TEMPLATE.w, h: YUKATA_TEMPLATE.h, lw: 9, strokes: [{ c, p: [100, 140, 240, 180] }] }
    };
    const draft = new YukataDraft(initial);
    expect(draft.design()).toEqual(initial);
    draft.add(stampStrokes("flower", 245, 430, c, 0));
    draft.add(clipStroke({ c, p: [240, 225, 240, 350] }));
    expect(draft.groupCount).toBe(3);
    expect(draft.design().art.strokes).toHaveLength(8);
    draft.undo();
    expect(draft.design().art.strokes).toHaveLength(6);
    draft.undo();
    expect(draft.design()).toEqual(initial);
    draft.undo();
    expect(draft.design()).toEqual({ ...initial, art: { ...initial.art, strokes: [] } });
    expect(initial.art.strokes).toHaveLength(1);
  });
});
