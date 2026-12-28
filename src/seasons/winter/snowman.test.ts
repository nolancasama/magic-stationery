import * as THREE from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  SNOWMAN_ARMS, SNOWMAN_EYES, SNOWMAN_HATS, SNOWMAN_MOUTHS, SNOWMAN_NOSES, type SnowmanDesign
} from "./api.ts";
import { SNOW_FIELD, SNOWMAN_SPACING } from "./layout.ts";
import { buildSnowmanModel, disposeSnowmanAssets, SnowmenLayer, snowballRadius, snowmanPlacement } from "./snowman.ts";

const design: SnowmanDesign = {
  v: 1, x: -37, z: -2, heading: 0, balls: [0.7, 0.5],
  eyes: "coal", nose: "carrot", mouth: "smile", hat: "bucket", hatColour: "#c0392b",
  arms: "sticks", scarf: "#2e86c1"
};

afterEach(disposeSnowmanAssets);

describe("snow field", () => {
  it("grows by distance with a smaller cap for each new ball", () => {
    expect(snowballRadius(0)).toBe(0.22);
    expect(snowballRadius(4)).toBeCloseTo(0.42);
    expect(snowballRadius(100)).toBe(0.9);
    expect(snowballRadius(100, 0.4)).toBeCloseTo(0.34);
    expect(snowballRadius(100, 0.22)).toBe(0.22);
  });

  it("clamps the whole base and nudges past existing snowmen", () => {
    const edge = snowmanPlacement({ x: -80, z: 10 }, SNOW_FIELD, [], 0.7)!;
    expect(edge).toEqual({ x: SNOW_FIELD.minX + 0.7, z: SNOW_FIELD.maxZ - 0.7 });
    const next = snowmanPlacement(edge, SNOW_FIELD, [edge], 0.7)!;
    expect(Math.hypot(next.x - edge.x, next.z - edge.z)).toBeGreaterThanOrEqual(SNOWMAN_SPACING);
    expect(next.x).toBeGreaterThanOrEqual(edge.x);
    expect(next.z).toBeLessThanOrEqual(edge.z);
  });
});

describe("snowmen", () => {
  it("shares model assets and frees them when the layer is disposed", () => {
    const root = new THREE.Group();
    const layer = new SnowmenLayer(root);
    layer.sync([design, { ...design, x: -40 }], null);
    const [a, b] = root.children[0].children;
    const releases = a.children.map((child, i) => {
      const mesh = child as THREE.Mesh;
      const other = b.children[i] as THREE.Mesh;
      expect(other.geometry).toBe(mesh.geometry);
      expect(other.material).toBe(mesh.material);
      return vi.spyOn(mesh.geometry, "dispose");
    });
    const material = vi.spyOn(((a.children[0] as THREE.Mesh).material as THREE.Material), "dispose");
    expect(a.position.toArray()).toEqual([design.x, 0, design.z]);
    expect(layer.obstacles()).toHaveLength(2);
    layer.setVisible(false);
    expect(layer.obstacles()).toHaveLength(0);
    layer.dispose();
    expect(root.children).toHaveLength(0);
    for (const release of releases) expect(release).toHaveBeenCalledOnce();
    expect(material).toHaveBeenCalledOnce();
  });

  it("stacks three balls and omits every unselected part", () => {
    const model = buildSnowmanModel({
      ...design, balls: [0.8, 0.6, 0.4], eyes: "none", nose: "none", mouth: "none",
      arms: "none", hat: "none", scarf: "none"
    }, null);
    expect(model.children.map(c => c.name)).toEqual(["ball", "ball", "ball"]);
    const bounds = new THREE.Box3().setFromObject(model);
    expect(bounds.min.y).toBeCloseTo(0);
    expect(bounds.max.y).toBeCloseTo(2 * 1.8 * 0.94);
  });

  it("builds the selected parts for every option", () => {
    const options = {
      eyes: SNOWMAN_EYES, nose: SNOWMAN_NOSES, mouth: SNOWMAN_MOUTHS,
      hat: SNOWMAN_HATS, arms: SNOWMAN_ARMS, scarf: ["none", "autumn", "#c0392b"]
    };
    for (const [row, values] of Object.entries(options)) {
      const counts = new Set<number>();
      for (const value of values) {
        const model = buildSnowmanModel({ ...design, [row]: value }, { colour: "#27ae60", art: null });
        const name = ["eyes", "nose", "mouth"].includes(row) ? "face" : row;
        const parts = model.children.filter(c => c.name === name);
        const present = name === "face" || value !== "none";
        expect(parts).toHaveLength(present ? 1 : 0);
        const mesh = parts[0] as THREE.Mesh | undefined;
        counts.add(mesh?.geometry.getAttribute("position").count ?? 0);
        if (name === "face") expect(mesh?.userData[row]).toBe(value);
      }
      if (row !== "scarf") expect(counts.size).toBe(values.length);
    }
  });
});
