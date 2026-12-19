import { describe, expect, it, vi } from "vitest";
import { plantPixels, plantVolume, reconstructPlantPixels, PLANT_TRIANGLE_LIMIT, type PlantKind } from "./plantVolume.ts";
import type { Art } from "../draw/art.ts";
import { validateMesh } from "../vendor/draw-to-3d/mesh/validate";
import type { RasterImage } from "../vendor/draw-to-3d/types";

function raster(paint: (x: number, y: number) => number[] | null): RasterImage {
  const width = 96, height = 96;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const colour = paint(x, y);
    if (colour) data.set([...colour, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}
const pink = [242, 138, 188], green = [64, 142, 53], wood = [106, 63, 32];
const flower = () => raster((x, y) => {
  if (Math.hypot(x - 48, y - 29) < 19 || Math.hypot(x - 32, y - 23) < 13 || Math.hypot(x - 64, y - 23) < 13) return pink;
  if (x >= 45 && x <= 51 && y >= 35 && y <= 89) return green;
  if (((x - 59) / 13) ** 2 + ((y - 62) / 5) ** 2 < 1) return green;
  return null;
});
const tree = () => raster((x, y) => {
  if (((x - 48) / 39) ** 2 + ((y - 31) / 24) ** 2 < 1) return pink;
  if (x >= 44 && x <= 52 && y >= 40 && y <= 90) return wood;
  return null;
});

describe("shared plant volumes", () => {
  for (const [kind, drawing] of [["flower", flower], ["sakura-tree", tree]] as const) {
    it(`makes a closed ${kind} within its per-copy cap`, () => {
      const pixels = drawing();
      const result = reconstructPlantPixels(pixels, kind);
      expect(result).not.toBeNull();
      expect(result!.method).toBe("inflate");
      expect(result!.diagnostics.stats.triangles).toBeLessThanOrEqual(PLANT_TRIANGLE_LIMIT[kind]);
      expect(result!.parts.every(p => p.validation.closed && p.validation.manifold)).toBe(true);
      const volume = plantPixels(pixels, kind)!;
      expect(volume.hasStem).toBe(true);
      const geometry = volume.geometry;
      const valid = validateMesh(geometry.getAttribute("position").array, geometry.index!.array);
      expect(valid.closed && valid.manifold).toBe(true);
      expect(valid.nonFiniteValues).toBe(0);
      volume.dispose();
    });
  }

  it("infers a broad crown and a much thinner trunk", () => {
    const volume = plantPixels(tree(), "sakura-tree")!;
    const positions = volume.geometry.getAttribute("position");
    let crownDepth = 0, trunkDepth = 0, left = Infinity, right = -Infinity;
    for (let i = 0; i < positions.count; i++) {
      const y = positions.getY(i), depth = Math.abs(positions.getZ(i)) * 2;
      if (y > 0.5) {
        crownDepth = Math.max(crownDepth, depth);
        left = Math.min(left, positions.getX(i)); right = Math.max(right, positions.getX(i));
      } else if (y < 0.35) trunkDepth = Math.max(trunkDepth, depth);
    }
    expect(crownDepth).toBeGreaterThan((right - left) * 0.5);
    expect(crownDepth).toBeLessThanOrEqual((right - left) * 1.05);
    expect(trunkDepth).toBeLessThan(crownDepth * 0.3);
    volume.dispose();
  });

  it("shares geometry and atlas, and keeps another owner's lease alive", () => {
    const pixels = flower();
    const a = plantPixels(pixels, "flower")!, b = plantPixels(pixels, "flower")!;
    expect(a.geometry).toBe(b.geometry);
    expect(a.map).toBe(b.map);
    a.dispose(); a.dispose();
    const c = plantPixels(pixels, "flower")!;
    expect(c.geometry).toBe(b.geometry);
    b.dispose(); c.dispose();
  });

  it("keeps head-only drawings on their original green stems", () => {
    const volume = plantPixels(raster((x, y) => Math.hypot(x - 48, y - 48) < 28 ? pink : null), "flower")!;
    expect(volume.hasStem).toBe(false);
    volume.dispose();
  });

  it("caches by original art and season without stretching winter's empty crown", () => {
    const art: Art = { w: 96, h: 96, lw: 4, strokes: [] };
    let pixels = tree();
    const ctx = { drawImage: vi.fn(), getImageData: vi.fn(() => pixels) };
    const canvas = { width: 96, height: 96, getContext: () => ctx } as unknown as HTMLCanvasElement;
    vi.stubGlobal("document", { createElement: () => canvas });
    try {
      const a = plantVolume(art, "sakura-tree", "spring", canvas)!;
      const b = plantVolume(art, "sakura-tree", "spring", canvas)!;
      expect(a.geometry).toBe(b.geometry);
      expect(a.map).toBe(b.map);
      expect(ctx.getImageData).toHaveBeenCalledTimes(1);
      pixels = raster((x, y) => x >= 44 && x <= 52 && y >= 48 && y <= 90 ? wood : null);
      const winter = plantVolume(art, "sakura-tree", "winter", canvas)!;
      expect(winter.geometry).not.toBe(a.geometry);
      expect(winter.geometry.boundingBox!.max.y).toBeLessThan(0.55);
      a.dispose(); b.dispose(); winter.dispose();
    } finally { vi.unstubAllGlobals(); }
  });

  it("keeps separated bare branches thin instead of inflating the gap between them", () => {
    const bare = raster((x, y) => {
      if (y >= 20 && y <= 62 && (Math.abs(x - (48 + (62 - y) * 0.65)) < 3 ||
          Math.abs(x - (48 - (62 - y) * 0.65)) < 3)) return wood;
      return y >= 60 && y <= 90 && Math.abs(x - 48) < 4 ? wood : null;
    });
    const volume = plantPixels(bare, "sakura-tree")!;
    const positions = volume.geometry.getAttribute("position");
    let branchDepth = 0;
    for (let i = 0; i < positions.count; i++) {
      if (positions.getY(i) > 0.45) branchDepth = Math.max(branchDepth, Math.abs(positions.getZ(i)) * 2);
    }
    expect(branchDepth).toBeLessThan(0.12);
    const valid = validateMesh(positions.array, volume.geometry.index!.array);
    expect(valid.closed && valid.manifold).toBe(true);
    volume.dispose();
  });

  it("returns null for blank or malformed art", () => {
    for (const kind of ["flower", "sakura-tree"] as PlantKind[]) {
      expect(plantPixels(raster(() => null), kind)).toBeNull();
      expect(reconstructPlantPixels({ width: 96, height: 96, data: new Uint8ClampedArray(4) }, kind)).toBeNull();
    }
  });
});
