import { describe, expect, it } from "vitest";
import { CAST } from "./cast.ts";
import { chooseNekoWalk } from "./nekoWalk.ts";
import { petShopLayout } from "../world/areas/petShop.ts";
import { NavMap } from "../world/nav.ts";

describe("Neko's Pet Shop walks", () => {
  it("routes at her actual radius from the counter to a released cage and back", () => {
    const radius = 0.26 * CAST.neko.look.scale!;
    const nav = new NavMap(petShopLayout.bounds, petShopLayout.obstacles, radius);
    const counter = petShopLayout.counter;
    const dog = petShopLayout.cages.dog.front;
    const cat = petShopLayout.cages.cat.front;
    const there = chooseNekoWalk(nav, counter, radius, [counter, dog, cat]);
    expect(there).not.toBeNull();
    expect(Math.hypot(there!.x - counter.x, there!.z - counter.z)).toBeGreaterThan(0.45);
    expect(chooseNekoWalk(nav, there!, radius, [counter])).not.toBeNull();
  });

  it("tries another cage when a candidate has no safe route", () => {
    const nav = new NavMap({ minX: 0, maxX: 8, minZ: 0, maxZ: 8 },
      [{ minX: 3.5, maxX: 4.5, minZ: 0, maxZ: 8 }], 0.3);
    const chosen = chooseNekoWalk(nav, { x: 2, z: 2 }, 0.3,
      [{ x: 6, z: 2 }, { x: 2, z: 5 }]);
    expect(chosen).toEqual({ x: 2, z: 5 });
  });
});
