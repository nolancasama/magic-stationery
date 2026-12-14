import { Light, Mesh } from "three";
import { describe, expect, it } from "vitest";
import { PET_IDS } from "../../game/pets.ts";
import { doorInside } from "./room.ts";
import { PetShopArea, petShopLayout } from "./petShop.ts";

describe("Pet Shop room shell", () => {
  const room = new PetShopArea();

  it("keeps all four enclosure door approaches reachable from the room door", () => {
    const start = doorInside(room.door);
    for (const id of PET_IDS) {
      const { footprint: r, hinge, inside, outside } = petShopLayout.plots[id];
      expect(inside.x).toBeGreaterThan(r.minX);
      expect(inside.x).toBeLessThan(r.maxX);
      expect(inside.z).toBeGreaterThan(r.minZ);
      expect(inside.z).toBeLessThan(r.maxZ);
      expect(Math.abs(hinge.x - r.maxX) < 0.00001 || Math.abs(hinge.z - r.maxZ) < 0.00001).toBe(true);
      expect(room.nav.collides(outside.x, outside.z, room.nav.agentRadius), id).toBe(false);
      const route = room.nav.route(start.x, start.z, outside.x, outside.z);
      expect(route.at(-1), id).toEqual([outside.x, outside.z]);
      let previous = start;
      for (const [x, z] of route) {
        expect(room.nav.clearLine(previous.x, previous.z, x, z, room.nav.agentRadius), id).toBe(true);
        previous = { x, z };
      }
    }
  });

  it("reserves the requested enclosure sizes and keeps Neko's counter station accessible", () => {
    const sizes = { dog: [1.6, 1.2], cat: [1.2, 1.0], bird: [0.9, 0.9], snake: [1.4, 0.7] };
    for (const id of PET_IDS) {
      const r = petShopLayout.plots[id].footprint;
      expect(r.maxX - r.minX).toBeCloseTo(sizes[id][0]);
      expect(r.maxZ - r.minZ).toBeCloseTo(sizes[id][1]);
      expect(r.minX).toBeGreaterThanOrEqual(room.bounds.minX);
      expect(r.maxX).toBeLessThanOrEqual(room.bounds.maxX);
      expect(r.minZ).toBeGreaterThanOrEqual(room.bounds.minZ);
      expect(r.maxZ).toBeLessThanOrEqual(room.bounds.maxZ);
    }
    expect(room.nav.collides(room.hostSpot.x, room.hostSpot.z, room.nav.agentRadius)).toBe(false);
  });

  it("has the Bookstore's two lights, no shadow casters, and four enclosure hotspots", () => {
    let lights = 0;
    let shadows = 0;
    let renderedMeshes = 0;
    room.scene.traverse((o) => {
      if (o instanceof Light) lights++;
      if (o.castShadow) shadows++;
      if (o instanceof Mesh && !Array.isArray(o.material) && o.material.visible) renderedMeshes++;
    });
    expect(lights).toBe(2);
    expect(shadows).toBe(0);
    expect(room.slots).toEqual({});
    expect(room.pickables.map((o) => o.userData.slot)).toEqual(PET_IDS);
    // Floor, walls, counter, room door + one enclosure body mesh and four doors.
    expect(renderedMeshes).toBe(9);
    for (const id of PET_IDS) {
      expect(room.enclosureSpots[id].hotspot).toBe(room.pickables[PET_IDS.indexOf(id)]);
      expect(room.enclosureSpots[id].stand).toEqual(petShopLayout.plots[id].outside);
    }
  });
});
