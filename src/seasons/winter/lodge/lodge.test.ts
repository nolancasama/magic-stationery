import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { PHRASES } from "../../../speech/phrases.ts";
import { routeReaches } from "../../stories/spring/world.ts";
import { LODGE_FOODS } from "../api.ts";
import { lodgeFoodModel, LODGE_MENU } from "./food.ts";
import { LodgeInterior } from "./interior.ts";

describe("mountain lodge", () => {
  it("blocks furniture and connects every approach, the counter and the entrance", () => {
    const lodge = new LodgeInterior();
    const { nav, seats } = lodge;
    expect(seats.length).toBeGreaterThanOrEqual(10);
    const points = [lodge.entrance, lodge.counterFront, ...seats.map(s => s.approach)];
    for (const seat of seats) {
      expect(nav.collides(seat.x, seat.z, 0.28)).toBe(true);
      expect(nav.collides(seat.table.x, seat.table.z, 0.28)).toBe(true);
      expect(nav.collides(seat.approach.x, seat.approach.z, 0.28)).toBe(false);
    }
    for (const from of points) for (const to of points) {
      expect(routeReaches(nav, from, to, .28), JSON.stringify({ from, to })).toBe(true);
    }
    expect(lodge.isExit(0, 5)).toBe(true);
    expect(lodge.isExit(lodge.entrance.x, lodge.entrance.z)).toBe(false);
    lodge.dispose();
  });

  it("releases the room's meshes, instances, materials and sprite map", () => {
    const lodge = new LodgeInterior();
    const resources = new Set<{ addEventListener(type: "dispose", listener: () => void): void }>();
    lodge.scene.traverse(obj => {
      if (obj instanceof THREE.Mesh) resources.add(obj.geometry);
      if (obj instanceof THREE.InstancedMesh) resources.add(obj);
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Sprite) {
        resources.add(obj.material);
        if (obj.material.map) resources.add(obj.material.map);
      }
    });
    let released = 0;
    for (const resource of resources) resource.addEventListener("dispose", () => released++);
    lodge.dispose();
    expect(released).toBe(resources.size);
    expect(lodge.scene.children).toHaveLength(0);
  });

  it.each(LODGE_FOODS)("fits %s on the tray and has a spoken order", id => {
    expect(PHRASES[LODGE_MENU[id].phrase].id).toBe(LODGE_MENU[id].phrase);
    const model = lodgeFoodModel(id);
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    for (const dimension of size.toArray()) {
      expect(dimension).toBeGreaterThan(0);
      expect(dimension).toBeLessThan(.35);
    }
    model.dispose();
  });

  it("keeps steam alive until the last meal is removed", () => {
    const a = lodgeFoodModel("soup"), b = lodgeFoodModel("stew");
    const steam = (a.children[1] as THREE.Sprite).material.map!;
    expect((b.children[1] as THREE.Sprite).material.map).toBe(steam);
    let releases = 0;
    steam.addEventListener("dispose", () => releases++);
    a.dispose();
    expect(releases).toBe(0);
    b.dispose();
    expect(releases).toBe(1);
  });
});
