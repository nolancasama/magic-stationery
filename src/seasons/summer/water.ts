/**
 * The summer lake's look (2026-12-13): the carved bowl, one water mesh, shore reeds and stones.
 *
 * Water: the lake grid's corners carry the distance to the shore (`aShore`, metres, + in water). The shader tints
 * shallows toward the shore, adds slow ripples and glints, a broken foam line at the edge, and cuts the water
 * smoothly where the distance crosses the bank. `fill` 0…1 lets the water rise from the deepest middle outwards
 * (creation). Firework reflections: up to four bursts (position, colour, strength) paint soft streaks on the water
 * along the line toward the camera; no reflection render.
 */
import * as THREE from "three";
import { Parts } from "../../world/parts.ts";
import { carveRegion } from "../gen/ground.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import type { SceneAssets } from "../scenery.ts";
import { LAKE_ZONE } from "../layout.ts";
import type { LakeMask } from "./lake.ts";

export const LAKE_Y = -0.1;
/** Water drawn this far onto the bank (m) so it meets the carved slope everywhere. */
const SPILL = 0.5;
export const MAX_BURSTS = 4;

/** Shared with the fireworks: x, y, z, strength of each live burst, and its colour. */
export const burstUniforms = {
  uBurst: { value: Array.from({ length: MAX_BURSTS }, () => new THREE.Vector4(0, 0, 0, 0)) },
  uBurstColor: { value: Array.from({ length: MAX_BURSTS }, () => new THREE.Color()) },
  /** Sky flash on the water (0…1). */
  uNightGlow: { value: 0 }
};

export const MAX_LAMPS = 6;
/**
 * Lantern reflections (2026-12-16): x, z, strength (0 off) of a few festival lights near the water. Warm, soft and
 * ripple-broken like the firework streaks, but short and faint; the lake itself stays cool and dark at night.
 */
export const lampUniforms = {
  uLamp: { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, 0, 0, 0)) }
};

/** Bilinear sample of the corner distance field (m); far outside the grid reads as dry. */
export function sampleShore(mask: LakeMask, field: Float32Array, x: number, z: number) {
  const W = mask.cols + 1, H = mask.rows + 1;
  const fx = (x - mask.params.origin[0]) / mask.cell, fz = (z - mask.params.origin[1]) / mask.cell;
  if (fx < 0 || fz < 0 || fx > W - 1 || fz > H - 1) return -10;
  const c = Math.min(W - 2, Math.floor(fx)), r = Math.min(H - 2, Math.floor(fz));
  const u = fx - c, v = fz - r;
  const a = field[r * W + c], b = field[r * W + c + 1], d = field[(r + 1) * W + c], e = field[(r + 1) * W + c + 1];
  return (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + e * u) * v;
}

/** Ground depth below level (negative) for a shore distance: a gentle bank, a shelving swimming edge, a deeper middle. */
export function lakeDepth(d: number) {
  if (d <= -1.1) return 0;
  if (d <= 0) return -0.13 * THREE.MathUtils.smoothstep(d, -1.1, 0);
  return -(0.13 + 0.85 * THREE.MathUtils.smoothstep(d, 0, 3.2));
}

