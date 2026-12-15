import { describe, expect, it } from "vitest";
import { BridgeDeck, DECK_OVERRUN, DECK_PX, DECK_WIDTH, DECK_Y, WALK_HALF, deckArch, deckArchRise, deckEdgeGeometry, fromDeck, toDeck } from "./deck.ts";
import type { Art } from "../../draw/art.ts";
import type { BridgeSite } from "./bridge.ts";
import { createBridgeSupport } from "./support.ts";

describe("bridge deck arch (2026-12-15: arched footbridge)", () => {
  it("rises about 30 % of the span, round at the crown, from the deck's ends", () => {
    const span = 3.2, rise = deckArchRise(span);
    expect(rise / span).toBeGreaterThanOrEqual(0.28);
    expect(rise / span).toBeLessThanOrEqual(0.4);
    expect(deckArch(-DECK_OVERRUN, span, rise)).toBe(0);
    expect(deckArch(span + DECK_OVERRUN, span, rise)).toBeCloseTo(0, 9);
    expect(deckArch(-DECK_OVERRUN - 0.3, span, rise)).toBe(0);
    expect(deckArch(span / 2, span, rise)).toBeCloseTo(rise);
    // Already well up where the banks end, and symmetric.
    expect(deckArch(0, span, rise)).toBeGreaterThan(0.2 * rise);
    expect(deckArch(0.7, span, rise)).toBeCloseTo(deckArch(span - 0.7, span, rise));
  });

  it("keeps every walking slope at or under about 32° on all spans", () => {
    for (const span of [1.5, 2.4, 3.2, 4.4, 5.4]) {
      const rise = deckArchRise(span);
      let steepest = 0;
      for (let a = -DECK_OVERRUN; a < span + DECK_OVERRUN; a += 0.01) {
        steepest = Math.max(steepest, Math.abs(deckArch(a + 0.01, span, rise) - deckArch(a, span, rise)) / 0.01);
      }
      expect(Math.atan(steepest) * 180 / Math.PI).toBeLessThan(32.5);
    }
  });

  it("is smaller on short spans", () => {
    expect(deckArchRise(1.5)).toBeLessThan(deckArchRise(3));
  });
});

const SITE: BridgeSite = {
  community: { x: 0, z: 0 }, farm: { x: 4.4, z: 0 }, centre: { x: 2.2, z: 0 },
  across: { x: -1, z: 0 }, span: 4.4, water: 3.4
};
const COLS = 384, ROWS = 218;
const localX = (c: number) => c * 6 / COLS - DECK_OVERRUN;
const localZ = (r: number) => DECK_WIDTH / 2 - r * DECK_WIDTH / ROWS;

