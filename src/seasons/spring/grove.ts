import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { plantVolume, type PlantVolume } from "../../objects/plantVolume.ts";
import type { Season } from "../calendar.ts";
import { FARM, LOTS_V2, RESERVES } from "../layout.ts";
import { applySeeThrough } from "../gen/seeThrough.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { seasonalSakuraArt, separateSakura } from "../tree.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Seat, XZ } from "./api.ts";
import { BANK, type RiverShape } from "./river.ts";
import { blanketLocal, PICNIC_BLANKET, placePicnic } from "./picnic.ts";
import { CROSSING_CLEAR, decorTrunkClearance, GROVE_CANOPY_RADIUS, PLANTS } from "./vegetation.ts";
export { CROSSING_CLEAR, GROVE_CANOPY_RADIUS } from "./vegetation.ts";

type Uniform = { value: number };
interface TreeSpot { x: number; z: number; scale: number; lean: number; flip: boolean; delay: number; main: boolean }

const NORTH = -21.6, SOUTH = -13.4;
export const groveTreeSpacing = (a: { scale: number }, b: { scale: number }) =>
  0.72 * GROVE_CANOPY_RADIUS * (a.scale + b.scale);

const picnicSites = new WeakMap<RiverShape, ReturnType<typeof placePicnic>>();
function picnicSite(shape: RiverShape) {
  let site = picnicSites.get(shape);
  if (!site) {
    site = placePicnic(shape, PLANTS.map((p) => ({ ...p, radius: decorTrunkClearance(p) })));
    picnicSites.set(shape, site);
  }
  return site;
}
/** Reserve the actual rotated cloth, gestures and river-facing camera corridor before planting. */
export function inGroveLawn(shape: RiverShape, x: number, z: number, margin = 0) {
  const local = blanketLocal(picnicSite(shape).blanket, x, z);
  if (Math.abs(local.x) <= PICNIC_BLANKET.w / 2 + 1.25 + margin &&
      local.z >= -7.5 - margin && local.z <= PICNIC_BLANKET.d / 2 + 1 + margin) return true;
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
  const available = (x: number, z: number, scale: number) =>
    allowed(x, z) && !trees.some((t) => Math.hypot(x - t.x, z - t.z) < groveTreeSpacing(t, { scale }));
  const clearDecorTrunks = (x: number, z: number, scale: number) => PLANTS.every((p) =>
    Math.hypot(x - p.x, z - p.z) >= decorTrunkClearance(p) + 0.2 * scale);
  const add = (x: number, z: number, scale: number, main: boolean) => {
    trees.push({ x, z, scale, main, lean: (rand() - 0.5) * 0.12, flip: rand() < 0.5, delay: trees.length * 0.11 + rand() * 0.1 });
  };
  // Prefer a nearby candidate clear of scenery trunks, but retain the original valid spot if none exists.
  const choose = (candidates: readonly XZ[], scale: number, main: boolean) => {
    const valid = candidates.filter((p) => available(p.x, p.z, scale));
    const p = valid.find((p) => clearDecorTrunks(p.x, p.z, scale)) ?? valid[0];
    if (p) add(p.x, p.z, scale, main);
  };
  // Choose the full shared clearing before any tree: geometry, seats and cameras all use this same layout.
  const layout = picnicSite(shape);
  const blankets = [layout.blanket];
  // West framers sit beyond the lawn's full canopy margin; a moved saved lot can nudge the northern one
  // uphill. The third tree frames from the north, never between the blankets and the water.
  for (const [targetZ, back, scale] of [[-17, 6.4, 1], [-21.2, 6.4, 1.03], [-24.2, 2.3, 1.08]]) {
    const candidates: XZ[] = [];
    for (const shift of [0, -0.7, -1.4, -2.1, -2.8, -3.5, -4.2]) {
      for (const extra of [0, 0.6, 1.2]) {
        candidates.push(bankAt(targetZ + shift, back + extra));
      }
    }
    choose(candidates, scale, true);
  }
  for (const side of [1, -1]) {
    // bank() describes the community side. Reflect across the actual centre to follow the other bank,
    // including its changing width and normal, rather than using world-x rows.
    for (let z = -28.7; z < (crossings ? FARM.minZ : -23.4); z += 0.7) {
      const target = z + (rand() - 0.5) * 0.3, back = 2.1 + rand() * 0.5, scale = 0.87 + rand() * 0.2;
      choose([0, 0.8, 1.6, 2.4].map((extra) => bankAt(target, back + extra, side)), scale, false);
    }
  }
  const seat = (p: { x: number; z: number; nx: number; nz: number }, back: number, side = 0): Seat => ({
    x: p.x + p.nx * back + p.nz * side, z: p.z + p.nz * back - p.nx * side,
    look: { x: p.x - p.nx * 6, z: p.z - p.nz * 6 }
  });
  const picnic = layout.seats;
  const front = shape.bank(NORTH + 0.6, SOUTH, 0.75, 0.5);
  const inner = shape.bank(NORTH + 1.4, SOUTH - 1.4, 4.0, 0.5);
  return {
    trees,
    blankets,
    picnic,
    riverbank: [0.3, 0.5, 0.7].map((f) => front[Math.round(f * (front.length - 1))]).filter(Boolean).map((p) => seat(p, 0)),
    shelter: [0.2, 0.5, 0.8].map((f) => inner[Math.round(f * (inner.length - 1))]).filter(Boolean).map((p) => seat(p, 0.3))
  };
}

