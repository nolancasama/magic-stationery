import type { Art } from "../../draw/art.ts";

export const ridgeArt: Art = {
  w: 224, h: 108, lw: 4,
  strokes: [
    { c: "#456655", p: [10, 92, 28, 72, 42, 58, 60, 30, 72, 43, 93, 67, 108, 54, 126, 35, 148, 11, 160, 27, 173, 54, 182, 45, 192, 60, 211, 90, 201, 94, 133, 96, 68, 94, 10, 92] },
    { c: "#badde4", p: [119, 42, 133, 36, 143, 41, 152, 32, 163, 36] },
    { c: "#badde4", p: [47, 51, 56, 49, 63, 54, 72, 46] },
  ],
  fills: [{ x: 105, y: 82, c: "#668a63" }, { x: 147, y: 25, c: "#edf7f8" }],
};

/** Small, deliberate ink fixtures, independent of the recognition model. */
export const mountainFixtures: Record<"single" | "twin" | "flat" | "flatTwin" | "scribble" | "dot", Art> = {
  single: { w: 220, h: 120, lw: 4, strokes: [{ c: "#456655", p: [10, 110, 110, 10, 210, 110] }] },
  twin: { w: 220, h: 120, lw: 4, strokes: [{ c: "#456655", p: [10, 110, 60, 15, 110, 80, 160, 10, 210, 110] }] },
  flat: { w: 220, h: 20, lw: 4, strokes: [{ c: "#456655", p: [10, 12, 110, 8, 210, 12] }] },
  flatTwin: { w: 220, h: 20, lw: 4, strokes: [{ c: "#456655", p: [10, 12, 60, 10, 110, 11.7, 160, 9, 210, 12] }] },
  scribble: { w: 220, h: 120, lw: 4, strokes: [{ c: "#456655", p: Array.from({ length: 24 }, (_, i) =>
    i % 2 ? [210, 110] : [10 + (i % 3) * 30, 10 + (i % 4) * 15]).flat() }] },
  dot: { w: 10, h: 10, lw: 4, strokes: [{ c: "#456655", p: [5, 5] }] },
};
