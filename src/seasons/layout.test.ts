import { describe, expect, it } from "vitest";
import type { Rect } from "../world/nav.ts";
import {
  ARRIVAL, BRIDGES, BUS_STOP, CAL, FESTIVAL_SQUARE, FIXED_OBSTACLES, HOUSE_LOTS,
  RIVER, ROADS, TREE_SPOTS, WIDE_VIEW, seasonsNav, skyFraction, wideViewFor
} from "./layout.ts";

function overlaps(a: Rect, b: Rect) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

describe("Four Seasons Town layout", () => {
  it("leaves four distinct house lots clear of permanent streets", () => {
    expect(HOUSE_LOTS).toHaveLength(4);
    for (const [i, lot] of HOUSE_LOTS.entries()) {
      expect(ROADS.some((road) => overlaps(road, lot))).toBe(false);
      expect(HOUSE_LOTS.slice(i + 1).some((other) => overlaps(other, lot))).toBe(false);
    }
  });

  it("reserves a spacious square and keeps its approaches walkable", () => {
    for (const occupied of [...FIXED_OBSTACLES, ...HOUSE_LOTS, ...ROADS]) {
      expect(overlaps(occupied, FESTIVAL_SQUARE)).toBe(false);
    }
    for (const { x, z } of TREE_SPOTS) {
      expect(x > FESTIVAL_SQUARE.minX && x < FESTIVAL_SQUARE.maxX &&
        z > FESTIVAL_SQUARE.minZ && z < FESTIVAL_SQUARE.maxZ).toBe(false);
    }
    const nav = seasonsNav();
    const x = (FESTIVAL_SQUARE.minX + FESTIVAL_SQUARE.maxX) / 2;
    expect(nav.clearLine(x, FESTIVAL_SQUARE.minZ - 0.5, x, FESTIVAL_SQUARE.maxZ + 0.5)).toBe(true);
    expect(nav.clearLine(ARRIVAL.x, ARRIVAL.z, CAL.x, CAL.z)).toBe(true);
    expect(nav.clearLine(ARRIVAL.x, ARRIVAL.z, BUS_STOP.x, BUS_STOP.z + 1)).toBe(true);
  });

  it("lines up both bridges with the river crossings in navigation", () => {
    const nav = seasonsNav();
    for (const bridge of BRIDGES) {
      const z = (bridge.minZ + bridge.maxZ) / 2;
      expect(nav.clearLine(bridge.minX, z, bridge.maxX, z)).toBe(true);
    }
    expect(nav.collides((RIVER.minX + RIVER.maxX) / 2, 0, 0.28)).toBe(true);
  });

  it("leaves the old weather station and undrawn tree spots walkable", () => {
    const nav = seasonsNav();
    expect(nav.collides(8.1, -14.7, 0.28)).toBe(false);
    for (const { x, z } of TREE_SPOTS) expect(nav.collides(x, z, 0.28)).toBe(false);
  });

  it("projects 30–40% sky at the default camera and keeps its orientation when panning", () => {
    expect(skyFraction()).toBeGreaterThan(0.3);
    expect(skyFraction()).toBeLessThan(0.4);
    expect(wideViewFor(ARRIVAL.x)).toBe(WIDE_VIEW);
    const east = wideViewFor(18);
    expect(east.pos.x).toBeGreaterThan(WIDE_VIEW.pos.x);
    expect(east.look.clone().sub(east.pos).distanceTo(WIDE_VIEW.look.clone().sub(WIDE_VIEW.pos))).toBeLessThan(1e-6);
  });
});
