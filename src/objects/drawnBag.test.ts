import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { Art } from "../draw/art.ts";
import { CAST, syncTaroBag, TARO_BAG } from "../game/cast.ts";
import { sanitize } from "../game/save.ts";
import { Character } from "../world/characters.ts";
import { BAG_HEIGHT, BAG_OPEN_ANGLE, buildDrawnSchoolbag, buildSchoolbag } from "./drawnBag.ts";
import { textureOf } from "./living.ts";

vi.mock("../world/materials.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../world/materials.ts")>(),
  blobShadow: () => new THREE.Mesh()
}));

vi.mock("./living.ts", () => {
  const texture = new THREE.Texture();
  return { textureOf: () => texture };
});

const art: Art = {
  w: 90, h: 100, lw: 5,
  strokes: [
    { c: "#ffffff", p: [1, 1, 1, 90] },
    { c: "#347657", p: [10, 20, 80, 20, 80, 90, 10, 90, 10, 20] }
  ]
};

describe("schoolbag shell", () => {
  it.each(["drawing", "models"] as const)("opens around the fixed rear hinge in %s mode", (mode) => {
    const bag = mode === "drawing" ? buildDrawnSchoolbag(art, null) : buildSchoolbag(null);
    const flap = bag.parts.flap;
    const edge = new THREE.Vector3(bag.width / 3, 0, 0);
    const closedEdge = flap.localToWorld(edge.clone());
    const lidFront = new THREE.Vector3(0, 0, bag.depth);
    const closedFront = flap.localToWorld(lidFront.clone());
    expect(closedEdge.toArray()).toEqual([edge.x, BAG_HEIGHT, -bag.depth / 2]);
    expect(new THREE.Box3().setFromObject(bag.root).getSize(new THREE.Vector3()).z).toBeGreaterThan(bag.depth);

    const ray = new THREE.Raycaster(new THREE.Vector3(0, BAG_HEIGHT + 0.06, 0), new THREE.Vector3(0, -1, 0));
    expect(ray.intersectObject(flap, true).length).toBeGreaterThan(0);
    flap.rotation.x = BAG_OPEN_ANGLE;
    bag.root.updateMatrixWorld(true);
    expect(flap.localToWorld(edge.clone()).distanceTo(closedEdge)).toBeCloseTo(0);
    const openFront = flap.localToWorld(lidFront.clone());
    expect(openFront.y).toBeGreaterThan(closedFront.y + 0.1);
    expect(openFront.distanceTo(flap.position)).toBeCloseTo(bag.depth);
    expect(ray.intersectObject(flap, true)).toHaveLength(0);
    expect(ray.intersectObject(bag.parts.body, true)[0].point.y).toBeLessThan(0.05);
  });

  it("shares the drawing texture and aligns the artwork across the closed seam", () => {
    const bag = buildDrawnSchoolbag(art, null);
    const copy = buildDrawnSchoolbag(art, new THREE.Color("#ff8888"), 1);
    expect(bag.width / BAG_HEIGHT).toBeCloseTo(art.w / art.h);
    expect(bag.depth / bag.width).toBeCloseTo(0.4);
    expect(buildDrawnSchoolbag({ ...art, w: 5 }, null).width / BAG_HEIGHT).toBeCloseTo(0.62);
    expect(buildDrawnSchoolbag({ ...art, w: 500 }, null).width / BAG_HEIGHT).toBeCloseTo(1.23);
    const green = new THREE.Color("#347657");
    const colors = (bag.parts.body as THREE.Mesh).geometry.getAttribute("color");
    const sample = new THREE.Vector3();
    expect(Array.from({ length: colors.count }, (_, i) => sample.fromBufferAttribute(colors, i).distanceTo(new THREE.Vector3(green.r, green.g, green.b)))
      .some((distance) => distance < 0.000001)).toBe(true);
    for (const name of ["schoolbag-front-art", "schoolbag-flap-art"]) {
      const mesh = bag.root.getObjectByName(name) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
      const twin = copy.root.getObjectByName(name) as typeof mesh;
      expect(mesh.geometry).toBe(twin.geometry);
      expect(mesh.material).toBe(twin.material);
      expect(mesh.material.map).toBe(textureOf(art));
      const position = mesh.geometry.getAttribute("position");
      const uv = mesh.geometry.getAttribute("uv");
      for (let i = 0; i < position.count; i++) {
        const point = mesh.localToWorld(new THREE.Vector3().fromBufferAttribute(position, i));
        expect(point.x).toBeCloseTo((uv.getX(i) - 0.5) * bag.width);
        expect(point.y).toBeCloseTo(uv.getY(i) * BAG_HEIGHT);
        expect(point.z).toBeCloseTo(bag.depth / 2 + 0.001);
      }
    }
  });
});

