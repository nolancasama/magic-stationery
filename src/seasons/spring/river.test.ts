import { describe, expect, it } from "vitest";
import { FARM, FARMER_START, HANAMI_MEADOW, LAND, LOTS_V2, MAIN_ROAD, RIVER_OFFSETS, RIVER_SOURCE_Z, RIVER_SPINE, RIVER_STATIONS_V2, RIVER_WIDTH } from "../layout.ts";
import { BANK, BED_Y, corridorAt, fitRiver, fitRiverV2, riverCorridor, RiverShape, savedBridgeSite, shapeOffsets, stationS, WIDTH_V2, type RiverPoint } from "./river.ts";
import { clipRiverStroke, liveDabs, riverArt, undoRiverGesture } from "./landscape.ts";
import { checkCrossing, crossingMap, initialCrossing, riverCrossingProblem, snapCrossing } from "./deck.ts";
import type { BridgeParams } from "./api.ts";
import { NavMap } from "../../world/nav.ts";
import { BOUNDS, BUS_SHELTER, rect } from "../layout.ts";
import { HouseLot } from "../lots.ts";
import { HOUSE_STORY_IDS } from "../stories/ids.ts";
import { farmObstacles } from "./farm.ts";

/** Points along the spine inside the land, shifted sideways (x) by `dx` and wiggled. */
function drawn(dx: (t: number) => number, from = 0, to = 1) {
  const pts: { x: number; z: number }[] = [];
  const inside = RIVER_SPINE.filter(([x, z]) => z > LAND.minZ - 4 && x < LAND.maxX + 4);
  for (let i = 0; i < inside.length - 1; i++) {
    for (let k = 0; k < 10; k++) {
      const t = (i + k / 10) / (inside.length - 1);
      if (t < from || t > to) continue;
      const [ax, az] = inside[i], [bx, bz] = inside[i + 1];
      pts.push({ x: ax + (bx - ax) * k / 10 - dx(t) * 0.0, z: az + (bz - az) * k / 10 });
      const last = pts[pts.length - 1];
      // Sideways in world terms: west on the north-south leg, south on the east leg.
      if (Math.abs(bz - az) > Math.abs(bx - ax)) last.x -= dx(t); else last.z += dx(t);
    }
  }
  return pts;
}

const extremes = [
  () => 7, () => -7, (t: number) => Math.sin(t * 40) * 6, (t: number) => (t < 0.5 ? 7 : -7), () => 0
];

describe("river fit", () => {
  it("follows the spine for a drawing along it and keeps the ends fixed", () => {
    const fit = fitRiver(drawn(() => 0));
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.params.offsets).toHaveLength(RIVER_OFFSETS);
    for (const o of fit.params.offsets) expect(Math.abs(o)).toBeLessThan(0.25);
    expect(fit.params.offsets[0]).toBe(0);
    expect(fit.params.offsets[RIVER_OFFSETS - 1]).toBe(0);
  });

  it("keeps a drawn meander recognisable", () => {
    const fit = fitRiver(drawn((t) => Math.sin(t * Math.PI * 3) * 1.6));
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    const o = fit.params.offsets;
    const signs = new Set(o.slice(4, 30).map((v) => Math.sign(Math.round(v * 2))));
    expect(signs.has(1) && signs.has(-1)).toBe(true);
    expect(Math.max(...o.map(Math.abs))).toBeGreaterThan(0.8);
  });

  it("refuses a drawing that covers too little of the way, fills small gaps", () => {
    expect(fitRiver(drawn(() => 0, 0, 0.3)).ok).toBe(false);
    expect(fitRiver([]).ok).toBe(false);
    const gappy = drawn(() => 0.5).filter((_, i) => i % 7 !== 3 && (i < 20 || i > 26));
    expect(fitRiver(gappy).ok).toBe(true);
  });

  it("limits bends and stays inside the corridor", () => {
    const o = shapeOffsets(Array.from({ length: RIVER_OFFSETS }, (_, k) => (k % 2 ? 9 : -9)));
    for (let k = 1; k < o.length - 1; k++) expect(Math.abs(o[k - 1] - 2 * o[k] + o[k + 1])).toBeLessThan(0.5);
    for (const v of o) expect(Math.abs(v)).toBeLessThanOrEqual(2.11);
  });
});

