import { describe, expect, it } from "vitest";
import { LOTS_V2, RIVER_OFFSETS, RIVER_STATIONS_V2 } from "../layout.ts";
import { grovePlan } from "./grove.ts";
import { FARM_PATHS, picnicLawn, riverZone, type Path } from "./land.ts";
import { BANK, RiverShape, shapeOffsets } from "./river.ts";
import { CANOPY_TOLERANCE, decorCanopyRadius, decorTrunkClearance, PLANTS, sakuraCanopyRadius, vegetationOccupancy } from "./vegetation.ts";

function distanceToPaths(x: number, z: number, paths: readonly Path[]) {
  let clearance = Infinity;
  for (const path of paths) for (let i = 0; i + 1 < path.points.length; i++) {
    const [ax, az] = path.points[i], [bx, bz] = path.points[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    clearance = Math.min(clearance, Math.hypot(x - ax - t * dx, z - az - t * dz) - path.width * 0.8);
  }
  return clearance;
}

const fixtures = [
  new RiverShape({ v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) }),
  ...[1, -1].map((sign) => new RiverShape({ v: 1, offsets: shapeOffsets(new Array(RIVER_OFFSETS).fill(sign * 7)) })),
  new RiverShape({ v: 1, offsets: shapeOffsets(Array.from({ length: RIVER_OFFSETS }, (_, i) => Math.sin(i * 0.9) * 6)) }),
  new RiverShape({ v: 2, offsets: new Array(RIVER_STATIONS_V2).fill(0), widths: Array.from({ length: RIVER_STATIONS_V2 }, (_, i) => 2.6 + Math.sin(i * 0.3) * 0.7) })
];

describe("sakura and scenery occupancy", () => {
  for (const [index, shape] of fixtures.entries()) {
    it(`resolves fitted river ${index} deterministically`, () => {
      const site = shape.siteAt(shape.nearest(5.4, -12, 12)!.point.s);
      const crossings = [site.community, site.farm, site.centre];
      const sakura = grovePlan(shape, crossings).trees;
      const result = vegetationOccupancy(shape, sakura, { crossings, aspect: 2, paths: FARM_PATHS });
      expect(result).toEqual(vegetationOccupancy(shape, sakura, { crossings, aspect: 2, paths: FARM_PATHS }));
      if (index === 0) expect(result.filter((p) => p.status === "dropped").length).toBeLessThanOrEqual(3);
      for (const [i, point] of result.entries()) {
        if (point.status === "dropped") continue;
        const plant = PLANTS[i], radius = decorCanopyRadius(plant);
        expect(picnicLawn(point.x, point.z, radius)).toBe(false);
        expect(riverZone(point.x, point.z, radius)).toBe(false);
        expect(distanceToPaths(point.x, point.z, FARM_PATHS)).toBeGreaterThanOrEqual(radius - 1e-9);
        for (const tree of sakura) {
          expect(Math.hypot(point.x - tree.x, point.z - tree.z) + 1e-9)
            .toBeGreaterThanOrEqual(sakuraCanopyRadius(tree, 2) + radius - CANOPY_TOLERANCE);
          expect(Math.hypot(point.x - tree.x, point.z - tree.z) + 1e-9)
            .toBeGreaterThanOrEqual(sakuraCanopyRadius(tree, 2) + decorTrunkClearance(plant));
        }
        for (const lot of LOTS_V2) {
          const dx = point.x - lot.x, dz = point.z - lot.z, c = Math.cos(lot.heading), s = Math.sin(lot.heading);
          expect(Math.abs(dx * c - dz * s) >= lot.w / 2 + radius + 0.65 || Math.abs(dx * s + dz * c) >= lot.d / 2 + radius + 0.65).toBe(true);
        }
        const near = shape.nearest(point.x, point.z, 18);
        if (near) expect(Math.abs(near.d)).toBeGreaterThanOrEqual(near.point.width / 2 + BANK + radius);
        if (point.status === "moved") {
          expect(Math.hypot(point.x - plant.x, point.z - plant.z)).toBeLessThanOrEqual(2.5 + 1e-9);
          for (const [j, other] of result.entries()) {
            if (i === j || other.status === "dropped") continue;
            expect(Math.hypot(point.x - other.x, point.z - other.z) + 1e-9)
              .toBeGreaterThanOrEqual(radius + decorCanopyRadius(PLANTS[j]) - CANOPY_TOLERANCE);
          }
        }
      }
    });
  }
});
