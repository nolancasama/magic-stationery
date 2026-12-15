import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { SceneAssets } from "../scenery.ts";
import { addGroundDecor } from "./decor.ts";
import { puddleSites } from "./puddles.ts";

describe("decor and puddles follow the existing path network", () => {
  it("hides decor beneath a new path and restores its original transform when removed", () => {
    const root = new THREE.Group(), assets = new SceneAssets();
    const decor = addGroundDecor(root, assets);
    const mesh = root.children.find((child) => child.name === "seasons-short-grass-and-clover") as THREE.InstancedMesh;
    expect(mesh.count).toBeGreaterThan(0);
    const original = new THREE.Matrix4();
    mesh.getMatrixAt(0, original);
    const base = new THREE.Vector3().setFromMatrixPosition(original);
    decor.setPaths([{ points: [[base.x - 1, base.z], [base.x + 1, base.z]], width: 1 }]);
    const hidden = new THREE.Matrix4();
    mesh.getMatrixAt(0, hidden);
    expect(hidden.determinant()).toBe(0);
    decor.setPaths([]);
    mesh.getMatrixAt(0, hidden);
    expect(hidden.elements).toEqual(original.elements);
    assets.dispose();
  });

  it("adds earth puddles only for supplied paths and removes obsolete sites", () => {
    const fresh = puddleSites([]);
    const withPath = puddleSites([{ points: [[-8, -3], [-4, -3]], width: 0.8 }]);
    expect(withPath).toHaveLength(fresh.length + 1);
    expect(withPath.at(-1)).toMatchObject({ x: -6, z: -3, y: 0.018 });
    expect(puddleSites([])).toEqual(fresh);
  });
});
