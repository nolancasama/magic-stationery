import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESORT_PARTS } from "./api.ts";
import { LIFT_BASE, LIFT_TOP, LIFT_SPEED, LIFT_CHAIR_SPACING, RESORT_FOOTPRINTS, SNOW_FIELD } from "./layout.ts";
import { DISTRICT_PATHS, WinterResort } from "./resort.ts";
import { pathWear } from "../spring/land.ts";
import { sledHillHeight } from "../scenery.ts";

const look = { skin: "#efd2a8", hair: "#483216", hairStyle: "short" as const, shirt: "#af2234", legs: "#234566", shoes: "#333333" };
let resort: WinterResort;

beforeEach(() => {
  vi.stubGlobal("document", { createElement: () => ({
    getContext: () => ({
      fillRect() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}
    })
  }) });
  resort = new WinterResort({ root: new THREE.Group(), groundAt: sledHillHeight });
  resort.setBuilt(RESORT_PARTS);
  resort.setSeason("winter", 1);
});

afterEach(() => {
  resort.dispose();
  vi.unstubAllGlobals();
});

describe("winter resort", () => {
  it("covers the reserved footprints and keeps the building walls clear of paths and the snow field", () => {
    const obstacles = resort.obstacles();
    expect(obstacles).toHaveLength(8);
    for (const [i, { x, z, w, d, heading }] of RESORT_FOOTPRINTS.entries()) {
      const rect = obstacles[i];
      for (const side of [-1, 1]) for (const end of [-1, 1]) {
        const px = x + side * w / 2 * Math.cos(heading) + end * d / 2 * Math.sin(heading);
        const pz = z - side * w / 2 * Math.sin(heading) + end * d / 2 * Math.cos(heading);
        expect(px).toBeGreaterThanOrEqual(rect.minX - 1e-8);
        expect(px).toBeLessThanOrEqual(rect.maxX + 1e-8);
        expect(pz).toBeGreaterThanOrEqual(rect.minZ - 1e-8);
        expect(pz).toBeLessThanOrEqual(rect.maxZ + 1e-8);
      }
      for (const other of [...obstacles.slice(i + 1, 3), SNOW_FIELD]) {
        expect(rect.maxX < other.minX || rect.minX > other.maxX || rect.maxZ < other.minZ || rect.minZ > other.maxZ).toBe(true);
      }
      // The lodge reserve includes the path bend. Check the inset walls themselves.
      const walls = resort.root.getObjectByName(RESORT_PARTS[i])!.children[0];
      const positions = (walls.children[0] as THREE.Mesh).geometry.attributes.position;
      const point = new THREE.Vector3();
      for (let j = 0; j < positions.count; j++) {
        walls.localToWorld(point.fromBufferAttribute(positions, j));
        if (point.y < 2) expect(pathWear(point.x, point.z, DISTRICT_PATHS)).toBe(0);
      }
    }
  });

  it("hides each part at zero and stops the lift and sledders outside winter", () => {
    for (const part of RESORT_PARTS) {
      resort.reveal(part, 0);
      expect(resort.root.getObjectByName(part)!.visible).toBe(false);
      resort.reveal(part, 1);
    }
    resort.setSledders([{ id: "a", look }]);
    resort.setLiftRunning(true);
    expect(resort.state()).toMatchObject({ running: true, sledders: 1 });
    resort.setSeason("spring", 0);
    expect(resort.state()).toMatchObject({ running: false, sledders: 0 });
    expect(resort.state().chairs).toBeGreaterThanOrEqual(6);
  });

  it("keeps evenly spaced chairs on both cables and around the bull wheels", () => {
    const chairs = resort.root.getObjectByName("liftLine")!.children[0].children.find(
      node => node instanceof THREE.InstancedMesh
    ) as THREE.InstancedMesh;
    const base = new THREE.Vector3(LIFT_BASE.x, 3.75, LIFT_BASE.z);
    const slope = new THREE.Vector3(LIFT_TOP.x, LIFT_TOP.y + 3.75, LIFT_TOP.z).sub(base);
    const span = slope.length(), radius = 1.35;
    const length = 2 * (span + Math.PI * radius);
    const spacing = length / chairs.count;
    expect(Math.abs(spacing - LIFT_CHAIR_SPACING)).toBeLessThan(.5);
    const forward = new THREE.Vector3(slope.x, 0, slope.z).normalize();
    const side = new THREE.Vector3(-forward.z, 0, forward.x);
    resort.setLiftRunning(true);
    for (let step = 0; step < 40; step++) {
      resort.update(.25);
      for (let i = 0; i < chairs.count; i++) {
        const matrix = new THREE.Matrix4();
        chairs.getMatrixAt(i, matrix);
        const p = new THREE.Vector3().setFromMatrixPosition(matrix).sub(base);
        const s = ((step + 1) * .25 * LIFT_SPEED + spacing * i) % length;
        const up = s < length / 2;
        const local = s % (length / 2);
        const fraction = Math.min(local / span, 1);
        p.addScaledVector(slope, -(up ? fraction : 1 - fraction));
        expect(p.y).toBeCloseTo(0, 4);
        expect(p.length()).toBeCloseTo(radius, 4);
        const angle = Math.max(0, local - span) / radius;
        expect(p.dot(side)).toBeCloseTo((up ? 1 : -1) * radius * Math.cos(angle), 4);
      }
    }
  });

  it("counts instanced triangles and releases all scene resources", () => {
    resort.setLiftRiders([look, look]);
    resort.setSledders([{ id: "a", look }, { id: "b", look }]);
    let draws = 0, triangles = 0;
    const resources = new Set<THREE.EventDispatcher<{ dispose: object }>>();
    resort.root.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      resources.add(node.geometry);
      resources.add(node.material);
      if (node.material.map) resources.add(node.material.map);
      if (node instanceof THREE.InstancedMesh) resources.add(node);
      if (!node.visible) return;
      draws++;
      triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3 *
        (node instanceof THREE.InstancedMesh ? node.count : 1);
    });
    expect(draws).toBeLessThanOrEqual(40);
    expect(triangles).toBeLessThanOrEqual(60000);
    const released = new Set<unknown>();
    resources.forEach(resource => resource.addEventListener("dispose", () => released.add(resource)));
    resort.dispose();
    expect(released.size).toBe(resources.size);
    expect(resort.root.parent).toBeNull();
  });
});
