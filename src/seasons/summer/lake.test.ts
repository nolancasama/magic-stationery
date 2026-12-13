import { describe, expect, it } from "vitest";
import { FARM, LAKE_ZONE } from "../layout.ts";
import { decodeLake, defaultLakeParams, encodeMask, fitLake, lakeSeats, LAKE_COLS, LAKE_ROWS, type Dab } from "./lake.ts";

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
