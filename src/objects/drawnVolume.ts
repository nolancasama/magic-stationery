/** Category-aware reconstruction of actual saved player artwork. Keep the
 * pure Draw to 3D engine independent of game objects, animation and saves. */
import * as THREE from "three";
import { renderArt, type Art } from "../draw/art.ts";
import { convert } from "../vendor/draw-to-3d/convert";
import { defaultSettings } from "../vendor/draw-to-3d/settings";
import { reconstruct, DEFAULT_CATEGORIES, type CategoryDefinition } from "../vendor/draw-to-3d/reconstruct";
import type { ConversionResult, RasterImage } from "../vendor/draw-to-3d/types";

const RESOLUTION = 128;
export const DRAWN_TRIANGLE_LIMIT = 4800;
const base = defaultSettings("assisted", "low");
const settings = {
  ...base, metersPerPixel: 1 / RESOLUTION,
  extraction: { ...base.extraction, analysisResolution: RESOLUTION, simplifyTolerance: 0.7, smoothing: 0.12 },
  repairs: { ...base.repairs, closeGapsRadius: 1, removeSpecksBelowArea: 3, fillHolesBelowArea: 3 },
  limits: { ...base.limits, maxInputPixels: RESOLUTION * RESOLUTION, maxContourPoints: 2500, maxTriangles: DRAWN_TRIANGLE_LIMIT }
};
const custom: CategoryDefinition[] = [
  { id: "tomato", name: "Tomato", family: "ellipsoid", structure: "fruit-top" },
  { id: "bamboo", name: "Bamboo", family: "organic", params: { thickness: 0.8 } },
  { id: "food", name: "Food", family: "organic", params: { thickness: 0.75 } },
  { id: "hamburger", name: "Hamburger", family: "organic", params: { thickness: 0.9 } },
  { id: "sandwich", name: "Sandwich", family: "organic", params: { thickness: 0.7 } },
  { id: "pineapple", name: "Pineapple", family: "organic", params: { thickness: 0.9 } },
  { id: "peas", name: "Peas", family: "organic" },
  { id: "lollipop", name: "Lollipop", family: "organic" },
  { id: "plush", name: "Plush toy", family: "organic", params: { thickness: 0.75 } },
];
const categories = [...DEFAULT_CATEGORIES, ...custom].map(c => ({
  ...c, params: { segments: 24, resolution: 22, bevelSegments: 2, ...c.params }
}));
const living = new Set(["apple", "orange", "tomato", "carrot", "egg", "banana", "bamboo", "soccer-ball", "basketball", "baseball"]);
export function livingVolumeCategory(label = ""): string | null {
  const id = label === "soccerBall" ? "soccer-ball" : label.toLowerCase().replace(/ /g, "-");
  return living.has(id) ? id : null;
}
const food = new Set(["apple", "orange", "tomato", "carrot", "egg", "banana", "grapes", "strawberry", "broccoli", "potato", "bread", "pear",
  "pineapple", "watermelon", "onion", "mushroom", "peas", "blueberry", "cookie", "cake", "donut", "ice-cream", "pizza", "hamburger", "hot-dog", "sandwich", "lollipop"]);
export function foodVolumeCategory(label: string): string {
  const id = label.toLowerCase().replace(/ /g, "-");
  return food.has(id) ? id : "food";
}

/** Special-case rings: preserve a real opening instead of filling it in. */
/** Fill the band between an outer and inner outline, not the central opening.
 * Use the original transparent sketch to identify the enclosed centre region. */
export function ringRaster(raw: RasterImage, filled: RasterImage): RasterImage {
  const { width: w, height: h, data } = raw;
  if (filled.width !== w || filled.height !== h) return raw;
  const seed = Math.floor(h / 2) * w + Math.floor(w / 2);
  if (data[seed * 4 + 3] >= 128) return raw;
  const seen = new Uint8Array(w*h), queue = [seed]; seen[seed] = 1;
  let border = false;
  for (let k = 0; k < queue.length; ++k) {
    const i = queue[k], x = i % w, y = Math.floor(i / w);
    if (!x || x === w-1 || !y || y === h-1) border = true;
    for (const j of [x > 0 ? i-1 : -1, x < w-1 ? i+1 : -1, y > 0 ? i-w : -1, y < h-1 ? i+w : -1]) {
      if (j >= 0 && !seen[j] && data[j*4+3] < 128) { seen[j] = 1; queue.push(j); }
    }
  }
  if (border) return raw;
  const out = new Uint8ClampedArray(filled.data);
  for (const i of queue) out[i*4+3] = 0;
  return { width: w, height: h, data: out };
}

