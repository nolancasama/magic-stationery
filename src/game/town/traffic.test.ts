import { describe, expect, it } from "vitest";
import { STREET } from "../../world/areas/townLayout.ts";
import { BUS_KERB_Z, NORTH_LANE_Z, SOUTH_LANE_Z, STREET_X, makeTownTraffic } from "./traffic.ts";

describe("town traffic", () => {
  it("allows separated spans and keeps an existing reservation on a failed move", () => {
    const traffic = makeTownTraffic();
    expect(traffic.request("bus", { minX: -8, maxX: -2 }, 0)).toBe(true);
    expect(traffic.request("bike", { minX: 0, maxX: 8 }, 1)).toBe(true);
    expect(traffic.request("bike", { minX: -2, maxX: 2 }, 2)).toBe(false);
    expect(traffic.held("bike")).toBe(true);
    expect(traffic.request("bus", { minX: -4, maxX: 1 }, 3)).toBe(false);
    expect(traffic.request("bus", { minX: -10, maxX: -4 }, 4)).toBe(true);
  });

  it("releases only the requested owner's span and waits for explicit release", () => {
    const traffic = makeTownTraffic();
    expect(traffic.request("bike", { minX: -7, maxX: 9 }, 0)).toBe(true);
    expect(traffic.request("bus", { minX: 1, maxX: 3 }, 3600)).toBe(false);
    expect(traffic.held("bus")).toBe(false);
    traffic.release("bus");
    expect(traffic.held("bike")).toBe(true);
    traffic.release("bike");
    expect(traffic.request("bus", { minX: 1, maxX: 3 }, 3601)).toBe(true);
    expect(traffic.held("bike")).toBe(false);
  });

  it("derives the vehicle lanes and kerb from the main street", () => {
    expect(NORTH_LANE_Z).toBeGreaterThan(STREET.minZ);
    expect(NORTH_LANE_Z).toBeLessThan(STREET.z);
    expect(SOUTH_LANE_Z).toBeGreaterThan(STREET.z);
    expect(SOUTH_LANE_Z).toBeLessThan(BUS_KERB_Z);
    expect(BUS_KERB_Z).toBe(STREET.maxZ);
    expect(STREET_X).toEqual({ minX: STREET.minX, maxX: STREET.maxX });
  });
});
