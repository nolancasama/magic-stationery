import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { alphaOutlines, bodyGeometry, carDepth, MAX_POINTS, outlineHeight, plushDepth, wheelGeometries, type Pixels } from "./toy3d.ts";

/** An RGBA picture, opaque wherever `inside` says. */
function picture(width: number, height: number, inside: (x: number, y: number) => boolean): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (inside(x, y)) data[(y * width + x) * 4 + 3] = 255;
  return { data, width, height };
}

/** A long low car body with a cabin bump: an unusual, not-a-box silhouette. */
const car = picture(340, 180, (x, y) => (x >= 20 && x < 320 && y >= 90 && y < 150) || (x >= 110 && x < 230 && y >= 40 && y < 90));
/** An animal: round body, two tall ears and a tail sticking out. */
const animal = picture(256, 256, (x, y) =>
  (x - 128) ** 2 + (y - 150) ** 2 < 70 ** 2 || (x >= 80 && x < 100 && y >= 40 && y < 100) || (x >= 156 && x < 176 && y >= 40 && y < 100) ||
  (x >= 190 && x < 240 && y >= 170 && y < 182));

function bounds(points: [number, number][][]) {
  const xs = points.flat().map((p) => p[0]), ys = points.flat().map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function box(g: THREE.BufferGeometry) {
  g.computeBoundingBox();
  return g.boundingBox!;
}

describe("2.5D toy outlines", () => {
  it("trace the drawn silhouette, not a stock shape", () => {
    const cell = 340 / 96;
    const b = bounds(alphaOutlines(car));
    expect(Math.abs(b.minX - 20)).toBeLessThan(cell * 1.5);
    expect(Math.abs(b.maxX - 320)).toBeLessThan(cell * 1.5);
    expect(Math.abs(b.minY - 40)).toBeLessThan(cell * 1.5);
    expect(Math.abs(b.maxY - 150)).toBeLessThan(cell * 1.5);
    // The cabin bump survives: the top edge is not straight across.
    const top = alphaOutlines(car)[0].filter(([, y]) => y < 60).map(([x]) => x);
    expect(Math.min(...top)).toBeGreaterThan(95);
    expect(Math.max(...top)).toBeLessThan(245);
  });

  it("keep ears and tails", () => {
    const loop = alphaOutlines(animal)[0];
    const b = bounds([loop]);
    expect(b.minY).toBeLessThan(48);
    expect(b.maxX).toBeGreaterThan(232);
  });

  it("are empty for an empty picture", () => {
    expect(alphaOutlines(picture(64, 64, () => false))).toEqual([]);
  });
});

describe("2.5D toy bodies", () => {
  it("a car has depth and keeps the picture's outline", () => {
    const outlines = alphaOutlines(car);
    const depth = carDepth(outlineHeight(outlines));
    const g = bodyGeometry({ width: 340, height: 180, outlines, depth })!;
    expect(g).not.toBeNull();
    expect(g.groups.map((gr) => gr.materialIndex)).toEqual([0, 1]);
    const b = box(g);
    expect(b.max.z - b.min.z).toBeCloseTo(depth, 3);
    expect(b.min.z).toBeCloseTo(-depth / 2, 3);
    const o = bounds(outlines);
    expect(b.min.x).toBeCloseTo(o.minX - 170, 3);
    expect(b.max.x).toBeCloseTo(o.maxX - 170, 3);
    expect(b.max.y).toBeCloseTo(90 - o.minY, 3);
    expect(b.min.y).toBeCloseTo(90 - o.maxY, 3);
  });

  it("the faces show the picture where it was drawn", () => {
    const outlines = alphaOutlines(car);
    const g = bodyGeometry({ width: 340, height: 180, outlines, depth: 30 })!;
    const pos = g.getAttribute("position"), uv = g.getAttribute("uv");
    for (let i = 0; i < pos.count; i += 7) {
      expect(uv.getX(i)).toBeCloseTo(pos.getX(i) / 340 + 0.5, 5);
      expect(uv.getY(i)).toBeCloseTo(pos.getY(i) / 180 + 0.5, 5);
    }
  });

  it("a plush is soft-edged and never bigger than its silhouette", () => {
    const outlines = alphaOutlines(animal);
    const { depth, bevel } = plushDepth(outlineHeight(outlines));
    expect(bevel).toBeGreaterThan(0);
    const g = bodyGeometry({ width: 256, height: 256, outlines, depth, bevel })!;
    const b = box(g), o = bounds(outlines);
    expect(b.max.z - b.min.z).toBeCloseTo(depth, 3);
    expect(b.min.x).toBeGreaterThanOrEqual(o.minX - 128 - 0.01);
    expect(b.max.x).toBeLessThanOrEqual(o.maxX - 128 + 0.01);
    expect(b.max.y).toBeLessThanOrEqual(128 - o.minY + 0.01);
    // Front and back faces both exist (the rounded edge is the side group).
    const front = new Set<number>(), back = new Set<number>();
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getZ(i) - depth / 2) < 1e-4) front.add(i);
      if (Math.abs(pos.getZ(i) + depth / 2) < 1e-4) back.add(i);
    }
    expect(front.size).toBeGreaterThan(10);
    expect(back.size).toBe(front.size);
  });

  it("falls back (null) when there is nothing or too much to extrude", () => {
    expect(bodyGeometry({ width: 10, height: 10, outlines: [], depth: 4 })).toBeNull();
    const zigzag: [number, number][] = Array.from({ length: MAX_POINTS + 2 }, (_, i) => [i, i % 2 ? 0 : 3]);
    expect(bodyGeometry({ width: 800, height: 10, outlines: [zigzag], depth: 4 })).toBeNull();
  });
});

describe("2.5D car wheels", () => {
  it("are real cylinders on both sides of the body, at the wheel positions", () => {
    const centres = [{ x: -100, y: -60 }, { x: 100, y: -60 }];
    const { tyres, faces } = wheelGeometries({ centres, r: 24, thickness: 12, offset: 40 });
    const t = box(tyres), f = box(faces);
    expect(t.min.x).toBeCloseTo(-124, 3);
    expect(t.max.x).toBeCloseTo(124, 3);
    expect(t.min.y).toBeCloseTo(-84, 3);
    expect(t.max.y).toBeCloseTo(-36, 3);
    // Each tyre is 12 thick, centred 40 either side of the body's middle.
    expect(t.max.z).toBeCloseTo(46, 3);
    expect(t.min.z).toBeCloseTo(-46, 3);
    expect(f.max.z).toBeCloseTo(46, 3);
    expect(f.min.z).toBeCloseTo(-46, 3);
    // Four wheels: four discs of 20 segments (22 vertices each).
    expect(faces.getAttribute("position").count).toBe(4 * 22);
  });
});