/** One drawing, many trees: one instanced volume draw, one petal draw, one fallen-petal draw, one floating draw. */
export class SakuraGrove {
  readonly root = new THREE.Group();
  readonly plan: ReturnType<typeof grovePlan>;
  private trees?: THREE.InstancedMesh;
  private treeMaterial?: THREE.MeshLambertMaterial;
  private treeMap?: THREE.Texture;
  private treeVolume?: PlantVolume | null;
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
  get canopyAspect() { return this.aspect; }
  private growth = 10;
  private time = 0;

  constructor(readonly shape: RiverShape, private readonly assets: SceneAssets, private readonly windTime: Uniform, private readonly windStrength: Uniform,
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
    if (this.treeVolume) this.treeVolume.dispose();
    else this.treeMap?.dispose();
    this.dissolve.value = 0;
    const made = this.makeTrees(art, season, false);
    this.trees = made.mesh;
    this.treeMaterial = made.material;
    this.treeMap = made.map;
    this.treeVolume = made.volume;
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
      // A failed reconstruction can leave either look on the two-plane fallback. Fill each
      // look independently rather than copying instance matrices with incompatible counts.
      this.updateTrees();
    }
    this.dissolve.value = THREE.MathUtils.clamp(t, 0, 1);
    const fading = this.season === "spring" ? 1 - this.dissolve.value : 1;
    (this.fallen.material as THREE.MeshLambertMaterial).opacity = 0.85 * fading;
    this.petalFade = fading;
  }

  private next: { season: Season; mesh: THREE.InstancedMesh; material: THREE.MeshLambertMaterial; map: THREE.Texture; volume: PlantVolume | null } | null = null;
  private readonly dissolve = { value: 0 };
  private petalFade = 1;

  private dropNext() {
    if (!this.next) return;
    this.next.mesh.removeFromParent();
    this.next.mesh.dispose();
    this.next.material.dispose();
    if (this.next.volume) this.next.volume.dispose();
    else this.next.map.dispose();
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
    // Cache by the saved drawing and season: winter's bare branches need their own
    // silhouette, while every copy of a seasonal look shares a single reconstruction.
    const volume = plantVolume(art, "sakura-tree", season, canvas);
    if (volume) this.assets.own(volume);
    const map = volume?.map ?? new THREE.CanvasTexture(canvas);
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
    const mesh = new THREE.InstancedMesh(volume?.geometry ?? this.treePlane, material, this.plan.trees.length * (volume ? 1 : 2));
    mesh.userData.volume = !!volume;
    mesh.userData.aspect = volume ? aspect : this.aspect;
    mesh.userData.height = volume ? Math.min(3.4, 3.8 / aspect) : this.height;
    mesh.name = incoming ? "seasons-sakura-trees-next" : "seasons-sakura-trees";
    mesh.frustumCulled = false;
    return { mesh, material, map, volume };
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
    this.updateTreeLook(this.trees);
    if (this.next) this.updateTreeLook(this.next.mesh);
  }

  private updateTreeLook(mesh: THREE.InstancedMesh) {
    const volume = mesh.userData.volume as boolean;
    const aspect = mesh.userData.aspect as number, height = mesh.userData.height as number;
    const faces = volume ? 1 : 2;
    for (let i = 0; i < this.plan.trees.length; i++) {
      const p = this.plan.trees[i];
      const progress = THREE.MathUtils.clamp((this.growth - p.delay) / 1.5, 0.001, 1);
      const grown = 1 - (1 - progress) ** 3;
      const pop = Math.sin(THREE.MathUtils.clamp((this.growth - p.delay - 1.5) / 0.4, 0, 1) * Math.PI);
      const scale = p.scale * (1 + pop * 0.05);
      for (let face = 0; face < faces; face++) {
        this.dummy.position.set(p.x, 0.02, p.z + (volume ? 0 : face ? -0.03 : 0.03));
        this.dummy.rotation.set(-0.22, (p.flip ? Math.PI : 0) + 0.03, p.lean);
        const width = height * aspect * scale * (0.6 + 0.4 * grown);
        // The reconstructed depth uses the same units as its width. It grows with
        // the crown instead of remaining an unscaled slab behind the drawing.
        this.dummy.scale.set(width, height * scale * grown, volume ? width : 1);
        this.dummy.updateMatrix();
        mesh.setMatrixAt(i * faces + face, this.dummy.matrix);
        this.colour.setScalar((face ? 0.8 : 1) * (0.94 + (i % 3) * 0.03) * (1 + pop * 0.16));
        mesh.setColorAt(i * faces + face, this.colour);
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }

  dispose() {
    this.dropNext();
    this.root.removeFromParent();
    this.trees?.dispose();
    this.treeMaterial?.dispose();
    if (this.treeVolume) this.treeVolume.dispose();
    else this.treeMap?.dispose();
    this.petals.dispose();
    this.floating.dispose();
    this.fallen.dispose();
  }
}
