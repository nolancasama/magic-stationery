/** Shared, drawing-preserving plant reliefs. Reconstruction happens on acquisition,
 * never in an animation; leases share GPU resources until the last owner leaves. */
import * as THREE from "three";
import { renderArt, type Art } from "../draw/art.ts";
import { volumeMesh } from "./drawnVolume.ts";
import { convert } from "../vendor/draw-to-3d/convert";
import { defaultSettings } from "../vendor/draw-to-3d/settings";
import type { ConversionResult, RasterImage } from "../vendor/draw-to-3d/types";

export type PlantKind = "flower" | "sakura-tree";
export const PLANT_RESOLUTION = 128;
export const PLANT_TRIANGLE_LIMIT = { flower: 900, "sakura-tree": 2500 } as const;

export interface PlantVolume {
  /** Original canvas framed in unit width/height, bottom at zero. Scale depth with width. */
  geometry: THREE.BufferGeometry;
  map: THREE.Texture;
  aspect: number;
  hasStem: boolean;
  dispose(): void;
}

function inkProfile(image: RasterImage) {
  const widths = new Float32Array(image.height);
  const runs = new Uint16Array(image.width * image.height);
  let widestRun = 0;
  let top = image.height, bottom = -1, widest = 0, minX = image.width, maxX = -1;
  for (let y = 0; y < image.height; y++) {
    let left = image.width, right = -1;
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] < 128) continue;
      left = Math.min(left, x); right = Math.max(right, x);
    }
    for (let x = 0; x < image.width;) {
      if (image.data[(y * image.width + x) * 4 + 3] < 128) { x++; continue; }
      const start = x;
      while (x < image.width && image.data[(y * image.width + x) * 4 + 3] >= 128) x++;
      const length = x - start;
      runs.fill(length, y * image.width + start, y * image.width + x);
      widestRun = Math.max(widestRun, length);
    }
    if (right < left) continue;
    widths[y] = right - left + 1;
    minX = Math.min(minX, left); maxX = Math.max(maxX, right);
    widest = Math.max(widest, widths[y]);
    top = Math.min(top, y); bottom = y;
  }
  // A stalk occupies a substantial lower run, much narrower than the flower.
  // This is geometric rather than colour-based: a child's blue stem still counts.
  let stalkRows = 0;
  for (let y = Math.ceil(top + (bottom - top) * 0.65); y <= bottom; y++) {
    if (widths[y] > 0 && widths[y] < widest * 0.36) stalkRows++;
  }
  return { widths, runs, widestRun, top, bottom, widest, minX, maxX, width: image.width, height: image.height,
    hasStem: stalkRows >= Math.max(3, (bottom - top) * 0.18) };
}

/** Pure raster entry point, also used by unit tests. */
export function reconstructPlantPixels(drawing: RasterImage, kind: PlantKind): ConversionResult | null {
  if (drawing.width < 4 || drawing.height < 4 || drawing.width * drawing.height > PLANT_RESOLUTION ** 2 ||
      drawing.data.length !== drawing.width * drawing.height * 4) return null;
  const base = defaultSettings("assisted", "low");
  const result = convert({ drawing, settings: {
    ...base, metersPerPixel: 1 / PLANT_RESOLUTION,
    extraction: { ...base.extraction, analysisResolution: PLANT_RESOLUTION, simplifyTolerance: 0.7, smoothing: 0.12 },
    repairs: { ...base.repairs, closeGapsRadius: 1, removeSpecksBelowArea: 3, fillHolesBelowArea: 3 },
    method: { method: "inflate", resolution: kind === "flower" ? 8 : 12,
      thickness: kind === "flower" ? 0.3 : 1, roundness: 1, backFace: "through", backColor: [255, 255, 255, 255] },
    // The engine's conservative preflight estimate includes unused sample points.
    // Enforce the actual per-copy cap below, before allocating any GPU resources.
    limits: { ...base.limits, maxInputPixels: PLANT_RESOLUTION ** 2, maxContourPoints: 2500, maxTriangles: 4800 }
  } }, true);
  if (!result.ok || !result.texture || !result.properties || !result.parts.length ||
      result.diagnostics.stats.triangles > PLANT_TRIANGLE_LIMIT[kind] ||
      result.parts.some(p => !p.validation.closed || !p.validation.manifold || p.validation.nonFiniteValues > 0) ||
      result.properties.dimensions.some(d => !(d > 0 && Number.isFinite(d)))) return null;
  return result;
}

