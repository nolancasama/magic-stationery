import * as THREE from "three";
import type { Rect } from "../../world/nav.ts";
import * as L from "../layout.ts";
import { outerHillHeight } from "../scenery.ts";

const { lerp, smoothstep } = THREE.MathUtils;

type Walkway = readonly [readonly [number, number], readonly [number, number], number];
// Only the exposed gaps between existing surfaces need wear. Stops short of the lots themselves.
const WALKWAYS: readonly Walkway[] = [
  ...L.HOUSE_LOTS.flatMap((lot): Walkway[] => {
    const x = (lot.minX + lot.maxX) / 2;
    const front = [x, lot.maxZ] as const;
    return lot.maxZ < L.HIGH_ROAD.minZ
      ? [[front, [x + 0.16, L.HIGH_ROAD.minZ], 0.46]]
      : [[front, [x + 0.28, 2.52], 0.48],
        [[x, lot.minZ], [x + 0.16, L.HIGH_ROAD.maxZ], 0.42]];
  }),
  [[-13.1, 2.52], [-1.35, 2.66], 0.62],
  [[-1.35, 2.66], [0, L.MAIN_ROAD.minZ], 0.62],
  [[5.6, L.PARK.maxZ], [5.6, L.HIGH_ROAD.minZ], 0.51],
  [[5.6, L.HIGH_ROAD.maxZ], [5.6, L.FESTIVAL_SQUARE.minZ], 0.57],
  [[5.6, L.FESTIVAL_SQUARE.maxZ], [5.6, L.MAIN_ROAD.minZ], 0.58]
];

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

function wearAt(x: number, z: number, roughness: number) {
  let wear = 0;
  for (const [[ax, az], [bx, bz], width] of WALKWAYS) {
    const dx = bx - ax, dz = bz - az;
    const along = THREE.MathUtils.clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const distance = Math.hypot(x - ax - along * dx, z - az - along * dz);
    wear = Math.max(wear, 1 - smoothstep(distance, width * 0.21, width * (0.73 + roughness * 0.55)));
  }
  return wear;
}

/** Linear RGB multipliers retain the seasonal tint and wetness of the parent material. */
export function groundVariation(x: number, z: number, seed: number) {
  const broad = noise(x * 0.13, z * 0.13, seed);
  const tuft = noise(x * 0.52, z * 0.52, seed + 1);
  const fine = noise(x * 1.8, z * 1.8, seed + 2);
  const vergeDistance = Math.min(...L.ROADS.map((road) => rectDistance(x, z, road)), rectDistance(x, z, L.PAVEMENT));
  const verge = 1 - smoothstep(vergeDistance, 0.07, 0.62 + tuft * 0.38);
  const green = 0.33 * broad + 0.36 * tuft + 0.31 * verge;
  const value = 0.92 + (broad - 0.5) * 0.23 + (tuft - 0.5) * 0.14 + (fine - 0.5) * 0.085;
  const wear = wearAt(x, z, tuft) * 0.68;
  return [lerp(value - green * 0.17, 0.99, wear), lerp(value + green * 0.015, 0.81, wear),
    lerp(value - green * 0.09, 0.60, wear)] as const;
}

function sampleAxis(min: number, nearMin: number, nearMax: number, max: number) {
  const axis = [min];
  for (const [from, to, step] of [[min, nearMin, 2.6], [nearMin, nearMax, 0.26], [nearMax, max, 2.6]]) {
    const segments = Math.ceil((to - from) / step);
    for (let i = 1; i <= segments; i++) axis.push(lerp(from, to, i / segments));
  }
  return axis;
}

/** One indexed surface. The fine grid resolves footpaths; the coarse perimeter carries rolling fields. */
export function buildGroundGeometry(seed: number) {
  const { minX, maxX, minZ, maxZ } = L.TERRAIN;
  const xs = sampleAxis(minX, L.BOUNDS.minX, L.BOUNDS.maxX, maxX);
  const zs = sampleAxis(minZ, L.BOUNDS.minZ, L.BOUNDS.maxZ, maxZ);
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
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  mesh.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  return mesh;
}
