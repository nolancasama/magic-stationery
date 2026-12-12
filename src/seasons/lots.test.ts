import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../game/game.ts";
import { FOLLOW } from "../world/areas/townLayout.ts";
import { followsPlayer } from "../../tests/support/seasonsCamera.ts";
import { HOUSE_LOTS } from "./layout.ts";
import { lotFront } from "./spring/land.ts";
import { HouseLots } from "./lots.ts";
import { SceneAssets } from "./scenery.ts";

afterEach(() => vi.unstubAllGlobals());

describe("residential sale signs", () => {
  it("waits for the follow goal to move after the player is repositioned", () => {
    const lot = HOUSE_LOTS[0];
    const player = { x: (lot.minX + lot.maxX) / 2, z: lot.maxZ + 3.1 };
    const oldGoal = { x: -4.95, z: 8.65 - FOLLOW.lookAhead };
    expect(followsPlayer(oldGoal, player)).toBe(false);
    expect(followsPlayer({ x: player.x, z: player.z - FOLLOW.lookAhead }, player)).toBe(true);
  });

  it("places each sign at its lot's front edge and projects a pickable board from the follow camera", () => {
    const context = { fillRect() {}, fillText() {}, fillStyle: "", textAlign: "", textBaseline: "", font: "" };
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    const root = new THREE.Group();
    const assets = new SceneAssets();
    const lots = new HouseLots({} as Game, root, assets);
    root.updateMatrixWorld(true);
    for (const [index, lot] of lots.slots.entries()) {
      const bounds = HOUSE_LOTS[index];
      const world = lot.sign.getWorldPosition(new THREE.Vector3());
      const front = lotFront(index, -0.06);
      expect(world.x).toBeCloseTo(front.x);
      expect(world.z).toBeCloseTo(front.z);
      expect(world.y).toBe(0);

      const target = lot.pickPoint();
      const camera = new THREE.PerspectiveCamera(38, 1366 / 768, 0.1, 200);
      const playerZ = bounds.maxZ + 3.1;
      const lookZ = playerZ - FOLLOW.lookAhead;
      camera.position.set(world.x, FOLLOW.up, lookZ + FOLLOW.back);
      camera.lookAt(world.x, FOLLOW.lookUp, lookZ);
      camera.updateMatrixWorld(true);
      const projected = target.clone().project(camera);
      expect(Math.abs(projected.x)).toBeLessThan(1);
      expect(Math.abs(projected.y)).toBeLessThan(1);
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(projected.x, projected.y), camera);
      const hit = ray.intersectObject(lot.sign, true)[0];
      expect(hit).toBeDefined();
      expect(hit.point.distanceTo(target)).toBeLessThan(1e-6);
      expect(lots.hit(hit.object)).toBe(lot);
    }
    lots.dispose();
    assets.dispose();
  });
});
