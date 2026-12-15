import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import type { SceneAssets } from "../scenery.ts";
import { unfoldScale } from "./picnic.ts";
import { SETUP_MARKS, SETUP_SECONDS } from "../stories/spring/picnicSetup.ts";
import { Picnic, PICNIC_BASKET, PICNIC_BLANKET, PICNIC_BLANKET_TOP_Y, PICNIC_CHECKS, PICNIC_SEATS, PICNIC_SLOTS, blanketSegmentDistance, onBlanket, picnicLayout, picnicRiverClearance, placePicnic } from "./picnic.ts";
import { RiverShape, BANK, shapeV2 } from "./river.ts";
import { RIVER_STATIONS_V2 } from "../layout.ts";

describe("picnic setup (2026-12-15 §2)", () => {
  it("uses one full-size 6 by 6 pink/cream check for the sheet and carried bundle", () => {
    expect(PICNIC_BLANKET).toEqual({ w: 3.75, d: 3.1875 });
    expect(PICNIC_CHECKS).toBe(6);
    const cells: { colour: string; rect: number[] }[] = [];
    const context = { fillStyle: "", fillRect(...rect: number[]) { cells.push({ colour: this.fillStyle, rect }); } };
    const canvas = { width: 0, height: 0, getContext: () => context };
    vi.stubGlobal("document", { createElement: () => canvas });
    try {
      const assets = { own: <T>(value: T) => value } as SceneAssets;
      const picnic = new Picnic([{ x: 0, z: 0, angle: 0 }], assets);
      const sheet = picnic.root.getObjectByName("seasons-picnic-blanket") as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
      const bundle = picnic.foldedBlanket() as THREE.Mesh;
      expect(sheet.geometry.parameters.width).toBe(3.75);
      expect(sheet.geometry.parameters.height).toBe(3.1875);
      expect(sheet.position.y).toBe(PICNIC_BLANKET_TOP_Y);
      expect(bundle.material).toBe(sheet.material);
      expect(sheet.material.map!.repeat.toArray()).toEqual([1, 1]);
      expect(cells).toHaveLength(36);
      expect(cells.filter((c) => c.colour === "#f6e3d3")).toHaveLength(18);
      expect(cells.filter((c) => c.colour === "#d9707f")).toHaveLength(18);
      expect(new Set(cells.map((c) => c.rect.join(","))).size).toBe(36);
      picnic.dispose();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps full hip/leg boxes inside the cloth with gesture room and reachable dishes", () => {
    const boxes = PICNIC_SEATS.map(([x, z]) => {
      const l = Math.hypot(x, z), fx = -x / l, fz = -z / l;
      return { x, z, fx, fz, corners: [-0.23, 0.23].flatMap((side) => [-0.22, 0.64].map((forward) =>
        [x + fx * forward - fz * side, z + fz * forward + fx * side])) };
    });
    for (const [i, box] of boxes.entries()) {
      for (const [x, z] of box.corners) {
        expect(Math.abs(x)).toBeLessThan(PICNIC_BLANKET.w / 2);
        expect(Math.abs(z)).toBeLessThan(PICNIC_BLANKET.d / 2);
      }
      for (const other of boxes.slice(i + 1)) {
        expect(Math.hypot(box.x - other.x, box.z - other.z)).toBeGreaterThan(1.6);
        for (const a of box.corners) for (const b of other.corners) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(0.5);
      }
      expect(Math.min(...PICNIC_SLOTS.map(([x, z]) => Math.hypot(x - box.x, z - box.z)))).toBeLessThan(0.65);
    }
    for (const [i, [x, z]] of PICNIC_SLOTS.entries()) {
      expect(Math.min(...PICNIC_SEATS.map(([sx, sz]) => Math.hypot(x - sx, z - sz)))).toBeLessThan(0.65);
      expect(Math.hypot(x - PICNIC_BASKET[0], z - PICNIC_BASKET[1])).toBeGreaterThan(0.5);
      for (const [ox, oz] of PICNIC_SLOTS.slice(i + 1)) expect(Math.hypot(x - ox, z - oz)).toBeGreaterThan(0.36);
      for (const box of boxes) {
        const dx = x - box.x, dz = z - box.z;
        const forward = dx * box.fx + dz * box.fz, side = -dx * box.fz + dz * box.fx;
        expect(Math.hypot(Math.max(0, Math.abs(side) - 0.16), Math.max(0, -0.18 - forward, forward - 0.64))).toBeGreaterThan(0.17);
      }
    }
    for (const box of boxes) expect(Math.hypot(box.x, box.z) - 0.64).toBeGreaterThan(0.3);
  });

  for (const width of [1.6, 3.8]) for (const curved of [false, true]) {
    it(`clears the entire bank envelope by 1.5 m: width=${width}, curved=${curved}`, () => {
      const params = shapeV2(Array.from({ length: RIVER_STATIONS_V2 }, (_, i) => curved ? Math.sin(i * 0.75) * 6 : 0), new Array(RIVER_STATIONS_V2).fill(width));
      const shape = new RiverShape({ v: 2, ...params });
      const layout = placePicnic(shape), b = layout.blanket;
      expect(picnicRiverClearance(shape, b)).toBeGreaterThanOrEqual(1.5);
      const walk = shape.bank(-22.4, -3.6, 1.55, 1.2);
      for (let i = 1; i < walk.length; i++) expect(blanketSegmentDistance(b, walk[i - 1], walk[i])).toBeGreaterThanOrEqual(0.65);
      for (const x of [-PICNIC_BLANKET.w / 2, PICNIC_BLANKET.w / 2]) for (const z of [-PICNIC_BLANKET.d / 2, PICNIC_BLANKET.d / 2]) {
        const v = onBlanket(b, [x, z]);
        for (const p of shape.points) expect(Math.hypot(v.x - p.x, v.z - p.z) - p.width / 2 - BANK).toBeGreaterThanOrEqual(1.5);
      }
      // Independent dense footprint checks against every width-aware river sample, not just its centre station.
      for (let x = -PICNIC_BLANKET.w / 2; x <= PICNIC_BLANKET.w / 2; x += 0.25) for (let z = -PICNIC_BLANKET.d / 2; z <= PICNIC_BLANKET.d / 2; z += 0.25) {
        const v = onBlanket(b, [x, z]);
        expect(shape.carve(v.x, v.z)).toBe(0);
        for (const p of shape.points) expect(Math.hypot(v.x - p.x, v.z - p.z) - p.width / 2 - BANK).toBeGreaterThanOrEqual(1.5);
      }
      expect(picnicLayout(b)).toEqual(layout);
    });
  }

  it("measures a segment crossing an edge and a corner without sampling gaps", () => {
    const b = { x: 0, z: 0, angle: 0 };
    expect(blanketSegmentDistance(b, { x: -5, z: 0 }, { x: 5, z: 0 })).toBe(0);
    expect(blanketSegmentDistance(b, { x: 2.875, z: -5 }, { x: 2.875, z: 5 })).toBe(1);
  });
  it("opens the blanket in two folds from a small bundle to full size", () => {
    expect(unfoldScale(0)).toEqual({ x: 0.125, z: 0.125 });
    expect(unfoldScale(0.15)).toEqual({ x: 0.5, z: 0.5 });
    // First fold: only x opens.
    expect(unfoldScale(0.55)).toEqual({ x: 1, z: 0.5 });
    expect(unfoldScale(1)).toEqual({ x: 1, z: 1 });
    let last = unfoldScale(0);
    for (let t = 0.01; t <= 1; t += 0.01) {
      const s = unfoldScale(t);
      expect(s.x).toBeGreaterThanOrEqual(last.x - 1e-9);
      expect(s.z).toBeGreaterThanOrEqual(last.z - 1e-9);
      last = s;
    }
  });

  it("brings everyone in from off the blanket and plays within 12–18 s", () => {
    const off = ([x, z]: readonly [number, number]) => Math.abs(x) > PICNIC_BLANKET.w / 2 || Math.abs(z) > PICNIC_BLANKET.d / 2;
    for (const mark of [SETUP_MARKS.player, SETUP_MARKS.haru, SETUP_MARKS.ren, SETUP_MARKS.emi]) {
      expect(off(mark.from)).toBe(true);
      expect(off(mark.to)).toBe(true);
    }
    // Emi's plate goes down within an arm's reach of where she stands.
    const [sx, sz] = PICNIC_SLOTS[1], [ex, ez] = SETUP_MARKS.emiPlate;
    expect(Math.hypot(sx - ex, sz - ez)).toBeLessThan(0.6);
    expect(SETUP_SECONDS).toBeGreaterThanOrEqual(12);
    expect(SETUP_SECONDS).toBeLessThanOrEqual(18);
  });
});