describe("river shape is always playable", () => {
  for (const [index, dx] of extremes.entries()) {
    const fit = fitRiver(drawn(dx));
    if (!fit.ok) throw new Error("extreme drawing should still fit");
    const river = new RiverShape(fit.params);

    it(`case ${index}: never reaches the road, lots, the farmer or the meadow's walkable middle`, () => {
      for (const p of river.points) {
        if (p.x < LAND.minX || p.x > LAND.maxX || p.z < LAND.minZ) continue;
        expect(p.z + p.width / 2 + BANK).toBeLessThan(MAIN_ROAD.minZ - 0.6);
      }
      const free = (x: number, z: number, r: number) => river.capsules().every((c) => {
        const dx = c.bx - c.ax, dz = c.bz - c.az;
        const t = Math.max(0, Math.min(1, ((x - c.ax) * dx + (z - c.az) * dz) / (dx * dx + dz * dz)));
        return Math.hypot(x - c.ax - dx * t, z - c.az - dz * t) > c.r + r;
      });
      for (const lot of LOTS_V2) expect(free(lot.x, lot.z, Math.hypot(lot.w, lot.d) / 2)).toBe(true);
      expect(free(FARMER_START.x, FARMER_START.z, 0.5)).toBe(true);
      expect(free((HANAMI_MEADOW.minX + HANAMI_MEADOW.maxX) / 2 - 1.5, (HANAMI_MEADOW.minZ + HANAMI_MEADOW.maxZ) / 2, 1.5)).toBe(true);
    });

    it(`case ${index}: farm is across the water, community on the near side`, () => {
      const farm = river.nearest((FARM.minX + FARM.maxX) / 2, (FARM.minZ + FARM.maxZ) / 2, 30)!;
      expect(farm.d).toBeLessThan(0);
      for (const lot of LOTS_V2) expect(river.nearest(lot.x, lot.z, 40)!.d).toBeGreaterThan(0);
      const site = river.bridgeSite();
      expect(site.community.x).toBeLessThan(site.farm.x);
      expect(site.span).toBeGreaterThan(3.4);
      expect(site.span).toBeLessThan(5.6);
    });
  }

  it("carves a bed under the water and level ground away from it", () => {
    const river = new RiverShape({ v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) });
    const p = river.points[Math.floor(river.points.length / 3)];
    expect(river.carve(p.x, p.z)).toBeCloseTo(BED_Y);
    expect(river.carve(p.x + p.nx * (p.width / 2 + BANK + 0.4), p.z + p.nz * (p.width / 2 + BANK + 0.4))).toBe(0);
  });
});

describe("river fit v2 (painted on the land)", () => {
  const dabs = (dx: (t: number) => number, r = 1.2) => drawn(dx).map((p) => ({ ...p, r }));

  it("keeps the brush width and follows the spine for a straight stroke", () => {
    const fit = fitRiverV2(dabs(() => 0));
    expect(fit.ok).toBe(true);
    if (!fit.ok || fit.params.v !== 2) throw new Error("v2 expected");
    expect(fit.params.offsets).toHaveLength(RIVER_STATIONS_V2);
    expect(fit.params.widths).toHaveLength(RIVER_STATIONS_V2);
    for (const o of fit.params.offsets) expect(Math.abs(o)).toBeLessThan(0.3);
    const inner = fit.params.widths.slice(10, -10);
    for (const w of inner) expect(w).toBeGreaterThan(2.1);
    for (const w of inner) expect(w).toBeLessThan(2.7);
  });

  it("keeps the child's wide and narrow stretches", () => {
    const fit = fitRiverV2(drawn(() => 0).map((p, i, all) => ({ ...p, r: i < all.length / 2 ? 0.8 : 1.8 })));
    if (!fit.ok || fit.params.v !== 2) throw new Error("v2 expected");
    const w = fit.params.widths, n = w.length;
    const early = w.slice(12, n / 2 - 8), late = w.slice(n / 2 + 8, n - 12);
    expect(Math.max(...early)).toBeLessThan(2.0);
    expect(Math.min(...late)).toBeGreaterThan(3.0);
  });

  it("keeps more of a meander than v1 and stays in the corridor", () => {
    const wave = (t: number) => Math.sin(t * Math.PI * 5) * 1.8;
    const v1 = fitRiver(drawn(wave)), v2 = fitRiverV2(dabs(wave));
    if (!v1.ok || !v2.ok || v2.params.v !== 2) throw new Error("fits expected");
    const amp = (o: number[]) => Math.max(...o.map(Math.abs));
    expect(amp(v2.params.offsets)).toBeGreaterThan(amp(v1.params.offsets));
    for (let k = 0; k < RIVER_STATIONS_V2; k++) {
      const s = stationS(k, RIVER_STATIONS_V2);
      expect(Math.abs(v2.params.offsets[k]) + v2.params.widths[k] / 2).toBeLessThanOrEqual(corridorAt(s) + RIVER_WIDTH.max / 2 + 0.002);
    }
    expect(v2.params.offsets[0]).toBe(0);
    expect(v2.params.offsets[RIVER_STATIONS_V2 - 1]).toBe(0);
  });

  it("refuses too little paint and ignores far scribbles", () => {
    expect(fitRiverV2(dabs(() => 0).slice(0, 20)).ok).toBe(false);
    const clean = fitRiverV2(dabs(() => 0));
    const noisy = fitRiverV2([...dabs(() => 0), { x: -24, z: -2, r: 1.2 }, { x: -20, z: 2, r: 1.2 }]);
    if (!clean.ok || !noisy.ok) throw new Error("fits expected");
    expect(noisy.params.offsets).toEqual(clean.params.offsets);
  });

  it("builds a shape whose widths follow the painted widths", () => {
    const fit = fitRiverV2(drawn(() => 0).map((p, i, all) => ({ ...p, r: i < all.length / 2 ? 0.8 : 1.8 })));
    if (!fit.ok) throw new Error("fit expected");
    const shape = new RiverShape(fit.params);
    const inLand = shape.points.filter((p) => p.z > LAND.minZ && p.x < LAND.maxX);
    const widths = inLand.map((p) => p.width);
    expect(Math.max(...widths) - Math.min(...widths)).toBeGreaterThan(1.2);
    expect(shape.maxWidth).toBeLessThanOrEqual(WIDTH_V2.max);
  });
});

