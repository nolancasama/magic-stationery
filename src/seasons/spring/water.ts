import * as THREE from "three";
import { Parts } from "../../world/parts.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import type { SceneAssets } from "../scenery.ts";
import { BANK, WATER_Y, type RiverShape } from "./river.ts";

/** Water reaches this far past the half-width so it meets the carved bank everywhere (see RiverShape.carve). */
const SPILL = 0.62;
const ACROSS = 6;

/**
 * The river's water: one ribbon, one draw call. uv.x = metres downstream, uv.y = -1…1 across.
 * Flow streaks and ripples scroll downstream, the shallows lighten toward the banks with a broken foam line,
 * glints sparkle. `fill` (metres from the source) cuts the ribbon for the creation cinematic, with a frothy front.
 */
export function riverMaterial(time: { value: number }, fill: { value: number }) {
  const material = new THREE.MeshLambertMaterial({ color: "#3f8c98" });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRiverTime = time;
    shader.uniforms.uRiverFill = fill;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec2 vRiver;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRiver = uv;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uRiverTime;
        uniform float uRiverFill;
        varying vec2 vRiver;
        float rHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float rNoise(vec2 p) {
          vec2 c = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rHash(c), rHash(c + vec2(1, 0)), f.x), mix(rHash(c + vec2(0, 1)), rHash(c + vec2(1, 1)), f.x), f.y);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float across = abs(vRiver.y);
        float t = uRiverTime;
        // The current is fastest mid-stream.
        float speed = 0.85 * (1.0 - across * across * 0.6);
        vec2 flow = vec2(vRiver.x - t * speed, vRiver.y * 2.3);
        float streak = rNoise(flow * vec2(0.9, 2.6)) * 0.6 + rNoise(flow * vec2(2.3, 5.2) + 7.0) * 0.4;
        float ripple = sin(flow.x * 7.0 + streak * 6.0 + vRiver.y * 3.0);
        vec3 deep = vec3(0.13, 0.36, 0.42), shallow = vec3(0.36, 0.63, 0.62), sky = vec3(0.78, 0.9, 0.93);
        vec3 water = mix(deep, shallow, smoothstep(0.2, 0.95, across) * 0.85 + (streak - 0.5) * 0.18);
        float glint = smoothstep(0.86, 1.0, ripple) * smoothstep(0.55, 0.85, streak) * (1.0 - across * 0.7);
        water = mix(water, sky, glint * 0.55);
        float foamEdge = smoothstep(0.78, 0.95, across + (rNoise(flow * vec2(3.0, 9.0)) - 0.5) * 0.18);
        water = mix(water, vec3(0.9, 0.95, 0.93), foamEdge * 0.55);
        // Creation: water only up to the front, which froths.
        float front = uRiverFill - vRiver.x + (rNoise(vec2(vRiver.y * 4.0, t * 3.0)) - 0.5) * 0.9;
        if (front < 0.0) discard;
        water = mix(vec3(0.93, 0.97, 0.96), water, smoothstep(0.0, 1.6, front));
        diffuseColor.rgb = water;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.28;`);
  };
  material.customProgramCacheKey = () => "seasons-river-water";
  return material;
}

function ribbon(shape: RiverShape) {
  const positions: number[] = [], uvs: number[] = [], indices: number[] = [];
  const pts = shape.points;
  for (const p of pts) {
    const reach = p.width / 2 + SPILL;
    for (let j = 0; j <= ACROSS; j++) {
      const v = j / ACROSS * 2 - 1;
      positions.push(p.x + p.nx * reach * v, WATER_Y, p.z + p.nz * reach * v);
      uvs.push(p.s, v);
    }
  }
  const row = ACROSS + 1;
  for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < ACROSS; j++) {
    const a = i * row + j;
    indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(positions.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}

function random(seed: number) {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Built once per river: water ribbon, bank stones and reeds (two instanced draws), all revealed by `reveal`. */
export class RiverView {
  readonly group = new THREE.Group();
  readonly fill = { value: 1e4 };
  private readonly stones: THREE.InstancedMesh;
  private readonly reeds: THREE.InstancedMesh;
  private readonly stoneMatrices: THREE.Matrix4[] = [];
  private readonly reedMatrices: THREE.Matrix4[] = [];
  private shown = -1;

  constructor(readonly shape: RiverShape, assets: SceneAssets, time: { value: number }, avoid: (x: number, z: number) => boolean) {
    this.group.name = "seasons-river";
    const water = new THREE.Mesh(assets.own(ribbon(shape)), assets.own(riverMaterial(time, this.fill)));
    water.name = "seasons-river-water";
    water.renderOrder = -1;
    this.group.add(water);

    const rand = random(4711);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), e = new THREE.Euler();
    const stoneColours: THREE.Color[] = [], reedColours: THREE.Color[] = [];
    for (let i = 0; i < shape.points.length; i += 2) {
      const p = shape.points[i];
      if (p.z < -38) continue;
      for (const side of [1, -1]) {
        // Stones: in the shallows and on the lower bank, clustered (some reaches bare).
        if (Math.sin(p.s * 0.23 + side * 2) > -0.2 && rand() < 0.55) {
          const d = p.width / 2 + 0.05 + rand() * 0.55;
          const x = p.x + p.nx * d * side, z = p.z + p.nz * d * side;
          if (!avoid(x, z)) {
            const size = 0.09 + rand() * 0.2;
            const y = shape.carve(x, z) + size * 0.25;
            this.stoneMatrices.push(m.compose(s.set(x, y, z), q.setFromEuler(e.set(rand(), rand() * 6, rand())),
              s.clone().set(size * (1 + rand() * 0.6), size * 0.6, size)).clone());
            m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
            stoneColours.push(new THREE.Color().setHSL(0.1, 0.05 + rand() * 0.05, 0.48 + rand() * 0.14));
          }
        }
        // Reeds: tufts on the bank top, denser on outer bends, never on the bridge or picnic front.
        if (rand() < 0.42) {
          const d = p.width / 2 + BANK * (0.45 + rand() * 0.6);
          const x = p.x + p.nx * d * side, z = p.z + p.nz * d * side;
          if (!avoid(x, z)) {
            const h = 0.35 + rand() * 0.45;
            this.reedMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, shape.carve(x, z) - 0.02, z),
              q.setFromEuler(e.set((rand() - 0.5) * 0.25, rand() * 6, (rand() - 0.5) * 0.25)).clone(),
              new THREE.Vector3(0.8 + rand() * 0.5, h, 0.8 + rand() * 0.5)));
            reedColours.push(new THREE.Color().setHSL(0.21 + rand() * 0.05, 0.38, 0.38 + rand() * 0.12));
          }
        }
      }
    }
    const stoneGeometry = assets.own(new THREE.IcosahedronGeometry(1, 0));
    this.stones = new THREE.InstancedMesh(stoneGeometry, assets.own(applySnowCover(new THREE.MeshLambertMaterial({ flatShading: true }))), this.stoneMatrices.length);
    this.stones.name = "seasons-river-stones";
    stoneColours.forEach((c, i) => this.stones.setColorAt(i, c));
    const reed = new Parts();
    for (let k = 0; k < 5; k++) {
      const a = k / 5 * Math.PI * 2;
      reed.cone(0.022, 1, "#ffffff", { p: [Math.cos(a) * 0.06, 0.5, Math.sin(a) * 0.06], r: [Math.sin(a) * 0.18, 0, Math.cos(a) * 0.18] }, 3);
    }
    reed.cyl(0.012, 0.012, 0.25, "#ffffff", { p: [0.02, 1.02, 0] }, 4);
    const reedGeometry = assets.own(reed.build());
    this.reeds = new THREE.InstancedMesh(reedGeometry, assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }))), this.reedMatrices.length);
    this.reeds.name = "seasons-river-reeds";
    reedColours.forEach((c, i) => this.reeds.setColorAt(i, c));
    this.group.add(this.stones, this.reeds);
    this.reveal(1);
  }

  private clear: { x: number; z: number; r: number } | null = null;

  /** No stones or reeds within `r` of a point (the bridge, once its place is known). */
  clearAround(at: { x: number; z: number }, r: number) {
    this.clear = { x: at.x, z: at.z, r };
    const shown = Math.max(0, this.shown);
    this.shown = -1;
    this.reveal(shown);
  }

  /** 0 hides stones and reeds, 1 shows them (they pop up downstream with the reveal). */
  reveal(amount: number) {
    if (amount === this.shown) return;
    this.shown = amount;
    const clear = this.clear;
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const [mesh, list] of [[this.stones, this.stoneMatrices], [this.reeds, this.reedMatrices]] as const) {
      list.forEach((matrix, i) => {
        matrix.decompose(p, q, s);
        let k = THREE.MathUtils.clamp(amount * 1.6 - (i / list.length) * 0.6, 0, 1);
        if (clear && Math.hypot(p.x - clear.x, p.z - clear.z) < clear.r) k = 0;
        mesh.setMatrixAt(i, m.compose(p, q, s.multiplyScalar(Math.max(0.001, 1 - (1 - k) ** 3))));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}
