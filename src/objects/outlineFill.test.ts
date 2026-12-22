// 2026-12-22: children often draw an egg or a ball as an outline that doesn't quite meet. The
// automatic fill must still find its inside (so the 2D picture and the 3D volume are solid),
// without filling a U, a C or a smile, and without closing a ring's real opening.
// Mirrors paintFills in draw/art.ts on a plain mask (the unit tests have no canvas).
import { describe, expect, it } from "vitest";
import { interior, outlineBridges, OUTLINE_GAP } from "../draw/fill.ts";
import { reconstructPixels, ringRaster } from "./drawnVolume.ts";
import type { RasterImage } from "../vendor/draw-to-3d/types";

const W = 96, H = 96;
const LINE = [90, 60, 40], FILL = [250, 214, 170];
type Stroke = { p: number[] };

/** Points around an ellipse from `start` (radians, 0 = top) for `sweep` radians. */
function arc(cx: number, cy: number, rx: number, ry: number, start: number, sweep: number, n = 48): Stroke {
  const p: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = start + (sweep * i) / n;
    p.push(cx + rx * Math.sin(t), cy - ry * Math.cos(t));
  }
  return { p };
}
const egg = (gapDegrees: number) => arc(48, 50, 26, 34, (gapDegrees / 2) * Math.PI / 180, 2 * Math.PI - gapDegrees * Math.PI / 180);

function mask(strokes: Stroke[], segments: number[][], width: number): Uint8Array {
  const m = new Uint8Array(W * H), r = width / 2;
  const seg = (x1: number, y1: number, x2: number, y2: number) => {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
      const t = l2 ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / l2)) : 0;
      if (Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= r) m[y * W + x] = 1;
    }
  };
  for (const s of strokes) for (let i = 2; i + 1 < s.p.length; i += 2) seg(s.p[i - 2], s.p[i - 1], s.p[i], s.p[i + 1]);
  for (const [x1, y1, x2, y2] of segments) seg(x1, y1, x2, y2);
  return m;
}

/** The automatic fill as paintFills does it: thick line mask (+ bridges), then the inside. */
function autoFill(strokes: Stroke[], bridge = true) {
  const joins = bridge ? outlineBridges(strokes).map((b) => [b.x1, b.y1, b.x2, b.y2]) : [];
  const inside = interior(mask(strokes, joins, 6), W, H);
  let area = 0;
  for (const v of inside) area += v;
  return { inside, area, joins };
}

/** RGBA picture: the child's visible lines over the automatic fill. */
function picture(strokes: Stroke[], inside: Uint8Array | null): RasterImage {
  const lines = mask(strokes, [], 3), data = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const c = lines[i] ? LINE : inside?.[i] ? FILL : null;
    if (c) data.set([...c, 255], i * 4);
  }
  return { width: W, height: H, data };
}
const eggArea = Math.PI * 26 * 34;

function expectSolidEgg(strokes: Stroke[]) {
  const { inside, area } = autoFill(strokes);
  expect(area).toBeGreaterThan(eggArea * 0.75);
  const result = reconstructPixels(picture(strokes, inside), "egg");
  expect(result).not.toBeNull();
  expect(result!.method).not.toBe("extrude");
  const [w, h, d] = result!.properties!.dimensions;
  expect(d / w).toBeGreaterThan(0.6);
  expect(h / w).toBeGreaterThan(1.1);
  // The child's colours are kept: the texture shows both the outline and the fill.
  const tex = result!.texture!;
  const at = (x: number, y: number) => {
    const i = (Math.floor(y * tex.height / H) * tex.width + Math.floor(x * tex.width / W)) * 4;
    return Array.from(tex.data.slice(i, i + 3));
  };
  const close = (c: number[], t: number[]) => Math.abs(c[0] - t[0]) + Math.abs(c[1] - t[1]) + Math.abs(c[2] - t[2]) < 30;
  expect(close(at(48, 50), FILL)).toBe(true);
  expect(close(at(48 + 26, 50), LINE)).toBe(true);
}

describe("nearly closed outlines become solid objects", () => {
  it("1. a fully closed egg outline", () => expectSolidEgg([egg(0)]));

  it("2. an egg outline with a small gap", () => expectSolidEgg([egg(12)]));

  it("3. an egg outline with a larger but plausible child-drawn gap", () => {
    const stroke = egg(32);
    // Without the join the fill leaks out through the gap: the old hollow, unusable egg.
    expect(autoFill([stroke], false).area).toBe(0);
    expect(outlineBridges([stroke])).toHaveLength(1);
    expectSolidEgg([stroke]);
  });

  it("3b. an egg drawn as two arcs that don't quite meet at either end", () => {
    const left = arc(48, 50, 26, 34, Math.PI + 0.18, Math.PI - 0.36);
    const right = arc(48, 50, 26, 34, 0.18, Math.PI - 0.36);
    expect(autoFill([left, right], false).area).toBe(0);
    expect(outlineBridges([left, right])).toHaveLength(2);
    expectSolidEgg([left, right]);
  });

  it("4. a genuinely open U, a C with a wide mouth, a smile and a line stay open", () => {
    const u: Stroke = { p: [24, 16, 24, 60, 30, 74, 48, 80, 66, 74, 72, 60, 72, 16] };
    const c = arc(48, 48, 30, 30, (70 / 2) * Math.PI / 180 + Math.PI / 2, 2 * Math.PI - 70 * Math.PI / 180);
    const smile = arc(48, 30, 30, 30, Math.PI * 0.65, Math.PI * 0.7);
    const line: Stroke = { p: [10, 80, 50, 40, 86, 12] };
    for (const shape of [u, c, smile, line]) {
      expect(outlineBridges([shape])).toHaveLength(0);
      expect(autoFill([shape]).area).toBe(0);
    }
    // The ratios are the rule, not the test's numbers: the C's mouth is above the size limit.
    const cGap = Math.hypot(c.p[0] - c.p[c.p.length - 2], c.p[1] - c.p[c.p.length - 1]);
    expect(cGap).toBeGreaterThan(OUTLINE_GAP.ofSize * 60);
  });

  it("5. an object with an intentional hole keeps it (a ring whose outer edge has a gap)", () => {
    const outer = arc(48, 48, 38, 38, 0.25, 2 * Math.PI - 0.5);
    const inner = arc(48, 48, 15, 15, 0, 2 * Math.PI);
    const { inside } = autoFill([outer, inner]);
    // The band is filled now; the ring keeps its real opening through the existing ring path.
    const raw = picture([outer, inner], null), filled = picture([outer, inner], inside);
    const ring = ringRaster(raw, filled);
    expect(ring.data[(48 * W + 48) * 4 + 3]).toBe(0);
    expect(ring.data[(48 * W + 48 + 26) * 4 + 3]).toBe(255);
    const result = reconstructPixels(ring, "swim-ring");
    expect(result).not.toBeNull();
    expect(result!.diagnostics.stats.holes).toBeGreaterThanOrEqual(1);
    // A closed inner loop is never joined to anything else.
    expect(outlineBridges([outer, inner]).every((b) => b.strokes[0] === b.strokes[1])).toBe(true);
  });
});
