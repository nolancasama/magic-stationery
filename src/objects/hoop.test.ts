/** Hoops stand in front of the backboard: only the bracket meets it (2026-12-19). */
import { describe, expect, it } from "vitest";
import { Box3, BufferGeometry, Mesh, Vector3 } from "three";
import { addHoopBracket, buildHoop, HOOP_BOARD_BEHIND_ROOT } from "./gym.ts";
import { volumeMesh } from "./drawnVolume.ts";
import { reconstructStructured } from "./structuredVolume.ts";
import { Parts } from "../world/parts.ts";
import { vividMat } from "../world/materials.ts";
import { RINGS } from "../world/areas/gym.ts";
import type { RasterImage } from "../vendor/draw-to-3d/types";

const board = -HOOP_BOARD_BEHIND_ROOT;

/** A rim (wide ellipse) over a tapered net, `rx` pixels across: hoop drawings of several widths. */
function hoopDrawing(rx: number): RasterImage {
  const data = new Uint8ClampedArray(128 * 128 * 4);
  const near = (x: number, y: number, ax: number, ay: number, bx: number, by: number) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
    return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= 1.3;
  };
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const outer = ((x - 64) / rx) ** 2 + ((y - 28) / 10) ** 2, inner = ((x - 64) / (rx - 4)) ** 2 + ((y - 28) / 6) ** 2;
    let c: number[] | null = outer <= 1 && inner >= 1 ? [224, 50, 23] : null;
    if (!c && y >= 37 && y <= 116) {
      const t = (y - 37) / 79, left = 64 - rx + 1 + 21 * t * rx / 44, right = 64 + rx - 1 - 21 * t * rx / 44;
      if (x >= left - 1 && x <= right + 1) {
        if ([55, 75, 96, 115].some(row => Math.abs(y - row) < 1.2)) c = [210, 216, 228];
        for (let k = 0; k <= 5 && !c; k++) if (near(x, y, left + k * (right - left) / 5, 37, 64 - rx / 2 + k * rx / 5, 116)) c = [210, 216, 228];
      }
    }
    if (c) data.set([...c, 255], (y * 128 + x) * 4);
  }
  return { width: 128, height: 128, data };
}

describe("hoop placement against the backboard", () => {
  it("puts the gym's ring centres far enough out for the widest drawn rim", () => {
    // Board front face: rear -2.645 + 5 cm thickness. A drawn hoop is at most 0.5 m wide.
    for (const ring of RINGS) expect(ring.z - HOOP_BOARD_BEHIND_ROOT).toBeCloseTo(-2.595, 6);
    expect(HOOP_BOARD_BEHIND_ROOT).toBeGreaterThan(0.25 + 0.04);
  });

  it("bridges the board and the rim's back edge with the bracket, under the rim", () => {
    const p = new Parts();
    addHoopBracket(p, -0.22, 0.46, 0.03);
    const mesh = p.mesh(vividMat);
    const box = new Box3().setFromObject(mesh);
    expect(box.min.z).toBeCloseTo(board + 0.004, 3);
    expect(box.max.z).toBeCloseTo(-0.22 + 0.015, 3);
    // Off the board's mounting plate, the arm and brace stay under the rim tube.
    const pos = mesh.geometry.getAttribute("position");
    for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > board + 0.02) expect(pos.getY(i)).toBeLessThanOrEqual(0.46 + 1e-6);
  });

  it("keeps the model hoop's rim and net in front of the board; only its bracket touches", () => {
    const box = new Box3().setFromObject(buildHoop(null).root);
    expect(box.min.z).toBeCloseTo(board + 0.004, 3);
    // Every vertex behind the rim's back edge belongs to the bracket, below the rim.
    const root = buildHoop(null).root;
    root.updateWorldMatrix(true, true);
    root.traverse(node => {
      const geometry = (node as Mesh).geometry as BufferGeometry | undefined;
      const pos = geometry?.getAttribute("position");
      if (!pos) return;
      const pt = new Vector3();
      for (let i = 0; i < pos.count; i++) {
        pt.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
        if (pt.z < -0.219 && pt.z > board + 0.02) expect(pt.y).toBeLessThan(0.48 - 0.018 + 1e-6);
      }
    });
  });

  it.each([30, 44, 60])("keeps a drawn hoop %ipx wide in front of the board at gameplay size", rx => {
    const drawing = hoopDrawing(rx);
    const structured = reconstructStructured({ raw: drawing, filled: drawing }, "hoop", 4800);
    expect(structured).not.toBeNull();
    const volume = volumeMesh(structured!.result, { w: 0.5, h: 0.5 }, false, structured!);
    const box = new Box3().setFromObject(volume.mesh);
    expect(volume.rimBackZ).toBeDefined();
    expect(volume.rimTube).toBeGreaterThan(0);
    // The rim is round and centred on the root: its back edge is its radius behind it.
    expect(volume.rimBackZ!).toBeCloseTo(-volume.w / 2, 2);
    expect(box.min.z).toBeGreaterThanOrEqual(board + 0.045 - 1e-6);
    volume.dispose();
  });
});
