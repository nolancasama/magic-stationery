import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { houseExamples } from "./fixtures.ts";
import { buildHouse, checkHouse, type HouseParts } from "./house.ts";
import { bounds, houseProfile, strictlyInside } from "./houseFit.ts";
import { shapeStrokes, type ShapeKind } from "../../draw/shapes.ts";
import { artToDrawing } from "../../draw/art.ts";

const examples = houseExamples();

function art(...paths: number[][]): Art {
  return { w: 240, h: 200, lw: 4, strokes: paths.map((p) => ({ c: "#69473e", p })) };
}

function expectBuild(parts: HouseParts) {
  expect(checkHouse(parts).problems).toEqual([]);
  const house = buildHouse(parts);
  expect(house.doorClearance!.right - house.doorClearance!.left).toBeCloseTo(0.8, 7);
  expect(house.doorClearance!.top - house.doorClearance!.bottom).toBeGreaterThanOrEqual(1.5);
  expect(house.group.getObjectByName("house-roof-front")).toBeDefined();
  house.dispose();
}

describe("checkHouse", () => {
  it("builds and preserves shape-drawn house parts", () => {
    const make = (kind: ShapeKind, a: [number, number], b: [number, number], filled = false) =>
      shapeStrokes(kind, a, b, { filled, width: 4, color: "#69473e" });
    const asArt = (strokes: ReturnType<typeof make>): Art => ({ w: 240, h: 200, lw: 4,
      strokes: strokes.map(s => ({ c: s.color, p: s.points.flat(), w: s.width })) });
    const parts: HouseParts = { walls: asArt(make("rectangle", [30, 75], [210, 180], true)),
      roof: asArt(make("triangle", [25, 15], [215, 75])), door: asArt(make("rectangle", [95, 110], [145, 180])),
      windows: asArt([...make("square", [45, 90], [75, 120]), ...make("circle", [165, 90], [195, 120])]) };
    expect(artToDrawing(parts.windows!).strokes.map(s => s.points)).toEqual([
      ...make("square", [45, 90], [75, 120]), ...make("circle", [165, 90], [195, 120])].map(s => s.points));
    expectBuild(parts);
  });
  it.each(["rectangular", "arched", "round"])("accepts a %s door with usable clearance", (kind) => {
    const result = checkHouse(examples[["rectangular", "arched", "round"].indexOf(kind)]);
    expect(result.problems).toEqual([]);
    expect(result.ok).toBe(true);
    const { left, right, bottom, top } = result.door!.clearance;
    expect(right - left).toBeCloseTo(0.8, 7);
    expect(top - bottom).toBeGreaterThanOrEqual(1.5);
  });

  it.each([
    ["open inverted V", [26, 70, 120, 13, 216, 70]],
    ["floating", [24, 47, 108, 10, 212, 47, 24, 47]],
    ["offset", [108, 69, 175, 21, 236, 69, 108, 69]],
    ["narrow", [92, 68, 110, 29, 128, 68, 92, 68]],
    ["flat", [26, 55, 210, 55]],
    ["curved", [26, 75, 40, 56, 56, 45, 78, 33, 104, 28, 134, 30, 163, 36, 192, 53, 214, 76, 26, 75]],
    ["irregular", [26, 73, 73, 20, 118, 31, 142, 17, 207, 72, 116, 68, 26, 73]]
  ] as const)("seats and centres a %s roof with a small overhang", (_, path) => {
    const parts = { ...examples[0], roof: art([...path]) };
    const profile = houseProfile(parts)!;
    const wall = bounds(profile.walls);
    expect(bounds([profile.roof!.outline])).toMatchObject({
      left: expect.closeTo(wall.left - 0.18),
      right: expect.closeTo(wall.right + 0.18),
      bottom: expect.closeTo(wall.top, 7)
    });
    const eaves = profile.roof!.outline.filter(([, y]) => y === wall.top).map(([x]) => x);
    expect(Math.min(...eaves)).toBeCloseTo(wall.left - 0.18);
    expect(Math.max(...eaves)).toBeCloseTo(wall.right + 0.18);
    expectBuild(parts);
  });

  it.each([
    ["mid-wall", [53, 163, 53, 92, 94, 92, 94, 163, 53, 163]],
    ["tiny", [60, 179, 61, 165, 70, 165, 70, 179, 60, 179]],
    ["narrow triangle", [66, 112, 86, 177, 49, 177, 66, 112]],
    ["outside", [21, 178, 21, 109, 63, 109, 63, 178, 21, 178]]
  ] as const)("fits a %s door to the ground and leaves character clearance", (_, path) => {
    const parts = { ...examples[0], door: art([...path]) };
    const profile = houseProfile(parts)!;
    expect(profile.check.door?.bottom).toBeCloseTo(0.045);
    expect(strictlyInside(profile.check.door!.outline, profile.walls[0])).toBe(true);
    expectBuild(parts);
  });

  it("pulls overlapping windows apart and makes room around the door", () => {
    const parts = { ...examples[1], windows: art(
      [97, 105, 137, 105, 142, 145, 98, 145, 97, 105],
      [119, 115, 130, 107, 144, 112, 151, 128, 145, 145, 131, 150, 119, 137, 119, 115]
    ) };
    const original = structuredClone(parts);
    const profile = houseProfile(parts)!;
    const { door, windows } = profile.check;
    expect(windows).toHaveLength(2);
    for (const window of windows) expect(strictlyInside(window.outline, profile.walls[0])).toBe(true);
    const [one, two] = windows;
    for (const [a, b] of [[one, two], [one, door!], [two, door!]]) {
      expect(a.right < b.left || a.left > b.right || a.top < b.bottom || a.bottom > b.top).toBe(true);
    }
    expectBuild(parts);
    expect(parts).toEqual(original);
    expect(houseProfile(parts)?.check.windows.map(({ outline }) => outline)).toEqual(windows.map(({ outline }) => outline));
  });

  it.each([
    ["a small gap", art([39, 75, 201, 75, 202, 180, 37, 181, 38, 82])],
    ["an irregular outline", art([30, 81, 67, 73, 102, 87, 144, 72, 181, 78, 209, 75, 198, 115, 213, 154, 202, 182, 28, 182, 41, 145, 27, 105, 30, 81])],
    ["a very wide outline", art([15, 82, 226, 82, 227, 105, 15, 104, 15, 82])],
    ["a narrow base", art([42, 71, 198, 71, 124, 181, 116, 181, 42, 71])]
  ] as const)("builds walls with %s", (kind, walls) => {
    const parts = { ...examples[0], walls };
    const profile = houseProfile(parts)!;
    expect(profile.walls[0].length).toBeGreaterThan(kind === "an irregular outline" ? 4 : 3);
    expect(bounds(profile.walls).right - bounds(profile.walls).left).toBeLessThanOrEqual(4.25 + 1e-7);
    expectBuild(parts);
  });

  it.each([
    ["walls", "noWalls", "walls"],
    ["roof", "roofTooSmall", "roof"],
    ["door", "doorTooSmall", "door"],
    ["windows", "windowsTooSmall", "windows"]
  ] as const)("gives specific bilingual feedback for empty or tiny %s art", (part, code, label) => {
    for (const drawing of [art(), art([60, 60], [120, 120]), art([60, 60, 62, 60, 62, 62, 60, 60])]) {
      expect(checkHouse({ ...examples[0], [part]: drawing }).problems).toMatchObject([
        { code, en: expect.stringContaining(label), ja: expect.stringMatching(/[ぁ-んァ-ン]/) }
      ]);
    }
  });
});

