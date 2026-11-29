import * as THREE from "three";
import { describe, expect, it, vi } from "vitest";
import { audio } from "../audio/audio.ts";
import type { Art } from "../draw/art.ts";
import { stepTweens } from "../world/tween.ts";
import { buildLiving, ENTRANCES } from "./living.ts";
import { WORD_KINDS } from "./registry.ts";
import { cutScissorArt, MODEL_SNIP, SNIP_DURATION, snipPose } from "./scissors.ts";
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

/** A straight stroke through (cx, cy) at `deg` from vertical (y down), `len` long. */
const line = (cx: number, cy: number, deg: number, len: number) => {
  const r = (deg * Math.PI) / 180, dx = (Math.sin(r) * len) / 2, dy = (Math.cos(r) * len) / 2;
  return { c: "#324075", p: [cx - dx, cy - dy, cx + dx, cy + dy] };
};
/** A finger loop (handle) as a closed polyline. */
const loop = (cx: number, cy: number, r: number) => ({
  c: "#d33",
  p: Array.from({ length: 13 }, (_, i) => [cx + Math.cos((i * Math.PI) / 6) * r, cy + Math.sin((i * Math.PI) / 6) * r]).flat()
});
/** X-shaped scissors crossing at (cx, cy), blades `open` degrees apart, the whole pair turned `turn` degrees. */
const pair = (open: number, turn = 0, cx = 50, cy = 50, handles = 0): Art => {
  const a = line(cx, cy, turn + open / 2, 80), b = line(cx, cy, turn - open / 2, 80);
  const ends = handles ? [loop(a.p[2], a.p[3], handles), loop(b.p[2], b.p[3], handles)] : [];
  return { w: 100, h: 100, lw: 6, strokes: [a, b, ...ends] };
};

/** Which arm (0 = A, 1 = B) a canvas point belongs to under a cut. */
function armOf(cut: ReturnType<typeof cutScissorArt>, art: Art, x: number, y: number) {
  const dx = x - cut.pivot.x * art.w, dy = (art.h - y) - (1 - cut.pivot.y) * art.h;
  const a = dx * Math.cos(cut.angle) + dy * Math.sin(cut.angle);
  const b = -dx * Math.sin(cut.angle) + dy * Math.cos(cut.angle);
  return a * b >= 0 ? 0 : 1;
}

/** Angle (degrees) between two blade lines after each turns with its arm by the closed pose. */
function closedGap(art: Art, cut: ReturnType<typeof cutScissorArt>) {
  const dirs = art.strokes.slice(0, 2).map((s) => {
    const arm = armOf(cut, art, s.p[0], s.p[1]);
    const turn = arm === 0 ? cut.range.closed : -cut.range.closed;
    const ang = Math.atan2(-(s.p[3] - s.p[1]), s.p[2] - s.p[0]) + turn;
    return ang;
  });
  let d = Math.abs(dirs[0] - dirs[1]) % Math.PI;
  if (d > Math.PI / 2) d = Math.PI - d;
  return (d * 180) / Math.PI;
}

describe("scissor artwork", () => {
  const cases: [string, Art, number][] = [
    ["wide open", pair(70), 70],
    ["almost closed", pair(10), 10],
    ["diagonal", pair(40, 45), 40],
    ["horizontal", pair(36, 90), 36],
    ["off-centre and uneven", { ...pair(50, 12, 58, 44), strokes: [line(58, 44, 37, 90), line(58, 44, -13, 70)] }, 50],
    ["oversized handles", pair(46, 0, 50, 46, 14), 46]
  ];

  it.each(cases)("%s: each straight blade+handle stays one rigid arm, the two in different arms", (_name, art) => {
    const cut = cutScissorArt(art);
    const [s1, s2] = art.strokes;
    const arms = [s1, s2].map((s) => [armOf(cut, art, s.p[0], s.p[1]), armOf(cut, art, s.p[2], s.p[3])]);
    expect(arms[0][0]).toBe(arms[0][1]);
    expect(arms[1][0]).toBe(arms[1][1]);
    expect(arms[0][0]).not.toBe(arms[1][0]);
  });

  it.each(cases)("%s: the screw is found at the crossing", (_name, art) => {
    const cut = cutScissorArt(art);
    const [s1] = art.strokes;
    const cx = (s1.p[0] + s1.p[2]) / 2 / art.w, cy = (s1.p[1] + s1.p[3]) / 2 / art.h;
    expect(Math.hypot(cut.pivot.x - cx, cut.pivot.y - cy)).toBeLessThan(0.08);
  });

  it.each(cases)("%s: the closed pose brings the blades together", (_name, art, open) => {
    const cut = cutScissorArt(art);
    expect(closedGap(art, cut)).toBeLessThan(Math.max(4, open * 0.2));
    // The open pose is at least 14 degrees each side from the long axis.
    expect(Math.abs(cut.range.open - cut.range.closed)).toBeGreaterThanOrEqual(Math.min(cut.gap, 14 * Math.PI / 180) - 1e-9);
  });

  it("falls back to a centred cut when there is too little ink", () => {
    expect(cutScissorArt({ ...crossed, strokes: [{ c: "#324075", p: [4, 4, 8, 20] }] }).pivot).toEqual({ x: 0.5, y: 0.5 });
  });

  it("samples the original texture in the original position across every patch at rest", () => {
    const m = buildDrawing();
    const a = m.parts.armA.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    const b = m.parts.armB.children[0] as typeof a;
    expect(a.material.map).toBe(b.material.map);
    expect(a.material.map).toBeTruthy();
    let area = 0;
    for (const arm of [a, b]) {
      const p = arm.geometry.getAttribute("position");
      const uv = arm.geometry.getAttribute("uv");
      for (let i = 0; i < p.count; i++) {
        const point = arm.localToWorld(new THREE.Vector3().fromBufferAttribute(p, i));
        expect(point.x).toBeCloseTo((uv.getX(i) - 0.5) * m.w, 7);
        expect(point.y).toBeCloseTo(uv.getY(i) * m.h, 7);
      }
      const idx = arm.geometry.index!;
      for (let t = 0; t < idx.count; t += 3) {
        const [i, j, k] = [idx.getX(t), idx.getX(t + 1), idx.getX(t + 2)];
        area += Math.abs((uv.getX(j) - uv.getX(i)) * (uv.getY(k) - uv.getY(i)) - (uv.getX(k) - uv.getX(i)) * (uv.getY(j) - uv.getY(i))) / 2;
      }
    }
    // The four sectors tile the whole drawing exactly once.
    expect(area).toBeCloseTo(1, 6);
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
      expect(armA.rotation.z).not.toBe(0);
      const range = m.root.userData.snipRange;
      const phases = new Set<string>();
      for (let frame = 0; frame <= Math.ceil(SNIP_DURATION * 100); frame++) {
        stepTweens(0.01);
        phases.add(m.root.userData.snipState.phase);
        expect(armA.rotation.z).toBeCloseTo(-armB.rotation.z, 10);
        expect(Math.abs(armA.rotation.z)).toBeLessThanOrEqual(Math.max(Math.abs(range.closed), Math.abs(range.open)) + 1e-9);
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
      expect(m.root.userData.snipState).toEqual(snipPose(null, range));
      if (mode === "model") expect(range).toEqual(MODEL_SNIP);
    } finally {
      sound.mockRestore();
    }
  });
});
