import * as THREE from "three";
import { Parts } from "../../world/parts.ts";
import { BRIDGES, RIVER } from "../layout.ts";
import type { SceneAssets } from "../scenery.ts";
import { applySnowCover } from "./snowCover.ts";

// The terrain is flat at y = 0. Keep the surface above it and build the canal
// cross-section up inside the existing collision strip.
const WATER_Y = 0.026;
const BANK_RUNS = [
  [RIVER.minZ, BRIDGES[1].minZ],
  [BRIDGES[1].maxZ, BRIDGES[0].minZ],
  [BRIDGES[0].maxZ, RIVER.maxZ]
] as const;

function riverSurface(assets: SceneAssets, flowTime: { value: number }) {
  const width = RIVER.maxX - RIVER.minX;
  const length = RIVER.maxZ - RIVER.minZ;
  const material = assets.own(new THREE.MeshBasicMaterial({ color: "#346571" }));
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uCanalTime = flowTime;
    shader.uniforms.uCanalSize = { value: new THREE.Vector2(width, length) };
    shader.uniforms.uCanalGlint = { value: new THREE.Color("#80aeae") };
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vCanalUv;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvCanalUv = vec2(uv.x, 1.0 - uv.y);");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uCanalTime;
        uniform vec2 uCanalSize;
        uniform vec3 uCanalGlint;
        varying vec2 vCanalUv;

        float canalHash(vec2 p) {
          vec3 q = fract(vec3(p.xyx) * 0.1031);
          q += dot(q, q.yzx + 33.33);
          return fract((q.x + q.y) * q.z);
        }

        float canalNoise(vec2 p) {
          vec2 cell = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(canalHash(cell), canalHash(cell + vec2(1, 0)), f.x),
            mix(canalHash(cell + vec2(0, 1)), canalHash(cell + vec2(1, 1)), f.x), f.y);
        }
      `)
      .replace("#include <color_fragment>", `#include <color_fragment>
        // The UV longitudinal coordinate increases with world Z, so the
        // streaks and their small crosswise ripples travel downstream together.
        vec2 flow = vCanalUv * uCanalSize - vec2(0.0, uCanalTime * 0.58);
        float streaks = canalNoise(flow * vec2(6.2, 0.76));
        float ripple = sin(flow.y * 14.5 + streaks * 5.0 + flow.x * 2.7);
        float glint = smoothstep(0.78, 1.0, ripple) * smoothstep(0.43, 0.81, streaks);
        float shade = 0.88 + 0.24 * streaks;
        diffuseColor.rgb = mix(diffuseColor.rgb * shade, uCanalGlint, 0.4 * glint);
      `);
  };
  material.customProgramCacheKey = () => "seasons-canal-flow";
  const water = new THREE.Mesh(assets.own(new THREE.PlaneGeometry(width, length)), material);
  water.rotation.x = -Math.PI / 2;
  water.position.set((RIVER.minX + RIVER.maxX) / 2, WATER_Y, (RIVER.minZ + RIVER.maxZ) / 2);
  water.name = "seasons-canal-water";
  return water;
}

function bankSlope(parts: Parts, edge: number, inward: number, start: number, end: number) {
  const positions: number[] = [];
  const rise = (z: number) => 0.224 + 0.018 * Math.sin(2.4 * z) + 0.011 * Math.cos(6.2 * z);
  const segments = Math.ceil((end - start) / 0.53);
  for (let i = 0; i < segments; i++) {
    const z0 = THREE.MathUtils.lerp(start, end, i / segments);
    const z1 = THREE.MathUtils.lerp(start, end, (i + 1) / segments);
    const a = [edge, 0.013, z0], b = [edge + inward * 0.277, rise(z0), z0];
    const c = [edge, 0.013, z1], d = [edge + inward * 0.277, rise(z1), z1];
    positions.push(...(inward > 0 ? [...a, ...c, ...b, ...b, ...c, ...d] : [...a, ...b, ...c, ...b, ...d, ...c]));
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  parts.add(geometry, "#829453");
}

function stoneLining(parts: Parts, edge: number, inward: number, start: number, end: number) {
  const colours = ["#85867a", "#a2a097", "#929084", "#b2aa96"];
  for (const [row, size, y] of [[0, 0.63, 0.098], [1, 0.72, 0.211]] as const) {
    for (let z = start; z < end - 0.001;) {
      const index = Math.round((z - start) / size);
      const span = index === 0 ? size * (row ? 0.54 : 1) : size;
      const next = Math.min(end, z + span);
      const length = next - z;
      const uneven = row * (0.019 * Math.sin(z * 4.7) + 0.014 * Math.cos(z * 2));
      if (length > 0.036) {
        parts.box(0.143, 0.113 + uneven, length - 0.013, colours[(index * 5 + row) % colours.length], {
          p: [edge + inward * (0.252 + 0.016 * Math.sin(z * 7.1)), y + uneven, (z + next) / 2]
        });
      }
      z = next;
    }
  }
  parts.box(0.16, 0.202, end - start, "#625f53", {
    p: [edge + inward * 0.214, 0.119, (start + end) / 2]
  });
}

function bridges(parts: Parts) {
  for (const bridge of BRIDGES) {
    const width = bridge.maxX - bridge.minX;
    const depth = bridge.maxZ - bridge.minZ;
    const x = (bridge.minX + bridge.maxX) / 2;
    parts.box(width, 0.11, depth, "#a8a9a0", { p: [x, -0.009, (bridge.minZ + bridge.maxZ) / 2] });
    for (const z of [bridge.minZ, bridge.maxZ]) {
      parts.box(width, 0.13, 0.13, "#9d9986", { p: [x, 0.065, z] });
      parts.box(width - 0.09, 0.067, 0.132, "#877864", { p: [x, 0.505, z] });
      parts.box(width - 0.045, 0.036, 0.158, "#d2c5aa", { p: [x, 0.555, z] });
      parts.box(width - 0.16, 0.05, 0.074, "#ae9d7e", { p: [x, 0.207, z] });
      for (let i = 0; i <= 12; i++) {
        const px = x + (i / 12 - 0.5) * (width - 0.21);
        if (i % 3 === 0) {
          parts.box(0.113, 0.47, 0.14, "#776f5c", { p: [px, 0.319, z] });
          parts.box(0.155, 0.048, 0.166, "#b5ad99", { p: [px, 0.58, z] });
        } else {
          parts.box(0.039, 0.278, 0.058, "#a09075", { p: [px, 0.343, z] });
        }
      }
    }
  }
}

function bankCluster() {
  const cluster = new Parts();
  for (const [i, x] of [-0.084, -0.034, 0.022, 0.068].entries()) {
    const height = [0.30, 0.54, 0.42, 0.36][i];
    const r: [number, number, number] = [0.08 * (i - 2), 0, 0.2 * (1.5 - i)];
    cluster.cone(0.027, height, i % 2 ? "#718549" : "#a1a257", { p: [x, height / 2, x * 0.5], r }, 4);
    if (i === 1 || i === 3) {
      cluster.cyl(0.022, 0.025, 0.116, "#765f42", { p: [x - r[2] * height / 2, height + 0.005, 0], r }, 5);
    }
  }
  cluster.add(new THREE.IcosahedronGeometry(1, 0), "#798681", { p: [0.04, 0.015, 0.19], s: [0.18, 0.082, 0.21] });
  cluster.add(new THREE.IcosahedronGeometry(1, 0), "#a19b8e", { p: [-0.10, 0.012, -0.15], s: [0.10, 0.055, 0.13] });
  return cluster.build();
}

function bankDetails(root: THREE.Group, assets: SceneAssets) {
  const spots: { x: number; z: number; size: number }[] = [];
  for (const inward of [-1, 1]) {
    const edge = inward > 0 ? RIVER.minX : RIVER.maxX;
    for (const [start, end] of BANK_RUNS) {
      const endZ = Math.min(end - 0.51, 22);
      for (let z = Math.max(start + 0.58, -36) + (inward > 0 ? 0.87 : 0); z < endZ;) {
        const variation = 0.5 + 0.5 * Math.sin(z * 5.2 + inward);
        spots.push({ x: edge + inward * (0.37 + variation * 0.2), z, size: 0.72 + variation * 0.49 });
        z += 0.69 + variation * 1.42;
      }
    }
  }

  const clusters = assets.own(new THREE.InstancedMesh(assets.own(bankCluster()), assets.own(applySnowCover(
    new THREE.MeshLambertMaterial({ vertexColors: true })
  )), spots.length));
  const transform = new THREE.Object3D();
  for (const [i, { x, z, size }] of spots.entries()) {
    transform.position.set(x, WATER_Y, z);
    transform.rotation.y = i * 2.4;
    transform.scale.setScalar(size);
    transform.updateMatrix();
    clusters.setMatrixAt(i, transform.matrix);
  }
  clusters.computeBoundingSphere();
  clusters.name = "seasons-canal-reeds-and-stones";
  root.add(clusters);
}

export function buildRiver(parts: Parts, root: THREE.Group, assets: SceneAssets, flowTime: { value: number }) {
  for (const [start, end] of BANK_RUNS) {
    for (const [edge, inward] of [[RIVER.minX, 1], [RIVER.maxX, -1]]) {
      bankSlope(parts, edge, inward, start, end);
      stoneLining(parts, edge, inward, start, end);
    }
  }
  bridges(parts);
  root.add(riverSurface(assets, flowTime));
  bankDetails(root, assets);
}
