import * as THREE from "three";
import { Parts } from "../../world/parts.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import type { SceneAssets } from "../scenery.ts";
import { RIVER_SOURCE_Z } from "../layout.ts";
import { BANK, WATER_Y, type RiverShape } from "./river.ts";
import { FRONT_ACROSS, FRONT_ROWS, FRONT_UNDERLAP, FRONT_WAKE, FRONT_WALL_OVERLAP, RIVER_FRONT_GLSL, WATER_SPILL,
  riverFrontIndices, riverFrontProfile, writeRiverFront, writeRiverFrontNormals } from "./waterFront.ts";

/** Water reaches this far past the half-width so it meets the carved bank everywhere (see RiverShape.carve). */
const SPILL = WATER_SPILL;
const ACROSS = 6;
/** Spray droplets at the creation front. */
const SPRAY = 90;

/**
 * The river's water: one ribbon, one draw call. uv.x = metres downstream, uv.y = -1…1 across.
 * Flow streaks and ripples scroll downstream, the shallows lighten toward the banks with a broken foam line,
 * glints sparkle. `fill` (metres from the source) cuts the ribbon for the creation cinematic, with a frothy front.
 */
export function riverMaterial(time: { value: number }, fill: { value: number }, rush: { value: number } = { value: 0 },
  frontActive: { value: number } = { value: 0 }, frontTime: { value: number } = time) {
  const material = new THREE.MeshLambertMaterial({ color: "#3f8c98" });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRiverTime = time;
    shader.uniforms.uRiverFill = fill;
    shader.uniforms.uRiverRush = rush;
    shader.uniforms.uRiverFrontActive = frontActive;
    shader.uniforms.uRiverFrontTime = frontTime;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aBend;\nattribute float aHalfWidth;\nvarying vec2 vRiver;\nvarying float vBend;\nvarying float vHalfWidth;")
      .replace("#include <uv_vertex>", "#include <uv_vertex>\nvRiver = uv;\nvBend = aBend;\nvHalfWidth = aHalfWidth;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>
        uniform float uRiverTime;
        uniform float uRiverFill;
        uniform float uRiverRush;
        uniform float uRiverFrontActive;
        uniform float uRiverFrontTime;
        varying vec2 vRiver;
        varying float vBend;
        varying float vHalfWidth;
        ${RIVER_FRONT_GLSL}
        float rHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        float rNoise(vec2 p) {
          vec2 c = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(rHash(c), rHash(c + vec2(1, 0)), f.x), mix(rHash(c + vec2(0, 1)), rHash(c + vec2(1, 1)), f.x), f.y);
        }`)
      .replace("#include <color_fragment>", `#include <color_fragment>
        float across = abs(vRiver.y);
        float t = uRiverTime;
        float rush = uRiverRush;
        // The current is fastest mid-stream, and races while the new river rushes in.
        float speed = 0.85 * (1.0 - across * across * 0.6) * (1.0 + rush * 1.8);
        vec2 flow = vec2(vRiver.x - t * speed, vRiver.y * 2.3);
        float streak = rNoise(flow * vec2(0.9, 2.6)) * 0.6 + rNoise(flow * vec2(2.3, 5.2) + 7.0) * 0.4;
        float ripple = sin(flow.x * 7.0 + streak * 6.0 + vRiver.y * 3.0);
        vec3 deep = vec3(0.13, 0.36, 0.42), shallow = vec3(0.36, 0.63, 0.62), sky = vec3(0.78, 0.9, 0.93);
        vec3 water = mix(deep, shallow, smoothstep(0.2, 0.95, across) * 0.85 + (streak - 0.5) * 0.18);
        float glint = smoothstep(0.86, 1.0, ripple) * smoothstep(0.55, 0.85, streak) * (1.0 - across * 0.7);
        water = mix(water, sky, glint * 0.55);
        float foamEdge = smoothstep(0.78, 0.95, across + (rNoise(flow * vec2(3.0, 9.0)) - 0.5) * 0.18);
        water = mix(water, vec3(0.9, 0.95, 0.93), foamEdge * 0.55);
        // Rush and bends (2026-12-15): churning white streaks race downstream and the banks froth, more on bends;
        // all of it settles with uRiverRush after the fill, leaving only the bends' gentle bank foam.
        float bend = abs(vBend);
        float churn = rNoise(flow * vec2(1.6, 4.0) + vec2(0.0, t * 2.0));
        float streaks = smoothstep(0.6, 0.88, rNoise(flow * vec2(0.35, 7.5) + 3.0)) * (0.55 + 0.45 * churn);
        float bankFroth = smoothstep(0.62 - bend * 0.22, 0.93, across + (churn - 0.5) * 0.35);
        float white = streaks * (rush * 0.55 + bend * 0.12) + bankFroth * (rush * 0.5 + bend * 0.22);
        water = mix(water, vec3(0.92, 0.97, 0.96), clamp(white, 0.0, 0.85));
        // Creation: water only up to a ragged front that churns into a long band of froth and bubbles.
        float frontWidth = (vHalfWidth + ${FRONT_WALL_OVERLAP}) / (vHalfWidth + ${WATER_SPILL});
        float frontV = uRiverFrontActive > 0.5 ? clamp(vRiver.y / frontWidth, -1.0, 1.0) : vRiver.y;
        float jag = riverFrontOffset(frontV, uRiverFrontTime);
        float front = uRiverFill - vRiver.x + jag;
        // While filling, the mesh replaces the last metres, including real troughs below WATER_Y. A short
        // hidden underlap at its calm tail seals the join without coplanar triangles or a flat ribbon in troughs.
        float cutback = uRiverFrontActive * ${FRONT_WAKE - FRONT_UNDERLAP};
        if (front < cutback) discard;
        float froth = 1.0 - smoothstep(0.0, 1.6 + rush * 2.6, front);
        float bubbles = smoothstep(0.4, 0.7, rNoise(vec2(vRiver.x * 3.2 - t * 5.0, vRiver.y * 6.0)));
        water = mix(water, vec3(0.95, 0.98, 0.97), froth * mix(1.0, 0.55 + 0.45 * bubbles, smoothstep(0.2, 0.9, 1.0 - froth)));
        diffuseColor.rgb = water;`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * 0.28;`);
  };
  material.customProgramCacheKey = () => "seasons-river-water";
  return material;
}