export function reconstructPixels(drawing: RasterImage, category: string): ConversionResult | null {
  if (drawing.width < 4 || drawing.height < 4 || drawing.data.length !== drawing.width * drawing.height * 4) return null;
  let r: ConversionResult;
  if (category === "swim-ring") {
    r = convert({ drawing, settings: { ...settings, method: { method: "inflate", resolution: 24, thickness: 1, roundness: 1, backFace: "through", backColor: [255,255,255,255] } } }, true);
    if (!r.ok || r.diagnostics.stats.holes < 1 || r.diagnostics.stats.components !== 1) return null;
  } else if (category === "toy-car") {
    r = convert({ drawing, settings: { ...settings, method: { method: "bevel", depth: 0.25, bevelSize: 0.024, bevelSegments: 2, sideColoring: "edge-sample", sideColor: [200,200,200,255], backFace: "through", backColor: [255,255,255,255] } } });
  } else {
    r = reconstruct({ drawing, category, settings, categories });
  }
  if (!r.ok || !r.texture || !r.properties || !r.parts.length ||
      r.diagnostics.stats.triangles > DRAWN_TRIANGLE_LIMIT ||
      r.parts.some(p => !p.validation.closed || !p.validation.manifold || p.validation.nonFiniteValues > 0) ||
      r.properties.dimensions.some(d => !(d > 0 && Number.isFinite(d)))) return null;
  // A ball should really roll like a sphere, and fruit must not fall back to a flat card.
  if ((category === "basketball" || category === "soccer-ball" || category === "baseball") && r.method !== "sphere") return null;
  if (["apple","orange","tomato","carrot","egg","banana","bamboo","fish","plush"].includes(category) && r.method === "extrude") return null;
  return r;
}

interface Volume { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>; w: number; h: number; d: number; dispose(): void }
const cache = new WeakMap<Art, Map<string, ConversionResult | null>>();
/** All parts share the engine's texture atlas. One mesh/draw call per object. */
export function volumeMesh(result: ConversionResult, fit: { w: number; h: number }, centered = false): Volume {
  const { texture, properties } = result;
  if (!texture || !properties) throw new Error("Invalid reconstructed model");
  const [w,h,d] = properties.dimensions;
  const s = Math.min(fit.w / w, fit.h / h);
  const positions: number[] = [], normals: number[] = [], uvs: number[] = [], indices: number[] = [];
  for (const p of result.parts) {
    const offset = positions.length / 3;
    for (let i = 0; i < p.positions.length; i += 3) positions.push(p.positions[i] * s, (p.positions[i + 1] - (centered ? h / 2 : 0)) * s, p.positions[i + 2] * s);
    for (const n of p.normals) normals.push(n);
    for (const uv of p.uvs) uvs.push(uv);
    for (const i of p.indices) indices.push(i + offset);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingBox(); geometry.computeBoundingSphere();
  const map = new THREE.DataTexture(new Uint8Array(texture.data), texture.width, texture.height);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  map.minFilter = THREE.LinearFilter; map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const material = new THREE.MeshLambertMaterial({ map });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.userData.drawnVolume = result.method;
  return { mesh, w: w*s, h: h*s, d: d*s, dispose: () => { geometry.dispose(); material.dispose(); map.dispose(); } };
}

export function artVolume(art: Art, category: string, fit: { w: number; h: number }, centered = false, rendered?: HTMLCanvasElement): Volume | null {
  let byCategory = cache.get(art);
  if (!byCategory) cache.set(art, byCategory = new Map());
  if (!byCategory.has(category)) {
    let result: ConversionResult | null = null;
    try {
      // Living objects already have the exact fallback texture. Resample it
      // instead of repeating the expensive automatic fill pass.
      const canvas = rendered ? smallCanvas(rendered) : renderArt(art, RESOLUTION, { autoFill: category !== "swim-ring" }).canvas;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        let raster: RasterImage = ctx.getImageData(0,0,canvas.width,canvas.height);
        if (category === "swim-ring") {
          const filled = renderArt(art, RESOLUTION).canvas;
          const fillCtx = filled.getContext("2d");
          if (fillCtx) raster = ringRaster(raster, fillCtx.getImageData(0,0,filled.width,filled.height));
        }
        result = reconstructPixels(raster, category);
      }
    } catch { /* Bad/unsupported drawings keep the original sprite. */ }
    byCategory.set(category, result);
  }
  const result = byCategory.get(category);
  return result ? volumeMesh(result, fit, centered) : null;
}

function smallCanvas(canvas: HTMLCanvasElement) {
  const scale = Math.min(1, RESOLUTION / Math.max(canvas.width, canvas.height));
  const small = document.createElement("canvas");
  small.width = Math.max(2, Math.floor(canvas.width * scale)); small.height = Math.max(2, Math.floor(canvas.height * scale));
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  return small;
}
/** Existing toy artwork may be a composed canvas rather than an Art object. */
export function canvasVolume(canvas: HTMLCanvasElement, category: string, fit: { w: number; h: number }, centered = false): Volume | null {
  try {
    const small = smallCanvas(canvas);
    const ctx = small.getContext("2d");
    if (!ctx) return null;
    const result = reconstructPixels(ctx.getImageData(0,0,small.width,small.height), category);
    return result ? volumeMesh(result, fit, centered) : null;
  } catch { return null; }
}
