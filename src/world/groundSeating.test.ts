import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { Character } from "./characters.ts";

vi.mock("./materials.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("./materials.ts")>(),
  blobShadow: () => new THREE.Mesh()
}));

it.each([0.7, 0.8, 0.9, 1, 1.1, 1.2])("ground sitting keeps legs and pelvis above the blanket at scale %s", (scale) => {
  for (const clothing of [{}, { skirt: true }, { shorts: true }]) {
    const person = new Character({ skin: "#eab992", hair: "#49382d", hairStyle: "short",
      shirt: "#79afcf", legs: "#3b4868", shoes: "#58463c", scale, ...clothing });
    person.sitAt(2, 3, 2, 4, 0.026, "ground");
    for (let frame = 0; frame < 90; frame++) {
      person.update(1 / 60);
      person.root.updateMatrixWorld(true);
      const bottom = Math.min(...[person.body, person.legL, person.legR]
        .map((part) => new THREE.Box3().setFromObject(part, true).min.y));
      expect(bottom).toBeGreaterThanOrEqual(0.026 - 0.00001);
      // Curved low-poly shoes/calf surfaces can sit a fraction above their
      // analytic support sphere, but never visibly float.
      expect(bottom).toBeLessThan(0.026 + 0.004 * scale);
    }
    person.standUp();
    person.update(1 / 60);
    expect(person.seatContactY).toBeGreaterThanOrEqual(0);
  }
});
