import { describe, expect, it } from "vitest";
import { NavMap } from "./nav.ts";

describe("NavMap capsules and openings", () => {
  const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };
  const river = [{ ax: 0, az: -12, bx: 0, bz: 12, r: 1.5 }];
  it("a capsule blocks crossing; an opening lets the route through only there", () => {
    const closed = new NavMap(bounds, [], 0.28, [], { capsules: river });
    expect(closed.collides(0, 0, 0.28)).toBe(true);
    expect(closed.collides(3, 0, 0.28)).toBe(false);
    // No path: the router hands back the goal alone, and the straight line is blocked.
    expect(closed.route(-5, 0, 5, 0)).toEqual([[5, 0]]);
    expect(closed.clearLine(-5, 0, 5, 0)).toBe(false);
    const open = new NavMap(bounds, [], 0.28, [], { capsules: river, openings: [{ ax: -2.2, az: 4, bx: 2.2, bz: 4, r: 0.55 }] });
    const path = open.route(-5, 0, 5, 0);
    expect(path[path.length - 1][0]).toBeCloseTo(5, 0);
    // Where the walked polyline crosses the river's centre line, it is on the deck.
    const pts: [number, number][] = [[-5, 0], ...path];
    const crossing = pts.slice(1).map((b, i) => [pts[i], b] as const).find(([a, b]) => a[0] <= 0 && b[0] >= 0)!;
    const t = -crossing[0][0] / (crossing[1][0] - crossing[0][0]);
    expect(Math.abs(crossing[0][1] + (crossing[1][1] - crossing[0][1]) * t - 4)).toBeLessThan(0.55);
    expect(open.collides(0, 2.5, 0.28)).toBe(true);
  });
});
