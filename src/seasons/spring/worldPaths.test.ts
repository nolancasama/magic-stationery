import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Game } from "../../game/game.ts";
import { NavMap } from "../../world/nav.ts";
import { groundVariation } from "../gen/ground.ts";
import { LAND } from "../layout.ts";
import type { HouseLots } from "../lots.ts";
import { seasonsDefaults } from "../save.ts";
import { SceneAssets } from "../scenery.ts";
import { FARM_PATHS, lotFront } from "./land.ts";
import { SpringScenery } from "./world.ts";

function fixture() {
  const root = new THREE.Group(), assets = new SceneAssets();
  const door = lotFront(0, 1.4);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute([door.x, 0, door.z], 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute([0, 0, 0], 3));
  geometry.userData.seed = 7;
  const slots = [{ index: 0, home: {} as object | null }];
  const nav = new NavMap(LAND, []);
  const world = new SpringScenery({} as Game, {
    root, assets, ground: new THREE.Mesh(geometry), carve: { value: 1 },
    windTime: { value: 0 }, windStrength: { value: 0 },
    lots: { slots } as unknown as HouseLots,
    nav: () => nav, pathNav: () => nav, extraPaths: () => [],
    rebuildNav() {}, pathsChanged() {}, setPlantOverrides() {}, holdCamera() {}
  });
  const colour = geometry.getAttribute("color") as THREE.BufferAttribute;
  const expectWear = (paths: typeof FARM_PATHS) => {
    const position = geometry.getAttribute("position");
    const expected = groundVariation(position.getX(0), position.getZ(0), 7, paths);
    for (const [i, actual] of [colour.getX(0), colour.getY(0), colour.getZ(0)].entries()) expect(actual).toBeCloseTo(expected[i], 6);
  };
  return { world, slots, colour, expectWear, dispose: () => { world.dispose(); assets.dispose(); geometry.dispose(); } };
}

describe("spring path painting lifecycle", () => {
  it("fades a live branch in at most eight repaints, then restores grass when its destination disappears", () => {
    const f = fixture();
    f.world.refreshPaths(true);
    expect(f.world.state().pathFade.active).toBe(true);
    f.expectWear(FARM_PATHS);
    for (let i = 0; i < 16; i++) f.world.update(0.1, 0);
    expect(f.world.state().pathFade.active).toBe(false);
    expect(f.colour.version).toBeLessThanOrEqual(8);
    f.expectWear(f.world.currentPaths);
    const settled = f.colour.version;
    f.world.update(1, 0);
    expect(f.colour.version).toBe(settled);
    f.slots[0].home = null;
    f.world.refreshPaths(false);
    expect(f.world.currentPaths).toEqual(FARM_PATHS);
    f.expectWear(FARM_PATHS);
    f.dispose();
  });

  it("reconstructs the live network from existing houses in one exact load repaint without fading", () => {
    const live = fixture(), load = fixture();
    live.world.refreshPaths(true);
    live.world.update(2, 0);
    load.world.sync(seasonsDefaults(4), "spring");
    expect(load.world.state().paths).toEqual(live.world.state().paths);
    expect(load.world.state().pathFade.active).toBe(false);
    expect(load.colour.version).toBe(1);
    load.expectWear(load.world.currentPaths);
    live.dispose(); load.dispose();
  });
});
