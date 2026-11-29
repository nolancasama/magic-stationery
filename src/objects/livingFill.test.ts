import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { sanitizeArt, type Art } from "../draw/art.ts";
import { autoFillForObject, buildLiving } from "./living.ts";

const art: Art = {
  w: 100, h: 100, lw: 5,
  strokes: [{ c: "#e53935", p: [10, 10, 90, 10, 90, 90, 10, 90, 10, 10] }]
};

describe("object-specific automatic fill", () => {
  it("keeps hoops open while solid objects retain automatic fill", () => {
    expect(autoFillForObject("hoop")).toBe(false);
    expect(autoFillForObject("apple")).toBe(true);
    expect(autoFillForObject("book")).toBe(true);
    expect(autoFillForObject()).toBe(true);
  });

  it("uses the open policy for restored, duplicated and reloaded hoops without poisoning solid textures", () => {
    const createImageData = vi.fn((w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }));
    vi.stubGlobal("document", {
      createElement: () => ({ getContext: () => ({
        beginPath() {}, lineTo() {}, moveTo() {}, stroke() {},
        getImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) }),
        createImageData, putImageData() {}
      }) })
    });
    const build = (a: Art, label: string) => buildLiving(a, { w: 1, h: 1 }, { label });
    const texture = (m: ReturnType<typeof build>) => (m.parts.sprite as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>).material.map;
    try {
      const hoop = build(art, "hoop");
      const copy = build(art, "hoop");
      const saved = sanitizeArt(JSON.parse(JSON.stringify(art)))!;
      build(saved, "hoop");
      expect(createImageData).not.toHaveBeenCalled();
      expect(texture(copy)).toBe(texture(hoop));
      const apple = build(art, "apple");
      expect(createImageData).toHaveBeenCalledOnce();
      expect(texture(apple)).not.toBe(texture(hoop));
      expect(texture(build(art, "hoop"))).toBe(texture(hoop));
      expect(art).toEqual(saved);
      // Disabling automatic fill still renders and retains deliberate bucket fills.
      const coloured = { ...saved, fills: [{ x: 50, y: 50, c: "#1e88e5" }] };
      build(coloured, "hoop");
      expect(createImageData).toHaveBeenCalledTimes(2);
      expect(coloured.fills).toEqual([{ x: 50, y: 50, c: "#1e88e5" }]);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
