import { describe, expect, it } from "vitest";
import { FARM, LAKE_ZONE } from "../layout.ts";
import { decodeLake, defaultLakeParams, encodeMask, fitLake, lakeSeats, LAKE_COLS, LAKE_ROWS, type Dab } from "./lake.ts";
import { seedStrokes } from "./landscapeLake.ts";
import { liveDabs } from "../spring/landscape.ts";

const loop = (cx: number, cz: number, rx: number, rz: number, r = 0.5): Dab[] =>
  Array.from({ length: 60 }, (_, i) => ({ x: cx + rx * Math.cos(i / 60 * Math.PI * 2), z: cz + rz * Math.sin(i / 60 * Math.PI * 2), r }));

describe("summer lake fitting", () => {
  it("round-trips the mask", () => {
    const wet = new Uint8Array(LAKE_COLS * LAKE_ROWS);
    for (let i = 100; i < 160; i++) wet[i] = 1;
    wet[400] = 1;
    const params = { v: 1 as const, cell: 0.5, origin: [0, 0] as [number, number], cols: LAKE_COLS, rows: LAKE_ROWS, mask: encodeMask(wet) };
    expect(Array.from(decodeLake(params).wet)).toEqual(Array.from(wet));
  });

  it("fills an outline drawn as a loop and keeps its shape (not an oval)", () => {
    const fit = fitLake(loop(27, -17, 5, 3));
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    const mask = decodeLake(fit.params);
    expect(mask.isWater(27, -17)).toBe(true);
    // Wider than deep, like the drawing.
    const b = mask.bounds();
    expect(b.maxX - b.minX).toBeGreaterThan((b.maxZ - b.minZ) * 1.3);
  });

  it("refuses a tiny puddle and empty paint", () => {
    expect(fitLake([{ x: 27, z: -17, r: 1 }])).toMatchObject({ ok: false, reason: "small" });
    expect(fitLake([{ x: 0, z: 0, r: 1 }])).toMatchObject({ ok: false, reason: "empty" });
  });

  it("stays inside the zone with a dry shore all round, never on the farm", () => {
    const fit = fitLake([{ x: 27, z: -17, r: 30 }]);
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    const b = decodeLake(fit.params).bounds();
    expect(b.minX).toBeGreaterThanOrEqual(LAKE_ZONE.minX + 0.9);
    expect(b.maxZ).toBeLessThanOrEqual(LAKE_ZONE.maxZ - 0.9);
    expect(b.minX).toBeGreaterThan(FARM.maxX);
  });

  it("puts shore spots on dry land and swim spots in the water", () => {
    const mask = decodeLake(defaultLakeParams());
    const seats = lakeSeats(mask);
    for (const s of seats.lakeShore) expect(mask.isWater(s.x, s.z)).toBe(false);
    expect(seats.swim.length).toBeGreaterThan(1);
    for (const s of seats.swim) expect(mask.isWater(s.x, s.z)).toBe(true);
  });
});

describe("summer expansion (2026-12-16)", () => {
  // A lake saved before the zone grew east: 29 columns from the same origin.
  const old = (() => {
    const cols = 29, rows = 29, wet = new Uint8Array(cols * rows);
    for (let r = 8; r < 20; r++) for (let c = 6; c < 24; c++) wet[r * cols + c] = 1;
    return { v: 1 as const, cell: 0.5, origin: [20.5, -24] as [number, number], cols, rows, mask: encodeMask(wet) };
  })();

  it("rebuilds an older, smaller-grid lake exactly where it was", () => {
    const m = decodeLake(old);
    expect(m.cols).toBe(29);
    expect(m.isWater(20.5 + 6.5 * 0.5, -24 + 8.5 * 0.5)).toBe(true);
    expect(m.isWater(20.5 + 5.5 * 0.5, -24 + 8.5 * 0.5)).toBe(false);
    expect(m.area).toBeCloseTo(18 * 12 * 0.25);
  });

  it("new lakes use the wider zone and can reach far east", () => {
    expect(LAKE_COLS).toBe(Math.ceil((LAKE_ZONE.maxX - LAKE_ZONE.minX) / 0.5));
    const fit = fitLake([{ x: 36, z: -16, r: 3 }, { x: 40, z: -16, r: 2.5 }]);
    expect(fit.ok).toBe(true);
    if (fit.ok) expect(decodeLake(fit.params).bounds().maxX).toBeGreaterThan(41);
  });

  it("the default fixture lake spans most of the expanded zone", () => {
    const b = decodeLake(defaultLakeParams()).bounds();
    expect(b.maxX - b.minX).toBeGreaterThan(18);
  });

  it("seeding the painter with an old lake and adding water keeps the old lake inside the new one", () => {
    const seeds = seedStrokes(old);
    const fit = fitLake(liveDabs([...seeds, { erase: false, r: 2.1, points: [{ x: 33, z: -17 }, { x: 39, z: -17 }] }], null));
    expect(fit.ok).toBe(true);
    if (!fit.ok) return;
    const before = decodeLake(old), after = decodeLake(fit.params);
    let kept = 0, total = 0;
    for (let r = 0; r < before.rows; r++) for (let c = 0; c < before.cols; c++) if (before.at(c, r)) {
      total++;
      const p = before.centre(c, r);
      if (after.isWater(p.x, p.z)) kept++;
    }
    expect(kept / total).toBeGreaterThan(0.95);
    expect(after.area).toBeGreaterThan(before.area * 1.3);
  });
});
