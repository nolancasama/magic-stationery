import { describe, expect, it } from "vitest";
import { NavMap, type Rect } from "../../world/nav.ts";
import { FARM, LAND, LOTS_V2, RIVER_SPINE } from "../layout.ts";
import { FARM_PATHS, lotFront, pathWear, type Path } from "./land.ts";
import { PATH_ROOT, planPaths, type PathInput } from "./pathNetwork.ts";
import { BANK, defaultRiverParams, fitRiverV2, RiverShape } from "./river.ts";

function navigation(input: PathInput) {
  const obstacles: Rect[] = input.houses.map((i) => {
    const lot = LOTS_V2[i];
    // Conservative house interior; the real door is outside this rectangle for every heading.
    return { minX: lot.x - 1.7, maxX: lot.x + 1.7, minZ: lot.z - 1.7, maxZ: lot.z + 1.7 };
  });
  obstacles.push(
    { minX: FARM.minX + 0.3, maxX: FARM.maxX, minZ: FARM.minZ - 0.2, maxZ: FARM.minZ },
    { minX: FARM.maxX, maxX: FARM.maxX + 0.3, minZ: FARM.minZ, maxZ: FARM.maxZ }
  );
  const map = new NavMap(LAND, obstacles, 0.28, [], {
    capsules: input.river instanceof RiverShape ? input.river.capsules() : []
  });
  return {
    route: (ax: number, az: number, bx: number, bz: number) => map.route(ax, az, bx, bz).map(([x, z]) => ({ x, z })),
    collides: (x: number, z: number, r: number) => map.collides(x, z, r)
  };
}

function samples(paths: readonly Path[], step = 0.2) {
  return paths.flatMap((path) => path.points.slice(1).flatMap((b, i) => {
    const a = path.points[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step));
    return Array.from({ length: n + 1 }, (_, k) => ({ x: a[0] + (b[0] - a[0]) * k / n, z: a[1] + (b[1] - a[1]) * k / n }));
  }));
}

function paintedRiver() {
  const dabs = RIVER_SPINE.slice(1, -1).flatMap(([ax, az], i) => {
    const [bx, bz] = RIVER_SPINE[i + 2];
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 0.3);
    return Array.from({ length: n }, (_, k) => ({ x: ax + (bx - ax) * k / n - 1.1, z: az + (bz - az) * k / n, r: 1.3 }));
  });
  const fit = fitRiverV2(dabs);
  if (!fit.ok) throw new Error("Painted river fixture must cover the river corridor");
  return new RiverShape(fit.params);
}

describe("progression-aware spring paths", () => {
  it("leaves a fresh town unworn on a half-metre grid except the farm's permanent lanes", () => {
    const input = { houses: [] }, paths = planPaths(input, navigation(input));
    expect(paths).toEqual(FARM_PATHS);
    for (let x = LAND.minX; x <= LAND.maxX; x += 0.5) {
      for (let z = LAND.minZ; z <= LAND.maxZ; z += 0.5) {
        expect(pathWear(x, z, paths)).toBe(pathWear(x, z, FARM_PATHS));
      }
    }
    expect(pathWear(PATH_ROOT.x, PATH_ROOT.z, paths)).toBe(0);
  });

  for (const [name, river] of [["default", new RiverShape(defaultRiverParams())], ["painted v2", paintedRiver()]] as const) {
    it(`${name}: a river contributes only its actual bank walk before a destination is built`, () => {
      const input = { houses: [], river }, paths = planPaths(input, navigation(input));
      expect(paths).toHaveLength(FARM_PATHS.length + 1);
      expect(pathWear(PATH_ROOT.x, PATH_ROOT.z, paths)).toBe(0);
      for (const p of samples(paths.slice(FARM_PATHS.length))) {
        const near = river.nearest(p.x, p.z)!;
        const beyondWater = near.distance - near.point.width / 2;
        expect(beyondWater).toBeGreaterThan(BANK);
        expect(beyondWater).toBeLessThan(2.5);
      }
    });

    it(`${name}: connects both bridge landings, reaches the root and avoids water, houses and the fence`, () => {
      const site = river.bridgeSite();
      const input = { houses: [1, 0, 3, 2], river, bridge: site }, nav = navigation(input);
      const paths = planPaths(input, nav);
      for (const p of [PATH_ROOT, site.community, site.farm]) expect(pathWear(p.x, p.z, paths)).toBeGreaterThan(0.95);
      for (const p of [site.community, site.farm]) {
        expect(paths.some((path) => path.width === 1.3 && Math.hypot(path.points[0][0] - p.x, path.points[0][1] - p.z) < 0.01)).toBe(true);
      }
      for (const p of samples(paths)) expect(nav.collides(p.x, p.z, 0.08), `${p.x}, ${p.z}`).toBe(false);
    });
  }

  it("ends at each built door and leaves unbuilt doors without an approach", () => {
    for (const i of LOTS_V2.keys()) {
      const input = { houses: [i] }, paths = planPaths(input, navigation(input));
      const door = lotFront(i, 1.4);
      expect(paths.some((p) => Math.hypot(p.points[0][0] - door.x, p.points[0][1] - door.z) < 0.3)).toBe(true);
      for (const j of LOTS_V2.keys()) if (i !== j) {
        const empty = lotFront(j, 1.4);
        for (const p of samples(paths)) expect(Math.hypot(p.x - empty.x, p.z - empty.z)).toBeGreaterThan(1.5);
      }
    }
  });

  it("branches to the nearest segment interior rather than to a network waypoint", () => {
    const input = { houses: [], bank: [{ x: 0, z: -20 }, { x: 0, z: -2 }], destinations: [{ x: -4, z: -12 }] };
    const paths = planPaths(input, navigation(input));
    const branch = paths[paths.length - 1];
    expect(branch.points[branch.points.length - 1]).toEqual([0, -12]);
  });

  it("reconstructs the same final network after successive live builds and a reload", () => {
    const river = new RiverShape(defaultRiverParams());
    const input: PathInput = { houses: [], river };
    planPaths(input, navigation(input));
    input.bridge = river.bridgeSite();
    planPaths(input, navigation(input));
    input.houses = [2];
    planPaths(input, navigation(input));
    input.houses = [2, 0];
    input.grove = { x: -1, z: -18 };
    const live = planPaths(input, navigation(input));
    const reload: PathInput = { ...input, houses: [...input.houses], river: new RiverShape(defaultRiverParams()) };
    expect(planPaths(input, navigation(input))).toEqual(live);
    expect(planPaths(reload, navigation(reload))).toEqual(live);
  });

  it("keeps safe nav corners when smoothing would cut through an obstacle", () => {
    const input = { houses: [], destinations: [{ x: 0, z: -4 }] };
    const nav = {
      route: () => [{ x: -5, z: -4 }, { x: -5, z: PATH_ROOT.z }, PATH_ROOT],
      collides: (x: number, z: number) => x > -4.9 && x < -0.1 && z > -3.9 && z < 3.5
    };
    const paths = planPaths(input, nav);
    for (const p of samples(paths.slice(FARM_PATHS.length), 0.05)) expect(nav.collides(p.x, p.z)).toBe(false);
  });
});
