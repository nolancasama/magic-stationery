import { describe, expect, it, vi } from "vitest";
import { Box3, DoubleSide, FrontSide, Vector3 } from "three";
import { artVolume, livingVolumeCategory, foodVolumeCategory, reconstructPixels, ringRaster, volumeMesh, DRAWN_TRIANGLE_LIMIT } from "./drawnVolume.ts";
import * as artRendering from "../draw/art.ts";
import * as structured from "./structuredVolume.ts";
import { validateMesh } from "../vendor/draw-to-3d/mesh/validate";
import type { ConversionResult, RasterImage } from "../vendor/draw-to-3d/types";

function raster(fn: (x: number, y: number) => number[] | null, width = 96, height = 96): RasterImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const c = fn(x, y);
    if (c) data.set([...c, 255], (y * width + x) * 4);
  }
  return { width, height, data };
}
const red = [224, 40, 40], brown = [100, 55, 21];
const blue = [24, 65, 230];
const stationery = [
  { label: "pencil", category: "pencil" },
  { label: "pen", category: "marker" },
  { label: "crayon", category: "crayon" },
  { label: "bat", category: "baseball-bat" },
  { label: "eraser", category: "eraser" },
  { label: "ruler", category: "ruler" },
  { label: "notebook", category: "notebook" },
  { label: "milk", category: "milk-carton" },
  { label: "schoolbag", category: "schoolbag" },
];

function stationeryRaster(category: string): RasterImage {
  return raster((x, y) => {
    let inside = false;
    if (["pencil", "marker", "crayon"].includes(category)) {
      inside = y >= 8 && y <= 88 && Math.abs(x - 48) <= Math.min(8, (y - 8) * 8 / 18);
    } else if (category === "baseball-bat") {
      const radius = y <= 44 ? 14 : y < 64 ? 14 - (y - 44) * 0.5 : 4;
      inside = y >= 10 && y <= 88 && Math.abs(x - 48) <= radius;
    } else if (category === "eraser") {
      inside = x >= 15 && x <= 81 && y >= 32 && y <= 64;
    } else if (category === "ruler") {
      inside = x >= 38 && x <= 58 && y >= 8 && y <= 88;
    } else if (category === "milk-carton") {
      inside = y >= 8 && y <= 88 && x >= 24 && x <= 72 && y >= 8 + Math.abs(x - 48) * 20 / 24;
    } else if (category === "schoolbag") {
      const dx = x - Math.max(28, Math.min(68, x));
      const dy = y - Math.max(21, Math.min(81, y));
      inside = dx * dx + dy * dy <= 36;
    } else {
      inside = x >= 22 && x <= 74 && y >= 12 && y <= 84;
    }
    return inside ? (x >= 43 && x <= 53 && y >= 43 && y <= 53 ? blue : red) : null;
  });
}

function expectClosedVolume(result: ConversionResult | null): asserts result is ConversionResult {
  expect(result).not.toBeNull();
  expect(result!.parts.length).toBeGreaterThan(0);
  let triangles = 0;
  for (const part of result!.parts) {
    // Recalculate topology from the actual geometry, independently of the
    // reconstruction's stored validation flags and diagnostic triangle count.
    const validation = validateMesh(part.positions, part.indices);
    expect(validation.closed).toBe(true);
    expect(validation.manifold).toBe(true);
    expect(validation.nonFiniteValues).toBe(0);
    expect(validation.degenerateTriangles).toBe(0);
    triangles += part.indices.length / 3;
  }
  expect(triangles).toBeGreaterThan(0);
  expect(triangles).toBeLessThanOrEqual(DRAWN_TRIANGLE_LIMIT);
}

function widthAt(result: ConversionResult, fraction: number): number {
  const { bounds, dimensions } = result.properties!;
  let min = Infinity, max = -Infinity;
  for (const part of result.parts) for (let i = 0; i < part.positions.length; i += 3) {
    const y = (part.positions[i + 1] - bounds.min[1]) / dimensions[1];
    if (Math.abs(y - fraction) < 0.09) {
      min = Math.min(min, part.positions[i]);
      max = Math.max(max, part.positions[i]);
    }
  }
  expect(Number.isFinite(min) && Number.isFinite(max)).toBe(true);
  return max - min;
}

