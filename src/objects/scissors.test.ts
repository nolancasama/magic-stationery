import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { audio } from "../audio/audio.ts";
import type { Art } from "../draw/art.ts";
import { stepTweens } from "../world/tween.ts";
import { buildLiving, ENTRANCES } from "./living.ts";
import { WORD_KINDS } from "./registry.ts";
import { SNIP_DURATION, snipPose, splitScissorArt } from "./scissors.ts";
import { buildScissors } from "./stationery.ts";

const crossed: Art = {
  w: 100,
  h: 100,
  lw: 6,
  strokes: [
    { c: "#324075", p: [30, 15, 86, 75] },
    { c: "#324075", p: [28, 75, 88, 15] }
  ]
};

function buildDrawing() {
  const canvas = {
    getContext: () => ({
      beginPath() {},
      lineTo() {},
      moveTo() {},
      stroke() {},
      getImageData: () => ({ data: new Uint8ClampedArray(256 * 256 * 4) }),
      createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
      putImageData() {}
    })
  };
  vi.stubGlobal("document", { createElement: () => ({ ...canvas }) });
  try {
    return buildLiving(crossed, { w: 0.32, h: 0.44 }, { label: "scissors", hinge: true });
  } finally {
    vi.unstubAllGlobals();
  }
}

describe("scissor artwork", () => {
  it("finds off-centre crossings on line segments and assigns opposite quadrants together", () => {
    const { pivot, arms } = splitScissorArt(crossed);
    expect(Math.abs(pivot.x - 0.58)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(pivot.y - 0.45)).toBeLessThanOrEqual(0.03);
    expect(arms).toEqual([
      [
        { left: 0, top: 0, right: pivot.x, bottom: pivot.y },
        { left: pivot.x, top: pivot.y, right: 1, bottom: 1 }
      ],
      [
        { left: pivot.x, top: 0, right: 1, bottom: pivot.y },
        { left: 0, top: pivot.y, right: pivot.x, bottom: 1 }
      ]
    ]);
  });

  it("falls back to the centre when the drawing has no central ink", () => {
    expect(splitScissorArt({ ...crossed, strokes: [{ c: "#324075", p: [4, 4, 8, 20] }] }).pivot)
      .toEqual({ x: 0.5, y: 0.5 });
  });

  it("samples the original texture in the original position across all four patches at rest", () => {
    const m = buildDrawing();
    const a = m.parts.armA.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    const b = m.parts.armB.children[0] as typeof a;
    expect(a.material.map).toBe(b.material.map);
    expect(a.material.map).toBeTruthy();
    for (const arm of [a, b]) {
      const p = arm.geometry.getAttribute("position");
      const uv = arm.geometry.getAttribute("uv");
      expect(arm.geometry.index?.count).toBe(12);
      for (let i = 0; i < p.count; i++) {
        const point = arm.localToWorld(new THREE.Vector3().fromBufferAttribute(p, i));
        expect(point.x).toBeCloseTo((uv.getX(i) - 0.5) * m.w, 7);
        expect(point.y).toBeCloseTo(uv.getY(i) * m.h, 7);
        expect(point.z).toBe(0);
      }
    }
  });
});

describe("scissor snip", () => {
  it.each(["drawing", "model"] as const)("%s keeps both rigid arms and the screw on the fixed axis, then returns to rest", async (mode) => {
    const drawing = mode === "drawing" ? buildDrawing() : null;
    const m = drawing ?? buildScissors(null);
    const { armA, armB, screw } = m.parts;
    m.root.position.set(1, 2, 3);
    m.root.rotation.y = 0.3;
    const point = () => new THREE.Vector3();
    const fixed = (screw ?? armA).getWorldPosition(point());
    const measurements = [armA, armB].map((arm) => {
      expect(arm).toBeInstanceOf(THREE.Group);
      expect(arm.children).toHaveLength(1);
      const mesh = arm.children[0] as THREE.Mesh;
      const p = mesh.geometry.getAttribute("position");
      const handle = point();
      const blade = point();
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > handle.y) handle.fromBufferAttribute(p, i);
        if (p.getY(i) < blade.y) blade.fromBufferAttribute(p, i);
      }
      expect(handle.y).toBeGreaterThan(0);
      expect(blade.y).toBeLessThan(0);
      return { arm, mesh, handle, blade };
    });
    if (mode === "model") {
      expect(screw).toBeInstanceOf(THREE.Mesh);
      expect(screw.parent).toBe(m.inner);
    }
    expect(armA.rotation.z).toBe(0);
    expect(armB.rotation.z).toBe(0);
    expect(SNIP_DURATION).toBeLessThan(1.8);
    const soundAt: number[] = [];
    const sound = vi.spyOn(audio, "snip").mockImplementation(() => {
      soundAt.push(m.root.userData.snipState.opening);
    });
    try {
      const intro = drawing ? ENTRANCES.snip(drawing) : WORD_KINDS.scissors.intro(m, {} as never);
      expect(armA.rotation.z).toBeGreaterThan(0);
      const phases = new Set<string>();
      for (let frame = 0; frame <= Math.ceil(SNIP_DURATION * 100); frame++) {
        stepTweens(0.01);
        phases.add(m.root.userData.snipState.phase);
        expect(armA.rotation.z).toBeCloseTo(-armB.rotation.z, 10);
        expect(armA.rotation.z).toBeLessThanOrEqual(THREE.MathUtils.degToRad(12));
        for (const { arm, mesh, handle, blade } of measurements) {
          expect(arm.getWorldPosition(point()).distanceTo(fixed)).toBeCloseTo(0, 10);
          const worldHandle = mesh.localToWorld(handle.clone());
          const worldBlade = mesh.localToWorld(blade.clone());
          expect(worldHandle.distanceTo(fixed)).toBeCloseTo(handle.length(), 10);
          expect(worldBlade.distanceTo(fixed)).toBeCloseTo(blade.length(), 10);
          expect(worldHandle.distanceTo(worldBlade)).toBeCloseTo(handle.distanceTo(blade), 10);
        }
        if (screw) expect(screw.getWorldPosition(point()).distanceTo(fixed)).toBeCloseTo(0, 10);
      }
      await intro;
      expect(phases).toEqual(new Set(["closing", "closed", "opening", "settling", "rest"]));
      expect(soundAt).toEqual([0, 0, 0]);
      expect(armA.rotation.z).toBe(0);
      expect(armB.rotation.z).toBe(0);
      expect(m.root.userData.snipState).toEqual(snipPose(null));
    } finally {
      sound.mockRestore();
    }
  });
});
