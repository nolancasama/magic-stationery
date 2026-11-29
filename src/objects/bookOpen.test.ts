import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import type { Art } from "../draw/art.ts";
import { audio } from "../audio/audio.ts";
import { stepTweens } from "../world/tween.ts";
import { applyBookOpenPose, BOOK_OPEN_DURATION, BOOK_PAGE_PARTS } from "./bookOpen.ts";
import { buildLiving, ENTRANCES, fitSize, textureOf } from "./living.ts";
import { WORD_KINDS } from "./registry.ts";
import { buildBook } from "./stationery.ts";

vi.mock("../draw/art.ts", () => ({
  renderArt: () => ({ canvas: { width: 256, height: 256 }, aspect: 1 })
}));

const art: Art = { w: 75, h: 100, lw: 5, strokes: [{ c: "#123456", p: [5, 5, 70, 95] }] };
const fit = { w: 0.3, h: 0.4 };
const drawingBook = () => buildLiving(art, fit, { label: "book", hinge: true, glow: true });

describe.each(["drawing", "models"] as const)("%s book opening", (mode) => {
  const build = () => mode === "drawing" ? drawingBook() : buildBook(null);
  const options = mode === "drawing" ? { shell: "bookShell" } : {};

  it("opens beyond 100 degrees and fans four sheets in staggered peak order", () => {
    const m = build();
    const peakTimes = BOOK_PAGE_PARTS.map(() => 0);
    const peaks = BOOK_PAGE_PARTS.map(() => 0);
    let coverPeak = 0;
    for (let ms = 0; ms <= 2400; ms += 10) {
      const t = ms / 1000;
      applyBookOpenPose(m, t, options);
      coverPeak = Math.max(coverPeak, Math.abs(m.parts.front.rotation.y));
      BOOK_PAGE_PARTS.forEach((name, i) => {
        const angle = Math.abs(m.parts[name].rotation.y);
        if (angle > peaks[i]) { peaks[i] = angle; peakTimes[i] = t; }
        // A drawn book shows its flat sheets as the page block while it is open.
        const open = mode === "drawing" && t > 0 && t < 2.05;
        expect(m.parts[name].visible).toBe(angle > 0 || open);
      });
      expect(m.inner.scale.x).toBeGreaterThanOrEqual(1);
    }
    expect(coverPeak * 180 / Math.PI).toBeCloseTo(115);
    peaks.forEach((angle, i) => {
      expect(angle * 180 / Math.PI).toBeCloseTo(100 - i * 15);
      if (i) expect(peakTimes[i] - peakTimes[i - 1]).toBeCloseTo(0.12);
    });
  });

  it("returns every page before closing the cover and ends exactly at rest", () => {
    const m = build();
    BOOK_PAGE_PARTS.forEach((name) => expect(m.parts[name].visible).toBe(false));
    applyBookOpenPose(m, 1.59, options);
    BOOK_PAGE_PARTS.forEach((name) => expect(m.parts[name].rotation.y).toBe(0));
    expect(Math.abs(m.parts.front.rotation.y)).toBeGreaterThan(1.7);
    applyBookOpenPose(m, 1.9, options);
    expect(Math.abs(m.parts.front.rotation.y)).toBeGreaterThan(0);
    applyBookOpenPose(m, BOOK_OPEN_DURATION, options);
    for (const name of ["front", ...BOOK_PAGE_PARTS]) expect(m.parts[name].rotation.toArray().slice(0, 3)).toEqual([0, 0, 0]);
    BOOK_PAGE_PARTS.forEach((name) => expect(m.parts[name].visible).toBe(false));
    expect(m.inner.position.toArray()).toEqual([0, 0, 0]);
    expect(m.inner.scale.toArray()).toEqual([1, 1, 1]);
    if (mode === "drawing") expect(m.parts.bookShell.visible).toBe(false);
  });

  it("swings toward the viewer and gives sheets a visible face under the display tilt", () => {
    const m = build();
    m.root.rotation.x = -0.16;
    applyBookOpenPose(m, 1.08, options);
    m.root.updateMatrixWorld(true);
    expect(m.parts.front.rotation.y).toBeLessThan(-100 * Math.PI / 180);
    BOOK_PAGE_PARTS.forEach((name) => {
      const page = m.parts[name];
      const freeEdge = page.localToWorld(new THREE.Vector3(0.3 * 0.94, 0.2, 0));
      const spine = page.localToWorld(new THREE.Vector3(0, 0.2, 0));
      expect(freeEdge.z).toBeGreaterThan(spine.z);
      const mesh = page.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
      expect(mesh.material.side).toBe(THREE.DoubleSide);
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
      expect(Math.abs(normal.z)).toBeGreaterThan(0.1);
    });
  });

  it("uses the shared sequence through the entrance with both sound cues", async () => {
    const m = build();
    const flap = vi.spyOn(audio, "flap").mockImplementation(() => {});
    const bounce = vi.spyOn(audio, "bounce").mockImplementation(() => {});
    try {
      const playing = mode === "drawing" ? ENTRANCES.book(m as ReturnType<typeof drawingBook>)
        : WORD_KINDS.book.intro(m, {} as never);
      stepTweens(0.8);
      expect(Math.abs(m.parts.front.rotation.y)).toBeGreaterThan(1.7);
      stepTweens(2);
      await playing;
      expect(flap).toHaveBeenCalledTimes(1);
      expect(bounce).toHaveBeenCalledTimes(1);
      expect(m.parts.front.rotation.y).toBe(0);
    } finally { vi.restoreAllMocks(); }
  });
});

it("preserves full UVs, dimensions, material, glow, and independent copies", () => {
  const a = drawingBook(), b = drawingBook();
  const plain = buildLiving(art, fit);
  const cover = a.parts.sprite as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  const uv = cover.geometry.getAttribute("uv");
  for (const axis of ["getX", "getY"] as const) {
    const values = Array.from({ length: uv.count }, (_, i) => uv[axis](i));
    expect(Math.min(...values)).toBe(0);
    expect(Math.max(...values)).toBe(1);
  }
  expect(cover.parent).toBe(a.parts.front);
  expect(a.parts.front.position.x).toBe(-fitSize(art, fit).w / 2);
  expect(cover.material.map).toBe(textureOf(art));
  expect(cover.material.customProgramCacheKey()).toBe("ms-living");
  a.root.updateMatrixWorld(true);
  expect(new THREE.Box3().setFromObject(cover).getSize(new THREE.Vector3()).toArray())
    .toEqual(new THREE.Box3().setFromObject(plain.parts.sprite).getSize(new THREE.Vector3()).toArray());
  applyBookOpenPose(a, 0.8, { shell: "bookShell" });
  expect(b.parts.front.rotation.y).toBe(0);
  expect(b.parts.page0.visible).toBe(false);
  expect(a.parts.glow.parent).toBe(a.inner);
});
