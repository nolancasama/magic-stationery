import { describe, expect, it } from "vitest";
import type { Art, ArtStroke } from "../../draw/art.ts";
import type { BridgeSite } from "./bridge.ts";
import { createBridgeSupport, SUPPORT_CELL, type BridgeSupport } from "./support.ts";
import { BANK, WIDTH_V2 } from "./river.ts";
import { shapeStrokes } from "../../draw/shapes.ts";

// Axis-aligned frame: community at x=0, farm at x=6, water from x=1 to x=5.
const SITE: BridgeSite = {
  community: { x: 0, z: 0 }, farm: { x: 6, z: 0 }, centre: { x: 3, z: 0 },
  across: { x: -1, z: 0 }, span: 6, water: 4
};
const water = (x: number, _z: number) => x > 1 && x < 5;
const px = (x: number) => (x + 0.8) * 64;
const py = (z: number) => (1.7 - z) * 64;
const line = (ax: number, az: number, bx: number, bz: number, width = 0.2): ArtStroke => ({
  c: "#83542e", w: width * 64, p: [px(ax), py(az), px(bx), py(bz)]
});
const art = (strokes: ArtStroke[]): Art => ({ w: Math.round(7.6 * 64), h: Math.round(3.4 * 64), lw: 12, strokes });
const support = (strokes: ArtStroke[]) => createBridgeSupport(art(strokes), SITE, water);
const rectangle = (ax: number, az: number, bx: number, bz: number, filled: boolean): ArtStroke[] =>
  shapeStrokes("rectangle", [px(ax), py(az)], [px(bx), py(bz)], { filled, width: 6, color: "#83542e" })
    .map(s => ({ c: s.color, w: s.width, p: s.points.flat() }));

function expectSupportedRoute(deck: BridgeSupport) {
  const route = deck.route();
  expect(route).not.toBeNull();
  expect(route![0]).toEqual(SITE.community);
  expect(route![route!.length - 1]).toEqual(SITE.farm);
  for (let i = 1; i < route!.length; i++) {
    const a = route![i - 1], b = route![i];
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / (SUPPORT_CELL / 4));
    for (let j = 0; j <= steps; j++) {
      const t = j / steps;
      expect(deck.supportedAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t)).toBe(true);
    }
  }
}

