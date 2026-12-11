import { InstancedMesh, Matrix4, Mesh, Scene } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Art } from "../../../draw/art.ts";
import { HanamiScenery } from "./scenery.ts";

vi.mock("../../../draw/art.ts", () => ({ renderArt: () => ({ canvas: { width: 64, height: 96 }, aspect: 2 / 3 }) }));

afterEach(() => vi.unstubAllGlobals());

function fixture() {
  vi.stubGlobal("document", { createElement: () => ({ width: 64, height: 64,
    getContext: () => ({ fillStyle: "", fillRect() {} }) }) });
  const scene = new Scene();
  const scenery = new HanamiScenery(scene);
  const art: Art = { w: 64, h: 96, lw: 3, strokes: [{ c: "#ffaaaa", p: [10, 10, 20, 90] }] };
  const creations = Object.fromEntries(["sakura", "sandwich", "strawberry", "juice", "rice-ball"].map((key) => [`hanami-${key}`, art]));
  return { scenery, scene, creations };
}

describe("hanami scenery ownership and instancing", () => {
  it("shares the avenue and food geometry, caches art, and hides picnic outside dry spring", () => {
    const { scenery, scene, creations } = fixture();
    scenery.sync(creations, "spring", true);
    const avenue = scene.getObjectByName("seasons-hanami-avenue") as InstancedMesh;
    expect(avenue).toBeInstanceOf(InstancedMesh);
    expect(avenue.count).toBe(16);
    const foods: Mesh[] = [];
    scene.getObjectByName("hanami-picnic")!.traverse((object) => { if (object instanceof Mesh) foods.push(object); });
    expect(new Set(foods.map((mesh) => mesh.geometry)).size).toBe(1);
    expect(scene.getObjectByName("hanami-food-strawberry")!.children).toHaveLength(4);
    scenery.sync(creations, "spring", true);
    expect(scene.getObjectByName("seasons-hanami-avenue")).toBe(avenue);
    expect(scene.getObjectByName("hanami-picnic")!.visible).toBe(true);
    // A new season redraws the child's tree (canopy recoloured or bare), once: one avenue, still instanced.
    scenery.sync(creations, "winter", false);
    const winter = scene.getObjectByName("seasons-hanami-avenue") as InstancedMesh;
    expect(winter).toBeInstanceOf(InstancedMesh);
    expect(winter.count).toBe(16);
    let avenues = 0;
    scene.traverse((object) => { if (object.name === "seasons-hanami-avenue") avenues++; });
    expect(avenues).toBe(1);
    scenery.sync(creations, "winter", false);
    expect(scene.getObjectByName("seasons-hanami-avenue")).toBe(winter);
    expect(scene.getObjectByName("hanami-picnic")!.visible).toBe(false);
    expect(scene.getObjectByName("hanami-petals")!.visible).toBe(false);
    scenery.dispose();
    expect(scene.children).toHaveLength(0);
  });

  it("grows staggered trees from the ground and disposes shared hand props", () => {
    const { scenery, scene, creations } = fixture();
    scenery.sync(creations, "spring", false);
    const avenue = scene.getObjectByName("seasons-hanami-avenue") as InstancedMesh;
    scenery.grow();
    scenery.update(0.7);
    const first = new Matrix4(), last = new Matrix4();
    avenue.getMatrixAt(0, first); avenue.getMatrixAt(14, last);
    expect(first.elements[5]).toBeGreaterThan(last.elements[5]);
    scenery.update(4);
    avenue.getMatrixAt(14, last);
    expect(last.elements[5]).toBeGreaterThan(2);
    expect(last.elements[13]).toBeCloseTo(0.025);
    const a = scenery.umbrella(), b = scenery.umbrella();
    const canopyA = a.children[0] as Mesh, canopyB = b.children[0] as Mesh;
    expect(canopyA.geometry).toBe(canopyB.geometry);
    expect(canopyA.material).toBe(canopyB.material);
    const dispose = vi.fn();
    canopyA.geometry.addEventListener("dispose", dispose);
    scene.add(a, b);
    scenery.dispose();
    expect(dispose).toHaveBeenCalledOnce();
    expect(scene.children).toHaveLength(0);
  });
});
