import { DoubleSide, Light, Mesh, PerspectiveCamera, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { PET_IDS } from "../../game/pets.ts";
import { NavMap } from "../nav.ts";
import { PET_SHOP_DISPLAY_PROPS, PET_SHOP_WINDOW_LAYOUT, petShopDisplayPoint } from "../petShopDisplays.ts";
import { doorInside, indoorDoorFrame, INDOOR_DOOR_FRAME } from "./room.ts";
import { enclosurePetHeight, PetShopArea, petShopLayout, petShopDisplayPlacement } from "./petShop.ts";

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
    // Same nine calls as before: counter merged with bodies pays for two panes in one mesh.
    expect(renderedMeshes).toBe(9);
    for (const id of PET_IDS) {
      expect(room.enclosureSpots[id].hotspot).toBe(room.pickables[PET_IDS.indexOf(id)]);
      expect(room.enclosureSpots[id].stand).toEqual(petShopLayout.plots[id].outside);
    }
  });

  it("freezes the owner contract and connects every station with at least 0.9 m clear routes", () => {
    const layout = petShopLayout;
    const nav = new NavMap(layout.bounds, layout.obstacles, 0.45);
    expect(room.nav.obstacles).toBe(layout.obstacles);
    const spots = [layout.entrance, layout.counter, layout.counterSide, ...layout.windows, ...PET_IDS.map((id) => layout.cages[id].front)];
    for (const spot of spots) expect(nav.collides(spot.x, spot.z, 0.45), JSON.stringify(spot)).toBe(false);
    // Check each segment too: NavMap's unreachable fallback still returns the target.
    for (const from of spots) for (const to of spots) {
      let previous = from;
      const route = nav.route(from.x, from.z, to.x, to.z);
      expect(route.at(-1)).toEqual([to.x, to.z]);
      for (const [x, z] of route) {
        expect(nav.clearLine(previous.x, previous.z, x, z, 0.45), `${JSON.stringify(from)} -> ${JSON.stringify(to)}`).toBe(true);
        previous = { x, z };
      }
    }
    const checkFrozen = (value: object) => {
      expect(Object.isFrozen(value)).toBe(true);
      Object.values(value).forEach((child) => { if (child && typeof child === "object") checkFrozen(child); });
    };
    checkFrozen(layout);
    expect(layout.counter).toMatchObject({ x: room.hostSpot.x, z: room.hostSpot.z });
    for (const id of PET_IDS) {
      expect(layout.cages[id].front).toEqual(room.enclosureSpots[id].stand);
      expect(layout.cages[id].look).toEqual(layout.plots[id].inside);
    }
  });

  it("keeps cat and snake side by side and leaves all four gate swings clear of other furniture", () => {
    const { cat, snake } = petShopLayout.plots;
    expect(Math.abs(cat.inside.z - snake.inside.z)).toBeLessThan(0.2);
    expect(snake.footprint.minX - cat.footprint.maxX).toBeCloseTo(0.5);
    expect(PET_IDS.filter((id) => {
      const x = petShopLayout.plots[id].inside.x;
      return x > cat.inside.x && x < snake.inside.x;
    })).toEqual([]);
    for (const id of PET_IDS) {
      const own = petShopLayout.plots[id];
      const otherFurniture = petShopLayout.obstacles.filter((o) => o !== own.footprint && o !== own.doorSweep);
      const nav = new NavMap(petShopLayout.bounds, otherFurniture, 0.03);
      const width = (petShopLayout.cages[id].door.x - own.hinge.x) * 2;
      for (let step = 0; step <= 20; step++) for (let u = 0; u <= 10; u++) {
        const angle = 1.65 * step / 20, distance = width * u / 10;
        expect(nav.collides(own.hinge.x + Math.cos(angle) * distance, own.hinge.z + Math.sin(angle) * distance, 0.03), `${id} swing ${step}/${u}`).toBe(false);
      }
    }
  });

  it("rigidly rotates the facade onto the east wall, with the entrance between both windows", () => {
    const placement = petShopDisplayPlacement;
    for (const prop of PET_SHOP_DISPLAY_PROPS) {
      const point = petShopDisplayPoint(prop.position, placement);
      expect(point[0]).toBeCloseTo(prop.position[2] + 3.1);
      expect(point[1]).toBe(prop.position[1]);
      expect(point[2]).toBeCloseTo(room.door.z - prop.position[0]);
    }
    const zs = petShopLayout.windows.map((p) => p.z).sort((a, b) => a - b);
    expect(zs[0]).toBeCloseTo(room.door.z - 2.1);
    expect(zs[1]).toBeCloseTo(room.door.z + 2.1);
    expect((zs[0] + zs[1]) / 2).toBeCloseTo(petShopLayout.entrance.z);
    for (const z of zs) {
      expect(z - 1.14).toBeGreaterThan(room.bounds.minZ);
      expect(z + 1.14).toBeLessThan(room.bounds.maxZ);
    }
    expect(PET_SHOP_WINDOW_LAYOUT.centers).toEqual([-2.1, 2.1]);
    const panes = room.scene.getObjectByName("pet-shop-display-glass") as Mesh;
    expect(panes).toBeInstanceOf(Mesh);
    if (Array.isArray(panes.material)) throw new Error("panes must share one material");
    expect(panes.material.side).toBe(DoubleSide);
    expect(panes.material.transparent).toBe(true);
    expect(panes.material.opacity).toBeGreaterThan(0);
    expect(panes.material.opacity).toBeLessThanOrEqual(0.12);
    expect(panes.material.depthWrite).toBe(false);
    expect(panes.material.forceSinglePass).toBe(true);
    panes.geometry.computeBoundingBox();
    expect(panes.geometry.boundingBox!.min.x).toBeCloseTo(4.605);
    expect(panes.geometry.boundingBox!.max.x).toBeCloseTo(4.605);
  });

  it("leaves a 1.2 metre entrance aisle free of every obstacle", () => {
    const aisle = { minX: 1.8, maxX: room.door.x, minZ: room.door.z - 0.6, maxZ: room.door.z + 0.6 };
    for (const r of petShopLayout.obstacles) {
      expect(r.minX >= aisle.maxX || r.maxX <= aisle.minX || r.minZ >= aisle.maxZ || r.maxZ <= aisle.minZ).toBe(true);
    }
  });

  it("offsets only this room's frame while preserving the shared doorway defaults", () => {
    expect(indoorDoorFrame()).toEqual(INDOOR_DOOR_FRAME);
    const f = indoorDoorFrame(room.door.z - 1.7);
    expect((f.openingBack + f.openingFront) / 2).toBeCloseTo(room.door.z + 0.01);
    expect(f.openingFront - f.openingBack).toBeCloseTo(1.38);
  });

  it("frames both windows and the entrance together in the overview", () => {
    const camera = new PerspectiveCamera(38, 1366 / 768, 0.1, 200);
    camera.position.copy(room.views.overview.pos);
    camera.lookAt(room.views.overview.look);
    camera.updateMatrixWorld(true);
    const zs = petShopLayout.windows.map((p) => p.z);
    for (const z of [room.door.z, ...zs.flatMap((z) => [z - 1.14, z + 1.14])]) {
      for (const y of [0.55, 1.9]) {
        const p = new Vector3(4.6, y, z).project(camera);
        expect(Math.abs(p.x)).toBeLessThan(0.98);
        expect(Math.abs(p.y)).toBeLessThan(0.98);
      }
    }
  });

  it("shows each living drawing beside the panel with no room wall or counter across its sight line", () => {
    room.scene.updateMatrixWorld(true);
    const camera = new PerspectiveCamera(38, 1366 / 768, 0.1, 200);
    for (const id of PET_IDS) {
      const view = room.views[id], plot = petShopLayout.plots[id];
      const height = id === "bird" ? 0.5 : 0.65;
      const centre = new Vector3(plot.inside.x, enclosurePetHeight[id] + height / 2, plot.inside.z);
      camera.position.copy(view.pos);
      camera.lookAt(view.look);
      camera.updateMatrixWorld(true);
      const projected = centre.clone().project(camera);
      const screenX = (projected.x + 1) * 1366 / 2;
      expect(screenX, id).toBeGreaterThan(30);
      expect(screenX, id).toBeLessThan(180);
      // Stop before the enclosure itself: its own front bars are intentional.
      const ray = new Raycaster(view.pos, centre.clone().sub(view.pos).normalize(), 0, view.pos.distanceTo(centre) - 0.9);
      expect(ray.intersectObjects(room.solids, false), id).toHaveLength(0);
    }
  });
});
