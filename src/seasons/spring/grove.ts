import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { renderArt, type Art } from "../../draw/art.ts";
import type { Season } from "../calendar.ts";
import { FARM, LOTS_V2, RESERVES } from "../layout.ts";
import { applySeeThrough } from "../gen/seeThrough.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { seasonalSakuraArt, separateSakura } from "../tree.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Seat, XZ } from "./api.ts";
import { BANK, type RiverShape } from "./river.ts";
import { PICNIC_SEATS } from "./picnic.ts";

type Uniform = { value: number };
interface TreeSpot { x: number; z: number; scale: number; lean: number; flip: boolean; delay: number; main: boolean }

const NORTH = -21.6, SOUTH = -13.4;
/** Trunks stay this far from the built bridge's ends and centre (m). */
export const CROSSING_CLEAR = 3.4;
/** Maximum rendered billboard width is 3.8 m, regardless of the child's drawing's aspect. */
export const GROVE_CANOPY_RADIUS = 1.9;
export const groveTreeSpacing = (a: { scale: number }, b: { scale: number }) =>
  0.72 * GROVE_CANOPY_RADIUS * (a.scale + b.scale);

/** Bank-relative clearing: includes the river-facing camera approach and both picnic blankets. */
export function inGroveLawn(shape: RiverShape, x: number, z: number, margin = 0) {
  if (z < -21.4 - margin || z > FARM.minZ + margin) return false;
  const near = shape.nearest(x, z, 12);
  if (!near) return false;
  const back = near.d - near.point.width / 2 - BANK;
  return back >= -margin && back <= 4.2 + margin;
}
const FALLING = 72, FLOATING = 26, FALLEN = 320;

function random(seed: number) {
  let state = seed >>> 0;
  return () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
}

/**
 * Three picnic framers, then a loose continuation up both real banks. No river-facing front row.
 * `crossings`: the built bridge's ends and centre (2026-12-13 fs7). Sakura are planted after the bridge, so when they
 * are known only the real crossing is kept clear and the avenue can line both banks from the farm's north edge to
 * the valley reserve; without them every possible crossing stays clear (the bank south of z -23 is left open).
 */