describe("game drawing volumes", () => {
  it("only upgrades supported living objects", () => {
    expect(livingVolumeCategory("soccerBall")).toBe("soccer-ball");
    expect(livingVolumeCategory("basketball")).toBe("basketball");
    for (const { label, category } of stationery) expect(livingVolumeCategory(label)).toBe(category);
    for (const label of ["chair", "desk", "racket", "hoop"]) expect(livingVolumeCategory(label)).toBe(label);
    for (const label of ["book", "scissors", "dog", "cat", "bus", "house"]) expect(livingVolumeCategory(label)).toBeNull();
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

  it.each(stationery)("reconstructs $label as closed parts within the budget and gameplay fit", ({ category }) => {
    const result = reconstructPixels(stationeryRaster(category), category);
    expectClosedVolume(result);
    const volume = volumeMesh(result, { w: 0.45, h: 0.7 });
    const box = new Box3().setFromObject(volume.mesh);
    const size = box.getSize(new Vector3());
    expect(size.x).toBeLessThanOrEqual(0.45001);
    expect(size.y).toBeLessThanOrEqual(0.70001);
    expect(Math.min(Math.abs(size.x - 0.45), Math.abs(size.y - 0.7))).toBeLessThan(0.00001);
    expect(box.min.y).toBeCloseTo(0, 5);
    expect(box.getCenter(new Vector3()).x).toBeCloseTo(0, 5);
    expect(size.z).toBeGreaterThan(0);
    volume.dispose();
  });

  it.each(stationery)("keeps blank $label artwork on the flat fallback", ({ category }) => {
    expect(reconstructPixels(raster(() => null), category)).toBeNull();
  });

  it.each(["pencil", "marker", "crayon"])("revolves the drawn %s tip rather than making a constant cylinder", category => {
    const result = reconstructPixels(stationeryRaster(category), category);
    expectClosedVolume(result);
    expect(result.method).toBe("lathe");
    const [w, , d] = result.properties!.dimensions;
    expect(d / w).toBeGreaterThan(0.8);
    expect(d / w).toBeLessThan(1.2);
    // The sampled band reaches 15% below the tip, where the drawn taper is
    // already about two thirds of the shaft width; allow rasterized edges.
    expect(widthAt(result, 0.94)).toBeLessThan(widthAt(result, 0.5) * 0.8);
  });

  it("revolves the drawn bat with a narrower handle than barrel", () => {
    const result = reconstructPixels(stationeryRaster("baseball-bat"), "baseball-bat");
    expectClosedVolume(result);
    expect(result.method).toBe("lathe");
    expect(widthAt(result, 0.18)).toBeLessThan(widthAt(result, 0.72) * 0.5);
  });

  it.each([
    { category: "eraser", min: 0.2, max: 0.45, shorterSide: true },
    { category: "ruler", min: 0.04, max: 0.16, shorterSide: false },
    { category: "notebook", min: 0.04, max: 0.13, shorterSide: false },
    { category: "milk-carton", min: 0.8, max: 1.2, shorterSide: false },
    { category: "schoolbag", min: 0.35, max: 0.65, shorterSide: false },
  ])("gives $category a plausible physical depth", ({ category, min, max, shorterSide }) => {
    const result = reconstructPixels(stationeryRaster(category), category);
    expectClosedVolume(result);
    const [w, h, d] = result.properties!.dimensions;
    const ratio = d / (shorterSide ? Math.min(w, h) : w);
    expect(ratio).toBeGreaterThan(min);
    expect(ratio).toBeLessThan(max);
  });

  it("raises the milk roof ridge above the body shoulders", () => {
    const result = reconstructPixels(stationeryRaster("milk-carton"), "milk-carton");
    expectClosedVolume(result);
    const { bounds, dimensions: [w, h] } = result.properties!;
    const centerX = (bounds.min[0] + bounds.max[0]) / 2;
    let shoulderY = -Infinity, peakY = -Infinity;
    for (const part of result.parts) for (let i = 0; i < part.positions.length; i += 3) {
      const x = part.positions[i], y = part.positions[i + 1];
      if (Math.abs(x - centerX) > w * 0.45) shoulderY = Math.max(shoulderY, y);
      peakY = Math.max(peakY, y);
    }
    expect(Number.isFinite(shoulderY)).toBe(true);
    expect(peakY - shoulderY).toBeGreaterThan(h * 0.12);
  });

  it.each(["eraser", "ruler", "notebook", "milk-carton", "schoolbag"])("keeps %s front details off its side and back faces", category => {
    const result = reconstructPixels(stationeryRaster(category), category);
    expectClosedVolume(result);
    const texture = result.texture!;
    let frontDetail = false, otherDetail = false;
    for (const part of result.parts) for (const group of part.groups) {
      for (let k = group.start; k < group.start + group.count; k += 3) {
        const ids = [part.indices[k], part.indices[k + 1], part.indices[k + 2]];
        // Sample inside each UV triangle as well as its corners: a large
        // front triangle can contain the mark without a vertex on the mark.
        for (let a = 0; a <= 8; a++) for (let b = 0; b <= 8 - a; b++) {
          const weights = [a / 8, b / 8, (8 - a - b) / 8];
          const u = ids.reduce((sum, id, i) => sum + part.uvs[id * 2] * weights[i], 0);
          const v = ids.reduce((sum, id, i) => sum + part.uvs[id * 2 + 1] * weights[i], 0);
          const x = Math.max(0, Math.min(texture.width - 1, Math.floor(u * texture.width)));
          const y = Math.max(0, Math.min(texture.height - 1, Math.floor(v * texture.height)));
          const offset = (y * texture.width + x) * 4;
          const detail = texture.data[offset] < 80 && texture.data[offset + 1] < 110 && texture.data[offset + 2] > 180 && texture.data[offset + 3] > 128;
          if (group.group === "front") frontDetail ||= detail;
          else otherDetail ||= detail;
        }
      }
    }
    expect(frontDetail).toBe(true);
    expect(otherDetail).toBe(false);
  });

  it("applies the structured volume material's transparency and sidedness options", () => {
    const result = reconstructPixels(stationeryRaster("eraser"), "eraser");
    expectClosedVolume(result);
    const defaults = volumeMesh(result, { w: 1, h: 1 });
    expect(defaults.mesh.material.alphaTest).toBe(0);
    expect(defaults.mesh.material.side).toBe(FrontSide);
    const cutout = volumeMesh(result, { w: 1, h: 1 }, false, { alphaTest: 0.5, doubleSided: true });
    expect(cutout.mesh.material.alphaTest).toBe(0.5);
    expect(cutout.mesh.material.side).toBe(DoubleSide);
    defaults.dispose();
    cutout.dispose();
  });

  it("shares duplicate geometry and atlas until the last display releases them", () => {
    const result = reconstructPixels(stationeryRaster("notebook"), "notebook");
    expectClosedVolume(result);
    const first = volumeMesh(result, { w: 0.45, h: 0.7 });
    const second = volumeMesh(result, { w: 0.45, h: 0.7 });
    expect(first.mesh.geometry).toBe(second.mesh.geometry);
    expect(first.mesh.material.map).toBe(second.mesh.material.map);
    expect(first.mesh.material).not.toBe(second.mesh.material);
    const geometry = second.mesh.geometry;
    const atlas = second.mesh.material.map!;
    let geometryDisposals = 0, textureDisposals = 0;
    geometry.addEventListener("dispose", () => { geometryDisposals++; });
    atlas.addEventListener("dispose", () => { textureDisposals++; });
    first.dispose();
    expect(second.mesh.geometry).toBe(geometry);
    expect(second.mesh.material.map).toBe(atlas);
    expect(geometryDisposals).toBe(0);
    expect(textureDisposals).toBe(0);
    second.dispose();
    expect(geometryDisposals).toBe(1);
    expect(textureDisposals).toBe(1);
  });

  it.each(["chair", "desk", "racket", "hoop"])("sends raw and filled %s artwork to the frozen structured interface and keeps its null fallback", category => {
    const raw = raster((x, y) => x < 8 || y < 8 ? red : null, 128, 128);
    const filled = raster(() => red, 128, 128);
    const render = vi.spyOn(artRendering, "renderArt").mockImplementation((_art, _resolution, options) => {
      const image = options?.autoFill === false ? raw : filled;
      const canvas = {
        width: image.width, height: image.height,
        getContext: () => ({ getImageData: () => image }),
      } as unknown as HTMLCanvasElement;
      return { canvas, aspect: 1 };
    });
    const reconstruct = vi.spyOn(structured, "reconstructStructured").mockReturnValue(null);
    try {
      const art: artRendering.Art = { w: 96, h: 96, lw: 4, strokes: [] };
      expect(artVolume(art, category, { w: 1, h: 1 })).toBeNull();
      expect(render).toHaveBeenCalledWith(art, 128, { autoFill: false });
      expect(render).toHaveBeenCalledWith(art, 128, { autoFill: true });
      expect(reconstruct).toHaveBeenCalledExactlyOnceWith({ raw, filled }, category, DRAWN_TRIANGLE_LIMIT);
      // Failed structured results are cached too; revisiting an anchor does
      // not rerasterize or dispatch a second reconstruction for the same art.
      expect(artVolume(art, category, { w: 0.5, h: 0.5 })).toBeNull();
      expect(reconstruct).toHaveBeenCalledTimes(1);
      expect(render).toHaveBeenCalledTimes(2);
    } finally {
      render.mockRestore();
      reconstruct.mockRestore();
    }
  });

  it("passes the raw hoop raster twice when automatic fill is disabled", () => {
    const raw = raster((x, y) => x < 8 || y < 8 ? red : null, 128, 128);
    const canvas = { width: 128, height: 128, getContext: () => ({ getImageData: () => raw }) } as unknown as HTMLCanvasElement;
    const render = vi.spyOn(artRendering, "renderArt").mockReturnValue({ canvas, aspect: 1 });
    const reconstruct = vi.spyOn(structured, "reconstructStructured").mockReturnValue(null);
    try {
      const art: artRendering.Art = { w: 96, h: 96, lw: 4, strokes: [] };
      expect(artVolume(art, "hoop", { w: 1, h: 1 }, false, undefined, false)).toBeNull();
      expect(render).toHaveBeenCalledExactlyOnceWith(art, 128, { autoFill: false });
      expect(reconstruct).toHaveBeenCalledExactlyOnceWith({ raw, filled: raw }, "hoop", DRAWN_TRIANGLE_LIMIT);
    } finally {
      render.mockRestore();
      reconstruct.mockRestore();
    }
  });
});

// 2026-12-22: a coloured pen drawn with a dark outline looked right from the front but dark
// grey from behind (the rear half used one edge colour per row, mostly outline ink).
describe("player drawing colours from both sides", () => {
  const ink = [30, 30, 40], body = [30, 110, 235], cap = [230, 50, 60];
  /** A pen: dark 2 px outline, red cap on top, blue barrel, tapered tip at the bottom. */
  const pen = raster((x, y) => {
    const half = y < 8 || y > 88 ? -1 : y > 70 ? (88 - y) * 8 / 18 : 8;
    const d = Math.abs(x - 48);
    if (d > half) return null;
    if (half - d < 2 || y < 10) return ink;
    return y < 30 ? cap : body;
  });
  /** Texture colour at each triangle's UV centroid in the given face group. */
  function sampled(result: ConversionResult, group: "front" | "back") {
    const tex = result.texture!, out: number[][] = [];
    for (const part of result.parts) for (const g of part.groups) if (g.group === group) {
      for (let k = g.start; k < g.start + g.count; k += 3) {
        let u = 0, v = 0;
        for (let j = 0; j < 3; j++) { const i = part.indices[k + j]; u += part.uvs[i * 2] / 3; v += part.uvs[i * 2 + 1] / 3; }
        const x = Math.min(tex.width - 1, Math.floor(u * tex.width)), y = Math.min(tex.height - 1, Math.floor(v * tex.height));
        out.push(Array.from(tex.data.slice((y * tex.width + x) * 4, (y * tex.width + x) * 4 + 3)));
      }
    }
    return out;
  }
  const near = (c: number[], t: number[]) => Math.hypot(c[0] - t[0], c[1] - t[1], c[2] - t[2]) < 60;
  const share = (cs: number[][], t: number[]) => cs.filter((c) => near(c, t)).length / cs.length;

  it.each(["marker", "pencil", "crayon"])("shows the drawn %s colours on the back as on the front", (category) => {
    const result = reconstructPixels(pen, category);
    expectClosedVolume(result);
    expect(result.method).toBe("lathe");
    const front = sampled(result, "front"), back = sampled(result, "back");
    expect(front.length).toBeGreaterThan(20);
    expect(back.length).toBeGreaterThan(20);
    // Mostly the barrel's blue on both sides, the cap's red on both, and not outline ink.
    expect(share(back, body)).toBeGreaterThan(0.4);
    expect(share(back, body)).toBeCloseTo(share(front, body), 1);
    expect(share(back, cap)).toBeCloseTo(share(front, cap), 1);
    expect(share(back, ink)).toBeLessThan(0.15);
  });

  it("keeps the flat solids' rear colour policy (an eraser's back is its body colour, not its front detail)", () => {
    const result = reconstructPixels(stationeryRaster("eraser"), "eraser");
    expectClosedVolume(result);
    const back = sampled(result, "back");
    expect(back.length).toBeGreaterThan(0);
    expect(share(back, red)).toBeGreaterThan(0.9);
  });
});