interface Entry {
  result: ConversionResult;
  profile: ReturnType<typeof inkProfile>;
  geometry?: THREE.BufferGeometry;
  map?: THREE.Texture;
  users: number;
}
const artCache = new WeakMap<Art, Map<string, Entry | null>>();
const pixelCache = new WeakMap<RasterImage, Map<PlantKind, Entry | null>>();

function acquire(entry: Entry, kind: PlantKind): PlantVolume {
  const [w, h, d] = entry.result.properties!.dimensions;
  if (!entry.geometry) {
    const volume = volumeMesh(entry.result, { w: 1, h: 1 });
    const geometry = volume.mesh.geometry;
    geometry.scale(1 / volume.w, 1 / volume.h, 1 / volume.w);
    if (kind === "sakura-tree") {
      const positions = geometry.getAttribute("position");
      const { profile } = entry;
      // Crown depth is inferred as 82% of its drawn width. At trunk/branch
      // heights, cap that depth by the local silhouette width, keeping wood thin.
      const depthScale = 0.82 * profile.widestRun / (PLANT_RESOLUTION * d);
      for (let i = 0; i < positions.count; i++) {
        const row = THREE.MathUtils.clamp(Math.round(profile.bottom - positions.getY(i) * (profile.bottom - profile.top)), 0, profile.widths.length - 1);
        const column = THREE.MathUtils.clamp(Math.round((profile.minX + profile.maxX) / 2 + positions.getX(i) * w * PLANT_RESOLUTION), 0, profile.width - 1);
        // Separate branches on the same row must each stay thin: their empty
        // interval is never counted as wood, including the bare winter look.
        const localWidth = Math.max(1, profile.runs[row * profile.width + column]) / (w * PLANT_RESOLUTION);
        const z = positions.getZ(i);
        positions.setZ(i, Math.sign(z) * Math.min(Math.abs(z) * depthScale, localWidth * 0.45));
      }
      geometry.computeVertexNormals();
    }
    // Keep the original canvas framing (particularly the empty crown in winter),
    // rather than stretching the remaining wood to the former full-tree bounds.
    const { profile } = entry;
    geometry.scale(w * PLANT_RESOLUTION / profile.width, h * PLANT_RESOLUTION / profile.height,
      w * PLANT_RESOLUTION / profile.width);
    geometry.translate((profile.minX + profile.maxX + 1 - profile.width) / (2 * profile.width),
      (profile.height - profile.bottom - 0.5) / profile.height, 0);
    geometry.computeBoundingBox(); geometry.computeBoundingSphere();
    entry.geometry = geometry;
    entry.map = volume.mesh.material.map!;
    volume.mesh.material.dispose(); // callers own their animated plant materials
  }
  entry.users++;
  let released = false;
  return { geometry: entry.geometry, map: entry.map!, aspect: entry.profile.width / entry.profile.height, hasStem: entry.profile.hasStem,
    dispose() {
      if (released) return;
      released = true;
      if (--entry.users) return;
      entry.geometry?.dispose(); entry.map?.dispose();
      entry.geometry = undefined; entry.map = undefined;
      // Keep the CPU result, including failures, so re-entry never reconstructs.
    }
  };
}

export function plantPixels(drawing: RasterImage, kind: PlantKind): PlantVolume | null {
  let cache = pixelCache.get(drawing);
  if (!cache) pixelCache.set(drawing, cache = new Map());
  if (!cache.has(kind)) {
    const result = reconstructPlantPixels(drawing, kind);
    cache.set(kind, result ? { result, profile: inkProfile(drawing), users: 0 } : null);
  }
  const entry = cache.get(kind);
  return entry ? acquire(entry, kind) : null;
}

/** Variant belongs to the original Art identity, including seasonal recolours and
 * winter's different silhouette. The supplied canvas is the existing seasonal art. */
export function plantVolume(art: Art, kind: PlantKind, variant = "", rendered?: HTMLCanvasElement): PlantVolume | null {
  let cache = artCache.get(art);
  if (!cache) artCache.set(art, cache = new Map());
  const key = `${kind}:${variant}`;
  if (!cache.has(key)) {
    let entry: Entry | null = null;
    try {
      const source = rendered ?? renderArt(art, PLANT_RESOLUTION).canvas;
      const scale = Math.min(1, PLANT_RESOLUTION / Math.max(source.width, source.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(4, Math.floor(source.width * scale));
      canvas.height = Math.max(4, Math.floor(source.height * scale));
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const result = reconstructPlantPixels(pixels, kind);
        if (result) entry = { result, profile: inkProfile(pixels), users: 0 };
      }
    } catch { /* Original sprites/planes remain the fallback. */ }
    cache.set(key, entry);
  }
  const entry = cache.get(key);
  return entry ? acquire(entry, kind) : null;
}
