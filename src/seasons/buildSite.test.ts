import { describe, expect, it } from "vitest";
import { clearStands, inBuildSite, toWorld } from "./buildSite.ts";

describe.each([0, 0.6, Math.PI])("build site at heading %s", (heading) => {
  const site = { x: 8, z: -4, heading, w: 4, d: 3, doorFront: 1.5, doorWidth: 1 };
  const radius = 0.3;
  const contains = (x: number, z: number) => inBuildSite(site, toWorld(site, { x, z }), radius, 0);

  it("includes the interior, walls and door sweep, but excludes points just beyond them", () => {
    expect(contains(0, 0)).toBe(true);
    for (const [x, z] of [[2, 0], [-2, 0], [0, -1.5], [0, 1.5], [0, 2.8]]) expect(contains(x, z)).toBe(true);
    for (const [x, z] of [[2.31, 0], [-2.31, 0], [0, -1.81], [0, 2.93]]) expect(contains(x, z)).toBe(false);
  });

  it("offers only standing places outside the site", () => {
    for (const point of clearStands(site, radius)) expect(inBuildSite(site, point, radius)).toBe(false);
  });
});
