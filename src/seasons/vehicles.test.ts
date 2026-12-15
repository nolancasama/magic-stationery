import { describe, expect, it } from "vitest";
import type { Capsule } from "../world/nav.ts";
import { LOTS_V2 } from "./layout.ts";
import { FARM_PATHS, pathWear, riverZone, type Path } from "./spring/land.ts";
import { LOT_VEHICLES, placeVehicle } from "./vehicles.ts";

/** A house's four walls as capsules, as HouseLots builds them (door gap ignored: a closed front is stricter). */
function walls(index: number, w: number, d: number): Capsule[] {
  const lot = LOTS_V2[index], c = Math.cos(lot.heading), s = Math.sin(lot.heading);
  const at = (x: number, z: number) => ({ x: lot.x + x * c + z * s, z: lot.z - x * s + z * c });
  const wall = (ax: number, az: number, bx: number, bz: number): Capsule => {
    const a = at(ax, az), b = at(bx, bz);
    return { ax: a.x, az: a.z, bx: b.x, bz: b.z, r: 0.06 };
  };
  return [wall(-w / 2, -d / 2, -w / 2, d / 2), wall(w / 2, -d / 2, w / 2, d / 2),
    wall(-w / 2, -d / 2, w / 2, -d / 2), wall(-w / 2, d / 2, w / 2, d / 2)];
}

function segmentGap(p: Capsule, q: Capsule) {
  // Sampled: fine enough for centimetre clearances on metre-long capsules.
  let best = Infinity;
  for (let i = 0; i <= 20; i++) {
    const t = i / 20, x = p.ax + (p.bx - p.ax) * t, z = p.az + (p.bz - p.az) * t;
    const dx = q.bx - q.ax, dz = q.bz - q.az;
    const u = Math.max(0, Math.min(1, ((x - q.ax) * dx + (z - q.az) * dz) / (dx * dx + dz * dz || 1)));
    best = Math.min(best, Math.hypot(x - q.ax - dx * u, z - q.az - dz * u));
  }
  return best - p.r - q.r;
}

describe("residents' vehicles (2026-12-15 §5)", () => {
  it("Emi has a car and Ren a bicycle", () => {
    expect(LOT_VEHICLES[0]?.kind).toBe("car");
    expect(LOT_VEHICLES[1]?.kind).toBe("bicycle");
  });

  for (const w of [2.7, 3.4, 4.25]) {
    const d = Math.max(1.2, w * 0.8);
    it(`house width ${w}: beside the side wall, behind the front, off paths and the river`, () => {
      for (const index of [0, 1]) {
        const kind = LOT_VEHICLES[index]!.kind;
        const lot = LOTS_V2[index];
        const p = placeVehicle(kind, index, w, d, [], FARM_PATHS);
        // Lot-local centre: beside the side wall, never in front of the front wall (door, approach, idle spot).
        const dx = p.x - lot.x, dz = p.z - lot.z, c = Math.cos(lot.heading), s = Math.sin(lot.heading);
        const lx = dx * c - dz * s, lz = dx * s + dz * c;
        expect(Math.abs(lx)).toBeGreaterThan(w / 2 + 0.4);
        for (const end of [{ x: p.capsule.ax, z: p.capsule.az }, { x: p.capsule.bx, z: p.capsule.bz }]) {
          const ez = (end.x - lot.x) * s + (end.z - lot.z) * c;
          expect(ez + p.capsule.r).toBeLessThan(d / 2 + 0.01);
          expect(pathWear(end.x, end.z, FARM_PATHS)).toBeLessThan(0.05);
          expect(riverZone(end.x, end.z, 0.3)).toBe(false);
        }
        for (const wall of walls(index, w, d)) expect(segmentGap(p.capsule, wall)).toBeGreaterThan(0.3);
        expect(Math.abs(lz)).toBeLessThan(d);
      }
    });
  }

  it("two widest houses with their vehicles still leave a walkway between them", () => {
    const w = 4.25, d = w * 0.8;
    const car = placeVehicle("car", 0, w, d, walls(1, w, d));
    const bike = placeVehicle("bicycle", 1, w, d, [...walls(0, w, d), car.capsule]);
    for (const wall of walls(1, w, d)) expect(segmentGap(car.capsule, wall)).toBeGreaterThan(0.9);
    for (const wall of [...walls(0, w, d), car.capsule]) expect(segmentGap(bike.capsule, wall)).toBeGreaterThan(0.9);
  });

  it("chooses the other side when the current network occupies its preferred parking side", () => {
    const initial = placeVehicle("car", 0, 3.4, 2.72, [], []);
    const path: Path = { points: [[initial.x - 0.3, initial.z], [initial.x + 0.3, initial.z]], width: 2 };
    const parked = placeVehicle("car", 0, 3.4, 2.72, [], [path]);
    expect(parked.side).toBe(-initial.side);
    expect(pathWear(parked.x, parked.z, [path])).toBe(0);
    expect(placeVehicle("car", 0, 3.4, 2.72, [], [])).toEqual(initial);
  });
});