export function grovePlan(shape: RiverShape, crossings: readonly XZ[] | null = null) {
  const rand = random(907);
  const trees: TreeSpot[] = [];
  // bank() filters the centre-line z before offsetting along the normal. A meander can move an offset
  // several metres north/south, so choose by the bank's final world z, never by the centre-line station.
  const bankAt = (z: number, back: number, side = 1) => shape.bank(-36, -12, back, 0.35)
    .map((p) => {
      const shift = (side - 1) * (p.width / 2 + BANK + back);
      return { ...p, x: p.x + p.nx * shift, z: p.z + p.nz * shift };
    }).reduce((best, p) => Math.abs(p.z - z) < Math.abs(best.z - z) ? p : best);
  const occupied = (x: number, z: number) => LOTS_V2.some((lot) => {
    const dx = x - lot.x, dz = z - lot.z, c = Math.cos(lot.heading), s = Math.sin(lot.heading);
    return Math.abs(dx * c - dz * s) < lot.w / 2 + 0.65 && Math.abs(dx * s + dz * c) < lot.d / 2 + 0.65;
  });
  const allowed = (x: number, z: number) => {
    if (z > FARM.minZ || occupied(x, z) || inGroveLawn(shape, x, z)) return false;
    if (x > FARM.minX - 0.6 && x < FARM.maxX + 0.6 && z > FARM.minZ - 0.6 && z < FARM.maxZ + 0.6) return false;
    // The autumn valley stays empty. All in-town north/south crossing ends retain a clear bank strip.
    if (x > RESERVES.valley.minX && x < RESERVES.valley.maxX && z > RESERVES.valley.minZ && z < RESERVES.valley.maxZ) return false;
    const near = shape.nearest(x, z, 18);
    if (!near) return false;
    const back = Math.abs(near.d) - near.point.width / 2 - BANK;
    if (back < 1.65) return false;
    return crossings ? crossings.every((c) => Math.hypot(x - c.x, z - c.z) > CROSSING_CLEAR) : z <= -23 || back > 5.5;
  };
  const add = (x: number, z: number, scale: number, main: boolean) => {
    if (!allowed(x, z) || trees.some((t) => Math.hypot(x - t.x, z - t.z) < groveTreeSpacing(t, { scale }))) return false;
    trees.push({ x, z, scale, main, lean: (rand() - 0.5) * 0.12, flip: rand() < 0.5, delay: trees.length * 0.11 + rand() * 0.1 });
    return true;
  };
  // One blanket for everyone (2026-12-15 §12): 25 % larger than each of the two it replaces, between their places.
  const blankets = [bankAt(-18.65, 2.6)];
  // West framers sit beyond the lawn's full canopy margin; a moved saved lot can nudge the northern one
  // uphill. The third tree frames from the north, never between the blankets and the water.
  for (const [targetZ, back, scale] of [[-17, 6.4, 1], [-21.2, 6.4, 1.03], [-24.2, 2.3, 1.08]]) {
    let placed = false;
    for (const shift of [0, -0.7, -1.4, -2.1, -2.8, -3.5, -4.2]) {
      for (const extra of [0, 0.6, 1.2]) {
        const p = bankAt(targetZ + shift, back + extra);
        if (add(p.x, p.z, scale, true)) { placed = true; break; }
      }
      if (placed) break;
    }
  }
  for (const side of [1, -1]) {
    // bank() describes the community side. Reflect across the actual centre to follow the other bank,
    // including its changing width and normal, rather than using world-x rows.
    for (let z = -28.7; z < (crossings ? FARM.minZ : -23.4); z += 0.7) {
      const target = z + (rand() - 0.5) * 0.3, back = 2.1 + rand() * 0.5, scale = 0.87 + rand() * 0.2;
      for (const extra of [0, 0.8, 1.6, 2.4]) {
        const p = bankAt(target, back + extra, side);
        if (add(p.x, p.z, scale, false)) break;
      }
    }
  }
  const seat = (p: { x: number; z: number; nx: number; nz: number }, back: number, side = 0): Seat => ({
    x: p.x + p.nx * back + p.nz * side, z: p.z + p.nz * back - p.nx * side,
    look: { x: p.x - p.nx * 6, z: p.z - p.nz * 6 }
  });
  const picnic: Seat[] = [];
  for (const b of blankets) {
    const centre = { x: b.x, z: b.z };
    // Emi, Ren and Haru, then the player's place: one at each side of the blanket, the dishes between their feet.
    for (const [dx, dz] of PICNIC_SEATS) {
      const angle = Math.atan2(b.nx, b.nz), c = Math.cos(angle), s = Math.sin(angle);
      picnic.push({ x: centre.x + dx * c + dz * s, z: centre.z - dx * s + dz * c, look: centre });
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

/** The seat top of the grove's riverside benches (2026-12-15 §15: people sat at this height on thin air before). */
export const BENCH_SEAT_Y = 0.42;
/** How far in front of a bench's seat spot a walker stands before sitting (outside the bench's nav capsule). */
export const BENCH_FRONT = 0.62;

/** Where to stand before sitting on a bench: in front of the seat, towards the view. */
export function benchFront(bench: Seat): XZ {
  const dx = bench.look.x - bench.x, dz = bench.look.z - bench.z, l = Math.hypot(dx, dz) || 1;
  return { x: bench.x + dx / l * BENCH_FRONT, z: bench.z + dz / l * BENCH_FRONT };
}

/** A bench's footprint for the nav map: along its back, so the seat spot's front stays open. */
export function benchCapsule(bench: Seat) {
  const dx = bench.look.x - bench.x, dz = bench.look.z - bench.z, l = Math.hypot(dx, dz) || 1;
  const fx = dx / l, fz = dz / l, half = 0.55;
  const cx = bench.x - fx * 0.08, cz = bench.z - fz * 0.08;
  return { ax: cx - fz * half, az: cz + fx * half, bx: cx + fz * half, bz: cz - fx * half, r: 0.2 };
}

/** Plain wooden benches, all in one merged mesh (one draw call): seat, back, four legs each. */
function benchMesh(benches: readonly Seat[], assets: SceneAssets) {
  const parts: THREE.BufferGeometry[] = [];
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    if (tilt) g.rotateX(tilt);
    return g.translate(x, y, z);
  };
  for (const bench of benches) {
    const local = [
      box(1.3, 0.05, 0.42, 0, BENCH_SEAT_Y - 0.025, -0.02),
      box(1.3, 0.2, 0.04, 0, BENCH_SEAT_Y + 0.25, -0.24, -0.16),
      ...[-0.56, 0.56].flatMap((x) => [
        box(0.06, BENCH_SEAT_Y - 0.05, 0.06, x, (BENCH_SEAT_Y - 0.05) / 2, 0.13),
        box(0.06, BENCH_SEAT_Y + 0.33, 0.06, x, (BENCH_SEAT_Y + 0.33) / 2, -0.2)
      ])
    ];
    const heading = Math.atan2(bench.look.x - bench.x, bench.look.z - bench.z);
    for (const g of local) parts.push(g.rotateY(heading).translate(bench.x, 0, bench.z));
  }
  const geometry = assets.own(mergeGeometries(parts)!);
  for (const g of parts) g.dispose();
  const mesh = new THREE.Mesh(geometry, assets.own(new THREE.MeshLambertMaterial({ color: "#a8754a" })));
  mesh.name = "seasons-grove-benches";
  return mesh;
}

/** One drawing, many trees: one instanced billboard draw, one petal draw, one fallen-petal draw, one floating draw. */
export class SakuraGrove {
  readonly root = new THREE.Group();
  readonly plan: ReturnType<typeof grovePlan>;
  private trees?: THREE.InstancedMesh;
  private treeMaterial?: THREE.MeshLambertMaterial;
  private treeMap?: THREE.Texture;
  private readonly treePlane = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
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

  constructor(readonly shape: RiverShape, assets: SceneAssets, private readonly windTime: Uniform, private readonly windStrength: Uniform,
    crossings: readonly XZ[] | null = null) {
    this.root.name = "seasons-sakura-grove";
    this.plan = grovePlan(shape, crossings);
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
      const r = Math.sqrt(rand()) * 1.7 * tree.scale, a = rand() * Math.PI * 2;
      const x = tree.x + Math.cos(a) * r, z = tree.z + Math.sin(a) * r * 0.8;
      const size = 0.028 + rand() * 0.04;
      this.dummy.position.set(x, 0.012 + (i % 5) * 0.0008, z);
      this.dummy.rotation.set(-Math.PI / 2, 0, rand() * 6);
      this.dummy.scale.set(size * (1.2 + rand()), size, 1);
      this.dummy.updateMatrix();
      this.fallen.setMatrixAt(i, this.dummy.matrix);
      this.fallen.setColorAt(i, this.colour.setHSL(0.94 + rand() * 0.03, 0.78, 0.8 + rand() * 0.08));
    }
    this.root.add(this.petals, this.fallen, this.floating);
    if (this.plan.benches.length) this.root.add(benchMesh(this.plan.benches, assets));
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
    if (art === this.art && season === this.season && !this.next) return;
    this.art = art;
    this.season = season;
    this.dropNext();
    this.trees?.removeFromParent();
    this.trees?.dispose();
    this.treeMaterial?.dispose();
    this.treeMap?.dispose();
    this.dissolve.value = 0;
    const made = this.makeTrees(art, season, false);
    this.trees = made.mesh;
    this.treeMaterial = made.material;
    this.treeMap = made.map;
    this.root.add(this.trees);
    const spring = season === "spring";
    this.petals.visible = this.floating.visible = this.fallen.visible = spring;
    (this.fallen.material as THREE.MeshLambertMaterial).opacity = 0.85;
    this.updateTrees();
  }

  /**
   * The seasonal time-lapse (2026-12-13): the same drawing in the next season's colours dissolves in over the
   * current one (an ordered dither, no transparency sorting); petals thin out. t = 1 is fully `season`.
   */
  blendTo(season: Season, t: number) {
    if (!this.art || !this.trees) return;
    if (!this.next || this.next.season !== season) {
      this.dropNext();
      const made = this.makeTrees(this.art, season, true);
      this.next = { season, ...made };
      this.root.add(made.mesh);
      made.mesh.instanceMatrix.copy(this.trees.instanceMatrix);
      for (let i = 0; i < made.mesh.count; i++) {
        if (this.trees.instanceColor) { this.trees.getColorAt(i, this.colour); made.mesh.setColorAt(i, this.colour); }
      }
    }
    this.dissolve.value = THREE.MathUtils.clamp(t, 0, 1);
    const fading = this.season === "spring" ? 1 - this.dissolve.value : 1;
    (this.fallen.material as THREE.MeshLambertMaterial).opacity = 0.85 * fading;
    this.petalFade = fading;
  }

  private next: { season: Season; mesh: THREE.InstancedMesh; material: THREE.MeshLambertMaterial; map: THREE.Texture } | null = null;
  private readonly dissolve = { value: 0 };
  private petalFade = 1;

  private dropNext() {
    if (!this.next) return;
    this.next.mesh.removeFromParent();
    this.next.mesh.dispose();
    this.next.material.dispose();
    this.next.map.dispose();
    this.next = null;
    this.petalFade = 1;
  }

  private makeTrees(art: Art, season: Season, incoming: boolean) {
    const drawn = season === "spring" ? art : seasonalSakuraArt(separateSakura(art), season).art;
    const { canvas, aspect } = renderArt(drawn, 384);
    if (!incoming) {
      this.aspect = aspect;
      this.height = Math.min(3.4, 3.8 / aspect);
    }
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const material = applySnowCover(new THREE.MeshLambertMaterial({ map, alphaTest: 0.22, side: THREE.DoubleSide }));
    const compile = material.onBeforeCompile;
    material.onBeforeCompile = (shader, renderer) => {
      compile.call(material, shader, renderer);
      shader.uniforms.uGroveTime = this.windTime;
      shader.uniforms.uGroveWind = this.windStrength;
      shader.uniforms.uDissolve = this.dissolve;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uGroveTime;\nuniform float uGroveWind;")
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          // The crown sways a little (more in wind); the trunk stays put.
          float crown = smoothstep(0.35, 1.0, position.y);
          vec3 base = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          transformed.x += crown * (0.018 + uGroveWind * 0.06) * sin(uGroveTime * 1.3 + base.x * 0.7 + base.z * 0.4);`);
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", `#include <common>
          uniform float uDissolve;
          float groveB2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }
          float groveB4(vec2 a) { return groveB2(0.5 * a) * 0.25 + groveB2(a); }`)
        .replace("#include <alphatest_fragment>", `#include <alphatest_fragment>
          // Seasonal dissolve: the outgoing look keeps the fragments above the threshold, the incoming one the rest.
          float groveCut = groveB4(gl_FragCoord.xy) + 0.03125;
          if (${incoming ? "groveCut > uDissolve" : "groveCut <= uDissolve"}) discard;`);
    };
    const key = material.customProgramCacheKey;
    material.customProgramCacheKey = () => `${key.call(material)}|seasons-grove|${incoming ? "in" : "out"}`;
    // Crowns open fully where they hide someone (shared camera see-through, 2026-12-13).
    applySeeThrough(material, 1);
    const mesh = new THREE.InstancedMesh(this.treePlane, material, this.plan.trees.length * 2);
    mesh.name = incoming ? "seasons-sakura-trees-next" : "seasons-sakura-trees";
    mesh.frustumCulled = false;
    return { mesh, material, map };
  }

  grow() { this.growth = 0; this.updateTrees(); }
  get growing() { return this.growth < 3.5; }

  update(dt: number, wind: number) {
    this.time += dt;
    if (this.growth < 3.5) { this.growth += dt; this.updateTrees(); }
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
      const size = (0.75 + (i % 4) * 0.15) * blooming * this.petalFade;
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
      this.dummy.scale.setScalar(Math.max(0.0001, blooming * this.petalFade));
      this.dummy.updateMatrix();
      this.floating.setMatrixAt(i, this.dummy.matrix);
    }
    this.floating.instanceMatrix.needsUpdate = true;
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
    this.dropNext();
    this.root.removeFromParent();
    this.trees?.dispose();
    this.treeMaterial?.dispose();
    this.treeMap?.dispose();
    this.petals.dispose();
    this.floating.dispose();
    this.fallen.dispose();
  }
}
