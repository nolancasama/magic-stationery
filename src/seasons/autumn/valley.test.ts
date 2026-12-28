import { describe, expect, it } from "vitest";
import {
  BASIN, BENCHES, CLIFF, CLIFF_FOOT, CROSSINGS, ENTRANCE, EXIT_Z, KNOLLS, STREAM_SAMPLES, TRAILS, VALLEY_SPOTS,
  floorAt, streamNear, terrainHeight, walkHeight, walkable
} from "./valleyLayout.ts";
import { decodeWaterfall, defaultWaterfallParams, FALL_COLS, FALL_ROWS, fitWaterfall, lipSpans, splashSpans, type FaceDab } from "./waterfall.ts";
import { ValleyNav } from "./valleyNav.ts";

function line(x0: number, y0: number, x1: number, y1: number, r: number, n = 20): FaceDab[] {
  return Array.from({ length: n + 1 }, (_, i) => ({ x: x0 + (x1 - x0) * i / n, y: y0 + (y1 - y0) * i / n, r }));
}

describe("Waterfall Valley geography", () => {
  it("arrives on walkable floor and returns over the south line", () => {
    expect(walkable(ENTRANCE.x, ENTRANCE.z)).toBe(true);
    expect(EXIT_Z).toBeGreaterThan(ENTRANCE.z + 2);
    expect(walkable(ENTRANCE.x, EXIT_Z + 0.5)).toBe(true);
  });

  it("keeps every story spot, bench front and viewpoint on walkable land", () => {
    const spots = [VALLEY_SPOTS.entrance, VALLEY_SPOTS.basinFront, VALLEY_SPOTS.guide, VALLEY_SPOTS.mapleView,
      VALLEY_SPOTS.rockView, VALLEY_SPOTS.pavilion, ...VALLEY_SPOTS.gathering];
    for (const s of spots) expect(walkable(s.x, s.z), `${s.x},${s.z}`).toBe(true);
    for (const b of BENCHES) {
      const h = Math.atan2(b.look.x - b.x, b.look.z - b.z);
      expect(walkable(b.x + Math.sin(h) * 0.7, b.z + Math.cos(h) * 0.7), `bench ${b.x},${b.z}`).toBe(true);
    }
  });

  it("blocks the stream and the pool except on the two crossings", () => {
    for (const p of STREAM_SAMPLES.filter((p) => p.z > BASIN.z + 5 && p.z < 38)) {
      if (CROSSINGS.some((c) => Math.hypot(p.x - (c.a.x + c.b.x) / 2, p.z - (c.a.z + c.b.z) / 2) < 1.6)) continue;
      expect(walkable(p.x, p.z), `stream ${p.x.toFixed(1)},${p.z.toFixed(1)}`).toBe(false);
    }
    expect(walkable(BASIN.x, BASIN.z)).toBe(false);
    for (const c of CROSSINGS) {
      const mid = { x: (c.a.x + c.b.x) / 2, z: (c.a.z + c.b.z) / 2 };
      expect(streamNear(mid.x, mid.z).d).toBeLessThan(1.2);
      expect(walkable(mid.x, mid.z), c.id).toBe(true);
    }
  });

  it("connects the entrance to the basin shore, both viewpoints and the pavilion", () => {
    const nav = new ValleyNav();
    for (const to of [VALLEY_SPOTS.basinFront, VALLEY_SPOTS.mapleView, VALLEY_SPOTS.rockView, VALLEY_SPOTS.pavilion]) {
      const route = nav.route(ENTRANCE.x, ENTRANCE.z, to.x, to.z);
      const end = route[route.length - 1];
      expect(Math.hypot(end[0] - to.x, end[1] - to.z), `${to.x},${to.z}`).toBeLessThan(0.6);
    }
  });

  it("rises from the entrance to the basin, lifts the knolls and arches the footbridge", () => {
    expect(terrainHeight(ENTRANCE.x, ENTRANCE.z, false)).toBeLessThan(0.6);
    expect(terrainHeight(-2.2, -16.4, false)).toBeGreaterThan(2.4);
    for (const k of KNOLLS) expect(walkHeight(k.x, k.z) - terrainHeight(k.x + 0, k.z + 9, false)).toBeGreaterThan(1.2);
    const bridge = CROSSINGS[0];
    const mid = walkHeight((bridge.a.x + bridge.b.x) / 2, (bridge.a.z + bridge.b.z) / 2);
    expect(mid).toBeGreaterThan(walkHeight(bridge.a.x, bridge.a.z) + 0.2);
    // The channel is carved below the floor; the walls climb steeply.
    const p = STREAM_SAMPLES[60];
    expect(terrainHeight(p.x, p.z)).toBeLessThan(terrainHeight(p.x, p.z, false) - 0.3);
    const f = floorAt(-20);
    expect(terrainHeight(f.x + f.w + 6, -20)).toBeGreaterThan(CLIFF.top - 2);
  });

  it("paints trails only over walkable land near their points", () => {
    for (const t of TRAILS) for (const [x, z] of t.points.filter(([, z]) => z < EXIT_Z)) {
      const free = walkable(x, z, 0.1) || walkable(x + 0.6, z, 0.1) || walkable(x - 0.6, z, 0.1);
      expect(free, `${x},${z}`).toBe(true);
    }
  });
});

describe("waterfall fitting", () => {
  it("keeps two painted streams as two falls joined to the lip and the pool", () => {
    const fit = fitWaterfall([line(-4, CLIFF.top - 0.1, -4.4, CLIFF_FOOT + 0.2, 0.45), line(3, CLIFF.top - 0.1, 3.6, CLIFF_FOOT + 0.2, 0.45)]);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.falls).toBe(2);
    const mask = decodeWaterfall(fit.params);
    expect(lipSpans(mask)).toHaveLength(2);
    expect(splashSpans(mask)).toHaveLength(2);
  });

  it("carries a short fall up to the lip and down into the pool", () => {
    const fit = fitWaterfall([line(0, 10, 0.4, 7, 0.6)]);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    expect(fit.extendedUp).toBe(true);
    expect(fit.extendedDown).toBe(true);
    const mask = decodeWaterfall(fit.params);
    expect(mask.spans(0).length).toBe(1);
    expect(mask.spans(mask.rows - 1).length).toBe(1);
  });

  it("preserves a wide top and a narrow bottom (the drawing's own width)", () => {
    const strokes: FaceDab[][] = [];
    for (let k = 0; k < 9; k++) strokes.push(line(-3 + k * 0.75, CLIFF.top - 0.1, -3 + k * 0.75, CLIFF.top - 2, 0.45, 6));
    strokes.push(line(0, CLIFF.top - 2, 0, CLIFF_FOOT + 0.1, 0.5));
    const fit = fitWaterfall(strokes);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    const mask = decodeWaterfall(fit.params);
    const width = (r: number) => mask.spans(r).reduce((n, [a, b]) => n + b - a + 1, 0);
    expect(width(1)).toBeGreaterThan(width(mask.rows - 6) * 2);
  });

  it("refuses an empty face and a speck", () => {
    expect(fitWaterfall([]).ok).toBe(false);
    expect(fitWaterfall([[{ x: 0, y: 8, r: 0.1 }]]).ok).toBe(false);
  });

  it("round-trips the default fixture through the saved mask", () => {
    const params = defaultWaterfallParams();
    expect(params.cols).toBe(FALL_COLS);
    expect(params.rows).toBe(FALL_ROWS);
    const mask = decodeWaterfall(params);
    expect(mask.area).toBeGreaterThan(8);
    expect(lipSpans(mask).length).toBeGreaterThanOrEqual(2);
  });
});