describe("bridgeable fitted rivers", () => {
  const lots = HOUSE_STORY_IDS.map((id, i) => new HouseLot(i, id));
  const navFor = (shape: RiverShape) => new NavMap(BOUNDS,
    [rect(BUS_SHELTER.x, BUS_SHELTER.z + 0.47, 2.85, 0.63), ...farmObstacles(), ...lots.map((lot) => lot.signObstacle)],
    0.28, [], { capsules: shape.capsules() });

  it("selects the preferred crossing or nearest valid entry, and returns null without one", () => {
    expect(initialCrossing([{ s: 4, ok: true }, { s: 5, ok: true }], 5)).toBe(5);
    expect(initialCrossing([{ s: 4, ok: true }, { s: 8, ok: false }], 7)).toBe(4);
    expect(initialCrossing([{ s: 4, ok: false }], 5)).toBeNull();
  });

  it("finds a crossing for seeded painted rivers at narrow, medium and wide widths", () => {
    let seed = 27431;
    const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const base = new RiverShape({ v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) });
    expect(checkCrossing(base, base.bridgeSite().s, navFor(base))).toBeNull();
    let accepted = 0;
    for (let i = 0; i < 500 && accepted < 108; i++) {
      const offset = (random() * 2 - 1) * 2.5, amplitude = random() * 2, phase = random() * Math.PI * 2;
      const width = [WIDTH_V2.min, (WIDTH_V2.min + WIDTH_V2.max) / 2, WIDTH_V2.max][i % 3];
      const points = drawn((t) => offset + amplitude * Math.sin(t * Math.PI * 2 + phase));
      const strokes = i % 2
        ? points.slice(1).map((p, k) => ({ erase: false, r: width * (0.8 + 0.2 * Math.sin(k / 12)) / 2, points: [points[k], p] }))
        : [{ erase: false, r: width / 2, points }];
      const dabs = liveDabs(strokes.flatMap(clipRiverStroke));
      const fit = fitRiverV2(dabs);
      if (!fit.ok) continue;
      accepted++;
      const shape = new RiverShape(fit.params), nav = navFor(shape);
      const preferred = shape.bridgeSite().s;
      // Search the same half-metre candidates as the chooser, starting near the story site.
      const candidates = Array.from({ length: Math.ceil(shape.length * 2) }, (_, k) => k / 2)
        .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
      const valid = candidates.find((s) => !checkCrossing(shape, s, nav));
      expect(valid, `river ${i}`).toBeDefined();
    }
    expect(accepted).toBe(108);
  }, 120000);

  it("offers a valid initial crossing for a 3.8 metre river", () => {
    const fit = fitRiverV2(drawn(() => 0).map((p) => ({ ...p, r: WIDTH_V2.max / 2 })));
    if (!fit.ok) throw new Error("fit expected");
    const shape = new RiverShape(fit.params), nav = navFor(shape), preferred = shape.bridgeSite().s;
    const initial = initialCrossing([...crossingMap(shape, nav), { s: preferred, ok: !checkCrossing(shape, preferred, nav) }], preferred);
    expect(initial).not.toBeNull();
    expect(checkCrossing(shape, initial!, nav)).toBeNull();
    expect(shape.maxWidth).toBeCloseTo(WIDTH_V2.max);
  });

  it("maps and snaps to the final sample that Build will validate and save", () => {
    const shape = new RiverShape({ v: 2, offsets: new Array(RIVER_STATIONS_V2).fill(0), widths: new Array(RIVER_STATIONS_V2).fill(2.7) });
    const nav = navFor(shape), map = crossingMap(shape, nav);
    const valid = map.filter((entry) => entry.ok);
    expect(valid.length).toBeGreaterThan(0);
    for (const entry of map) {
      expect(shape.siteAt(entry.s, entry.angle).s).toBe(entry.s);
      if (entry.ok) expect(checkCrossing(shape, entry.s, nav, entry.angle)).toBeNull();
    }
    // A pointer at the river's off-land source must choose the closest usable reach.
    const source = shape.points[0].s;
    expect(checkCrossing(shape, source, nav)).not.toBeNull();
    const snapped = snapCrossing(shape, nav, map, source);
    const nearest = valid.reduce((best, entry) => Math.abs(entry.s - source) < Math.abs(best.s - source) ? entry : best);
    expect(snapped).not.toBeNull();
    if (!snapped) throw new Error("usable crossing expected");
    expect(snapped.s).toBe(nearest.s);
    expect(checkCrossing(shape, snapped.s, nav, snapped.angle)).toBeNull();
    const params: BridgeParams = { v: 3, s: snapped.s, angle: snapped.angle, arc: true, verified: false };
    const site = savedBridgeSite(shape, params);
    expect(site).toEqual(shape.siteAt(snapped.s, snapped.angle));
    expect(site.s).toBe(params.s);
    expect(savedBridgeSite(shape, { ...params, verified: true })).toEqual(site);
    // A valid location remains available even when absent from the guide's candidate list.
    const perpendicular = valid.find((entry) => !entry.angle);
    expect(perpendicular).toBeDefined();
    if (!perpendicular) throw new Error("perpendicular crossing expected");
    expect(snapCrossing(shape, nav, [], perpendicular.s + 0.01)?.s).toBe(perpendicular.s);
  });

  it("refuses a river with no feasible crossing using a bilingual revision problem", () => {
    const shape = new RiverShape({ v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) });
    const blocked = new NavMap(BOUNDS, [{ ...BOUNDS }]);
    expect(crossingMap(shape, blocked).some((entry) => entry.ok)).toBe(false);
    expect(snapCrossing(shape, blocked, [], shape.bridgeSite().s)).toBeNull();
    const problem = riverCrossingProblem(shape, blocked);
    expect(problem?.en).toBeTruthy();
    expect(problem?.ja).toBeTruthy();
    expect(riverCrossingProblem(shape, navFor(shape))).toBeNull();
  });
});

