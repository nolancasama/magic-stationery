import { describe, expect, it } from "vitest";
import { NavMap } from "../../world/nav.ts";
import { FARM, LAND } from "../layout.ts";
import { farmObstacles, farmSeats } from "./farm.ts";

describe("farm layout", () => {
  // Haru and the player walk to these spots; an aisle narrower than the nav radius strands them (2026-12-12).
  const nav = new NavMap(LAND, farmObstacles(), 0.28);
  const gate: [number, number] = [FARM.minX - 0.8, FARM.maxZ - 0.5];
  const seats = [farmSeats().field, ...farmSeats().harvest];

  it("every harvest spot and the field spot stand on free ground", () => {
    for (const seat of seats) expect(nav.collides(seat.x, seat.z, 0.28), `${seat.x},${seat.z}`).toBe(false);
  });

  it("each spot is reachable from the farm's open west side along clear legs", () => {
    for (const seat of seats) {
      const path = nav.route(gate[0], gate[1], seat.x, seat.z);
      const end = path[path.length - 1];
      expect(Math.hypot(end[0] - seat.x, end[1] - seat.z)).toBeLessThan(0.05);
      const legs: [number, number][] = [gate, ...path];
      for (let i = 0; i + 1 < legs.length; i++) {
        expect(nav.clearLine(legs[i][0], legs[i][1], legs[i + 1][0], legs[i + 1][1]), `leg ${i} to ${seat.x},${seat.z}`).toBe(true);
      }
    }
  });

  it("keeps the beds clear of the shed", () => {
    const [b1, , , shed] = farmObstacles();
    expect(b1.maxX < shed.minX || b1.maxZ < shed.minZ || b1.minZ > shed.maxZ).toBe(true);
  });
});