/** Deliberately simple RGBA fixtures: geometry tests need neither a canvas nor a GPU. */
function raster() {
  const image = { width: COLS, height: ROWS, data: new Uint8ClampedArray(COLS * ROWS * 4) };
  const rect = (x0: number, y0: number, x1: number, y1: number, alpha = 255, rgb = 0x83542e) => {
    for (let r = y0; r < y1; r++) for (let c = x0; c < x1; c++) {
      const i = (r * COLS + c) * 4;
      image.data.set([(rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255, alpha], i);
    }
  };
  return { image, rect };
}

describe("bridge width and walking heights", () => {
  it("keeps the saved pixel frame while widening only the recommendation", () => {
    expect(WALK_HALF * 2).toBeCloseTo(1.9);
    expect(DECK_WIDTH).toBe(3.4);
    expect(DECK_PX).toBe(64);
    for (const [px, py] of [[0, 0], [128, 192], [384, 218]]) {
      const p = fromDeck(SITE, px, py);
      const back = toDeck(SITE, p.x, p.z);
      expect(back[0]).toBeCloseTo(px);
      expect(back[1]).toBeCloseTo(py);
    }
  });

  it("stands on arched ink outside the old strip and returns null over its interior gap", () => {
    const stroke = (z: number) => ({ c: "#83542e", w: 12, p: [0, (1.7 - z) * 64, 384, (1.7 - z) * 64] });
    const art: Art = { w: COLS, h: ROWS, lw: 12, strokes: [stroke(-1.2), stroke(1.2)] };
    const support = createBridgeSupport(art, SITE, (x) => x > 0.5 && x < 3.9);
    // Height lookup has no rendering dependency; the constructor builds the separately tested meshes.
    const deck = Object.assign(Object.create(BridgeDeck.prototype) as BridgeDeck, { site: SITE, support, rise: deckArchRise(SITE.span) });
    expect(deck.heightAt(2.2, 1.2)).toBeCloseTo(DECK_Y + deck.archAt(2.2, 1.2));
    expect(deck.heightAt(2.2, -1.2)).toBeCloseTo(DECK_Y + deck.rise);
    expect(deck.heightAt(2.2, 0)).toBeNull();
    expect(deck.heightAt(2.2, 1.71)).toBeNull();
    const legacy = Object.assign(Object.create(BridgeDeck.prototype) as BridgeDeck, { site: SITE, support: null, rise: deck.rise });
    expect(legacy.heightAt(2.2, 0)).toBeCloseTo(DECK_Y + deck.rise);
    expect(legacy.heightAt(2.2, 0.8)).toBeNull();
  });
});

describe("bridge ink walls and visual curbs", () => {
  it("walls every side of an interior hole without any triangle spanning it", () => {
    const { image, rect } = raster();
    rect(32, 20, 352, 198);
    rect(128, 78, 256, 140, 0);
    const { geometry, wallTriangles } = deckEdgeGeometry(image, SITE.span);
    const p = geometry.getAttribute("position"), holeEdges = new Set<string>();
    const left = localX(128), right = localX(256), low = localZ(140), high = localZ(78);
    for (let i = 0; i < wallTriangles * 3; i += 3) {
      const xs = [0, 1, 2].map((j) => p.getX(i + j)), zs = [0, 1, 2].map((j) => p.getZ(i + j));
      // A wall triangle is a vertical edge in plan: it cannot intersect the open hole rectangle.
      const crossesHole = Math.max(...xs) > left + 1e-6 && Math.min(...xs) < right - 1e-6
        && Math.max(...zs) > low + 1e-6 && Math.min(...zs) < high - 1e-6;
      expect(crossesHole).toBe(false);
      if (zs.every((z) => z >= low - 1e-6 && z <= high + 1e-6)) {
        if (xs.every((x) => Math.abs(x - left) < 1e-6)) holeEdges.add("left");
        if (xs.every((x) => Math.abs(x - right) < 1e-6)) holeEdges.add("right");
      }
      if (xs.every((x) => x >= left - 1e-6 && x <= right + 1e-6)) {
        if (zs.every((z) => Math.abs(z - low) < 1e-6)) holeEdges.add("low");
        if (zs.every((z) => Math.abs(z - high) < 1e-6)) holeEdges.add("high");
      }
      for (let j = 0; j < 3; j++) {
        const lift = p.getY(i + j) - DECK_Y - deckArch(xs[j], SITE.span, deckArchRise(SITE.span));
        expect(Math.min(Math.abs(lift), Math.abs(lift + 0.16))).toBeLessThan(1e-6);
      }
    }
    expect(holeEdges.size).toBe(4);
    geometry.dispose();
  });

  it("curbs only a continuous long outer run, staying on its ink and following the arch", () => {
    const { image, rect } = raster();
    rect(40, 8, 160, 20); // Long outer edge on one side only.
    rect(220, 8, 230, 20); // Short isolated edge: no curb.
    const { geometry, wallTriangles, curbTriangles } = deckEdgeGeometry(image, SITE.span);
    expect(curbTriangles).toBeGreaterThan(0);
    const p = geometry.getAttribute("position");
    let hasTop = false;
    for (let i = wallTriangles * 3; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      expect(x).toBeGreaterThanOrEqual(localX(40) - 1e-6);
      expect(x).toBeLessThanOrEqual(localX(160) + 1e-6);
      expect(z).toBeGreaterThanOrEqual(localZ(20) - 1e-6);
      expect(z).toBeLessThanOrEqual(localZ(8) + 1e-6);
      const lift = p.getY(i) - DECK_Y - deckArch(x, SITE.span, deckArchRise(SITE.span));
      expect(Math.min(Math.abs(lift), Math.abs(lift - 0.07))).toBeLessThan(1e-6);
      hasTop ||= lift > 0.069;
    }
    expect(hasTop).toBe(true);
    geometry.dispose();
  });

  it("adds no curb for empty edges, short runs or separated dots", () => {
    for (const pattern of ["centre", "short", "dots", "empty"]) {
      const { image, rect } = raster();
      if (pattern === "centre") rect(32, 90, 352, 128);
      if (pattern === "short") rect(32, 8, 48, 20);
      if (pattern === "dots") for (let c = 32; c < 352; c += 16) rect(c, 8, c + 8, 20);
      const result = deckEdgeGeometry(image, SITE.span);
      expect(result.curbTriangles).toBe(0);
      result.geometry.dispose();
    }
  });

  it("preserves legacy texture orientation and samples boundary ink colours", () => {
    const { image, rect } = raster();
    rect(32, 20, 96, 40, 255, 0xff0000);
    const modern = deckEdgeGeometry(image, SITE.span), legacy = deckEdgeGeometry(image, SITE.span, true);
    const a = modern.geometry.getAttribute("position"), b = legacy.geometry.getAttribute("position");
    const colours = modern.geometry.getAttribute("color");
    for (let i = 0; i < a.count; i++) {
      expect(b.getX(i)).toBe(a.getX(i));
      expect(b.getY(i)).toBe(a.getY(i));
      expect(b.getZ(i)).toBe(-a.getZ(i));
      if (i < modern.wallTriangles * 3) {
        expect(colours.getX(i)).toBeCloseTo(0.8);
        expect(colours.getY(i)).toBe(0);
        expect(colours.getZ(i)).toBe(0);
      }
    }
    modern.geometry.dispose(); legacy.geometry.dispose();
  });

  it("merges a dense multicolour plank drawing below 20k triangles", () => {
    const { image, rect } = raster();
    // Dense lattice, many holes and intersections, with long ink on both outer sides.
    for (let c = 0; c < COLS - 8; c += 14) rect(c, 0, c + 8, ROWS, 255, c % 28 ? 0x83542e : 0x3355aa);
    for (let r = 0; r < ROWS - 8; r += 18) rect(0, r, COLS, r + 8);
    rect(0, ROWS - 8, COLS, ROWS);
    const { geometry, wallTriangles, curbTriangles } = deckEdgeGeometry(image, SITE.span);
    expect(wallTriangles).toBeGreaterThan(0);
    expect(curbTriangles).toBeGreaterThan(0);
    expect(geometry.getAttribute("position").count / 3).toBeLessThan(20_000);
    expect(geometry.groups).toHaveLength(0); // One material, one merged draw call for all sides/curbs.
    geometry.dispose();
  });

  it("adds railings to the same mesh on the drawn edges, in the ink colour, waist high on the arch", () => {
    const { image, rect } = raster();
    rect(0, 60, COLS, 160);
    const stroke = { c: "#3355aa", w: 100, p: [0, 110, 384, 110] };
    const art: Art = { w: COLS, h: ROWS, lw: 12, strokes: [stroke] };
    const support = createBridgeSupport(art, SITE, (x) => x > 0.5 && x < 3.9);
    expect(support.rails.lines).toHaveLength(2);
    const { geometry, railTriangles } = deckEdgeGeometry(image, SITE.span, false, support.rails.lines);
    expect(railTriangles).toBeGreaterThan(0);
    expect(geometry.groups).toHaveLength(0);
    const p = geometry.getAttribute("position"), c = geometry.getAttribute("color");
    const first = p.count - railTriangles * 3;
    let top = -Infinity, near = Infinity, far = -Infinity, minX = Infinity, maxX = -Infinity;
    for (let i = first; i < p.count; i++) {
      top = Math.max(top, p.getY(i) - DECK_Y - deckArch(p.getX(i), SITE.span, deckArchRise(SITE.span)));
      near = Math.min(near, p.getZ(i)); far = Math.max(far, p.getZ(i));
      minX = Math.min(minX, p.getX(i)); maxX = Math.max(maxX, p.getX(i));
      expect(c.getZ(i)).toBeGreaterThan(c.getX(i)); // Blue ink.
    }
    expect(top).toBeGreaterThan(0.65);
    expect(top).toBeLessThan(0.8);
    // The stroke covers py 60..160 (local z 0.76..-0.80); rails stay on it.
    expect(far).toBeLessThanOrEqual(0.77);
    expect(near).toBeGreaterThanOrEqual(-0.81);
    expect(far - near).toBeGreaterThan(1.4);
    // The ends of the crossing stay open.
    expect(minX).toBeGreaterThan(0.1);
    expect(maxX).toBeLessThan(SITE.span - 0.1);
    geometry.dispose();
  });
});
