import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import type { Season } from "../calendar.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { seasonalSakuraArt, separateSakura } from "../tree.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Seat } from "./api.ts";
import type { RiverShape } from "./river.ts";

type Uniform = { value: number };
interface TreeSpot { x: number; z: number; scale: number; lean: number; flip: boolean; delay: number }

const NORTH = -21.6, SOUTH = -13.4;
const FALLING = 72, FLOATING = 26, FALLEN = 150;

function random(seed: number) {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/** Riverside composition from the real bank: a front row framing the water, a sheltering inner row, two framers. */
export function grovePlan(shape: RiverShape) {
  const rand = random(907);
  const trees: TreeSpot[] = [];
  const add = (x: number, z: number, scale: number) =>
    trees.push({ x, z, scale, lean: (rand() - 0.5) * 0.12, flip: rand() < 0.5, delay: trees.length * 0.17 + rand() * 0.1 });
  for (const p of shape.bank(NORTH + 0.4, SOUTH - 0.2, 0.35, 2.35)) add(p.x - p.nx * rand() * 0.3, p.z + (rand() - 0.5) * 0.5, 0.92 + rand() * 0.2);
  for (const p of shape.bank(NORTH + 1.4, SOUTH - 1.4, 4.6, 3.1)) add(p.x + p.nx * (rand() - 0.3) * 0.7, p.z + (rand() - 0.5) * 0.6, 1.0 + rand() * 0.18);
  const [north] = shape.bank(NORTH - 0.8, NORTH + 0.4, 2.6, 0.4);
  if (north) add(north.x, north.z, 1.12);
  const [bridgeSide] = shape.bank(SOUTH + 0.6, SOUTH + 1.6, 2.2, 0.4);
  if (bridgeSide) add(bridgeSide.x, bridgeSide.z, 0.88);
  // Picnic lawn: the open strip between the rows; benches at the water, facing across.
  const lawn = shape.bank(NORTH + 2.2, SOUTH - 1.6, 2.35, 0.5);
  const seat = (p: { x: number; z: number; nx: number; nz: number }, back: number, side = 0): Seat => ({
    x: p.x + p.nx * back + p.nz * side, z: p.z + p.nz * back - p.nx * side,
    look: { x: p.x - p.nx * 6, z: p.z - p.nz * 6 }
  });
  const at = (f: number) => lawn[Math.min(lawn.length - 1, Math.max(0, Math.round(f * (lawn.length - 1))))];
  const blankets = [at(0.3), at(0.72)].filter(Boolean);
  const picnic: Seat[] = [];
  for (const b of blankets) {
    const centre = { x: b.x, z: b.z };
    for (const [dx, dz] of [[0.95, 0.1], [-0.95, -0.1], [0.1, -0.85]] as const) {
      picnic.push({ x: centre.x + dx, z: centre.z + dz, look: centre });
    }
  }
  const front = shape.bank(NORTH + 0.6, SOUTH, 0.75, 0.5);
  const inner = shape.bank(NORTH + 1.4, SOUTH - 1.4, 4.0, 0.5);
  return {
    trees,
    blankets: blankets.map((b) => ({ x: b.x, z: b.z, angle: Math.atan2(b.nx, b.nz) })),
    picnic,
    benches: [front[Math.round(front.length * 0.12)], front[Math.round(front.length * 0.86)]].filter(Boolean).map((p) => seat(p, 0.45)),
    riverbank: [0.3, 0.5, 0.7].map((f) => front[Math.round(f * (front.length - 1))]).filter(Boolean).map((p) => seat(p, 0)),
    shelter: [0.2, 0.5, 0.8].map((f) => inner[Math.round(f * (inner.length - 1))]).filter(Boolean).map((p) => seat(p, 0.3))
  };
}

/** One drawing, many trees: one instanced billboard draw, one petal draw, one fallen-petal draw, one floating draw. */
export class SakuraGrove {
  readonly root = new THREE.Group();
  readonly plan: ReturnType<typeof grovePlan>;
  private trees?: THREE.InstancedMesh;
  private treeMaterial?: THREE.MeshLambertMaterial;
  private treeMap?: THREE.Texture;
  private readonly treePlane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  private readonly fade: THREE.InstancedBufferAttribute;
  private readonly petals: THREE.InstancedMesh;
  private readonly fallen: THREE.InstancedMesh;
  private readonly floating: THREE.InstancedMesh;
  private readonly petalState = new Float32Array(FALLING * 4);
  private readonly floatState = new Float32Array(FLOATING * 3);
  private readonly dummy = new THREE.Object3D();
  private readonly colour = new THREE.Color();
  private art?: Art;
  private season?: Season;
  private height = 3;
  private aspect = 1;
  private growth = 10;
  private time = 0;

  constructor(readonly shape: RiverShape, assets: SceneAssets, private readonly windTime: Uniform, private readonly windStrength: Uniform) {
    this.root.name = "seasons-sakura-grove";
    this.plan = grovePlan(shape);
    const count = this.plan.trees.length * 2;
    this.fade = new THREE.InstancedBufferAttribute(new Float32Array(count).fill(1), 1);
    this.treePlane.setAttribute("instanceFade", this.fade);
    assets.own(this.treePlane);

    const petal = assets.own(new THREE.CircleGeometry(0.036, 5));
    const petalPaint = assets.own(new THREE.MeshLambertMaterial({ color: "#ffd7e6", side: THREE.DoubleSide, emissive: "#3a1a24" }));
    this.petals = new THREE.InstancedMesh(petal, petalPaint, FALLING);
    this.petals.name = "seasons-sakura-petals";
    this.petals.frustumCulled = false;
    this.petals.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.floating = new THREE.InstancedMesh(petal, petalPaint, FLOATING);
    this.floating.name = "seasons-sakura-river-petals";
    this.floating.frustumCulled = false;
    this.floating.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.fallen = new THREE.InstancedMesh(assets.own(new THREE.CircleGeometry(1, 6)),
      assets.own(applySnowCover(new THREE.MeshLambertMaterial({ color: "#ffffff", transparent: true, opacity: 0.85, depthWrite: false }))), FALLEN);
    this.fallen.name = "seasons-sakura-fallen";
    this.fallen.renderOrder = 1;
    const rand = random(31);
    for (let i = 0; i < FALLING; i++) this.respawnPetal(i, rand() * 3.2, rand);
    for (let i = 0; i < FLOATING; i++) this.respawnFloat(i, rand);
    // Soft drifts of fallen petals under each crown, sparser toward the edges.
    for (let i = 0; i < FALLEN; i++) {
      const tree = this.plan.trees[i % this.plan.trees.length];
      const r = Math.sqrt(rand()) * 1.5 * tree.scale, a = rand() * Math.PI * 2;
      const x = tree.x + Math.cos(a) * r, z = tree.z + Math.sin(a) * r * 0.8;
      const size = 0.05 + rand() * 0.1;
      this.dummy.position.set(x, 0.012 + (i % 5) * 0.0008, z);
      this.dummy.rotation.set(-Math.PI / 2, 0, rand() * 6);
      this.dummy.scale.set(size * (1.2 + rand()), size, 1);
      this.dummy.updateMatrix();
      this.fallen.setMatrixAt(i, this.dummy.matrix);
      this.fallen.setColorAt(i, this.colour.setHSL(0.93 + rand() * 0.04, 0.6, 0.84 + rand() * 0.08));
    }
    this.root.add(this.petals, this.fallen, this.floating);
  }

  private respawnPetal(i: number, y: number, rand = Math.random) {
    const tree = this.plan.trees[Math.floor(rand() * this.plan.trees.length)];
    const k = i * 4;
    this.petalState[k] = tree.x + (rand() - 0.5) * 2.2 * tree.scale;
    this.petalState[k + 1] = y;
    this.petalState[k + 2] = tree.z + (rand() - 0.5) * 1.6;
    this.petalState[k + 3] = rand() * 6.28;
  }

  private respawnFloat(i: number, rand = Math.random) {
    // Petals enter the water along the grove and ride the current downstream.
    const start = this.shape.nearest(this.plan.trees[i % this.plan.trees.length].x, this.plan.trees[i % this.plan.trees.length].z, 12);
    this.floatState[i * 3] = (start?.point.s ?? 0) + (rand() - 0.5) * 4;
    this.floatState[i * 3 + 1] = (rand() - 0.5) * 1.5;
    this.floatState[i * 3 + 2] = rand() * 6.28;
  }

  /** One sakura drawing; recoloured per season with the trunk kept (2026-12-11 seasonal sakura). */
  setArt(art: Art, season: Season) {
    if (art === this.art && season === this.season) return;
    this.art = art;
    this.season = season;
    this.trees?.removeFromParent();
    this.trees?.dispose();
    this.treeMaterial?.dispose();
    this.treeMap?.dispose();
    const drawn = season === "spring" ? art : seasonalSakuraArt(separateSakura(art), season).art;
    const { canvas, aspect } = renderArt(drawn, 384);
    this.aspect = aspect;
    this.height = Math.min(3.4, 3.8 / aspect);
    this.treeMap = new THREE.CanvasTexture(canvas);
    this.treeMap.colorSpace = THREE.SRGBColorSpace;
    this.treeMaterial = applySnowCover(new THREE.MeshLambertMaterial({ map: this.treeMap, alphaTest: 0.22, side: THREE.DoubleSide }));
    const material = this.treeMaterial;
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uGroveTime = this.windTime;
      shader.uniforms.uGroveWind = this.windStrength;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute float instanceFade;\nvarying float vFade;\nuniform float uGroveTime;\nuniform float uGroveWind;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vFade = instanceFade;
          // The crown sways a little (more in wind); the trunk stays put.
          float crown = smoothstep(0.35, 1.0, position.y);
          vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          transformed.x += crown * (0.018 + uGroveWind * 0.06) * sin(uGroveTime * 1.3 + base.x * 0.7 + base.z * 0.4);`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying float vFade;")
        .replace("#include <alphatest_fragment>", `#include <alphatest_fragment>
          if (vFade < 0.995 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43758.5453) > vFade) discard;`);
    };
    const key = material.customProgramCacheKey;
    material.customProgramCacheKey = () => `${key.call(material)}|seasons-grove`;
    this.trees = new THREE.InstancedMesh(this.treePlane, material, this.plan.trees.length * 2);
    this.trees.name = "seasons-sakura-trees";
    this.trees.frustumCulled = false;
    this.root.add(this.trees);
    const spring = season === "spring";
    this.petals.visible = this.floating.visible = this.fallen.visible = spring;
    this.updateTrees();
  }

  grow() { this.growth = 0; this.updateTrees(); }
  get growing() { return this.growth < 3.5; }

  update(dt: number, camera: THREE.Vector3, people: readonly THREE.Vector3[], wind: number) {
    this.time += dt;
    if (this.growth < 3.5) { this.growth += dt; this.updateTrees(); }
    if (this.trees) this.updateFade(dt, camera, people);
    if (!this.petals.visible) return;
    const blooming = THREE.MathUtils.clamp((this.growth - 1.6) / 1.5, 0, 1);
    const drift = 0.12 + wind * 0.9;
    for (let i = 0; i < FALLING; i++) {
      const k = i * 4;
      this.petalState[k + 1] -= dt * (0.28 + (i % 5) * 0.04);
      this.petalState[k] += dt * drift;
      this.petalState[k + 3] += dt * (1.2 + (i % 3) * 0.5);
      if (this.petalState[k + 1] < 0.02) this.respawnPetal(i, 2.3 + Math.random() * 0.9);
      const flutter = Math.sin(this.time * 1.7 + i) * 0.14;
      this.dummy.position.set(this.petalState[k] + flutter, this.petalState[k + 1], this.petalState[k + 2] + Math.cos(this.time + i) * 0.06);
      this.dummy.rotation.set(this.petalState[k + 3], i * 0.8, this.petalState[k + 3] * 0.6);
      const size = (0.75 + (i % 4) * 0.15) * blooming;
      this.dummy.scale.set(size, size * 0.66, size);
      this.dummy.updateMatrix();
      this.petals.setMatrixAt(i, this.dummy.matrix);
    }
    this.petals.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < FLOATING; i++) {
      const k = i * 3;
      this.floatState[k] += dt * 0.55;
      if (this.floatState[k] > this.shape.length - 8 || this.shape.at(this.floatState[k]).x > 30) this.respawnFloat(i);
      const p = this.shape.at(this.floatState[k]);
      const across = this.floatState[k + 1] * p.width * 0.4;
      this.dummy.position.set(p.x + p.nx * across, -0.185, p.z + p.nz * across);
      this.dummy.rotation.set(-Math.PI / 2, 0, this.floatState[k + 2] + this.time * 0.3);
      this.dummy.scale.setScalar(blooming);
      this.dummy.updateMatrix();
      this.floating.setMatrixAt(i, this.dummy.matrix);
    }
    this.floating.instanceMatrix.needsUpdate = true;
  }

  /** Trees on the line from the camera to anyone in view dissolve, and come back when the line clears. */
  private updateFade(dt: number, camera: THREE.Vector3, people: readonly THREE.Vector3[]) {
    let changed = false;
    const half = this.height * this.aspect * 0.5;
    const cy = this.height * 0.55;
    for (let i = 0; i < this.plan.trees.length; i++) {
      const p = this.plan.trees[i];
      let blocks = false;
      for (const person of people) {
        const dx = person.x - camera.x, dy = person.y + 1 - camera.y, dz = person.z - camera.z;
        const len2 = dx * dx + dy * dy + dz * dz || 1;
        const t = THREE.MathUtils.clamp(((p.x - camera.x) * dx + (cy - camera.y) * dy + (p.z - camera.z) * dz) / len2, 0, 1);
        if (t > 0.96) continue;
        const qx = camera.x + dx * t - p.x, qy = camera.y + dy * t - cy, qz = camera.z + dz * t - p.z;
        if (Math.hypot(qx, qz) < half * p.scale + 0.3 && Math.abs(qy) < this.height * 0.6) { blocks = true; break; }
      }
      for (let face = 0; face < 2; face++) {
        const k = i * 2 + face, now = this.fade.getX(k);
        const next = now + THREE.MathUtils.clamp((blocks ? 0.12 : 1) - now, -dt * 3, dt * 3);
        if (next !== now) { this.fade.setX(k, next); changed = true; }
      }
    }
    if (changed) this.fade.needsUpdate = true;
  }

  private updateTrees() {
    if (!this.trees) return;
    for (let i = 0; i < this.plan.trees.length; i++) {
      const p = this.plan.trees[i];
      const progress = THREE.MathUtils.clamp((this.growth - p.delay) / 1.5, 0.001, 1);
      const grown = 1 - (1 - progress) ** 3;
      const pop = Math.sin(THREE.MathUtils.clamp((this.growth - p.delay - 1.5) / 0.4, 0, 1) * Math.PI);
      const scale = p.scale * (1 + pop * 0.05);
      for (let face = 0; face < 2; face++) {
        this.dummy.position.set(p.x, 0.02, p.z + (face ? -0.03 : 0.03));
        this.dummy.rotation.set(-0.22, (p.flip ? Math.PI : 0) + 0.03, p.lean);
        this.dummy.scale.set(this.height * this.aspect * scale * (0.6 + 0.4 * grown), this.height * scale * grown, 1);
        this.dummy.updateMatrix();
        this.trees.setMatrixAt(i * 2 + face, this.dummy.matrix);
        this.colour.setScalar((face ? 0.8 : 1) * (0.94 + (i % 3) * 0.03) * (1 + pop * 0.16));
        this.trees.setColorAt(i * 2 + face, this.colour);
      }
    }
    this.trees.instanceMatrix.needsUpdate = true;
    if (this.trees.instanceColor) this.trees.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.root.removeFromParent();
    this.trees?.dispose();
    this.treeMaterial?.dispose();
    this.treeMap?.dispose();
    this.petals.dispose();
    this.floating.dispose();
    this.fallen.dispose();
  }
}