/**
 * The creation front's arc length over time through (seconds, s) keys: a monotone cubic (Fritsch–Carlson), so the
 * water never runs back and its speed changes smoothly where the keys slow it for the admire shot.
 */
/**
 * (seconds, s) keys for the creation fill (2026-12-15 second pass, DESIGN_DECISIONS "Plan review: spring cinematic,
 * arrival and environmental refinements"): from the source down the empty trench to the low rush camera at
 * `rushAt` (shot 1 holds until it gets there), on past Haru and the child at `at` (shot 2), then downstream to
 * `end`. Durations follow the distances at set speeds, bounded, so every river fills at the same brisk pace
 * (the 12-14 fill slowed to 3.75 m/s past the two and took 8.6 s).
 */
export function riverFillKeys(start: number, rushAt: number, at: number, end: number): [number, number][] {
  const span = (from: number, to: number, speed: number, min: number, max: number) =>
    Math.min(max, Math.max(min, Math.abs(to - from) / speed));
  const keys: [number, number][] = [[0, start]];
  const push = (s: number, seconds: number) => {
    const [t, last] = keys[keys.length - 1];
    keys.push([t + seconds, Math.max(s, last + 0.5)]);
  };
  push(rushAt - 4, span(start, rushAt - 4, 9.5, 1.8, 3.2));
  // The last metres at the low camera: the water rushes at the lens.
  push(rushAt + 1.5, 0.6);
  push(at + 1.5, span(rushAt + 1.5, at + 1.5, 7, 0.9, 1.8));
  push(end, span(at + 1.5, end, 13, 1.6, 3.2));
  return keys;
}

/**
 * Has the filling river's front passed arc length `s`? (2026-12-15 third pass.) While the trench is still being
 * carved there is no front yet: that is "not yet", never "done". The old wait treated a null front as finished, so
 * the low rush shot cut away during the carve before any water came. Once the fill is over (settling, or no
 * animated build at all) there is nothing left to wait for.
 */
export function frontPassed(phase: "idle" | "carving" | "filling" | "settling", front: number | null, s: number) {
  if (phase === "carving") return false;
  if (phase === "filling") return front != null && front >= s;
  return true;
}

export function riverFrontCurve(keys: readonly (readonly [number, number])[]) {
  const n = keys.length, slope: number[] = [], tangent: number[] = new Array(n).fill(0);
  for (let i = 0; i + 1 < n; i++) slope.push((keys[i + 1][1] - keys[i][1]) / Math.max(1e-6, keys[i + 1][0] - keys[i][0]));
  tangent[0] = slope[0]; tangent[n - 1] = slope[n - 2];
  for (let i = 1; i + 1 < n; i++) tangent[i] = slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  for (let i = 0; i + 1 < n; i++) {
    if (slope[i] === 0) { tangent[i] = tangent[i + 1] = 0; continue; }
    const a = tangent[i] / slope[i], b = tangent[i + 1] / slope[i], h = a * a + b * b;
    if (h > 9) { const k = 3 / Math.sqrt(h); tangent[i] = k * a * slope[i]; tangent[i + 1] = k * b * slope[i]; }
  }
  return (t: number) => {
    if (t <= keys[0][0]) return keys[0][1];
    if (t >= keys[n - 1][0]) return keys[n - 1][1];
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const [t0, s0] = keys[i], [t1, s1] = keys[i + 1], h = t1 - t0, u = (t - t0) / h;
    const h00 = 2 * u ** 3 - 3 * u ** 2 + 1, h10 = u ** 3 - 2 * u ** 2 + u, h01 = -2 * u ** 3 + 3 * u ** 2, h11 = u ** 3 - u ** 2;
    return h00 * s0 + h10 * h * tangent[i] + h01 * s1 + h11 * h * tangent[i + 1];
  };
}