export function lakeMaterial(time: { value: number }, fill: { value: number }, maxDepth: { value: number }) {
  const material = new THREE.MeshLambertMaterial({ color: "#3f8c98", transparent: false });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLakeTime = time;
    shader.uniforms.uLakeFill = fill;
    shader.uniforms.uLakeMax = maxDepth;
    Object.assign(shader.uniforms, burstUniforms, lampUniforms);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aShore;\nvarying float vShore;\nvarying vec3 vLakeWorld;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvShore = aShore;\nvLakeWorld = (modelMatrix * vec4(position, 1.0)).xyz;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uLakeTime;
        uniform float uLakeFill;
        uniform float uLakeMax;
        uniform vec4 uBurst[${MAX_BURSTS}];
        uniform vec3 uBurstColor[${MAX_BURSTS}];
        uniform float uNightGlow;
        uniform vec4 uLamp[${MAX_LAMPS}];
        varying float vShore;
        varying vec3 vLakeWorld;
        float lHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float lNoise(vec2 p) {
          vec2 c = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(lHash(c), lHash(c + vec2(1, 0)), f.x), mix(lHash(c + vec2(0, 1)), lHash(c + vec2(1, 1)), f.x), f.y);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec2 p = vLakeWorld.xz;
        float t = uLakeTime;
        float wobble = (lNoise(p * 1.3 + t * 0.2) - 0.5) * 0.35;
        float d = vShore + wobble;
        // Creation: water rises from the deepest middle outwards.
        float level = mix(uLakeMax + 0.5, -0.45, uLakeFill);
        if (d < level || d < -0.45) discard;
        float ripples = lNoise(p * vec2(0.9, 1.4) + vec2(t * 0.11, -t * 0.07)) * 0.55 + lNoise(p * 2.7 - vec2(t * 0.23, t * 0.17)) * 0.45;
        float wave = sin(p.x * 2.1 + p.y * 1.3 + t * 1.1 + ripples * 5.0);
        vec3 deep = vec3(0.11, 0.33, 0.43), shallow = vec3(0.34, 0.62, 0.58), sky = vec3(0.82, 0.92, 0.95);
        float shallowK = 1.0 - smoothstep(-0.3, 1.8, d);
        vec3 water = mix(deep, shallow, shallowK * 0.9 + (ripples - 0.5) * 0.16);
        float glint = smoothstep(0.88, 1.0, wave) * smoothstep(0.5, 0.85, ripples);
        water = mix(water, sky, glint * 0.35);
        float foam = smoothstep(0.22, 0.0, abs(d + 0.2)) * smoothstep(0.4, 0.8, lNoise(p * 3.5 + t * 0.3));
        water = mix(water, vec3(0.86, 0.93, 0.9), foam * 0.35);
        // The creation front froths (only while the water is rising).
        water = mix(vec3(0.92, 0.97, 0.96), water, uLakeFill >= 0.999 ? 1.0 : smoothstep(0.0, 0.6, d - level));
        diffuseColor.rgb = water;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.24;
        // Firework reflections: a soft streak from each burst's mirror point toward the viewer, broken by ripples.
        vec2 toCam = normalize(cameraPosition.xz - p + vec2(1e-4));
        for (int i = 0; i < ${MAX_BURSTS}; i++) {
          vec4 b = uBurst[i];
          if (b.w <= 0.0) continue;
          vec2 rel = p - b.xz;
          vec2 dir = normalize(cameraPosition.xz - b.xz + vec2(1e-4));
          float along = dot(rel, dir);
          float side = abs(dot(rel, vec2(-dir.y, dir.x)));
          float width = 0.6 + 0.12 * max(along, 0.0) + b.y * 0.04;
          float streak = exp(-side * side / (width * width)) * exp(-abs(along) / (6.0 + b.y * 0.4));
          // Ripple-broken bands across the streak, drifting toward the viewer.
          float broken = 0.55 + 0.45 * sin(along * 4.5 - t * 2.6 + sin(side * 2.5 + t) * 1.6);
          totalEmissiveRadiance += uBurstColor[i] * b.w * streak * broken * 1.6;
        }
        totalEmissiveRadiance += vec3(0.5, 0.45, 0.6) * uNightGlow * 0.12;
        for (int i = 0; i < ${MAX_LAMPS}; i++) {
          vec4 l = uLamp[i];
          if (l.z <= 0.0) continue;
          vec2 rel = p - l.xy;
          vec2 dir = normalize(cameraPosition.xz - l.xy + vec2(1e-4));
          float along = dot(rel, dir);
          float side = abs(dot(rel, vec2(-dir.y, dir.x)));
          float streak = exp(-side * side / 0.16) * exp(-abs(along) / 3.2);
          float broken = 0.5 + 0.5 * sin(along * 6.0 - t * 2.2 + sin(side * 3.0 + t * 0.7) * 1.4);
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.3) * l.z * streak * broken;
        }`);
  };
  material.customProgramCacheKey = () => "seasons-lake-water";
  return material;
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

export class LakeView {
  readonly group = new THREE.Group();
  readonly fill = { value: 1 };
  readonly field: Float32Array;
  private readonly maxDepth = { value: 1 };
  private readonly water: THREE.Mesh;

  constructor(readonly mask: LakeMask, assets: SceneAssets, time: { value: number }, avoid: (x: number, z: number) => boolean) {
    this.group.name = "seasons-lake";
    this.field = smoothField(mask, mask.shoreDistance());
    this.maxDepth.value = Math.max(...this.field);
    this.water = new THREE.Mesh(assets.own(this.waterGeometry()), assets.own(lakeMaterial(time, this.fill, this.maxDepth)));
    this.water.name = "seasons-lake-water";
    this.water.renderOrder = -1;
    this.group.add(this.water);
    this.addShore(assets, avoid);
  }

  /** Quads over every cell at or near the water, with the corner distances. One draw call. */
  private waterGeometry() {
    const { mask, field } = this;
    const W = mask.cols + 1;
    const positions: number[] = [], shore: number[] = [], indices: number[] = [];
    const vertex = new Map<number, number>();
    const corner = (c: number, r: number) => {
      const key = r * W + c;
      let index = vertex.get(key);
      if (index === undefined) {
        index = positions.length / 3;
        vertex.set(key, index);
        positions.push(mask.params.origin[0] + c * mask.cell, LAKE_Y, mask.params.origin[1] + r * mask.cell);
        shore.push(field[key]);
      }
      return index;
    };
    for (let r = 0; r < mask.rows; r++) for (let c = 0; c < mask.cols; c++) {
      const near = Math.max(field[r * W + c], field[r * W + c + 1], field[(r + 1) * W + c], field[(r + 1) * W + c + 1]);
      if (near < -SPILL - 0.3) continue;
      const a = corner(c, r), b = corner(c + 1, r), d = corner(c, r + 1), e = corner(c + 1, r + 1);
      indices.push(a, d, b, b, d, e);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(positions.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
    geometry.setAttribute("aShore", new THREE.Float32BufferAttribute(shore, 1));
    geometry.setIndex(indices);
    geometry.computeBoundingSphere();
    return geometry;
  }

  shoreAt(x: number, z: number) { return sampleShore(this.mask, this.field, x, z); }

  /** Carves the bowl into the ground (scaled by `k` for the creation). */
  carve(ground: THREE.BufferGeometry, k = 1) {
    const box = { minX: LAKE_ZONE.minX - 0.6, maxX: LAKE_ZONE.maxX + 0.6, minZ: LAKE_ZONE.minZ - 0.6, maxZ: LAKE_ZONE.maxZ + 0.6 };
    carveRegion(ground, box, (x, z) => lakeDepth(this.shoreAt(x, z)) * k,
      (x, z) => k * THREE.MathUtils.clamp((this.shoreAt(x, z) + 1.4) / 1.6, 0, 1));
  }

  private addShore(assets: SceneAssets, avoid: (x: number, z: number) => boolean) {
    const rand = random(9137);
    const stones: THREE.Matrix4[] = [], reeds: THREE.Matrix4[] = [];
    const stoneColours: THREE.Color[] = [], reedColours: THREE.Color[] = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler();
    const { mask } = this;
    for (let r = 0; r < mask.rows; r++) for (let c = 0; c < mask.cols; c++) {
      const p = mask.centre(c, r);
      const jx = p.x + (rand() - 0.5) * mask.cell, jz = p.z + (rand() - 0.5) * mask.cell;
      const d = this.shoreAt(jx, jz);
      if (avoid(jx, jz)) continue;
      // Reeds in clumps along parts of the bank (bays more than the open south shore).
      if (d > -0.9 && d < 0.15 && lumpy(jx, jz) > 0.58 && rand() < 0.55) {
        const h = 0.4 + rand() * 0.5;
        reeds.push(new THREE.Matrix4().compose(new THREE.Vector3(jx, lakeDepth(d) - 0.02, jz),
          q.setFromEuler(e.set((rand() - 0.5) * 0.25, rand() * 6, (rand() - 0.5) * 0.25)).clone(), new THREE.Vector3(0.8 + rand() * 0.5, h, 0.8 + rand() * 0.5)));
        reedColours.push(new THREE.Color().setHSL(0.2 + rand() * 0.05, 0.4, 0.36 + rand() * 0.12));
      } else if (d > -0.6 && d < 0.35 && rand() < 0.12) {
        const size = 0.08 + rand() * 0.18;
        stones.push(new THREE.Matrix4().compose(new THREE.Vector3(jx, lakeDepth(d) + size * 0.2, jz),
          q.setFromEuler(e.set(rand(), rand() * 6, rand())).clone(), new THREE.Vector3(size * (1 + rand() * 0.6), size * 0.55, size)));
        stoneColours.push(new THREE.Color().setHSL(0.1, 0.05 + rand() * 0.05, 0.5 + rand() * 0.14));
      }
    }
    const stoneMesh = new THREE.InstancedMesh(assets.own(new THREE.IcosahedronGeometry(1, 0)),
      assets.own(applySnowCover(new THREE.MeshLambertMaterial({ flatShading: true }))), Math.max(1, stones.length));
    stoneMesh.count = stones.length;
    stones.forEach((m, i) => { stoneMesh.setMatrixAt(i, m); stoneMesh.setColorAt(i, stoneColours[i]); });
    stoneMesh.name = "seasons-lake-stones";
    const reed = new Parts();
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2;
      reed.cone(0.022, 1, "#ffffff", { p: [Math.cos(a) * 0.06, 0.5, Math.sin(a) * 0.06], r: [Math.sin(a) * 0.18, 0, Math.cos(a) * 0.18] }, 3);
    }
    reed.cyl(0.012, 0.012, 0.25, "#ffffff", { p: [0.02, 1.02, 0] }, 4);
    const reedMesh = new THREE.InstancedMesh(assets.own(reed.build()),
      assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }))), Math.max(1, reeds.length));
    reedMesh.count = reeds.length;
    reeds.forEach((m, i) => { reedMesh.setMatrixAt(i, m); reedMesh.setColorAt(i, reedColours[i]); });
    reedMesh.name = "seasons-lake-reeds";
    for (const mesh of [stoneMesh, reedMesh]) { mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); }
    this.group.add(stoneMesh, reedMesh);
    this.shoreThings = [stoneMesh, reedMesh];
  }
  private shoreThings: THREE.Object3D[] = [];

  /** Stones and reeds appear after the water (creation). */
  showShore(visible: boolean) { for (const o of this.shoreThings) o.visible = visible; }
}

/** Two light 3x3 blurs of the shore distance: the grid's corners become curves (the shape moves < 0.3 m). */
function smoothField(mask: LakeMask, field: Float32Array) {
  const W = mask.cols + 1, H = mask.rows + 1;
  let a = new Float32Array(field), b = new Float32Array(field.length);
  for (let pass = 0; pass < 2; pass++) {
    for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
      let sum = 0, n = 0;
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const rr = r + dr, cc = c + dc;
        if (rr < 0 || cc < 0 || rr >= H || cc >= W) continue;
        const w = dr || dc ? 1 : 2;
        sum += a[rr * W + cc] * w; n += w;
      }
      b[r * W + c] = sum / n;
    }
    [a, b] = [b, a];
  }
  return a;
}

function lumpy(x: number, z: number) {
  return 0.5 + 0.25 * Math.sin(x * 0.9 + z * 0.4) + 0.25 * Math.sin(z * 1.3 - x * 0.5);
}
