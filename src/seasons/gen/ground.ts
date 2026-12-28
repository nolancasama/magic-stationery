import * as THREE from "three";
import * as L from "../layout.ts";
import type { Rect } from "../../world/nav.ts";
import { outerHillHeight } from "../scenery.ts";
import { snowUniform } from "./snowCover.ts";
import { pathWear, type Path } from "../spring/land.ts";

const { lerp, smoothstep } = THREE.MathUtils;

function noise(x: number, z: number, seed: number) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const u = smoothstep(x - ix, 0, 1), v = smoothstep(z - iz, 0, 1);
  function corner(dx: number, dz: number) {
    let value = Math.imul(ix + dx, 374761393) ^ Math.imul(iz + dz, 668265263) ^ Math.imul(seed, 1274126177);
    value = Math.imul(value ^ (value >>> 13), 1274126177);
    return ((value ^ (value >>> 16)) >>> 0) / 4294967296;
  }
  return lerp(lerp(corner(0, 0), corner(1, 0), u), lerp(corner(0, 1), corner(1, 1), u), v);
}

function rectDistance(x: number, z: number, rect: Rect) {
  return Math.hypot(Math.max(rect.minX - x, 0, x - rect.maxX), Math.max(rect.minZ - z, 0, z - rect.maxZ));
}

/** Linear RGB multipliers retain the seasonal tint and wetness of the parent material. */
export function groundVariation(x: number, z: number, seed: number, paths?: readonly Path[]) {
  const broad = noise(x * 0.11, z * 0.11, seed);
  const tuft = noise(x * 0.52, z * 0.52, seed + 1);
  const fine = noise(x * 1.8, z * 1.8, seed + 2);
  const meadow = noise(x * 0.045 + 3, z * 0.045, seed + 3);
  const vergeDistance = Math.min(rectDistance(x, z, L.MAIN_ROAD), rectDistance(x, z, L.PAVEMENT));
  const verge = 1 - smoothstep(vergeDistance, 0.07, 0.62 + tuft * 0.38);
  const green = 0.33 * broad + 0.36 * tuft + 0.31 * verge;
  const value = 0.93 + (broad - 0.5) * 0.2 + (tuft - 0.5) * 0.13 + (fine - 0.5) * 0.08;
  const wear = pathWear(x, z, paths) * (0.62 + tuft * 0.12);
  // Large soft patches of warmer and cooler grass keep the open land from reading as one flat lawn.
  const warm = (meadow - 0.5) * 0.12;
  return [lerp(value - green * 0.17 + warm, 1.0, wear), lerp(value + green * 0.015 + warm * 0.3, 0.82, wear),
    lerp(value - green * 0.09 - warm * 0.4, 0.6, wear)] as const;
}

function sampleAxis(min: number, nearMin: number, nearMax: number, max: number, step: number) {
  const axis = [min];
  for (const [from, to, s] of [[min, nearMin, 2.6], [nearMin, nearMax, step], [nearMax, max, 2.6]]) {
    const segments = Math.ceil((to - from) / s);
    for (let i = 1; i <= segments; i++) axis.push(lerp(from, to, i / segments));
  }
  return axis;
}

/** Fine grid includes the source behind the northern hill, not just the visible valley mouth. */
// 2026-12-16: the fine grid reaches past the east festival grounds (paths, light pools and the lane are painted there).
export const FINE = { minX: L.LAND.minX - 4, maxX: L.BOUNDS.maxX + 2, minZ: -74, maxZ: L.LAND.maxZ + 1.5 };
/** The winter district's medium grid, west of FINE (2026-12-28). */
export const WEST = { minX: L.BOUNDS.minX - 4, maxX: FINE.minX - 0.3 } as const;

/**
 * One indexed surface. `aCarve` (metres down, scaled by the uCarve uniform) sinks the river channel and `aBank`
 * (0..1) tints the banks; both are zero until the river exists (`carveGround`).
 */