describe("ink-only bridge support", () => {
  it("supports a crossing drawn as one filled rectangle", () => {
    const deck = support(rectangle(-0.8, 0.8, 6.8, -0.8, true));
    expectSupportedRoute(deck);
    expect(deck.supportedAt(3, 0)).toBe(true);
  });

  it("supports only the lines of an outline rectangle", () => {
    const deck = support(rectangle(0.8, 1.2, 5.2, -1.2, false));
    expect(deck.supportedAt(3, 0)).toBe(false);
    expect(deck.supportedAt(3, 1.2)).toBe(true);
  });

  it("keeps a 0.3 metre gap between filled rectangles in the ink", () => {
    const left = rectangle(0, 0.8, 2.85, -0.8, true);
    const right = rectangle(3.15, 0.8, 6, -0.8, true);
    // Stroke capsules end inside the gap even though step reach can cross it.
    const rightmost = Math.max(...left.flatMap(s => s.p.filter((_, i) => i % 2 === 0).map(x => x + (s.w ?? 0) / 2)));
    const leftmost = Math.min(...right.flatMap(s => s.p.filter((_, i) => i % 2 === 0).map(x => x - (s.w ?? 0) / 2)));
    expect(leftmost - rightmost).toBeGreaterThan(0);
    expectSupportedRoute(support([...left, ...right]));
  });

  it("cannot cross when a filled rectangle ends half a metre before the far bank", () => {
    const deck = createBridgeSupport(art(rectangle(0, 0.8, 5.5, -0.8, true)), SITE, x => x > 0 && x < 6);
    expect(deck.route()).toBeNull();
    expect(deck.supportedAt(5.8, 0)).toBe(false);
  });
  it("detects and repairs a gap at the widest river's full span", () => {
    const span = WIDTH_V2.max + 2 * (BANK + 0.55);
    const site: BridgeSite = { community: { x: 0, z: 0 }, farm: { x: span, z: 0 },
      centre: { x: span / 2, z: 0 }, across: { x: -1, z: 0 }, span, water: WIDTH_V2.max };
    const make = (strokes: ArtStroke[]) => createBridgeSupport({ ...art(strokes), w: Math.round((span + 1.6) * 64) }, site,
      (x) => Math.abs(x - span / 2) < WIDTH_V2.max / 2);
    const broken = make([line(0, 0, 2.1, 0, 1.5), line(4.3, 0, span, 0, 1.5)]);
    expect(broken.route()).toBeNull();
    expect(broken.classify(span / 2, 0)).toBe("gap");
    const repaired = make([line(0, 0, span, 0, 1.5)]);
    expect(repaired.route()).not.toBeNull();
    expect(repaired.reachableAt(span / 2, 0)).toBe(true);
    expect(repaired.rails.lines).toHaveLength(2);
  });
  it("crosses a continuous solid deck and retains bank support outside the ink", () => {
    const deck = support([line(0, 0, 6, 0, 0.8)]);
    expectSupportedRoute(deck);
    expect(deck.supportedAt(3, 0)).toBe(true);
    expect(deck.supportedAt(0.5, 1)).toBe(true);
    expect(deck.supportedAt(3, 1.3)).toBe(false);
    expect(deck.contains(3, 1.71)).toBe(false);
  });

  it("opens the entire reachable width of a wide drawing, beyond the walking guide", () => {
    const deck = support([line(0, 0, 6, 0, 2.8)]);
    expectSupportedRoute(deck);
    for (const z of [-1.1, -0.9, 0, 0.9, 1.1]) expect(deck.reachableAt(3, z)).toBe(true);
    // 2026-12-15: walkers keep RAIL_CLEAR inside the railings standing on the drawing's outer edges (±1.4).
    for (const z of [-1.3, 1.3]) expect(deck.reachableAt(3, z)).toBe(false);
    expect(deck.reachableAt(3, 1.68)).toBe(false);
    expect(deck.reachableAt(3, 1.71)).toBe(false);
  });

  it("opens narrow connected ink while retaining an unsupported gap and an isolated side stroke", () => {
    const deck = support([
      line(0.8, 0, 5.2, 0, 0.08),
      line(2.4, 1.25, 3.6, 1.25, 0.08)
    ]);
    expectSupportedRoute(deck);
    expect(deck.reachableAt(3, 0)).toBe(true);
    expect(deck.supportedAt(3, 1.25)).toBe(true);
    expect(deck.reachableAt(3, 1.25)).toBe(false);
    expect(deck.reachableAt(3, 0.65)).toBe(false);
    expect(deck.classify(3, 0.65)).toBe("gap");
  });

  it("steps across closely spaced planks with gaps smaller than 0.4 metres", () => {
    const planks: ArtStroke[] = [];
    for (let x = 0.8; x <= 5.3; x += 0.45) planks.push(line(x, -1.5, x, 1.5, 0.15));
    expectSupportedRoute(support(planks));
  });

  it("leaves a large missing plank unsupported and classifies it as a gap", () => {
    const deck = support([line(0, 0, 2.2, 0, 0.5), line(3.5, 0, 6, 0, 0.5)]);
    expect(deck.route()).toBeNull();
    expect(deck.supportedAt(2.85, 0)).toBe(false);
    expect(deck.classify(2.85, 0)).toBe("gap");
  });

  it("classifies a bridge ending before the farm bank as short", () => {
    const deck = support([line(0, 0, 3, 0, 0.4)]);
    expect(deck.route()).toBeNull();
    expect(deck.supportedAt(3.5, 0)).toBe(false);
    expect(deck.classify(3.5, 0)).toBe("short");
  });

  it("finds a supported route along an irregular diagonal drawing", () => {
    const deck = support([
      line(0.6, 0, 1.6, -0.85), line(1.6, -0.85, 2.8, 0.9),
      line(2.8, 0.9, 4.1, -0.75), line(4.1, -0.75, 5.4, 0.2)
    ]);
    expectSupportedRoute(deck);
    expect(deck.route()!.length).toBeGreaterThan(2);
    expect(deck.supportedAt(3.5, 0.9)).toBe(false);
  });

  it("keeps an enclosed outline's centre empty instead of filling its silhouette", () => {
    const deck = support([
      line(0.8, -1.2, 5.2, -1.2, 0.1), line(5.2, -1.2, 5.2, 1.2, 0.1),
      line(5.2, 1.2, 0.8, 1.2, 0.1), line(0.8, 1.2, 0.8, -1.2, 0.1)
    ]);
    expect(deck.supportedAt(3, 0)).toBe(false);
    expect(deck.reachableAt(3, 0)).toBe(false);
    expect(deck.supportedAt(3, 1.2)).toBe(true);
    expect(deck.reachableAt(3, 1.2)).toBe(true);
    expectSupportedRoute(deck); // The outline itself can still be followed around the empty centre.
  });

  it("uses the real water query at each side of the frame and never bridges an empty river", () => {
    const empty = support([]);
    expect(empty.route()).toBeNull();
    expect(empty.classify(3, 0)).toBe("short");
    const bent = createBridgeSupport(art([]), SITE, (x, z) => water(x, z) && z < 0.5);
    expect(bent.supportedAt(3, -1)).toBe(false);
    expect(bent.supportedAt(3, 1)).toBe(true);
  });

  it("puts railings on a wide deck's drawn edges over the water, leaving both ends open", () => {
    const deck = support([line(0, 0.2, 6, 0.2, 1.6)]);
    expect(deck.rails.lines.map((l) => l.side).sort()).toEqual([-1, 1]);
    for (const l of deck.rails.lines) {
      // Deck-frame side is -z here (py grows as z falls): edges at z = 1.0 and z = -0.6.
      for (const p of l.points) expect(Math.abs(p.offset - (l.side > 0 ? 0.6 : -1.0))).toBeLessThan(0.02);
      expect(l.points[0].along).toBeGreaterThan(0.5);
      expect(l.points[l.points.length - 1].along).toBeLessThan(5.5);
    }
    const r = 0.26;
    // The child's body stops at the rail from inside and never stands on it; the ends are free.
    expect(deck.railBlocks(3, 0.2, r)).toBe(false);
    expect(deck.railBlocks(3, 0.85, r)).toBe(true);
    expect(deck.railBlocks(3, -0.45, r)).toBe(true);
    expect(deck.railBlocks(0.1, 0.95, r)).toBe(false);
    expect(deck.railBlocks(5.9, -0.55, r)).toBe(false);
    expectSupportedRoute(deck);
  });

  it("gives a ladder drawing railings on its side beams and keeps its rungs walkable", () => {
    const strokes: ArtStroke[] = [line(0.3, 0.6, 5.7, 0.6, 0.1), line(0.3, -0.6, 5.7, -0.6, 0.1)];
    for (let x = 0.4; x <= 5.6; x += 0.35) strokes.push(line(x, -0.6, x, 0.6, 0.1));
    const deck = support(strokes);
    expect(deck.rails.lines.length).toBe(2);
    expectSupportedRoute(deck);
  });

  it("gives tightrope, outline-only and isolated side ink no railings", () => {
    expect(support([line(0.8, 0, 5.2, 0, 0.08)]).rails.lines).toEqual([]);
    expect(support([
      line(0.8, -1.2, 5.2, -1.2, 0.1), line(5.2, -1.2, 5.2, 1.2, 0.1),
      line(5.2, 1.2, 0.8, 1.2, 0.1), line(0.8, 1.2, 0.8, -1.2, 0.1)
    ]).rails.lines.every((l) => l.points.every((p) => p.along < 1.2 || p.along > 4.8))).toBe(true);
  });

  it("never supports a step with an invisible stroke outside the texture", () => {
    const deck = support([line(0.8, 1.85, 5.2, 1.85, 0.1)]);
    // Ink ends 0.1 m outside the frame; dilation before clipping would incorrectly support this cell.
    expect(deck.supportedAt(3, 1.68)).toBe(false);
    expect(deck.route()).toBeNull();
    expect(deck.classify(3, 1.68)).toBe("short");
    // A stroke partly clipped by the same edge still contributes the visible portion of its ink.
    expect(support([line(0.8, 1.72, 5.2, 1.72, 0.1)]).supportedAt(3, 1.68)).toBe(true);
  });
});
