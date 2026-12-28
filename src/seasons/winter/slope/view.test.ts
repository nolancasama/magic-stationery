import * as THREE from "three";
import { expect, it, vi } from "vitest";
import type { Look } from "../../../world/characters.ts";
import { vividMat } from "../../../world/materials.ts";
import { SlopeView } from "./view.ts";

const look: Look = {
  skin: "#ffdeba", hair: "#453734", hairStyle: "short", shirt: "#ec8254", legs: "#50729b", shoes: "#243b56"
};
const art = { w: 32, h: 16, lw: 2, strokes: [{ c: "#fa5830", p: [1, 15, 15, 1, 31, 15] }] };

it("releases the lift, riders, terrain, effects and art while keeping shared character materials", () => {
  const noop = () => {};
  const pixels = (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) });
  vi.stubGlobal("document", {
    createElement: () => ({
      getContext: () => ({
        createRadialGradient: () => ({ addColorStop: noop }), fillRect: noop,
        beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop,
        getImageData: (_x: number, _y: number, w: number, h: number) => pixels(w, h),
        createImageData: pixels, putImageData: noop
      })
    })
  });
  try {
    const view = new SlopeView({
      kind: "ski", level: "normal", player: look, companions: [{ id: "kai", name: "Kai", look }],
      lift: true, mountain: art, gear: art, liftChair: art, scarf: { colour: "#a90054", art }
    });
    view.update(1 / 60, "lift", 0.5, 3);
    view.update(1 / 60, "running", 1, 0);
    const resources = new Set<{ dispose(): void }>();
    const borrowed = new Set<THREE.Material>([vividMat]);
    view.scene.traverse(obj => {
      if (obj instanceof THREE.InstancedMesh) resources.add(obj);
      if (!(obj instanceof THREE.Mesh || obj instanceof THREE.Points)) return;
      const material = obj.material as THREE.MeshLambertMaterial;
      if (obj.renderOrder === 1) {
        borrowed.add(material);
        return;
      }
      resources.add(obj.geometry);
      if (material.map) resources.add(material.map);
      if (!borrowed.has(material)) resources.add(material);
    });
    const owned = [...resources].map(asset => vi.spyOn(asset, "dispose"));
    const shared = [...borrowed].map(asset => vi.spyOn(asset, "dispose"));
    view.dispose();
    expect(view.scene.children).toHaveLength(0);
    expect(owned.length).toBeGreaterThan(20);
    for (const spy of owned) expect(spy).toHaveBeenCalledTimes(1);
    for (const spy of shared) expect(spy).not.toHaveBeenCalled();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
