import { describe, expect, it } from "vitest";
import type { Rect } from "../world/nav.ts";
import { ARRIVAL, arrivalRoadRightEdge, BUS_STOP, FARM, HOUSE_LOTS, LAND, LOTS_V2, MAIN_ROAD, PANORAMA_VIEW, PANORAMA_ZONE, RESERVES, skyFraction, WIDE_VIEW, wideViewFor } from "./layout.ts";
import { freeGround, lotFront, pathWear, riverZone } from "./spring/land.ts";
import { planPaths } from "./spring/pathNetwork.ts";

function overlaps(a: Rect, b: Rect) {
  return a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
}

describe("Four Seasons spring countryside layout (2026-12-12)", () => {
  it("places four organic lots off the road, apart, out of the river's way and inside the land", () => {
    expect(LOTS_V2).toHaveLength(4);
    expect(new Set(LOTS_V2.map((lot) => lot.heading)).size).toBeGreaterThan(2);
    for (const [i, lot] of HOUSE_LOTS.entries()) {
      expect(overlaps(MAIN_ROAD, lot)).toBe(false);
      expect(HOUSE_LOTS.slice(i + 1).some((other) => overlaps(other, lot))).toBe(false);
      expect(riverZone(LOTS_V2[i].x, LOTS_V2[i].z, 0)).toBe(false);
      expect(lot.minX > LAND.minX && lot.maxX < LAND.maxX && lot.minZ > LAND.minZ).toBe(true);
      // A path reaches a built front door; empty lots have no pre-painted destination.
      const door = lotFront(i, 1.4);
      const nav = { route: (_ax: number, _az: number, x: number, z: number) => [{ x, z }], collides: () => false };
      const paths = planPaths({ houses: [i] }, nav);
      expect(paths.some((p) => p.points.some(([x, z]) => Math.hypot(x - door.x, z - door.z) < 0.05))).toBe(true);
      expect(pathWear(door.x, door.z, planPaths({ houses: [] }, nav))).toBe(0);
    }
  });

  it("keeps the bus stop, Cal and the arrival on the south pavement, with the panorama there", () => {
    for (const p of [ARRIVAL, BUS_STOP]) expect(p.z).toBeGreaterThan(MAIN_ROAD.minZ);
    expect(ARRIVAL.z).toBeGreaterThan(PANORAMA_ZONE.enter);
    expect(PANORAMA_ZONE.leave).toBeLessThan(PANORAMA_ZONE.enter);
    expect(PANORAMA_ZONE.leave).toBeLessThan(MAIN_ROAD.minZ);
    expect(PANORAMA_VIEW.pos.y).toBeGreaterThan(12);
  });

  it("has road beyond the right arrival frame at desktop and narrower aspects", () => {
    const wide = arrivalRoadRightEdge();
    expect(wide).toBeGreaterThan(BUS_STOP.x + 10);
    expect(wide + 8).toBeLessThan(MAIN_ROAD.maxX);
    expect(arrivalRoadRightEdge(4 / 3)).toBeLessThan(wide);
    expect(arrivalRoadRightEdge(1)).toBeLessThan(arrivalRoadRightEdge(4 / 3));
  });

  it("leaves reserves and the farm as plain land (no decor on the open meadows or in the farm)", () => {
    expect(freeGround((FARM.minX + FARM.maxX) / 2, (FARM.minZ + FARM.maxZ) / 2)).toBe(false);
    expect(riverZone((RESERVES.lake.minX + RESERVES.lake.maxX) / 2, (RESERVES.lake.minZ + RESERVES.lake.maxZ) / 2)).toBe(false);
    expect(RESERVES.valley.maxZ).toBeLessThan(LAND.minZ);
  });

  it("projects 30–40% sky at the default camera and keeps its orientation when panning", () => {
    const sky = skyFraction();
    expect(sky).toBeGreaterThan(0.3);
    expect(sky).toBeLessThan(0.4);
    const panned = wideViewFor(16);
    expect(panned.pos.x - panned.look.x).toBeCloseTo(WIDE_VIEW.pos.x - WIDE_VIEW.look.x);
  });
});

describe("summer expansion geography (2026-12-16)", () => {
  it("keeps the lake, promenade and east grounds apart from each other, the farm and the river's east reach", async () => {
    const L = await import("./layout.ts");
    expect(L.LAKE_ZONE.maxX).toBeGreaterThanOrEqual(42);
    expect(L.LAKE_ZONE.maxX - L.LAKE_ZONE.minX).toBeGreaterThan(14.5 * 1.5);
    expect(L.FESTIVAL_ZONE.minX).toBeGreaterThanOrEqual(L.LAKE_ZONE.maxX);
    expect(L.BOUNDS.maxX).toBeGreaterThanOrEqual(L.FESTIVAL_ZONE.maxX + 1);
    expect(L.PROMENADE.maxZ).toBeLessThan(-3); // the river's east reach runs along z ≈ -0.6
    expect(L.FESTIVAL_ZONE.maxZ).toBeLessThan(-3);
    expect(L.LAKE_ZONE.minX).toBeGreaterThan(L.FARM.maxX);
  });

  it("frames every lot, the farm, the bus stop, the land's edge and the east grounds in summer Town View", async () => {
    const THREE = await import("three");
    const L = await import("./layout.ts");
    const points = [...L.LOTS_V2.map(({ x, z }) => [x, 0, z]), [L.FARM.minX, 0, L.FARM.minZ], [L.FARM.maxX, 0, L.FARM.maxZ],
      [L.BUS_STOP.x, 0, L.BUS_STOP.z], [L.LAND.minX + 4, 0, L.LAND.minZ], [L.FESTIVAL_ZONE.maxX, 0, L.FESTIVAL_ZONE.minZ],
      [L.FESTIVAL_ZONE.maxX, 0, L.FESTIVAL_ZONE.maxZ]];
    for (const aspect of [1366 / 768, 1280 / 720, 4 / 3]) {
      const camera = new THREE.PerspectiveCamera(38, aspect, 0.1, 400);
      camera.position.copy(L.TOWN_VIEW_SUMMER.pos);
      camera.lookAt(L.TOWN_VIEW_SUMMER.look);
      camera.updateMatrixWorld();
      for (const [x, y, z] of points) {
        const p = new THREE.Vector3(x, y, z).project(camera);
        expect(Math.max(Math.abs(p.x), Math.abs(p.y)), `${x},${z} at ${aspect.toFixed(2)}`).toBeLessThan(0.95);
      }
    }
    expect(L.TOWN_VIEW_SUMMER.pos.x).toBe(L.TOWN_VIEW_SUMMER.look.x);
  });
});