describe("bridge arc coordinates and saved sites", () => {
  const rivers = [
    new RiverShape({ v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) }),
    new RiverShape({ v: 2, offsets: Array.from({ length: RIVER_STATIONS_V2 }, (_, k) => Math.sin(k * 0.31) * 1.3), widths: new Array(RIVER_STATIONS_V2).fill(2.4) })
  ];

  it("looks up actual sample arc lengths without advancing on every conversion", () => {
    for (const shape of rivers) for (const point of shape.points) {
      // The old s / 0.35 index assumption failed this identity because resampling overshoots its thresholds.
      expect(shape.at(point.s)).toBe(point);
      expect(shape.nearest(point.x, point.z)?.point).toBe(point);
      const site = shape.siteAt(point.s);
      expect(site.s).toBe(point.s);
      expect(site.centre).toEqual({ x: point.x, z: point.z });
      expect(shape.siteAt(site.s)).toEqual(site);
    }
  });

  it("preserves legacy v2 and v3 placements exactly, including unverified repairs", () => {
    for (const shape of rivers) {
      const s = shape.points[Math.floor(shape.points.length * 0.45)].s;
      const oldIndex = Math.round(Math.max(0, Math.min(shape.points.length - 1, s / 0.35)));
      const oldPoint = shape.points[oldIndex];
      const reach = oldPoint.width / 2 + BANK + 0.55;
      const expected = {
        s: oldPoint.s, centre: { x: oldPoint.x, z: oldPoint.z }, across: { x: oldPoint.nx, z: oldPoint.nz },
        span: reach * 2, water: oldPoint.width,
        community: { x: oldPoint.x + oldPoint.nx * reach, z: oldPoint.z + oldPoint.nz * reach },
        farm: { x: oldPoint.x - oldPoint.nx * reach, z: oldPoint.z - oldPoint.nz * reach }
      };
      for (const params of [{ v: 2, s }, { v: 3, s, verified: false }, { v: 3, s, verified: true }] satisfies BridgeParams[]) {
        const before = JSON.stringify(params);
        expect(savedBridgeSite(shape, params)).toEqual(expected);
        expect(savedBridgeSite(shape, params)).toEqual(expected);
        expect(JSON.stringify(params)).toBe(before);
      }
      expect(savedBridgeSite(shape, null)).toEqual(savedBridgeSite(shape, { v: 1, rise: 0.2 }));
    }
  });

  it("restores a new angled crossing from its unchanged arc coordinate", () => {
    const shape = rivers[1], s = shape.bridgeSite().s;
    const params: BridgeParams = { v: 3, s, arc: true, angle: Math.PI / 12, verified: false };
    const before = JSON.stringify(params), site = shape.siteAt(s, params.angle);
    expect(savedBridgeSite(shape, params)).toEqual(site);
    expect(savedBridgeSite(shape, { ...params, verified: true })).toEqual(site);
    expect(site.s).toBe(s);
    expect(JSON.stringify(params)).toBe(before);
  });
});

