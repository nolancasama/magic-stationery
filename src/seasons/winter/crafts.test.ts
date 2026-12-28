import * as THREE from "three";
import { expect, it, vi } from "vitest";
import { artFromDrawing } from "../../draw/art.ts";
import { sakuraDrawing, snowflakeDrawing } from "../testArt.ts";
import { buildKamakura, buildResidentSculpture, buildSnowSculpture, disposeCrafts, setCraftsEvening, SnowLanterns } from "./crafts.ts";

it("places independent lantern targets on the ground and shares the glow texture", () => {
  const root = new THREE.Group();
  const lamps = new SnowLanterns(root, [{ x: -3, z: 2 }, { x: 5, z: 3 }], (x, z) => x + z);
  const [a, b] = lamps.targets() as THREE.Mesh[];
  expect(a.position.toArray()).toEqual([-3, -1, 2]);
  expect(b.position.toArray()).toEqual([5, 8, 3]);
  expect(lamps.targets().map(target => target.userData.lantern)).toEqual([0, 1]);
  expect(a.geometry).toBe(b.geometry);
  const niche = a.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  const halo = a.children[1] as THREE.Sprite;
  expect(halo.material.map).toBe((b.children[1] as THREE.Sprite).material.map);
  expect(halo.visible).toBe(false);
  expect(niche.material.emissive.getHex()).toBe(0);
  lamps.setLit(0, true);
  expect(halo.visible).toBe(true);
  expect(niche.material.emissive.r).toBeGreaterThan(0);
  expect(b.children[1].visible).toBe(false);
  const day = halo.material.opacity;
  lamps.setEvening(1);
  expect(halo.material.opacity).toBeGreaterThan(day);
  const evening = halo.material.opacity;
  lamps.update(0.1);
  expect(halo.material.opacity).not.toBe(evening);
  lamps.setLit(0, false, true);
  lamps.update(0.25);
  expect(halo.visible).toBe(false);
  expect(niche.material.emissive.getHex()).toBe(0);

  const disposals = [a.geometry, niche.geometry, niche.material, halo.material, halo.material.map!]
    .map(asset => vi.spyOn(asset, "dispose"));
  lamps.dispose();
  for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1);
  expect(root.children).toHaveLength(0);
  expect(lamps.targets()).toHaveLength(0);
});

it.each([sakuraDrawing(), snowflakeDrawing()])("fits a drawing on a 2.4 m snow plinth without a canvas", drawing => {
  const sculpture = buildSnowSculpture(artFromDrawing(drawing));
  const bounds = new THREE.Box3().setFromObject(sculpture);
  expect([...bounds.min.toArray(), ...bounds.max.toArray()].every(Number.isFinite)).toBe(true);
  expect(bounds.min.y).toBeCloseTo(0);
  expect(bounds.max.y).toBeCloseTo(2.4);
  const carving = sculpture.children[1] as THREE.Mesh;
  expect(carving.geometry.getAttribute("position").count).toBeGreaterThan(100);
  const disposeGeometry = vi.spyOn(carving.geometry, "dispose");
  const disposeMaterial = vi.spyOn(carving.material as THREE.Material, "dispose");
  disposeCrafts(sculpture);
  expect(disposeGeometry).toHaveBeenCalledTimes(1);
  expect(disposeMaterial).toHaveBeenCalledTimes(1);
});

it("warms the hut and resident figures at the festival and restores daylight", () => {
  const hut = buildKamakura();
  expect(new THREE.Box3().setFromObject(hut).max.y).toBeCloseTo(2.2);
  for (const group of [hut, buildResidentSculpture("rabbit"), buildResidentSculpture("bear"), buildResidentSculpture("daruma")]) {
    const body = group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
    setCraftsEvening(group, 1);
    expect(body.material.emissive.r).toBeGreaterThan(0);
    setCraftsEvening(group, 0);
    expect(body.material.emissive.getHex()).toBe(0);
    disposeCrafts(group);
  }
});