describe("Taro's schoolbag", () => {
  it("uses completed v1 store progress, updates changed art, and recognizes the classroom's old copy", () => {
    const saved = sanitize({ v: 1, store: { steps: [], slots: { schoolbags: { tints: [null], arts: [art] } } } });
    const back = new THREE.Group();
    const old = new THREE.Group();
    old.name = "schoolbag";
    const accessory = new THREE.Group();
    back.add(old, accessory);
    expect(syncTaroBag(back, saved.store, true)).toBeUndefined();
    expect(back.children).toEqual([accessory]);

    saved.store.steps.push("taro");
    back.add(old);
    const first = syncTaroBag(back, saved.store, true);
    expect(first?.name).toBe(TARO_BAG);
    expect(first?.getObjectByName("schoolbag-front-art")).toBeTruthy();
    expect(syncTaroBag(back, saved.store, true)).toBe(first);
    expect(back.children).toEqual([accessory, first]);

    const slot = saved.store.slots.schoolbags!;
    slot.arts!.push({ ...art, w: 114 });
    slot.src = [1];
    const second = syncTaroBag(back, saved.store, true);
    expect(second).not.toBe(first);
    expect(back.children).toEqual([accessory, second]);
    expect(first?.parent).toBeNull();
  });

  it("restores a legacy drawing and follows Taro's back through walking, turning, jumping and idle", async () => {
    const old = sanitize({ v: 1, store: { steps: ["taro"], slots: { schoolbags: { tints: ["#a57743"], drawing: [[[10, 10], [40, 40]]] } } } });
    const taro = new Character(CAST.taro.look);
    const bag = syncTaroBag(taro.back, old.store, true)!;
    expect(bag.getObjectByName("schoolbag-front-art")).toBeTruthy();
    const offset = bag.position.clone();
    const mounted = () => {
      expect(bag.parent).toBe(taro.back);
      expect(bag.getWorldPosition(new THREE.Vector3()).distanceTo(taro.back.localToWorld(offset.clone()))).toBeCloseTo(0);
    };
    const initial = bag.getWorldPosition(new THREE.Vector3());
    taro.place(1, 2);
    const walking = taro.go(2, 2);
    taro.update(0.04);
    expect(taro.moving).toBe(true);
    expect(bag.getWorldPosition(new THREE.Vector3()).distanceTo(initial)).toBeGreaterThan(1);
    mounted();
    taro.stop();
    await walking;
    taro.faceHeading(Math.PI);
    taro.update(0.1);
    mounted();
    const grounded = bag.getWorldPosition(new THREE.Vector3()).y;
    taro.emote("jump", 1);
    for (let i = 0; i < 4; i++) taro.update(0.04);
    expect(bag.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(grounded + 0.02);
    mounted();
    for (let i = 0; i < 25; i++) taro.update(0.05);
    mounted();

    const model = syncTaroBag(taro.back, old.store, false);
    expect(model?.getObjectByName("schoolbag-front-art")).toBeUndefined();
    expect(taro.back.children).toEqual([model]);
  });
});