describe("crossings judge the straight deck over curved water", () => {
  /** Dense mathematical fixtures isolate crossing geometry from the drawing fitter and nav routing. */
  function curved(curvature: number, width: number = WIDTH_V2.min) {
    const points: RiverPoint[] = [];
    let s = 0;
    for (let i = 0; i <= 320; i++) {
      const t = -4 + i / 40, x = 2 + curvature * t * t, z = -12 + t;
      if (i) s += Math.hypot(x - points[i - 1].x, z - points[i - 1].z);
      const length = Math.hypot(2 * curvature * t, 1), tx = 2 * curvature * t / length, tz = 1 / length;
      points.push({ x, z, s, tx, tz, nx: -tz, nz: tx, width });
    }
    return Object.assign(Object.create(RiverShape.prototype) as RiverShape, {
      points, length: s, maxWidth: width,
      nearest(x: number, z: number, reach = 6) {
        let best: RiverPoint | null = null, distance = reach;
        for (const point of points) {
          const d = Math.hypot(x - point.x, z - point.z);
          if (d < distance) { distance = d; best = point; }
        }
        return best ? { point: best, distance, d: (x - best.x) * best.nx + (z - best.z) * best.nz } : null;
      }
    });
  }
  const clear = new NavMap(BOUNDS, []);

  it("allows a moderate bend whose deck and both landings are clear", () => {
    const shape = curved(0.08), s = shape.points[160].s;
    const before = shape.at(s - 1.6), after = shape.at(s + 1.6);
    expect(before.tx * after.tx + before.tz * after.tz).toBeLessThan(0.9);
    expect(checkCrossing(shape, s, clear)).toBeNull();
  });

  it("rejects a strongly bent reach and selects the nearest usable alternative", () => {
    const shape = curved(0.8), preferred = shape.points[160].s;
    expect(checkCrossing(shape, preferred, clear)).not.toBeNull();
    const map = crossingMap(shape, clear), valid = map.filter((entry) => entry.ok);
    expect(valid.length).toBeGreaterThan(0);
    const selected = snapCrossing(shape, clear, map, preferred);
    expect(selected).not.toBeNull();
    if (!selected || !valid.length) throw new Error("alternative crossing expected");
    const distance = Math.min(...valid.map((entry) => Math.abs(entry.s - preferred)));
    expect(Math.abs(selected.s - preferred)).toBeCloseTo(distance);
    expect(checkCrossing(shape, selected.s, clear, selected.angle)).toBeNull();
  });

  it("keeps narrow and wide straight reaches usable and rejects an obstacle inside the deck", () => {
    for (const width of [WIDTH_V2.min, WIDTH_V2.max]) {
      const shape = curved(0, width), s = shape.points[160].s;
      expect(checkCrossing(shape, s, clear)).toBeNull();
      const blocked = new NavMap(BOUNDS, [rect(2, -12, 0.4, 0.4)]);
      expect(checkCrossing(shape, s, blocked)).not.toBeNull();
    }
  });
});

