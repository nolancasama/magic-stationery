import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { houseExamples } from "./fixtures.ts";
import { buildHouse, checkHouse } from "./house.ts";

const examples = houseExamples();

function doorArt(points: number[]): Art {
  return { w: 240, h: 200, lw: 4, strokes: [{ c: "#69473e", p: points }] };
}

describe("checkHouse", () => {
  it.each(["rectangular", "arched", "round"])("accepts a %s door with usable clearance", (kind) => {
    const result = checkHouse(examples[["rectangular", "arched", "round"].indexOf(kind)]);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    const { left, right, bottom, top } = result.door!.clearance;
    expect(right - left).toBeCloseTo(0.8, 7);
    expect(top - bottom).toBeGreaterThanOrEqual(1.5);
  });

  it("rejects a tiny door and a door that narrows too much for its bounding box", () => {
    const tiny = doorArt([60, 179, 61, 165, 70, 165, 70, 179, 60, 179]);
    const narrow = doorArt([66, 112, 86, 177, 49, 177, 66, 112]);
    for (const door of [tiny, narrow]) {
      expect(checkHouse({ ...examples[0], door }).problems).toMatchObject([{ code: "doorTooSmall", en: "It's too small!" }]);
    }
  });

  it("rejects a floating door and one extending beyond the wall", () => {
    const floating = doorArt([53, 163, 53, 92, 94, 92, 94, 163, 53, 163]);
    const outside = doorArt([21, 178, 21, 109, 63, 109, 63, 178, 21, 178]);
    expect(checkHouse({ ...examples[0], door: floating }).problems).toMatchObject([{ code: "doorNotReachable", en: "I can't reach the door!" }]);
    expect(checkHouse({ ...examples[0], door: outside }).problems).toMatchObject([{ code: "doorOutsideWall", en: "I can't go inside!" }]);
  });
});

describe("buildHouse", () => {
  it("keeps the wall's projected proportions and cuts a real hole into the front", () => {
    const parts = examples[0];
    const points = silhouette(parts.walls)!.outlines.flat();
    const x = points.map((p) => p[0]), y = points.map((p) => p[1]);
    const width = Math.max(...x) - Math.min(...x), height = Math.max(...y) - Math.min(...y);
    const house = buildHouse(parts);
    const facade = house.group.getObjectByName("house-wall-front") as THREE.Mesh<THREE.ShapeGeometry>;
    facade.geometry.computeBoundingBox();
    const box = facade.geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-width * 1.5 / height, 5);
    expect(box.max.x).toBeCloseTo(width * 1.5 / height, 5);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(3, 5);
    expect(house.size.d).toBeGreaterThan(0);
    const shapes = facade.geometry.parameters.shapes as THREE.Shape[];
    expect(shapes[0].holes).toHaveLength(2);
    house.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(house.navFront.x, 0.9, house.navFront.z), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(facade)).toHaveLength(0);
    ray.ray.origin.x = 0;
    expect(ray.intersectObject(facade).length).toBeGreaterThan(0);
    expect(house.navFront.z).toBeGreaterThan(box.max.z);
    expect(house.navInside.z).toBeLessThan(box.max.z);
    house.dispose();
  });

  it("hinges the tall door and slides the round door", () => {
    const straight = buildHouse(examples[0]);
    const round = buildHouse(examples[2]);
    expect(straight.door?.mechanism).toBe("hinge");
    expect(round.door?.mechanism).toBe("slide");
    const before = round.door!.mesh.position.x;
    straight.door!.open(1);
    round.door!.open(1);
    expect(straight.door!.mesh.rotation.y).toBeLessThan(-Math.PI / 2);
    expect(round.door!.mesh.position.x).not.toBeCloseTo(before);
    round.door!.open(0);
    expect(round.door!.mesh.position.x).toBeCloseTo(before);
    straight.dispose();
    round.dispose();
  });

  it("animates the glass and varies its colour and the roof snow independently", () => {
    const house = buildHouse(examples[2]);
    expect(house.windows).toHaveLength(2);
    const window = house.windows[0];
    const snow = house.group.getObjectByName("house-roof-snow")!;
    const day = window.glass.material.color.clone();
    house.setNight(true);
    const night = window.glass.material.color.clone();
    expect(night.equals(day)).toBe(false);
    house.setSeason("winter", 0.6);
    expect(window.glass.material.color.equals(night)).toBe(false);
    expect(snow.visible).toBe(true);
    expect(snow.scale.z).toBeCloseTo(0.6);
    house.setSeason("spring", 0);
    expect(snow.visible).toBe(false);
    expect(window.glass.material.color.equals(night)).toBe(true);
    window.setOpen(0.5);
    expect(window.glass.rotation.y).toBeLessThan(0);
    house.dispose();
  });
});
