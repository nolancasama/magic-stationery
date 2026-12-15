import { describe, expect, it } from "vitest";
import { FARM, LAND, LOTS_V2, RIVER_OFFSETS, RIVER_STATIONS_V2 } from "../layout.ts";
import { BANK, RiverShape, shapeOffsets } from "./river.ts";
import { CROSSING_CLEAR, grovePlan, groveTreeSpacing, inGroveLawn } from "./grove.ts";
import { blanketSegmentDistance, picnicRiverClearance, onBlanket, PICNIC_BASKET, PICNIC_BLANKET, PICNIC_SLOTS } from "./picnic.ts";

// As in river.test.ts, exercise both corridor extremes and a rapidly alternating drawing. Include v2
// widths because bank positions must follow the painted water, rather than a fixed world-x corridor.
const fixtures = [
  new RiverShape({ v: 1, offsets: new Array(RIVER_OFFSETS).fill(0) }),
  ...[1, -1].map((sign) => new RiverShape({ v: 1, offsets: shapeOffsets(new Array(RIVER_OFFSETS).fill(sign * 7)) })),
  new RiverShape({ v: 1, offsets: shapeOffsets(Array.from({ length: RIVER_OFFSETS }, (_, i) => Math.sin(i * 0.9) * 6)) }),
  new RiverShape({ v: 2, offsets: new Array(RIVER_STATIONS_V2).fill(0), widths: Array.from({ length: RIVER_STATIONS_V2 }, (_, i) => 2.6 + Math.sin(i * 0.3) * 0.7) })
];