describe("buildHouse", () => {
  it("keeps the footprint while scaling wall height and fitting openings across floors", () => {
    const models = ([1, 2, 3] as const).map((floors) => buildHouse({ ...examples[0], floors }));
    for (const [index, model] of models.entries()) {
      const wall = model.group.getObjectByName("house-wall-front") as THREE.Mesh<THREE.ShapeGeometry>;
      wall.geometry.computeBoundingBox();
      expect(wall.geometry.boundingBox!.max.y).toBeCloseTo(3 * [1, 1.7, 2.3][index], 4);
      expect(model.size.w).toBeCloseTo(models[0].size.w);
      expect(model.size.d).toBeCloseTo(models[0].size.d);
      model.dispose();
    }
    const parts = { ...examples[0], floors: 3 as const, windows: art(
      [48, 85, 65, 85, 65, 100, 48, 100, 48, 85],
      [80, 85, 96, 85, 96, 100, 80, 100, 80, 85],
      [140, 85, 156, 85, 156, 100, 140, 100, 140, 85]
    ) };
    const profile = houseProfile(parts)!;
    expect(profile.check.ok).toBe(true);
    expect(profile.check.door!.bottom).toBeCloseTo(0.045);
    expect(profile.check.door!.top).toBeLessThanOrEqual(6.9 / 3);
    expect(profile.check.windows).toHaveLength(3);
    expect(profile.check.windows.every((window) => window.bottom > 6.9 / 3)).toBe(true);
    expect(checkHouse({ ...parts, roof: art() }).problems[0].code).toBe("roofTooSmall");
  });
  it.each(examples.map((_, i) => i))("builds legacy fixture %i", (index) => expectBuild(examples[index]));

  it("keeps the wall's projected proportions and cuts a real hole into the front", () => {
    const parts = examples[0];
    const points = silhouette(parts.walls)!.outlines.flat();
    const x = points.map((p) => p[0]), y = points.map((p) => p[1]);
    const width = Math.max(...x) - Math.min(...x), height = Math.max(...y) - Math.min(...y);
    const house = buildHouse(parts);
    const facade = house.group.getObjectByName("house-wall-front") as THREE.Mesh<THREE.ShapeGeometry>;
    facade.geometry.computeBoundingBox();
    const box = facade.geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-Math.min(width * 1.5 / height, 2.125), 5);
    expect(box.max.x).toBeCloseTo(Math.min(width * 1.5 / height, 2.125), 5);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.max.y).toBeCloseTo(3, 5);
    expect(house.size.d).toBeGreaterThan(0);
    const shapes = facade.geometry.parameters.shapes as THREE.Shape[];
    expect(shapes[0].holes).toHaveLength(2);
    house.group.updateMatrixWorld(true);
    const ray = new THREE.Raycaster(new THREE.Vector3(house.navFront.x, 0.9, house.navFront.z), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(facade)).toHaveLength(0);
    // Solid wall beside the doorway (the fitted door may be wide enough to cover the centre line).
    const door = house.doorClearance!;
    ray.ray.origin.x = door.left - box.min.x > box.max.x - door.right ? (box.min.x + door.left) / 2 : (door.right + box.max.x) / 2;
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
    // 2026-12-15 §5: hinged at the top; the bottom swings out (+z) and up, the top edge stays put.
    const bounds = () => { house.group.updateMatrixWorld(true); return new THREE.Box3().setFromObject(window.glass); };
    window.setOpen(0);
    const closed = bounds();
    window.setOpen(0.68);
    const open = bounds();
    expect(window.glass.rotation.y).toBe(0);
    expect(open.max.z).toBeGreaterThan(closed.max.z + 0.05);
    expect(open.min.y).toBeGreaterThan(closed.min.y + 0.03);
    expect(Math.abs(open.max.y - closed.max.y)).toBeLessThan(0.03);
    house.dispose();
  });
});
