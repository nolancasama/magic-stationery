import { describe, expect, it } from "vitest";
import { Box3, Vector3 } from "three";
import { livingVolumeCategory, foodVolumeCategory, reconstructPixels, ringRaster, volumeMesh, DRAWN_TRIANGLE_LIMIT } from "./drawnVolume.ts";
import type { RasterImage } from "../vendor/draw-to-3d/types";

function raster(fn: (x: number, y: number) => number[] | null, width = 96, height = 96): RasterImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = fn(x, y);
    if (c) data.set([...c, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}
const red = [224, 40, 40], brown = [100, 55, 21];
describe("game drawing volumes", () => {
  it("only upgrades supported living objects", () => {
    expect(livingVolumeCategory("soccerBall")).toBe("soccer-ball");
    expect(livingVolumeCategory("basketball")).toBe("basketball");
    for (const label of ["book", "scissors", "racket", "hoop", "dog", "cat", "bus", "house"]) expect(livingVolumeCategory(label)).toBeNull();
    expect(foodVolumeCategory("ice cream")).toBe("ice-cream");
  });
  it("builds a closed true sphere and fits it into the gameplay size", () => {
    const r = reconstructPixels(raster((x,y) => Math.hypot(x-48,y-48) < 38 ? red : null), "basketball");
    expect(r?.method).toBe("sphere");
    expect(r!.diagnostics.stats.triangles).toBeLessThanOrEqual(DRAWN_TRIANGLE_LIMIT);
    const v = volumeMesh(r!, { w: 0.3, h: 0.3 });
    const box = new Box3().setFromObject(v.mesh);
    const size = box.getSize(new Vector3());
    expect(size.x).toBeCloseTo(0.3,2);
    expect(size.y).toBeCloseTo(size.z,2);
    expect(box.min.y).toBeCloseTo(0,4);
    v.dispose();
  });
  it("keeps a narrow stem on the apple as an actual localised 3D part", () => {
    const image = raster((x,y) => x >= 44 && x <= 50 && y >= 6 && y < 25 ? brown :
      Math.pow((x-48)/35,2)+Math.pow((y-55)/32,2)<1 ? red : null);
    const r = reconstructPixels(image, "apple");
    expect(r).not.toBeNull();
    expect(r!.parts.every(p => p.validation.closed && p.validation.manifold)).toBe(true);
    expect(r!.method).toBe("inflate");
    expect(r!.properties!.dimensions[2]).toBeGreaterThan(0.2);
    expect(r!.parts.length).toBeGreaterThan(1);
  });
  it("fills the ring band but leaves a real enclosed opening", () => {
    const raw = raster((x,y) => { const d = Math.hypot(x-48,y-48); return (d > 36 && d < 40) || (d > 19 && d < 23) ? red : null; });
    const filled = raster((x,y) => Math.hypot(x-48,y-48) < 40 ? red : null);
    const image = ringRaster(raw, filled);
    expect(image.data[(48*96+48)*4+3]).toBe(0);
    expect(image.data[(48*96+78)*4+3]).toBe(255);
    const r = reconstructPixels(image, "swim-ring");
    expect(r?.diagnostics.stats.holes).toBe(1);
    expect(r!.properties!.dimensions[2]).toBeGreaterThan(0.02);
    expect(r!.parts.every(p => p.validation.closed)).toBe(true);
  });
  it("rejects blank artwork without throwing", () => {
    expect(reconstructPixels(raster(() => null), "apple")).toBeNull();
  });
});