describe("picnic sakura composition", () => {
  for (const [index, shape] of fixtures.entries()) {
    it(`case ${index}: three main trees frame an open lawn with a reserved player place`, () => {
      const plan = grovePlan(shape);
      expect(plan.trees.filter((tree) => tree.main)).toHaveLength(3);
      // 2026-12-15 §12: one larger blanket, four places, every dish clear of every seated person's legs.
      expect(plan.blankets).toHaveLength(1);
      expect(plan.picnic).toHaveLength(4);
      for (const [i, a] of plan.picnic.entries()) {
        for (const b of plan.picnic.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(1.2);
      }
      const blanket = plan.blankets[0];
      expect(picnicRiverClearance(shape, blanket)).toBeGreaterThanOrEqual(1.5);
      for (const tree of plan.trees) expect(blanketSegmentDistance(blanket, tree)).toBeGreaterThan(0.4 * tree.scale);
      for (const [i, slot] of PICNIC_SLOTS.entries()) {
        const dish = onBlanket(blanket, slot);
        // Inside the cloth with a plate's margin.
        expect(Math.abs(slot[0])).toBeLessThan(PICNIC_BLANKET.w / 2 - 0.17);
        expect(Math.abs(slot[1])).toBeLessThan(PICNIC_BLANKET.d / 2 - 0.17);
        for (const seat of plan.picnic) {
          // Hips (radius plus a plate) and the feet ~0.45 m in towards the centre.
          expect(Math.hypot(seat.x - dish.x, seat.z - dish.z)).toBeGreaterThan(0.43);
          const l = Math.hypot(blanket.x - seat.x, blanket.z - seat.z);
          const feet = { x: seat.x + (blanket.x - seat.x) / l * 0.45, z: seat.z + (blanket.z - seat.z) / l * 0.45 };
          expect(Math.hypot(feet.x - dish.x, feet.z - dish.z), `dish ${i}`).toBeGreaterThan(0.3);
        }
        for (const other of PICNIC_SLOTS.slice(i + 1)) expect(Math.hypot(slot[0] - other[0], slot[1] - other[1])).toBeGreaterThan(0.36);
      }
      const basket = onBlanket(blanket, PICNIC_BASKET);
      for (const seat of plan.picnic) expect(Math.hypot(seat.x - basket.x, seat.z - basket.z)).toBeGreaterThan(0.5);
      for (const blanket of plan.blankets) expect(inGroveLawn(shape, blanket.x, blanket.z)).toBe(true);
      for (const seat of plan.picnic) expect(inGroveLawn(shape, seat.x, seat.z)).toBe(true);
      for (const tree of plan.trees) expect(inGroveLawn(shape, tree.x, tree.z)).toBe(false);
      // Main crowns are behind/beside the lawn or north of it, leaving the river-facing orbit open.
      for (const tree of plan.trees.filter((tree) => tree.main)) {
        const near = shape.nearest(tree.x, tree.z, 18)!;
        expect(near.d).toBeGreaterThan(0);
        expect(tree.z < -23 || near.d - near.point.width / 2 - BANK > 5.5).toBe(true);
      }
    });

    it(`case ${index}: canopy-scaled spacing, clear farm, lots, crossing mouths and walking banks`, () => {
      const { trees } = grovePlan(shape);
      for (const [i, tree] of trees.entries()) {
        expect(tree.z).toBeLessThanOrEqual(FARM.minZ);
        expect(tree.x < FARM.minX || tree.x > FARM.maxX || tree.z < FARM.minZ || tree.z > FARM.maxZ).toBe(true);
        const near = shape.nearest(tree.x, tree.z, 18)!;
        expect(Math.abs(near.d) - near.point.width / 2 - BANK).toBeGreaterThanOrEqual(1.65);
        // In-town trees are well back from every possible north/south bridge end, not just BRIDGE_AT.
        if (tree.z > LAND.minZ + 1) expect(Math.abs(near.d) - near.point.width / 2 - BANK).toBeGreaterThan(5.5);
        for (const lot of LOTS_V2) {
          const dx = tree.x - lot.x, dz = tree.z - lot.z, c = Math.cos(lot.heading), s = Math.sin(lot.heading);
          expect(Math.abs(dx * c - dz * s) >= lot.w / 2 + 0.65 || Math.abs(dx * s + dz * c) >= lot.d / 2 + 0.65).toBe(true);
        }
        for (const other of trees.slice(i + 1)) {
          expect(Math.hypot(tree.x - other.x, tree.z - other.z)).toBeGreaterThanOrEqual(groveTreeSpacing(tree, other));
        }
      }
      const northern = trees.filter((tree) => !tree.main && tree.z < -23);
      expect(northern.some((tree) => shape.nearest(tree.x, tree.z, 18)!.d > 0)).toBe(true);
      expect(northern.some((tree) => shape.nearest(tree.x, tree.z, 18)!.d < 0)).toBe(true);
    });

    it(`case ${index}: with the built bridge known, the avenue lines the far bank down to the farm and clears the crossing`, () => {
      const site = shape.siteAt(shape.nearest(5.4, -12, 12)!.point.s);
      const crossings = [site.community, site.farm, site.centre];
      const { trees } = grovePlan(shape, crossings);
      for (const tree of trees) {
        expect(tree.z).toBeLessThanOrEqual(FARM.minZ);
        const near = shape.nearest(tree.x, tree.z, 18)!;
        expect(Math.abs(near.d) - near.point.width / 2 - BANK).toBeGreaterThanOrEqual(1.65);
        for (const c of crossings) expect(Math.hypot(tree.x - c.x, tree.z - c.z)).toBeGreaterThan(CROSSING_CLEAR);
        expect(inGroveLawn(shape, tree.x, tree.z)).toBe(false);
      }
      // More of the river is lined than with every possible crossing kept clear.
      expect(trees.length).toBeGreaterThan(grovePlan(shape).trees.length);
      const farSide = trees.filter((tree) => !tree.main && tree.z > -23 && shape.nearest(tree.x, tree.z, 18)!.d < 0);
      expect(farSide.length).toBeGreaterThan(0);
    });

    it(`case ${index}: northern avenue on both banks`, () => {
      const { trees } = grovePlan(shape);
      const northern = trees.filter((tree) => !tree.main && tree.z < -23);
      expect(northern.some((tree) => shape.nearest(tree.x, tree.z, 18)!.d > 0)).toBe(true);
      expect(northern.some((tree) => shape.nearest(tree.x, tree.z, 18)!.d < 0)).toBe(true);
    });
  }
});