export function buildGroundGeometry(seed: number) {
  const { minX, maxX, minZ, maxZ } = L.TERRAIN;
  // 2026-12-28 winter: the west district (x -66…-30) gets a medium grid (0.75 m): flat snow, paths and the sledding
  // hill read well at that size, and it adds about a tenth of the town grid instead of a quarter.
  const west = sampleAxis(minX, WEST.minX, WEST.maxX, WEST.maxX, 0.75);
  const xs = [...west, ...sampleAxis(WEST.maxX, FINE.minX, FINE.maxX, maxX, 0.3).slice(1)];
  // The distant source needs enough longitudinal samples for a smooth channel, but not the town's 0.3 m grid.
  const zs = [...sampleAxis(minZ, FINE.minZ, L.LAND.minZ - 16, L.LAND.minZ - 16, 0.65),
    ...sampleAxis(L.LAND.minZ - 16, L.LAND.minZ - 16, FINE.maxZ, maxZ, 0.3).slice(1)];
  const positions: number[] = [], colors: number[] = [], indices: number[] = [];
  for (const z of zs) for (const x of xs) {
    const height = outerHillHeight(x, z);
    const color = groundVariation(x, z, seed);
    positions.push(x, height, z);
    colors.push(color[0] - height * 0.042, color[1] - height * 0.018, color[2] - height * 0.024);
  }
  for (let row = 0; row < zs.length - 1; row++) for (let col = 0; col < xs.length - 1; col++) {
    const i = row * xs.length + col;
    indices.push(i, i + xs.length, i + 1, i + 1, i + xs.length, i + xs.length + 1);
  }
  const mesh = new THREE.BufferGeometry();
  const count = positions.length / 3;
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  mesh.setAttribute("aCarve", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
  mesh.setAttribute("aBank", new THREE.Float32BufferAttribute(new Float32Array(count), 1));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  mesh.userData.seed = seed;
  return mesh;
}

/** Fills the channel depth and bank tint from a carve function (0 = level ground, negative = down). */
export function carveGround(geometry: THREE.BufferGeometry, carve: (x: number, z: number) => number, bank: (x: number, z: number) => number) {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const depth = geometry.getAttribute("aCarve") as THREE.BufferAttribute;
  const tint = geometry.getAttribute("aBank") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    // The fine grid, plus the east run-out (coarsely) past it.
    const x = position.getX(i), z = position.getZ(i);
    if (x < FINE.minX || z < FINE.minZ || z > FINE.maxZ) continue;
    const channel = carve(x, z);
    // Outside the town the channel must cut through any hill elevation as well as the level ground. 2026-12-15:
    // the channel now ends on the valley floor at the river's source, short of the northern hill, so no trench is
    // cut into the distant hill and no empty bed runs past the water; the ribbon beyond it stays buried.
    const sourceOpen = smoothstep(z, L.RIVER_SOURCE_Z - 3, L.RIVER_SOURCE_Z + 2);
    const source = 1 - smoothstep(z, L.LAND.minZ - 4, L.LAND.minZ);
    const cut = channel < 0 ? (-channel + position.getY(i) * source * smoothstep(-channel, 0, 0.2)) * sourceOpen : 0;
    depth.setX(i, cut);
    tint.setX(i, bank(x, z) * sourceOpen);
  }
  depth.needsUpdate = tint.needsUpdate = true;
  // Normals for the carved shape: computed once on a carved copy of the positions, then restored.
  const flat = Float32Array.from(position.array as Float32Array);
  for (let i = 0; i < position.count; i++) position.setY(i, flat[i * 3 + 1] - depth.getX(i));
  geometry.computeVertexNormals();
  (position.array as Float32Array).set(flat);
  position.needsUpdate = true;
}

/** Repaints path wear (e.g. the link to a new bridge) in a box, keeping the other colour terms. */
export function repaintPaths(geometry: THREE.BufferGeometry, paths: readonly Path[], box: Rect) {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const color = geometry.getAttribute("color") as THREE.BufferAttribute;
  const seed = geometry.userData.seed as number;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    const height = position.getY(i);
    const c = groundVariation(x, z, seed, paths);
    color.setXYZ(i, c[0] - height * 0.042, c[1] - height * 0.018, c[2] - height * 0.024);
  }
  color.needsUpdate = true;
}

/** Shader hook for the ground material: lowers carved vertices by uCarve and tints banks (damp earth, lush edge). */
export function applyCarve<M extends THREE.Material>(material: M, uniform: { value: number }): M {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uCarve = uniform;
    shader.uniforms.uCarveSnow = snowUniform;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aCarve;\nattribute float aBank;\nuniform float uCarve;\nvarying float vBank;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y -= aCarve * uCarve;\nvBank = aBank * uCarve;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vBank;\nuniform float uCarveSnow;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        // Lush green at the top of the bank, damp earth then dark wet stone toward the water. Snow sits
        // thinner on the slope, so in winter the top of the bank turns to bare earth, not green.
        vec3 lush = diffuseColor.rgb * mix(vec3(0.82, 1.02, 0.78), vec3(0.8, 0.74, 0.66), clamp(uCarveSnow, 0.0, 1.0));
        vec3 damp = vec3(0.36, 0.31, 0.24);
        vec3 wet = vec3(0.22, 0.22, 0.2);
        float b = clamp(vBank, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, lush, smoothstep(0.0, 0.25, b));
        diffuseColor.rgb = mix(diffuseColor.rgb, damp, smoothstep(0.3, 0.7, b));
        diffuseColor.rgb = mix(diffuseColor.rgb, wet, smoothstep(0.75, 1.0, b));`);
  };
  material.customProgramCacheKey = () => `${key.call(material)}|seasons-carve`;
  return material;
}

/**
 * Overwrites the carve and bank tint inside `box` only (the summer lake, 2026-12-13); the river's carve elsewhere is
 * kept. Normals are recomputed for the carved shape as in `carveGround`.
 */
export function carveRegion(geometry: THREE.BufferGeometry, box: Rect, carve: (x: number, z: number) => number, bank: (x: number, z: number) => number) {
  const position = geometry.getAttribute("position") as THREE.BufferAttribute;
  const depth = geometry.getAttribute("aCarve") as THREE.BufferAttribute;
  const tint = geometry.getAttribute("aBank") as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    if (x < box.minX || x > box.maxX || z < box.minZ || z > box.maxZ) continue;
    depth.setX(i, -carve(x, z));
    tint.setX(i, bank(x, z));
  }
  depth.needsUpdate = tint.needsUpdate = true;
  const flat = Float32Array.from(position.array as Float32Array);
  for (let i = 0; i < position.count; i++) position.setY(i, flat[i * 3 + 1] - depth.getX(i));
  geometry.computeVertexNormals();
  (position.array as Float32Array).set(flat);
  position.needsUpdate = true;
}