describe("river painting corridor", () => {
  const mask = riverCorridor();
  it("contains the spine at several stations and excludes points beyond both banks", () => {
    const half = mask.polygon.length / 2;
    for (const i of [10, Math.floor(half / 2), half - 10]) {
      const a = mask.polygon[i], b = mask.polygon[mask.polygon.length - 1 - i];
      const centre = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      expect(mask.inside(centre.x, centre.z)).toBe(true);
      expect(mask.inside(centre.x + (a.x - centre.x) * 1.2, centre.z + (a.z - centre.z) * 1.2)).toBe(false);
    }
  });

  it("splits re-entry, bounds dabs and removes a whole gesture on undo", () => {
    const half = mask.polygon.length / 2, i = Math.floor(half / 3);
    const a = mask.polygon[i], b = mask.polygon[mask.polygon.length - 1 - i];
    const centre = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
    const outside = { x: centre.x + (a.x - centre.x) * 2, z: centre.z + (a.z - centre.z) * 2 };
    const runs = clipRiverStroke({ erase: false, r: 1.2, points: [centre, outside, centre] });
    expect(runs).toHaveLength(2);
    for (const run of runs) for (const p of run.points) expect(mask.inside(p.x, p.z)).toBe(true);
    for (const dab of liveDabs(runs)) expect(dab.r).toBeLessThanOrEqual(mask.clearance(dab.x, dab.z) + 1e-9);
    const gestures = [runs]; undoRiverGesture(gestures); expect(gestures).toHaveLength(0);
    expect(riverArt([{ erase: false, r: 1.2, points: [outside] }]).strokes).toHaveLength(0);
  });

  it("leaves paint for other fits (the summer lake) unclipped when no mask is given", () => {
    // Regression 2026-12-14: the lake shares liveDabs; clipping it to the river corridor dropped the whole lake.
    const lake = { erase: false, r: 1.2, points: [{ x: 28, z: -18 }, { x: 31, z: -15 }] };
    expect(lake.points.some((p) => mask.inside(p.x, p.z))).toBe(false);
    const dabs = liveDabs([lake], null);
    expect(dabs.length).toBeGreaterThan(1);
    expect(dabs.every((dab) => dab.r === 1.2)).toBe(true);
    expect(liveDabs([lake])).toHaveLength(0);
  });

  it("runs on past the land to beyond the view's top and right edges, short of the hill (2026-12-15 second pass)", () => {
    const north = RIVER_SPINE[1], east = RIVER_SPINE[RIVER_SPINE.length - 2];
    // Up the valley floor to z -38 and along the east leg to x 42 (the landscape view ends well inside both)...
    expect(mask.inside(north[0], -38)).toBe(true);
    expect(mask.inside(42, east[1])).toBe(true);
    // ...but never up to the source at the foot of the northern hill.
    expect(mask.inside(north[0], RIVER_SOURCE_Z + 2)).toBe(false);
    expect(Math.min(...mask.polygon.map((p) => p.z))).toBeGreaterThan(RIVER_SOURCE_Z + 4);
  });

  it("ignores paint in the run-out: the fitted (and so the saved) river is unchanged", () => {
    const points = drawn((t) => Math.sin(t * 9) * 1.2);
    const stroke = { erase: false, r: 1.2, points };
    const runOut = { erase: false, r: 1.2, points: [{ x: 4.3, z: -38 }, { x: 4.2, z: -31 }] };
    const runOutEast = { erase: false, r: 1.2, points: [{ x: 33, z: -0.5 }, { x: 41, z: -0.6 }] };
    const base = fitRiverV2(liveDabs([stroke]));
    expect(base.ok).toBe(true);
    expect(liveDabs([runOut, runOutEast]).length).toBeGreaterThan(10);
    expect(fitRiverV2(liveDabs([stroke, runOut, runOutEast]))).toEqual(base);
  });

  it("preserves the fit of paint fully inside", () => {
    const points = drawn(() => 0).filter((p) => mask.inside(p.x, p.z) && mask.clearance(p.x, p.z) > 1.3);
    const stroke = { erase: false, r: 1.2, points };
    const fittedDabs = liveDabs([stroke]);
    expect(fitRiverV2(liveDabs(clipRiverStroke(stroke)))).toEqual(fitRiverV2(fittedDabs));
  });
});