/** Signed bend per river point (about −1…1): how sharply the channel turns there. */
export function riverBends(shape: RiverShape) {
  const pts = shape.points;
  return pts.map((_, i) => {
    const a = pts[Math.max(0, i - 3)], b = pts[Math.min(pts.length - 1, i + 3)];
    const ds = b.s - a.s;
    if (ds <= 0) return 0;
    const turn = Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz);
    return Math.max(-1, Math.min(1, (turn / ds) * 5));
  });
}

function ribbon(shape: RiverShape) {
  const positions: number[] = [], uvs: number[] = [], bends: number[] = [], widths: number[] = [], indices: number[] = [];
  const pts = shape.points, bend = riverBends(shape);
  pts.forEach((p, i) => {
    const reach = p.width / 2 + SPILL;
    for (let j = 0; j <= ACROSS; j++) {
      const v = j / ACROSS * 2 - 1;
      positions.push(p.x + p.nx * reach * v, WATER_Y, p.z + p.nz * reach * v);
      uvs.push(p.s, v);
      bends.push(bend[i]);
      widths.push(p.width / 2);
    }
  });
  const row = ACROSS + 1;
  for (let i = 0; i + 1 < pts.length; i++) for (let j = 0; j < ACROSS; j++) {
    const a = i * row + j;
    indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(new Float32Array(positions.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("aBend", new THREE.Float32BufferAttribute(bends, 1));
  geometry.setAttribute("aHalfWidth", new THREE.Float32BufferAttribute(widths, 1));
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
  /** 1 while the new river rushes in, easing to 0 as it settles (2026-12-15). */
  readonly rush = { value: 0 };
  /** Arc length where the water springs from the valley floor. */
  readonly head: number;
  private readonly stones: THREE.InstancedMesh;
  private readonly reeds: THREE.InstancedMesh;
  private readonly stoneMatrices: THREE.Matrix4[] = [];
  private readonly reedMatrices: THREE.Matrix4[] = [];
  /** The first stones are the boulders around the source; they never hide. */
  private readonly headStones: number;
  private readonly splash: THREE.Points;
  private readonly drops: { x: number; y: number; z: number; vx: number; vy: number; vz: number }[] = [];
  private readonly frontActive = { value: 0 };
  private readonly frontTime = { value: 0 };
  private disposed = false;
  private rolling: {
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
    profile: Float32Array; positions: Float32Array; colours: Float32Array; normals: Float32Array; indices: Uint16Array;
  } | null = null;
  private shown = -1;

  constructor(readonly shape: RiverShape, assets: SceneAssets, time: { value: number }, avoid: (x: number, z: number) => boolean) {
    this.group.name = "seasons-river";
    const water = new THREE.Mesh(assets.own(ribbon(shape)), assets.own(riverMaterial(time, this.fill, this.rush, this.frontActive, this.frontTime)));
    water.name = "seasons-river-water";
    water.renderOrder = -1;
    this.group.add(water);

    const rand = random(4711);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), e = new THREE.Euler();
    const stoneColours: THREE.Color[] = [], reedColours: THREE.Color[] = [];
    // The source: the water wells up in a pool where the carved bed meets the valley floor; a ring of mossy
    // boulders on its upstream side hides where it comes from.
    const head = shape.points.find((p) => p.z > RIVER_SOURCE_Z - 1.4) ?? shape.points[0];
    this.head = head.s;
    for (let k = 0; k < 11; k++) {
      const a = (k / 10 - 0.5) * Math.PI * 1.25, reach = head.width / 2 + 0.25 + rand() * 0.35;
      // Fan across the upstream side: -tangent is upstream, the normal is across.
      const x = head.x - head.tx * Math.cos(a) * reach * 0.8 + head.nx * Math.sin(a) * reach;
      const z = head.z - head.tz * Math.cos(a) * reach * 0.8 + head.nz * Math.sin(a) * reach;
      const size = 0.38 + rand() * 0.42 + (Math.abs(a) < 0.5 ? 0.18 : 0);
      this.stoneMatrices.push(new THREE.Matrix4().compose(new THREE.Vector3(x, size * 0.12 - 0.06, z),
        new THREE.Quaternion().setFromEuler(e.set(rand() * 0.4, rand() * 6, rand() * 0.4)),
        new THREE.Vector3(size * (1 + rand() * 0.4), size * 0.7, size)));
      stoneColours.push(new THREE.Color().setHSL(0.17 + rand() * 0.05, 0.12 + rand() * 0.08, 0.4 + rand() * 0.1));
    }
    this.headStones = this.stoneMatrices.length;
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
    // Spray thrown up by the advancing front: one small point cloud, drawn only while the river rushes in.
    const spray = new THREE.BufferGeometry();
    spray.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(SPRAY * 3), 3));
    this.splash = new THREE.Points(assets.own(spray), assets.own(new THREE.PointsMaterial({
      color: "#f2fbfb", size: 0.13, transparent: true, opacity: 0.85, depthWrite: false
    })));
    this.splash.name = "seasons-river-spray";
    this.splash.frustumCulled = false;
    this.splash.visible = false;
    for (let i = 0; i < SPRAY; i++) this.drops.push({ x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0 });
    this.group.add(this.splash);
    this.reveal(1);
  }

  /** Temporary resources belong to the fill, not SceneAssets; restored rivers never allocate them. */
  beginFront(time: number) {
    if (this.disposed) return;
    this.endFront();
    const count = FRONT_ROWS * (FRONT_ACROSS + 1) * 3;
    const positions = new Float32Array(count), colours = new Float32Array(count), normals = new Float32Array(count);
    const indices = riverFrontIndices(), profile = riverFrontProfile();
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("color", new THREE.BufferAttribute(colours, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute("normal", new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    const material = new THREE.MeshLambertMaterial({
      vertexColors: true, side: THREE.DoubleSide, emissive: "#123139", emissiveIntensity: 0.12,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "seasons-river-rolling-front";
    mesh.frustumCulled = false;
    this.rolling = { mesh, positions, colours, normals, indices, profile };
    this.group.add(mesh);
    this.frontActive.value = 1;
    this.updateFront(time, 1);
  }

  /** Reads the same fill uniform as the ribbon. Updates only existing buffers; never resurrects a cleared front. */
  updateFront(time: number, strength: number) {
    const front = this.rolling;
    if (!front) return;
    // Pin the shader's edge phase to this update, even if the world's flow clock ticks later in the frame.
    this.frontTime.value = time;
    writeRiverFront(this.shape, this.fill.value, time, strength, front.profile, front.positions, front.colours);
    writeRiverFrontNormals(front.positions, front.indices, front.normals);
    front.mesh.geometry.getAttribute("position").needsUpdate = true;
    front.mesh.geometry.getAttribute("color").needsUpdate = true;
    front.mesh.geometry.getAttribute("normal").needsUpdate = true;
  }

  endFront() {
    this.frontActive.value = 0;
    if (!this.rolling) return;
    this.rolling.mesh.removeFromParent();
    this.rolling.mesh.geometry.dispose();
    this.rolling.mesh.material.dispose();
    this.rolling = null;
  }

  /** SceneAssets owns the persistent scenery; only the temporary front needs immediate teardown here. */
  dispose() {
    this.disposed = true;
    this.endFront();
  }

  /**
   * Advance the front's spray (call every frame while filling). Drops leap from the ragged front line and from
   * the banks just behind it, arc and fall back; `strength` 0 lets the last ones land and hides the cloud.
   */
  spray(dt: number, front: number, strength: number) {
    const position = this.splash.geometry.getAttribute("position") as THREE.BufferAttribute;
    let alive = 0;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      if (d.y < WATER_Y - 0.05) {
        if (strength <= 0 || Math.random() > strength * dt * 14) { position.setXYZ(i, 0, -10, 0); continue; }
        const p = this.shape.at(Math.max(this.head, front - Math.random() * 1.8));
        const across = (Math.random() * 2 - 1) * (p.width / 2 + 0.2);
        const kick = 1.6 + Math.random() * 1.8;
        Object.assign(d, {
          x: p.x + p.nx * across, y: WATER_Y + 0.02, z: p.z + p.nz * across,
          vx: p.tx * kick * 0.9 + p.nx * (Math.random() - 0.5) * 1.2, vy: 1.4 + Math.random() * 1.9,
          vz: p.tz * kick * 0.9 + p.nz * (Math.random() - 0.5) * 1.2
        });
      }
      d.vy -= 9.8 * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      position.setXYZ(i, d.x, d.y, d.z);
      alive++;
    }
    position.needsUpdate = true;
    this.splash.visible = alive > 0;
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
        if (mesh === this.stones && i < this.headStones) k = 1;
        if (clear && Math.hypot(p.x - clear.x, p.z - clear.z) < clear.r) k = 0;
        mesh.setMatrixAt(i, m.compose(p, q, s.multiplyScalar(Math.max(0.001, 1 - (1 - k) ** 3))));
      });
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
}
