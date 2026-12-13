import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Parts } from "../../world/parts.ts";
import { STRAWBERRY_BASKET, wickerBasket, type WickerBasketShape } from "./basket.ts";
import { FARM_BASKET } from "./farm.ts";

function shell(shape: WickerBasketShape) {
  const parts = new Parts();
  wickerBasket(parts, shape, "#b88c55", "#9c7444", [0, 0, 0], false);
  const geometry = parts.mesh(new THREE.MeshBasicMaterial()).geometry;
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const index = geometry.getIndex();
  return { position, normal, index, count: index ? index.count : position.count };
}

describe("wicker basket shell (2026-12-13 fs8)", () => {
  for (const [name, shape] of [["farm", FARM_BASKET], ["strawberry", STRAWBERRY_BASKET]] as const) {
    it(`${name}: closed underside and inside floor, every face wound the way its normal points`, () => {
      const { position, normal, index, count } = shell(shape);
      const v = (i: number) => new THREE.Vector3().fromBufferAttribute(position, i);
      const n = (i: number) => new THREE.Vector3().fromBufferAttribute(normal, i);
      let underside = 0, floor = 0, outer = 0, inner = 0;
      for (let t = 0; t < count; t += 3) {
        const ids = [0, 1, 2].map((k) => index ? index.getX(t + k) : t + k);
        const [a, b, c] = ids.map(v);
        const face = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
        if (face.lengthSq() < 1e-14) continue; // degenerate triangles at the axis
        face.normalize();
        const mean = ids.map(n).reduce((sum, x) => sum.add(x), new THREE.Vector3()).normalize();
        // Front faces (counter-clockwise) must face where the shading normal points, or they are culled.
        expect(face.dot(mean)).toBeGreaterThan(0.2);
        const centre = new THREE.Vector3().add(a).add(b).add(c).divideScalar(3);
        const radius = Math.hypot(centre.x, centre.z);
        if (centre.y < 1e-4 && face.y < -0.95) underside++;
        if (Math.abs(centre.y - shape.floor) < 1e-4 && face.y > 0.95 && radius < shape.rBottom - shape.wall) floor++;
        const radial = new THREE.Vector3(centre.x, 0, centre.z).normalize();
        if (centre.y > shape.height * 0.3 && centre.y < shape.height * 0.7) {
          if (face.dot(radial) > 0.5) outer++;
          if (face.dot(radial) < -0.5) inner++;
        }
      }
      const seg = shape.seg ?? 12;
      expect(underside).toBeGreaterThanOrEqual(seg);
      expect(floor).toBeGreaterThanOrEqual(seg);
      expect(outer).toBeGreaterThanOrEqual(seg);
      expect(inner).toBeGreaterThanOrEqual(seg);
    });
  }
});
