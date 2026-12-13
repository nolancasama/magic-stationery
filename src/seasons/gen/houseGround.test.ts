import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { buildHouse } from "./house.ts";
import { houseExamples } from "./fixtures.ts";

describe("house ground contact", () => {
  it.each([1, 2, 3] as const)("separates the %i-floor house base from terrain without lifting the walls", (floors) => {
    const parts = houseExamples()[0];
    const house = buildHouse({ ...parts, floors, walls: { ...parts.walls,
      strokes: [{ c: "#985a46", p: [30, 70, 210, 70, 210, 180, 30, 180, 30, 70] }] } });
    const shell = house.group.getObjectByName("house-shell") as THREE.Mesh;
    const positions = shell.geometry.getAttribute("position");
    let floorTriangles = 0;
    let lowestFloor = Infinity;
    for (let i = 0; i < positions.count; i += 3) {
      const ys = [0, 1, 2].map((j) => positions.getY(i + j));
      const a = new THREE.Vector3().fromBufferAttribute(positions, i);
      const b = new THREE.Vector3().fromBufferAttribute(positions, i + 1).sub(a);
      const c = new THREE.Vector3().fromBufferAttribute(positions, i + 2).sub(a);
      // A traced base may slope slightly. Ignore upright wall/reveal triangles.
      if (Math.max(...ys) > 0.06 || Math.abs(b.cross(c).y) < 1e-7) continue;
      expect(Math.min(...ys)).toBeGreaterThanOrEqual(0.012 - 1e-7);
      lowestFloor = Math.min(lowestFloor, ...ys);
      floorTriangles++;
    }
    expect(floorTriangles).toBeGreaterThan(0);
    expect(lowestFloor).toBeCloseTo(0.012, 6);
    const facade = house.group.getObjectByName("house-wall-front") as THREE.Mesh;
    facade.geometry.computeBoundingBox();
    expect(facade.geometry.boundingBox!.min.y).toBeCloseTo(0);
    house.dispose();
  });

  it("describes the actual hinged leaf's endpoints before and after opening", () => {
    const house = buildHouse(houseExamples()[0]);
    const door = house.door!;
    const fit = door.clearanceGeometry;
    for (const [amount, angle] of [[0, fit.closedAngle], [1, fit.openAngle]]) {
      door.open(amount);
      const tip = new THREE.Vector3(Math.cos(fit.closedAngle) * fit.width, 0, 0)
        .applyEuler(door.mesh.rotation).add(door.mesh.position);
      expect(tip.x).toBeCloseTo(fit.hingeX + Math.cos(angle) * fit.width);
      expect(tip.z).toBeCloseTo(fit.hingeZ + Math.sin(angle) * fit.width);
    }
    house.dispose();
  });
});
