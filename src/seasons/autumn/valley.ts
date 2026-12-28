/**
 * Waterfall Valley (2026-12-28): its own scene, built when the child walks up the trail from the lake's north shore
 * and disposed when they walk back. A winding autumn valley floor climbs to a basin under a rock cliff; the child's
 * waterfall falls from the cliff, fills the basin and runs down the stream toward the lake.
 *
 * Cost (designed for the 4 GB school Chromebooks): one terrain mesh on a non-uniform grid (dense only on the walkable
 * floor), one cliff mesh, instanced trees/bushes/rocks/grass/leaves (one draw each), one merged props mesh, and cheap
 * scrolling water shaders (no reflections, no render targets, no post-processing).
 */
import * as THREE from "three";
import { audio, type WaterRush } from "../../audio/audio.ts";
import type { View } from "../../world/areas/room.ts";
import { Parts } from "../../world/parts.ts";
import { animSpeed } from "../../world/tween.ts";
import { applyTimeOfDayLighting, type TimeOfDay } from "../gen/timeOfDay.ts";
import { seasonLighting } from "../gen/season.ts";
import { addSky, getSky } from "../gen/sky.ts";
import { countryScene, SceneAssets } from "../scenery.ts";
import {
  BASIN, BASIN_WATER_Y, BENCHES, CLIFF, CLIFF_FOOT, CROSSINGS, cliffZ, ENTRANCE, fbm, FLOOR_ROCKS, FLOOR_TREES, floorAt,
  floorBase, LANTERN, noise2, PAVILION, SHRINE, SIGNPOST, smoothstep, STREAM_LENGTH, STREAM_SAMPLES, streamNear, terrainHeight,
  TRAILS, VALLEY_SPOTS, VALLEY_VIEWS, walkable, walkHeight, type ValleyView, type XZ
} from "./valleyLayout.ts";
import { ValleyNav } from "./valleyNav.ts";
import { decodeWaterfall, splashSpans, type FallMask, type WaterfallParams } from "./waterfall.ts";

const MAPLES = ["#c2412d", "#d55a2a", "#e3852f", "#eaa93a", "#b8322f", "#d9712c", "#f0c447", "#a8452e"];
const CEDAR = "#3f5d45";
const FALLEN = ["#c9502d", "#e08a32", "#e9b544", "#a84a2e", "#d8a24a", "#b9672e"];

/** Spots where the glowing "beautiful leaves" wait to be found (optional nature collecting). */
export const LEAF_SPOTS: readonly XZ[] = [
  { x: -5.2, z: 24.8 }, { x: 8.1, z: 13.2 }, { x: -9.1, z: -2.1 }, { x: 2.1, z: -11.6 }, { x: 6.4, z: -16.4 }
];

function viewOf(v: ValleyView): View {
  return { pos: new THREE.Vector3(...v.pos), look: new THREE.Vector3(...v.look) };
}

/** Grid coordinates: dense over the walkable floor, coarser toward the mountains. */
function axis(dense0: number, dense1: number, step: number, outer0: number, outer1: number) {
  const out: number[] = [];
  let v = outer0, s = 3.2;
  while (v < dense0) { out.push(v); v += Math.max(step, Math.min(s, (dense0 - v) * 0.35 + step)); }
  for (v = dense0; v < dense1; v += step) out.push(v);
  v = dense1;
  while (v < outer1) { out.push(v); v += Math.max(step, Math.min(s, (v - dense1) * 0.35 + step)); }
  out.push(outer1);
  return out;
}

/** Ground paint: worn trail earth with soft edges, from the trail polylines. */
function trailAmount(x: number, z: number) {
  let best = 0;
  for (const t of TRAILS) {
    for (let i = 1; i < t.points.length; i++) {
      const [ax, az] = t.points[i - 1], [bx, bz] = t.points[i];
      if (x < Math.min(ax, bx) - 3 || x > Math.max(ax, bx) + 3 || z < Math.min(az, bz) - 3 || z > Math.max(az, bz) + 3) continue;
      const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1;
      const k = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2));
      const d = Math.hypot(x - ax - dx * k, z - az - dz * k);
      const half = t.width / 2 * (1 + 0.18 * noise2(x * 0.9, z * 0.9));
      best = Math.max(best, 1 - smoothstep(half * 0.55, half + 0.25, d));
    }
  }
  return best;
}

const C = (hex: string) => new THREE.Color(hex);
const GROUND = {
  grass: C("#a89a58"), grassDeep: C("#8d8a4a"), litterRed: C("#b45a32"), litterGold: C("#c99a42"),
  trail: C("#a07e57"), trailDark: C("#87694a"), pebble: C("#9a958a"), pebbleDark: C("#7a776e"),
  rock: C("#8b8178"), rockDark: C("#6a625b"), forest: C("#6f5a3c"), moss: C("#6d7a44"), basin: C("#6f7468")
};

export class WaterfallValley {
  readonly scene = countryScene();
  readonly root = new THREE.Group();
  readonly nav = new ValleyNav();
  readonly ground: THREE.Mesh;
  private readonly assets = new SceneAssets();
  private readonly lighting = seasonLighting(this.scene);
  private readonly time = { value: 0 };
  private readonly flowU = { fall: { value: 0 }, strength: { value: 0 }, front: { value: 0 }, basin: { value: 0 } };
  private readonly leafCentre = { value: new THREE.Vector3() };
  private readonly windU = { value: 0.35 };
  private gust = 0;
  private snow: THREE.Points | null = null;
  private readonly snowU = { value: 0 };
  private fallMesh: THREE.Mesh | null = null;
  private splash: THREE.InstancedMesh | null = null;
  private mist: THREE.Sprite[] = [];
  private readonly mistMaterial: THREE.SpriteMaterial;
  private readonly basinWater: THREE.Mesh;
  private readonly streamWater: THREE.Mesh;
  private readonly dryBed: THREE.Mesh;
  private readonly leaves: THREE.Sprite[] = [];
  private mask: FallMask | null = null;
  private rush: WaterRush | null = null;
  private rushAge = 0;
  private timeOfDay: TimeOfDay = "day";
  readonly views = Object.fromEntries(Object.entries(VALLEY_VIEWS).map(([k, v]) => [k, viewOf(v)])) as Record<keyof typeof VALLEY_VIEWS, View>;
  readonly spots = VALLEY_SPOTS;

  constructor() {
    this.root.name = "waterfall-valley";
    this.scene.add(this.root);
    const fog = this.scene.fog as THREE.Fog;
    fog.near = 60; fog.far = 210;
    addSky(this.root, this.assets, [[-50, 30, -120, 40], [-8, 36, -140, 30], [34, 32, -115, 38], [70, 26, -90, 30]]);
    this.lighting.setSeason("autumn");
    this.ground = this.buildTerrain();
    this.buildCliff();
    this.buildTrees();
    this.buildScatter();
    this.buildProps();
    this.dryBed = this.buildDryBed();
    this.streamWater = this.buildStream();
    this.basinWater = this.buildBasin();
    this.mistMaterial = this.assets.own(new THREE.SpriteMaterial({ map: this.assets.own(mistTexture()), transparent: true, depthWrite: false, opacity: 0 }));
    this.buildFallingLeaves();
    this.buildChestnuts();
    this.updateSky(0);
  }

  /** Extra wind for story beats (the finale's leaf flurry); 0 is the valley's own breeze. */
  setGust(amount: number) { this.gust = Math.max(0, amount); }

  /** The first snow of the finale (0 none → 1 a light flurry over the valley floor). */
  setSnow(amount: number) {
    if (amount > 0 && !this.snow) this.snow = this.buildSnow();
    this.snowU.value = amount;
    if (this.snow) this.snow.visible = amount > 0.001;
  }

  private buildSnow() {
    const count = 900, rand = mulberry(19);
    const positions = new Float32Array(count * 3), seeds = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      positions.set([(rand() - 0.5) * 44, rand() * 24, -26 + rand() * 76], i * 3);
      seeds[i] = rand();
    }
    const geometry = this.assets.own(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("seed", new THREE.BufferAttribute(seeds, 1));
    const time = this.time, amount = this.snowU;
    const material = this.assets.own(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uTime: time, uAmount: amount },
      vertexShader: `attribute float seed; uniform float uTime; uniform float uAmount; varying float vA;
        void main() {
          vec3 p = position;
          p.y = mod(p.y - uTime * (0.8 + seed * 0.5), 24.0) + 1.5;
          p.x += sin(uTime * 0.7 + seed * 40.0) * 0.6;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vA = step(seed, uAmount);
          gl_PointSize = (2.5 + seed * 3.5) * 44.0 / -mv.z;
        }`,
      fragmentShader: `varying float vA;
        void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5 || vA < 0.5) discard; gl_FragColor = vec4(1.0, 1.0, 1.0, 0.9 * (1.0 - d * 1.6)); }`
    }));
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 5;
    points.name = "valley-first-snow";
    this.root.add(points);
    return points;
  }

  /** Chestnut burrs and a few shiny nuts under the old tree by the pavilion. */
  private buildChestnuts() {
    const p = new Parts(), rand = mulberry(23), tree = { x: 10.6, z: 18.8 };
    for (let i = 0; i < 16; i++) {
      const a = rand() * Math.PI * 2, r = 0.55 + rand() * 1.3;
      const x = tree.x + Math.cos(a) * r, z = tree.z + Math.sin(a) * r, y = terrainHeight(x, z, false);
      if (i % 3) {
        p.add(new THREE.IcosahedronGeometry(0.085, 0), i % 2 ? "#8a9a3c" : "#9a7a3a", { p: [x, y + 0.06, z], r: [rand(), rand(), rand()] });
        p.add(new THREE.OctahedronGeometry(0.11, 0), i % 2 ? "#a3a24a" : "#b08a44", { p: [x, y + 0.06, z], r: [rand(), rand(), rand()], s: [1, 0.7, 1] });
      } else p.sphere(0.05, "#6b3a22", { p: [x, y + 0.04, z], s: [1, 0.85, 0.8] }, 7, 5);
    }
    const mesh = p.mesh(this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    mesh.geometry = this.assets.own(mesh.geometry);
    mesh.name = "valley-chestnuts";
    this.root.add(mesh);
  }

  /** Walking height under a point (the floor, knolls, the footbridge's arch). */
  heightAt(x: number, z: number) { return walkHeight(x, z); }
  get entrance() { return ENTRANCE; }
  get restored() { return !!this.mask; }

  // ───────────── terrain ─────────────

  private buildTerrain() {
    const xs = axis(-17, 17, 0.5, -78, 78);
    const zs = axis(-31, 46, 0.5, -150, 92);
    const positions = new Float32Array(xs.length * zs.length * 3);
    const colors = new Float32Array(positions.length);
    const tmp = new THREE.Color();
    let i = 0;
    for (const z of zs) for (const x of xs) {
      const y = terrainHeight(x, z);
      positions[i] = x; positions[i + 1] = y; positions[i + 2] = z;
      this.groundColour(x, y, z, tmp);
      colors[i] = tmp.r; colors[i + 1] = tmp.g; colors[i + 2] = tmp.b;
      i += 3;
    }
    const index: number[] = [];
    const W = xs.length;
    for (let r = 0; r < zs.length - 1; r++) for (let c = 0; c < W - 1; c++) {
      const a = r * W + c, b = a + 1, d = a + W, e = d + 1;
      index.push(a, d, b, b, d, e);
    }
    const geometry = this.assets.own(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    // Steep ground reads as rock: recolour from the computed normals.
    const normals = geometry.getAttribute("normal");
    for (let k = 0; k < normals.count; k++) {
      const ny = normals.getY(k);
      const x = positions[k * 3], y = positions[k * 3 + 1], z = positions[k * 3 + 2];
      const steep = smoothstep(0.82, 0.55, ny) * (walkable(x, z, 0) ? 0.3 : 1);
      if (steep <= 0) continue;
      tmp.setRGB(colors[k * 3], colors[k * 3 + 1], colors[k * 3 + 2]);
      // Wooded slopes: dark leaf-mould and moss, with grey outcrops only where it is steepest or the noise says so.
      const outcrop = smoothstep(0.05, 0.45, fbm(x * 0.16 + 9, z * 0.16) + smoothstep(0.42, 0.2, ny) * 0.35);
      const strata = 0.5 + 0.5 * Math.sin(y * 2.3 + fbm(x * 0.3, z * 0.3) * 3);
      const slope = GROUND.forest.clone().lerp(GROUND.moss, 0.35 + 0.35 * noise2(x * 0.4, z * 0.4));
      tmp.lerp(slope.lerp(GROUND.rock.clone().lerp(GROUND.rockDark, strata * 0.7), outcrop), steep);
      colors[k * 3] = tmp.r; colors[k * 3 + 1] = tmp.g; colors[k * 3 + 2] = tmp.b;
    }
    const material = this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = "valley-ground";
    this.root.add(mesh);
    return mesh;
  }

  private groundColour(x: number, y: number, z: number, out: THREE.Color) {
    const n = fbm(x * 0.18, z * 0.18), fine = noise2(x * 1.7, z * 1.7);
    out.copy(GROUND.grass).lerp(GROUND.grassDeep, 0.5 + 0.5 * n);
    // Fallen-leaf litter under the trees and in drifts.
    const litter = smoothstep(0.1, 0.7, noise2(x * 0.32 + 7, z * 0.32 - 3) + 0.25 * fine);
    out.lerp(fine > 0 ? GROUND.litterRed : GROUND.litterGold, litter * 0.55);
    const { x: cx, w } = floorAt(z);
    const out1 = Math.abs(x - cx) - w;
    if (out1 > 0) out.lerp(GROUND.forest, smoothstep(0, 6, out1) * 0.75);
    if (y > CLIFF.top - 0.5 && z < cliffZ(x) - 0.5) out.lerp(GROUND.moss, 0.35);
    // Trails.
    const trail = trailAmount(x, z);
    if (trail > 0) out.lerp(GROUND.trail.clone().lerp(GROUND.trailDark, 0.5 + 0.5 * fine), trail * 0.9);
    // Stream bed and basin: pebbles.
    const st = streamNear(x, z);
    const bed = 1 - smoothstep(st.hw * 0.55, st.hw + 0.55, st.d);
    if (bed > 0 && z > BASIN.z + 2) out.lerp(GROUND.pebble.clone().lerp(GROUND.pebbleDark, 0.5 + 0.5 * fine), bed);
    const db = Math.hypot((x - BASIN.x) / 1.08, z - BASIN.z);
    if (db < BASIN.r + 0.9) out.lerp(GROUND.basin.clone().lerp(GROUND.pebble, 0.5 + 0.5 * fine), 1 - smoothstep(BASIN.r - 0.5, BASIN.r + 0.9, db));
  }

  // ───────────── cliff ─────────────

  private buildCliff() {
    const cols = 84, rows = 52;
    const x0 = -12.6, x1 = 12.6, y0 = CLIFF_FOOT - 1.4, y1 = CLIFF.top + 0.7;
    const positions: number[] = [], colors: number[] = [], index: number[] = [];
    const tmp = new THREE.Color();
    const tones = [C("#8e857b"), C("#7d746b"), C("#958a7c"), C("#726a62"), C("#867c70")];
    for (let r = 0; r <= rows; r++) for (let c = 0; c <= cols; c++) {
      const x = x0 + (x1 - x0) * c / cols, y = y0 + (y1 - y0) * r / rows;
      const z = cliffFaceZ(x, y);
      positions.push(x, y, z);
      // Banded strata: each band its own tone, darker in its shadowed upper part, with dark vertical joints.
      const band = (y - CLIFF_FOOT) / 1.35 + 0.35 * noise2(x * 0.3, 5), k = Math.floor(band), f = band - k;
      tmp.copy(tones[((k % tones.length) + tones.length) % tones.length]);
      tmp.lerp(GROUND.rockDark, 0.35 * smoothstep(0.35, 0, f) + 0.25 * smoothstep(0.8, 0.95, Math.abs(noise2(x * 1.1, k * 2.3))));
      // Moss and maple-red ivy only on ledge tops (small patches); the lip mossy.
      const ivy = smoothstep(0.55, 0.85, f) * smoothstep(0.2, 0.6, noise2(x * 0.7 + 11, k * 1.3));
      if (ivy > 0) tmp.lerp(noise2(x * 0.4, k) > 0.15 ? C("#a8472b") : C("#6f7a3c"), ivy * 0.7);
      if (y > CLIFF.top - 0.4) tmp.lerp(GROUND.moss, 0.5);
      // Wet, darker rock right behind the water's usual path and at the foot.
      tmp.multiplyScalar(1 - 0.12 * smoothstep(CLIFF_FOOT + 1, CLIFF_FOOT - 0.5, y));
      colors.push(tmp.r, tmp.g, tmp.b);
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c, b = a + 1, d = a + cols + 1, e = d + 1;
      index.push(a, b, d, b, e, d);
    }
    const geometry = this.assets.own(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    mesh.name = "valley-cliff";
    this.root.add(mesh);
  }

  // ───────────── vegetation, rocks, leaves ─────────────

  private buildTrees() {
    const rand = mulberry(41);
    const maples: { x: number; z: number; s: number; c: string }[] = [];
    const cedars: { x: number; z: number; s: number }[] = [];
    for (const t of FLOOR_TREES) maples.push({ x: t.x, z: t.z, s: 1.25 * t.scale, c: MAPLES[(t.tint * 3) % MAPLES.length] });
    for (let z = -110; z < 70; z += 2.3) for (let x = -70; x < 70; x += 2.3) {
      const px = x + (rand() - 0.5) * 2.1, pz = z + (rand() - 0.5) * 2.1;
      const { x: cx, w } = floorAt(pz);
      const out = Math.abs(px - cx) - w;
      const behindCliff = pz < cliffZ(px) - 1.2;
      if (!behindCliff && out < 0.6) continue;
      if (Math.abs(px) < 11 && pz > cliffZ(px) - 3.5 && pz < cliffZ(px) + 2) continue;
      // Dense near the floor, thinning up the slopes and far away (the far forest is mostly fog-coloured mass).
      const far = Math.hypot(px * 0.8, (pz - 5) * 0.55);
      const keep = behindCliff ? 0.5 - smoothstep(20, 80, -pz) * 0.25 : 0.95 - smoothstep(2, 30, out) * 0.45 - smoothstep(40, 90, far) * 0.35;
      if (rand() > keep) continue;
      const y = terrainHeight(px, pz);
      if (y > 40) continue;
      const cedar = rand() < (behindCliff ? 0.5 : 0.22 + smoothstep(5, 25, out) * 0.3);
      const s = 0.85 + rand() * 0.6 + smoothstep(5, 30, out) * 0.4;
      if (cedar) cedars.push({ x: px, z: pz, s });
      else maples.push({ x: px, z: pz, s, c: MAPLES[Math.floor(rand() * MAPLES.length)] });
    }
    const dummy = new THREE.Object3D(), color = new THREE.Color();
    const trunkGeo = this.assets.own(trunkGeometry());
    const crownGeo = this.assets.own(crownGeometry(rand));
    const wood = this.assets.own(new THREE.MeshLambertMaterial({ color: "#5e4334" }));
    const leafMat = this.assets.own(swayMaterial(new THREE.MeshLambertMaterial({ vertexColors: true }), this.time, this.windU));
    const trunks = this.assets.own(new THREE.InstancedMesh(trunkGeo, wood, maples.length + cedars.length));
    const crowns = this.assets.own(new THREE.InstancedMesh(crownGeo, leafMat, maples.length));
    maples.forEach((t, k) => {
      const y = terrainHeight(t.x, t.z) - 0.1;
      dummy.position.set(t.x, y, t.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.setScalar(t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(k, dummy.matrix);
      crowns.setMatrixAt(k, dummy.matrix);
      crowns.setColorAt(k, color.set(t.c).offsetHSL(0, 0, (rand() - 0.5) * 0.06));
    });
    const cedarGeo = this.assets.own(cedarGeometry());
    const cedarMat = this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true }));
    const cedarMesh = this.assets.own(new THREE.InstancedMesh(cedarGeo, cedarMat, cedars.length));
    cedars.forEach((t, k) => {
      const y = terrainHeight(t.x, t.z) - 0.1;
      dummy.position.set(t.x, y, t.z);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(t.s, t.s * (1.1 + rand() * 0.3), t.s);
      dummy.updateMatrix();
      trunks.setMatrixAt(maples.length + k, dummy.matrix);
      cedarMesh.setMatrixAt(k, dummy.matrix);
      cedarMesh.setColorAt(k, color.set(CEDAR).offsetHSL(0, 0, (rand() - 0.5) * 0.08));
    });
    for (const m of [trunks, crowns, cedarMesh]) { m.computeBoundingSphere(); this.root.add(m); }
    trunks.name = "valley-trunks"; crowns.name = "valley-maples"; cedarMesh.name = "valley-cedars";
  }

  private buildScatter() {
    const rand = mulberry(97);
    const dummy = new THREE.Object3D(), color = new THREE.Color();
    // Rocks: stream boulders, floor rocks, basin rim, slope outcrops and the stepping stones.
    const rocks: { x: number; y: number; z: number; s: [number, number, number]; c: string }[] = [];
    for (const p of STREAM_SAMPLES) {
      if (p.z < BASIN.z + 3 || rand() > 0.32) continue;
      const side = rand() < 0.5 ? -1 : 1, a = Math.atan2(1, 0);
      void a;
      const off = p.hw + 0.2 + rand() * 0.6;
      const nx = p.x + side * off, nz = p.z + (rand() - 0.5) * 0.6;
      if (CROSSINGS.some((c) => Math.hypot(nx - (c.a.x + c.b.x) / 2, nz - (c.a.z + c.b.z) / 2) < 2.4)) continue;
      const s = 0.25 + rand() * 0.45;
      rocks.push({ x: nx, y: terrainHeight(nx, nz) - s * 0.25, z: nz, s: [s * 1.3, s * 0.8, s], c: "#8e877d" });
    }
    for (const r of FLOOR_ROCKS) rocks.push({ x: r.x, y: terrainHeight(r.x, r.z) - r.r * 0.3, z: r.z, s: [r.r * 1.4, r.r * 1.05, r.r * 1.2], c: "#857e76" });
    for (let k = 0; k < 26; k++) {
      const a = Math.PI * (0.05 + 0.9 * k / 25) + Math.PI, rr = BASIN.r + 0.3 + rand() * 0.5;
      const x = BASIN.x + Math.cos(a) * rr * 1.08, z = BASIN.z - Math.sin(a) * rr * -1;
      if (z < BASIN.z - 1 || (Math.abs(x - 0.6) < 1.4 && z > BASIN.z + 3)) continue;
      const s = 0.3 + rand() * 0.5;
      rocks.push({ x, y: terrainHeight(x, z) - s * 0.3, z, s: [s * 1.4, s * 0.8, s * 1.1], c: "#7d776f" });
    }
    for (let k = 0; k < 90; k++) {
      const z = -28 + rand() * 72, { x: cx, w } = floorAt(z);
      const x = cx + (rand() < 0.5 ? -1 : 1) * (w + 0.4 + rand() * 9);
      const s = 0.5 + rand() * 1.4;
      rocks.push({ x, y: terrainHeight(x, z) - s * 0.3, z, s: [s * 1.5, s * 0.9, s * 1.2], c: rand() < 0.5 ? "#8b8178" : "#6f675f" });
    }
    const stones = CROSSINGS[1];
    for (let k = 0; k <= 5; k++) {
      const t = k / 5, x = stones.a.x + (stones.b.x - stones.a.x) * t, z = stones.a.z + (stones.b.z - stones.a.z) * t;
      rocks.push({ x, y: walkHeight(x, z) - 0.12, z, s: [0.42, 0.16, 0.36], c: "#9c968c" });
    }
    const rockMesh = this.assets.own(new THREE.InstancedMesh(this.assets.own(rockGeometry()),
      this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: false, flatShading: true })), rocks.length));
    rocks.forEach((r, k) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
      dummy.scale.set(...r.s);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(k, dummy.matrix);
      rockMesh.setColorAt(k, color.set(r.c).offsetHSL(0, 0, (rand() - 0.5) * 0.08));
    });
    rockMesh.name = "valley-rocks";
    this.root.add(rockMesh);

    // Bushes (vivid red dodan and gold shrubs) along the floor's edges and the stream.
    const bushes: { x: number; z: number; s: number; c: string }[] = [];
    for (let k = 0; k < 150; k++) {
      const z = -24 + rand() * 66, { x: cx, w } = floorAt(z);
      const x = cx + (rand() < 0.5 ? -1 : 1) * (w - 0.6 + rand() * 3.6);
      if (walkable(x, z, 0.5) && trailAmount(x, z) > 0.05) continue;
      bushes.push({ x, z, s: 0.5 + rand() * 0.55, c: ["#c4302b", "#d8472b", "#e0922f", "#9c3b2b", "#c9a43b"][Math.floor(rand() * 5)] });
    }
    const bushMesh = this.assets.own(new THREE.InstancedMesh(this.assets.own(bushGeometry()), this.assets.own(swayMaterial(
      new THREE.MeshLambertMaterial({ vertexColors: true }), this.time, this.windU)), bushes.length));
    bushes.forEach((b, k) => {
      dummy.position.set(b.x, terrainHeight(b.x, b.z) - 0.05, b.z);
      dummy.rotation.set(0, rand() * 6.28, 0);
      dummy.scale.set(b.s * 1.2, b.s, b.s * 1.1);
      dummy.updateMatrix();
      bushMesh.setMatrixAt(k, dummy.matrix);
      bushMesh.setColorAt(k, color.set(b.c));
    });
    bushMesh.name = "valley-bushes";
    this.root.add(bushMesh);

    // Susuki (pampas grass): feathery gold plumes by the stream and at the floor's edge.
    const plumes: { x: number; z: number; s: number }[] = [];
    for (let k = 0; k < 220; k++) {
      let x: number, z: number;
      if (k < 110) {
        const p = STREAM_SAMPLES[Math.floor(rand() * STREAM_SAMPLES.length)];
        if (p.z < BASIN.z + 4) continue;
        const side = rand() < 0.5 ? -1 : 1;
        x = p.x + side * (p.hw + 0.5 + rand() * 0.9); z = p.z + (rand() - 0.5);
      } else {
        z = -20 + rand() * 60; const { x: cx, w } = floorAt(z);
        x = cx + (rand() < 0.5 ? -1 : 1) * (w - 1 + rand() * 2.4);
      }
      if (trailAmount(x, z) > 0.1 || CROSSINGS.some((c) => Math.hypot(x - (c.a.x + c.b.x) / 2, z - (c.a.z + c.b.z) / 2) < 2.6)) continue;
      plumes.push({ x, z, s: 0.7 + rand() * 0.5 });
    }
    const grassMat = this.assets.own(swayMaterial(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), this.time, this.windU, 0.22));
    const grass = this.assets.own(new THREE.InstancedMesh(this.assets.own(susukiGeometry()), grassMat, plumes.length));
    plumes.forEach((p, k) => {
      dummy.position.set(p.x, terrainHeight(p.x, p.z) - 0.04, p.z);
      dummy.rotation.set(0, rand() * 6.28, 0);
      dummy.scale.setScalar(p.s);
      dummy.updateMatrix();
      grass.setMatrixAt(k, dummy.matrix);
    });
    grass.name = "valley-susuki";
    this.root.add(grass);

    // Fallen leaves: flat flecks over the floor (fewer on the trails), lying on the ground.
    const leafGeo = this.assets.own(new THREE.PlaneGeometry(0.16, 0.12).rotateX(-Math.PI / 2));
    const flecks = this.assets.own(new THREE.InstancedMesh(leafGeo, this.assets.own(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })), 1400));
    let n = 0;
    for (let k = 0; k < 4000 && n < 1400; k++) {
      const z = -26 + rand() * 72, { x: cx, w } = floorAt(z);
      const x = cx + (rand() * 2 - 1) * (w + 1.5);
      if (!walkable(x, z, 0) && Math.abs(x - cx) < w - 0.5) continue;
      if (trailAmount(x, z) > 0.3 && rand() < 0.7) continue;
      dummy.position.set(x, terrainHeight(x, z) + 0.035, z);
      dummy.rotation.set((rand() - 0.5) * 0.3, rand() * 6.28, (rand() - 0.5) * 0.3);
      dummy.scale.setScalar(0.8 + rand() * 0.9);
      dummy.updateMatrix();
      flecks.setMatrixAt(n, dummy.matrix);
      flecks.setColorAt(n++, color.set(FALLEN[Math.floor(rand() * FALLEN.length)]));
    }
    flecks.count = n;
    flecks.name = "valley-fallen-leaves";
    this.root.add(flecks);
  }

  /** Gently falling leaves in a box that follows the player (one instanced draw, animated in the shader). */
  private buildFallingLeaves() {
    const count = 110;
    const geo = this.assets.own(new THREE.PlaneGeometry(0.17, 0.13));
    const seeds = new Float32Array(count * 4), rand = mulberry(7);
    for (let i = 0; i < count; i++) seeds.set([rand(), rand(), rand(), rand()], i * 4);
    geo.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 4));
    const material = this.assets.own(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }));
    const time = this.time, centre = this.leafCentre, wind = this.windU;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time; shader.uniforms.uCentre = centre; shader.uniforms.uWind = wind;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
        attribute vec4 seed; uniform float uTime; uniform vec3 uCentre; uniform float uWind;`)
        .replace("#include <begin_vertex>", `
          float fallT = fract(seed.w + uTime * (0.045 + seed.z * 0.03));
          float spin = uTime * (1.2 + seed.x * 2.0) + seed.y * 6.28;
          vec3 local = position;
          float cs = cos(spin), sn = sin(spin);
          local.xy = mat2(cs, -sn, sn, cs) * local.xy;
          local.yz = mat2(cos(spin * 0.7), -sin(spin * 0.7), sin(spin * 0.7), cos(spin * 0.7)) * local.yz;
          vec3 box = vec3(seed.x - 0.5, 0.0, seed.y - 0.5) * vec3(30.0, 0.0, 30.0);
          box.x += sin(uTime * 0.6 + seed.z * 6.28) * 0.8 + fallT * 3.0 * uWind;
          vec3 transformed = local + uCentre + box + vec3(0.0, 9.0 - fallT * 10.0, 0.0);`);
    };
    const mesh = this.assets.own(new THREE.InstancedMesh(geo, material, count));
    const color = new THREE.Color();
    for (let i = 0; i < count; i++) mesh.setColorAt(i, color.set(FALLEN[i % FALLEN.length]));
    mesh.frustumCulled = false;
    mesh.name = "valley-falling-leaves";
    this.root.add(mesh);
  }

  // ───────────── props ─────────────

  private buildProps() {
    const p = new Parts();
    // Footbridge: arched planks with rails.
    const bridge = CROSSINGS[0];
    const dx = bridge.b.x - bridge.a.x, dz = bridge.b.z - bridge.a.z, len = Math.hypot(dx, dz), heading = Math.atan2(dx, dz);
    const planks = 13;
    for (let k = 0; k <= planks; k++) {
      const t = k / planks, x = bridge.a.x + dx * t, z = bridge.a.z + dz * t;
      const y = walkHeight(x, z) - 0.05;
      p.box(1.5, 0.07, len / planks * 0.92, k % 2 ? "#8a6544" : "#7c5a3c", { p: [x, y, z], r: [Math.cos(Math.PI * t) * 0.3, heading, 0] });
    }
    for (const side of [-1, 1]) {
      const ox = Math.cos(heading) * 0.72 * side, oz = -Math.sin(heading) * 0.72 * side;
      for (let k = 0; k <= 4; k++) {
        const t = k / 4, x = bridge.a.x + dx * t + ox, z = bridge.a.z + dz * t + oz;
        p.cyl(0.05, 0.05, 0.75, "#6b4b31", { p: [x, walkHeight(bridge.a.x + dx * t, bridge.a.z + dz * t) + 0.32, z] }, 6);
      }
      for (let k = 0; k < 8; k++) {
        const t0 = k / 8, t1 = (k + 1) / 8;
        const ax = bridge.a.x + dx * t0, az = bridge.a.z + dz * t0, bx = bridge.a.x + dx * t1, bz = bridge.a.z + dz * t1;
        const ay = walkHeight(ax, az) + 0.68, by = walkHeight(bx, bz) + 0.68;
        const seg = Math.hypot(bx - ax, by - ay, bz - az);
        p.box(0.06, 0.06, seg, "#9a7350", { p: [(ax + bx) / 2 + ox, (ay + by) / 2, (az + bz) / 2 + oz],
          r: [-Math.atan2(by - ay, Math.hypot(bx - ax, bz - az)), heading, 0] });
      }
    }
    // Pavilion (azumaya): four posts, a low hipped roof, a bench inside.
    {
      const { x, z, w, d, heading: hd } = PAVILION;
      const y = walkHeight(x, z);
      const c = Math.cos(hd), s = Math.sin(hd);
      const at = (lx: number, lz: number): [number, number] => [x + lx * c + lz * s, z - lx * s + lz * c];
      p.box(w + 0.3, 0.16, d + 0.3, "#8f8578", { p: [x, y + 0.06, z], r: [0, hd, 0] });
      for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const [qx, qz] = at(px * (w / 2 - 0.15), pz * (d / 2 - 0.15));
        p.box(0.16, 2.3, 0.16, "#6e4a34", { p: [qx, y + 1.2, qz], r: [0, hd, 0] });
      }
      p.add(new THREE.ConeGeometry(Math.hypot(w, d) * 0.62, 1.15, 4, 1), "#5a4a42", { p: [x, y + 2.85, z], r: [0, hd + Math.PI / 4, 0], s: [1, 1, d / w] });
      p.add(new THREE.ConeGeometry(0.16, 0.3, 4), "#3e332d", { p: [x, y + 3.55, z], r: [0, hd, 0] });
      const [bx, bz] = at(0, -d / 2 + 0.55);
      p.box(w - 0.6, 0.08, 0.42, "#9a7350", { p: [bx, y + 0.46, bz], r: [0, hd, 0] });
    }
    // Benches facing the falls.
    for (const b of BENCHES) {
      const y = walkHeight(b.x, b.z), h = Math.atan2(b.look.x - b.x, b.look.z - b.z);
      p.box(1.5, 0.07, 0.42, "#9c7651", { p: [b.x, y + 0.44, b.z], r: [0, h, 0] });
      p.box(1.5, 0.3, 0.06, "#8c6847", { p: [b.x - Math.sin(h) * 0.2, y + 0.68, b.z - Math.cos(h) * 0.2], r: [-0.15, h, 0] });
      for (const side of [-1, 1]) p.box(0.14, 0.42, 0.4, "#8a8278", { p: [b.x + Math.cos(h) * side * 0.62, y + 0.21, b.z - Math.sin(h) * side * 0.62], r: [0, h, 0] });
    }
    // Stone lantern (tōrō).
    {
      const { x, z } = LANTERN, y = walkHeight(x, z);
      p.cyl(0.32, 0.38, 0.2, "#8e887e", { p: [x, y + 0.1, z] }, 6);
      p.cyl(0.11, 0.13, 0.62, "#99928a", { p: [x, y + 0.51, z] }, 6);
      p.box(0.46, 0.1, 0.46, "#8e887e", { p: [x, y + 0.86, z] });
      p.box(0.32, 0.28, 0.32, "#a39c92", { p: [x, y + 1.05, z] });
      p.box(0.18, 0.16, 0.34, "#f2d48a", { p: [x, y + 1.05, z] });
      p.add(new THREE.ConeGeometry(0.42, 0.28, 6), "#857f76", { p: [x, y + 1.33, z] });
      p.sphere(0.07, "#857f76", { p: [x, y + 1.5, z] }, 6, 4);
    }
    // A small wayside shrine (hokora) by the basin.
    {
      const { x, z } = SHRINE, y = walkHeight(x, z), h = Math.atan2(0 - x, -24 - z);
      p.box(0.9, 0.35, 0.8, "#8c867c", { p: [x, y + 0.17, z], r: [0, h, 0] });
      p.box(0.56, 0.5, 0.5, "#9a6a46", { p: [x, y + 0.6, z], r: [0, h, 0] });
      p.add(new THREE.ConeGeometry(0.55, 0.32, 4), "#4f4540", { p: [x, y + 1.0, z], r: [0, h + Math.PI / 4, 0] });
      p.box(0.24, 0.24, 0.02, "#c9452f", { p: [x + Math.sin(h) * 0.26, y + 0.62, z + Math.cos(h) * 0.26], r: [0, h, 0] });
    }
    // Signpost at the entrance.
    {
      const { x, z } = SIGNPOST, y = walkHeight(x, z);
      p.box(0.12, 1.6, 0.12, "#6e4a34", { p: [x, y + 0.8, z] });
    }
    // A low rope fence at the maple viewpoint's north edge.
    for (let k = 0; k < 6; k++) {
      const a = -0.4 + k * 0.32, x = -8.2 + Math.sin(a) * 2.9, z = -3.6 - Math.cos(a) * 2.9;
      p.cyl(0.05, 0.06, 0.7, "#6e4a34", { p: [x, walkHeight(x, z) + 0.35, z] }, 6);
    }
    const props = p.mesh(this.assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    this.assets.own(props.geometry);
    props.name = "valley-props";
    this.root.add(props);
    // Signboard text.
    const board = new THREE.Mesh(this.assets.own(new THREE.PlaneGeometry(1.3, 0.62)),
      this.assets.own(new THREE.MeshLambertMaterial({ map: this.assets.own(signTexture()) })));
    board.position.set(SIGNPOST.x, walkHeight(SIGNPOST.x, SIGNPOST.z) + 1.45, SIGNPOST.z + 0.08);
    board.rotation.y = 0.3;
    board.name = "valley-sign";
    this.root.add(board);
  }

  // ───────────── water ─────────────

  private buildDryBed() {
    // Damp-dark stones in the dry channel and a dry, cracked basin (always there; water covers it once restored).
    const g = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(this.assets.own(g), this.assets.own(new THREE.MeshLambertMaterial({ color: "#7c7a70", transparent: true, opacity: 0.55, depthWrite: false })));
    mesh.position.set(BASIN.x, terrainHeight(BASIN.x, BASIN.z) + 0.04, BASIN.z);
    mesh.scale.set(BASIN.r * 0.75 * 1.08, 1, BASIN.r * 0.75);
    mesh.name = "valley-dry-basin";
    this.root.add(mesh);
    return mesh;
  }

  private waterMaterial(kind: "stream" | "basin") {
    const u = this.flowU, time = this.time;
    const material = new THREE.MeshLambertMaterial({ color: "#3f86a6", transparent: true, depthWrite: false });
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uTime: time, uFront: u.front, uBasin: u.basin });
      shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
        attribute vec2 flow; varying vec2 vFlow; varying vec3 vWorld;`)
        .replace("#include <begin_vertex>", `#include <begin_vertex>
          vFlow = flow; vWorld = (modelMatrix * vec4(position, 1.0)).xyz;`);
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>
        uniform float uTime; uniform float uFront; uniform float uBasin; varying vec2 vFlow; varying vec3 vWorld;
        float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          ${kind === "stream"
            ? `float along = vFlow.x - uTime * 1.6; float across = vFlow.y;
               float ripple = vn(vec2(along * 1.6, across * 3.0)) * 0.6 + vn(vec2(along * 4.0, across * 7.0 + uTime)) * 0.4;
               float edge = smoothstep(0.62, 1.0, abs(across));
               diffuseColor.rgb = mix(diffuseColor.rgb * 0.85, vec3(0.78, 0.9, 0.95), smoothstep(0.6, 0.95, ripple) * 0.55 + edge * 0.35);
               float present = 1.0 - smoothstep(uFront - 2.0, uFront, vFlow.x);
               diffuseColor.a = present * (0.82 - edge * 0.35);`
            : `float r = length(vFlow); float ripple = vn(vec2(r * 3.0 - uTime * 0.9, atan(vFlow.y, vFlow.x) * 3.0));
               float foam = smoothstep(0.55, 0.95, vn(vWorld.xz * 2.2 + vec2(0.0, -uTime * 0.6))) * smoothstep(0.75, 0.2, r) * 0.5;
               diffuseColor.rgb = mix(diffuseColor.rgb * 0.9, vec3(0.85, 0.93, 0.96), smoothstep(0.62, 0.92, ripple) * 0.35 + foam);
               diffuseColor.a = uBasin * (0.86 - smoothstep(0.85, 1.0, r) * 0.5);`}`);
    };
    return this.assets.own(material);
  }

  private buildStream() {
    const positions: number[] = [], flow: number[] = [], index: number[] = [];
    STREAM_SAMPLES.forEach((p, i) => {
      const next = STREAM_SAMPLES[Math.min(STREAM_SAMPLES.length - 1, i + 1)], prev = STREAM_SAMPLES[Math.max(0, i - 1)];
      const tx = next.x - prev.x, tz = next.z - prev.z, len = Math.hypot(tx, tz) || 1;
      const nx = -tz / len, nz = tx / len;
      const y = terrainHeight(p.x, p.z, false) - 0.27;
      for (const side of [-1, 1]) {
        positions.push(p.x + nx * p.hw * 0.92 * side, y, p.z + nz * p.hw * 0.92 * side);
        flow.push(p.s, side);
      }
      if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
    const geometry = this.assets.own(new THREE.BufferGeometry());
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("flow", new THREE.Float32BufferAttribute(flow, 2));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.waterMaterial("stream"));
    mesh.renderOrder = 2;
    mesh.visible = false;
    mesh.name = "valley-stream";
    this.root.add(mesh);
    return mesh;
  }

  private buildBasin() {
    const geometry = this.assets.own(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2));
    const pos = geometry.getAttribute("position");
    const flow = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) { flow[i * 2] = pos.getX(i); flow[i * 2 + 1] = pos.getZ(i); }
    geometry.setAttribute("flow", new THREE.BufferAttribute(flow, 2));
    const mesh = new THREE.Mesh(geometry, this.waterMaterial("basin"));
    mesh.position.set(BASIN.x, BASIN_WATER_Y, BASIN.z - 0.2);
    mesh.scale.set((BASIN.r + 0.35) * 1.08, 1, BASIN.r + 0.55);
    mesh.renderOrder = 2;
    mesh.visible = false;
    mesh.name = "valley-basin-water";
    this.root.add(mesh);
    return mesh;
  }

  /**
   * Build (or replace) the child's waterfall. `flowing` false starts it dry for the restoration cinematic, which
   * then drives `setFlow`; true shows it already running (reloads, return visits).
   */
  setWaterfall(params: WaterfallParams | null, flowing = true) {
    if (this.fallMesh) { this.fallMesh.removeFromParent(); this.fallMesh.geometry.dispose(); this.fallMesh = null; }
    if (this.splash) { this.splash.removeFromParent(); this.splash = null; }
    for (const m of this.mist) m.removeFromParent();
    this.mist = [];
    this.mask = params ? decodeWaterfall(params) : null;
    if (!this.mask) { this.setFlow({ fall: 0, strength: 0, basin: 0, stream: 0 }); return; }
    this.fallMesh = new THREE.Mesh(fallGeometry(this.mask), this.fallMaterial());
    this.fallMesh.renderOrder = 3;
    this.fallMesh.name = "valley-waterfall";
    this.root.add(this.fallMesh);
    const spans = splashSpans(this.mask);
    const foamGeo = this.assets.own(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2));
    this.splash = this.assets.own(new THREE.InstancedMesh(foamGeo, this.foamMaterial(), Math.max(1, spans.length * 3)));
    const dummy = new THREE.Object3D();
    let n = 0;
    for (const s of spans) {
      const w = s.x1 - s.x0, cx = (s.x0 + s.x1) / 2;
      for (let k = 0; k < 3; k++) {
        dummy.position.set(cx + (k - 1) * w * 0.25, BASIN_WATER_Y + 0.03 + k * 0.004, cliffFaceZ(cx, CLIFF_FOOT) + 0.5 + k * 0.45);
        dummy.scale.set(Math.max(0.6, w * 0.7) + k * 0.4, 1, 0.75 + k * 0.35);
        dummy.updateMatrix();
        this.splash.setMatrixAt(n++, dummy.matrix);
      }
      for (let k = 0; k < 2; k++) {
        const sprite = new THREE.Sprite(this.mistMaterial);
        sprite.position.set(cx + (k - 0.5) * w * 0.4, BASIN_WATER_Y + 0.9 + k * 0.6, cliffFaceZ(cx, CLIFF_FOOT) + 0.9);
        sprite.scale.setScalar(Math.max(2, w * 1.4) + k);
        sprite.renderOrder = 4;
        this.mist.push(sprite);
        this.root.add(sprite);
      }
    }
    this.splash.count = n;
    this.splash.renderOrder = 3;
    this.splash.name = "valley-splash";
    this.root.add(this.splash);
    this.setFlow(flowing ? { fall: 1, strength: 1, basin: 1, stream: 1 } : { fall: 0, strength: 0, basin: 0, stream: 0 });
  }

  /** Restoration progress: the water front down the face, its strength, the basin filling, the stream's front. */
  setFlow({ fall, strength, basin, stream }: { fall: number; strength: number; basin: number; stream: number }) {
    const u = this.flowU;
    u.fall.value = fall; u.strength.value = strength; u.basin.value = basin;
    u.front.value = stream * (STREAM_LENGTH + 3);
    this.basinWater.visible = basin > 0.001;
    this.basinWater.position.y = THREE.MathUtils.lerp(terrainHeight(BASIN.x, BASIN.z) + 0.05, BASIN_WATER_Y, Math.min(1, basin * 1.15));
    this.streamWater.visible = stream > 0.001;
    (this.dryBed.material as THREE.MeshLambertMaterial).opacity = 0.55 * (1 - basin);
    if (this.splash) this.splash.visible = fall > 0.97;
    this.mistMaterial.opacity = Math.max(0, fall - 0.9) * 10 * 0.5 * strength;
  }

  private fallMaterial() {
    const u = this.flowU, time = this.time;
    return this.assets.own(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsLib.fog, uTime: time, uFall: u.fall, uStrength: u.strength },
      vertexShader: `
        attribute float wet; attribute vec2 face; varying float vWet; varying vec2 vFace;
        #include <fog_pars_vertex>
        void main() {
          vWet = wet; vFace = face;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float uTime; uniform float uFall; uniform float uStrength; varying float vWet; varying vec2 vFace;
        #include <fog_pars_fragment>
        float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          // vFace: x across the face (m), y = metres fallen from the lip.
          float drop = vFace.y;
          float front = uFall * ${(CLIFF.top - CLIFF_FOOT + 0.6).toFixed(2)};
          float present = 1.0 - smoothstep(front - 0.8, front, drop);
          float streak = vn(vec2(vFace.x * 5.0, drop * 0.35 - uTime * 2.4)) * 0.6 + vn(vec2(vFace.x * 13.0, drop * 1.1 - uTime * 4.2)) * 0.4;
          float foam = smoothstep(0.55, 0.9, streak) + smoothstep(0.9, 0.2, drop) * 0.6 + smoothstep(${(CLIFF.top - CLIFF_FOOT - 1.6).toFixed(2)}, ${(CLIFF.top - CLIFF_FOOT).toFixed(2)}, drop) * 0.7;
          vec3 water = mix(vec3(0.42, 0.64, 0.74), vec3(0.96, 0.98, 1.0), clamp(foam, 0.0, 1.0) * 0.85 + 0.15);
          float edge = smoothstep(0.0, 0.55, vWet);
          gl_FragColor = vec4(water, present * edge * (0.55 + 0.4 * streak) * (0.35 + 0.65 * uStrength));
          #include <fog_fragment>
        }`
    }));
  }

  private foamMaterial() {
    const time = this.time;
    return this.assets.own(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: { ...THREE.UniformsLib.fog, uTime: time },
      vertexShader: `varying vec2 vUv; varying vec3 vW;
        #include <fog_pars_vertex>
        void main() { vUv = uv; vec4 w = instanceMatrix * vec4(position, 1.0); vW = (modelMatrix * w).xyz;
          vec4 mvPosition = modelViewMatrix * w; gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform float uTime; varying vec2 vUv; varying vec3 vW;
        #include <fog_pars_fragment>
        float h21(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
        void main() { float r = length(vUv - 0.5) * 2.0;
          float n = vn(vW.xz * 4.0 + vec2(0.0, uTime * 3.0)) * 0.6 + vn(vW.xz * 9.0 - vec2(uTime * 2.0, 0.0)) * 0.4;
          float a = smoothstep(1.0, 0.25, r) * (0.35 + 0.6 * smoothstep(0.35, 0.75, n));
          gl_FragColor = vec4(vec3(0.97, 0.99, 1.0), a * 0.8);
          #include <fog_fragment>
        }`
    }));
  }

  // ───────────── collectible leaves ─────────────

  /** Show the beautiful leaves not yet found (indices into LEAF_SPOTS). */
  setLeaves(found: readonly number[]) {
    for (const s of this.leaves) s.removeFromParent();
    this.leaves.length = 0;
    const material = this.assets.own(new THREE.SpriteMaterial({ map: this.assets.own(mapleTexture()), transparent: true, depthWrite: false }));
    LEAF_SPOTS.forEach((spot, i) => {
      const sprite = new THREE.Sprite(material);
      sprite.name = `valley-leaf-${i}`;
      sprite.userData.leaf = i;
      sprite.position.set(spot.x, walkHeight(spot.x, spot.z) + 0.8, spot.z);
      sprite.scale.setScalar(0.62);
      sprite.visible = !found.includes(i);
      this.leaves.push(sprite);
      this.root.add(sprite);
    });
  }
  get leafSprites(): readonly THREE.Sprite[] { return this.leaves; }
  hideLeaf(i: number) { const s = this.leaves[i]; if (s) s.visible = false; }

  // ───────────── frame ─────────────

  setTimeOfDay(time: TimeOfDay) { this.timeOfDay = time; this.updateSky(0); }

  private updateSky(dt: number) {
    const sun = this.scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)!;
    const hemi = this.scene.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight)!;
    const fog = this.scene.fog as THREE.Fog;
    getSky(this.root)?.update({ season: "autumn", timeOfDay: this.timeOfDay, darkness: 0, rain: 0, snow: 0, cloudOpacity: 0.55,
      flash: 0, dt, wind: this.windU.value, sun, hemisphere: hemi, fog });
    if (this.timeOfDay === "day") {
      applyTimeOfDayLighting("day", sun, hemi, fog, 0, 0, 0);
      // Low autumn sun from the south-west: the south-facing cliff and the falls catch the light.
      sun.position.set(-16, 20, 24);
    }
    fog.near = Math.max(fog.near, 55); fog.far = Math.max(fog.far, 200);
    this.lighting.applyWeather();
  }

  update(dt: number, player: THREE.Vector3) {
    this.time.value += dt * animSpeed();
    this.windU.value = 0.3 + 0.15 * Math.sin(this.time.value * 0.13) + this.gust;
    this.leafCentre.value.set(player.x, walkHeight(player.x, player.z), player.z - 4);
    this.updateSky(dt);
    const t = this.time.value;
    for (const [i, s] of this.leaves.entries()) {
      if (!s.visible) continue;
      const spot = LEAF_SPOTS[i];
      s.position.y = walkHeight(spot.x, spot.z) + 0.8 + Math.sin(t * 2 + i) * 0.12;
      s.material.rotation = Math.sin(t * 1.3 + i) * 0.4;
    }
    for (const [i, m] of this.mist.entries()) {
      m.position.y = BASIN_WATER_Y + 0.9 + (i % 2) * 0.6 + Math.sin(t * 0.7 + i) * 0.25;
      m.material.rotation = t * 0.05 * (i % 2 ? 1 : -1);
    }
    // The falls' voice, louder near the basin.
    if (this.mask && this.flowU.strength.value > 0.05) {
      this.rushAge += dt;
      if (!this.rush || this.rushAge > 27) { this.rush?.stop(1.5); this.rush = audio.waterRush(30); this.rushAge = 0; }
      const d = Math.hypot(player.x - BASIN.x, player.z - BASIN.z);
      this.rush.level(this.flowU.strength.value * (0.18 + 0.5 * (1 - smoothstep(4, 40, d))));
    } else if (this.rush) { this.rush.stop(0.6); this.rush = null; }
  }

  /** Camera follow over the terrain (the town's framing, a little closer in the valley). */
  follow(player: THREE.Vector3, out: View) {
    const x = THREE.MathUtils.clamp(player.x, -9, 9);
    const z = THREE.MathUtils.clamp(player.z - 2.4, -17, 38);
    const y = walkHeight(THREE.MathUtils.clamp(player.x, -10, 10), z);
    out.pos.set(x, y + 9.6, z + 11.4);
    out.look.set(x, y + 0.9, z);
    return out;
  }

  state() {
    return {
      restored: this.restored, flow: { fall: this.flowU.fall.value, strength: this.flowU.strength.value, basin: this.flowU.basin.value,
        stream: this.flowU.front.value / (STREAM_LENGTH + 3) },
      leaves: this.leaves.map((s) => s.visible), falls: this.mask ? splashSpans(this.mask).length : 0
    };
  }

  dispose() {
    this.rush?.stop(0.4);
    this.rush = null;
    if (this.fallMesh) this.fallMesh.geometry.dispose();
    this.scene.remove(this.root);
    this.assets.dispose();
  }
}

/** The rock face's surface: the concave plan, rock bulges and strata ledges, a talus apron at the foot. */
export function cliffFaceZ(x: number, y: number) {
  // Columnar blocks (x) over stepped strata ledges (y): each band leans out a little at its foot.
  const band = (y - CLIFF_FOOT) / 1.35 + 0.35 * noise2(x * 0.3, 5);
  const ledge = 0.2 * smoothstep(0.55, 1, band - Math.floor(band));
  const block = 0.16 * Math.abs(noise2(x * 0.75 + 3, Math.floor(band) * 1.7));
  const bulge = Math.max(-0.22, 0.26 * fbm(x * 0.4, y * 0.3)) + ledge + block;
  const apron = Math.max(0, CLIFF_FOOT + 0.6 - y) * 0.55;
  const lip = smoothstep(CLIFF.top - 0.6, CLIFF.top + 0.3, y) * 0.35;
  return cliffZ(x) + 0.17 + bulge + apron + lip;
}

/** The water sheet: a grid over the face with per-vertex wetness (soft edges that keep the drawing's outline). */
function fallGeometry(mask: FallMask) {
  const { cols, rows, cell } = mask;
  const [ox, top] = mask.params.origin;
  const vertexWet = (c: number, r: number) => (mask.at(c - 1, r - 1) + mask.at(c, r - 1) + mask.at(c - 1, r) + mask.at(c, r)) / 4;
  const positions: number[] = [], wet: number[] = [], face: number[] = [], index: number[] = [];
  const ids = new Int32Array((cols + 1) * (rows + 1)).fill(-1);
  const id = (c: number, r: number) => {
    const k = r * (cols + 1) + c;
    if (ids[k] >= 0) return ids[k];
    const x = ox + c * cell, y = top - r * cell, drop = top - y;
    // Water leaves the lip in a short arc, then clings close to the rock.
    const arc = 0.55 * Math.exp(-drop / 0.9) + 0.18;
    positions.push(x + 0.03 * Math.sin(y * 4 + x), y, cliffFaceZ(x, y) + arc);
    wet.push(vertexWet(c, r));
    face.push(x, drop);
    ids[k] = positions.length / 3 - 1;
    return ids[k];
  };
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    // A cell draws if it, or a neighbour, is wet: the soft rim keeps the outline smooth.
    let near = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) near += mask.at(c + dc, r + dr);
    if (!near) continue;
    const a = id(c, r), b = id(c + 1, r), d = id(c, r + 1), e = id(c + 1, r + 1);
    index.push(a, d, b, b, d, e);
  }
  // Below the frame's last row the water meets the pool.
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("wet", new THREE.Float32BufferAttribute(wet, 1));
  geometry.setAttribute("face", new THREE.Float32BufferAttribute(face, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

// ───────────── shapes and textures ─────────────

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function trunkGeometry() {
  const p = new Parts();
  p.cyl(0.09, 0.17, 2.2, "#5e4334", { p: [0, 1.1, 0] }, 6);
  p.cyl(0.04, 0.07, 1.1, "#5e4334", { p: [0.32, 2.1, 0.05], r: [0, 0, -0.75] }, 5);
  p.cyl(0.04, 0.07, 1.0, "#5e4334", { p: [-0.28, 2.2, -0.08], r: [0.1, 0, 0.7] }, 5);
  return p.build();
}

/** A maple crown: five merged blobs, lighter on top (multiplied by each tree's instance colour). */
export function crownGeometry(rand: () => number) {
  const p = new Parts();
  const blobs: [number, number, number, number][] = [[0, 2.85, 0, 1.15], [0.75, 2.55, 0.2, 0.8], [-0.7, 2.6, -0.15, 0.85], [0.1, 3.45, -0.1, 0.8], [0.15, 2.4, -0.7, 0.7]];
  for (const [x, y, z, r] of blobs) {
    const g = new THREE.IcosahedronGeometry(r, 1);
    const pos = g.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const k = 1 + (rand() - 0.5) * 0.18;
      pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.92, pos.getZ(i) * k);
    }
    p.add(g, new THREE.Color(1, 1, 1).multiplyScalar(0.82 + (y - 2.4) * 0.16), { p: [x, y, z] });
  }
  return p.build();
}

export function cedarGeometry() {
  const p = new Parts();
  p.cone(1.05, 2.0, "#ffffff", { p: [0, 2.0, 0] }, 7);
  p.cone(0.82, 1.7, "#f0f0f0", { p: [0, 3.0, 0] }, 7);
  p.cone(0.55, 1.4, "#e2e2e2", { p: [0, 3.9, 0] }, 7);
  return p.build();
}

function bushGeometry() {
  const p = new Parts();
  p.sphere(0.55, "#ffffff", { p: [0, 0.38, 0], s: [1, 0.75, 1] }, 8, 6);
  p.sphere(0.4, "#e6e6e6", { p: [0.4, 0.3, 0.1], s: [1, 0.8, 1] }, 7, 5);
  p.sphere(0.38, "#f2f2f2", { p: [-0.35, 0.28, -0.12], s: [1, 0.8, 1] }, 7, 5);
  return p.build();
}

/** Susuki: a few stems with leaning, feathery plumes (crossed thin planes). */
function susukiGeometry() {
  const p = new Parts();
  for (let k = 0; k < 5; k++) {
    const a = k / 5 * Math.PI * 2, lean = 0.18 + (k % 2) * 0.1;
    const h = 0.9 + (k % 3) * 0.18;
    p.box(0.025, h, 0.001, "#9a8c55", { p: [Math.sin(a) * 0.08, h / 2, Math.cos(a) * 0.08], r: [Math.cos(a) * lean, 0, -Math.sin(a) * lean] });
    p.box(0.11, 0.34, 0.001, "#efe2b8", { p: [Math.sin(a) * (0.08 + lean * h), h + 0.05, Math.cos(a) * (0.08 + lean * h)], r: [Math.cos(a) * lean * 1.6, a, -Math.sin(a) * lean * 1.6] });
  }
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * Math.PI * 2 + 0.4;
    p.box(0.05, 0.6, 0.001, "#b0a065", { p: [Math.sin(a) * 0.12, 0.28, Math.cos(a) * 0.12], r: [Math.cos(a) * 0.5, a, -Math.sin(a) * 0.5] });
  }
  return p.build();
}

function rockGeometry() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  const pos = g.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + 0.18 * Math.sin(x * 3.1 + y * 2.3 + z * 1.7);
    pos.setXYZ(i, x * k, Math.max(-0.35, y) * k, z * k);
  }
  g.computeVertexNormals();
  return g;
}

/** Leaves and bushes sway in the breeze (vertex shader, by height above the base). */
function swayMaterial<M extends THREE.MeshLambertMaterial>(material: M, time: { value: number }, wind: { value: number }, amount = 0.08): M {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSwayTime = time; shader.uniforms.uSwayWind = wind;
    shader.vertexShader = shader.vertexShader.replace("#include <common>", `#include <common>
      uniform float uSwayTime; uniform float uSwayWind;`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 swayAnchor = instanceMatrix[3].xz;
        #else
          vec2 swayAnchor = vec2(0.0);
        #endif
        float swayK = max(0.0, position.y - 1.6) * ${amount.toFixed(3)} + max(0.0, position.y) * ${(amount * 0.4).toFixed(3)};
        transformed.x += sin(uSwayTime * 1.3 + swayAnchor.x * 0.7 + swayAnchor.y * 0.4) * swayK * (0.6 + uSwayWind);
        transformed.z += cos(uSwayTime * 1.1 + swayAnchor.y * 0.6) * swayK * 0.5 * (0.6 + uSwayWind);`);
  };
  return material;
}

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext("2d")!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function mistTexture() {
  return canvasTex(128, 128, (g) => {
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,255,255,0.75)");
    grad.addColorStop(0.5, "rgba(245,250,255,0.3)");
    grad.addColorStop(1, "rgba(240,248,255,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
  });
}

export function signTexture() {
  return canvasTex(256, 122, (g) => {
    g.fillStyle = "#a97c52"; g.fillRect(0, 0, 256, 122);
    g.strokeStyle = "#6e4a34"; g.lineWidth = 8; g.strokeRect(4, 4, 248, 114);
    g.fillStyle = "#3a2618"; g.textAlign = "center";
    g.font = "800 40px sans-serif"; g.fillText("たきの たに", 128, 54);
    g.font = "800 26px sans-serif"; g.fillText("Waterfall Valley", 128, 96);
  });
}

/** A glowing maple leaf (momiji) for the collectible leaves. */
export function mapleTexture() {
  return canvasTex(128, 128, (g) => {
    const glow = g.createRadialGradient(64, 64, 10, 64, 64, 62);
    glow.addColorStop(0, "rgba(255,236,160,0.9)");
    glow.addColorStop(1, "rgba(255,220,120,0)");
    g.fillStyle = glow; g.fillRect(0, 0, 128, 128);
    g.translate(64, 70);
    g.fillStyle = "#e2462c"; g.strokeStyle = "#9e2a1a"; g.lineWidth = 2;
    g.beginPath();
    const points = 5;
    for (let i = 0; i <= points * 2; i++) {
      const a = -Math.PI / 2 + (i / (points * 2)) * Math.PI * 2 * (5 / 6) - Math.PI * 5 / 12 + Math.PI / 12;
      const r = i % 2 ? 16 : 40 - Math.abs(i - points) * 2.5;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      if (i) g.lineTo(x, y); else g.moveTo(x, y);
    }
    g.closePath(); g.fill(); g.stroke();
    g.strokeStyle = "#7a2414"; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 30); g.stroke();
  });
}

export { floorBase };

/** The valley's tree shapes and signboard, shared with the town's trail (one set per town). */
export function trailShapes(assets: SceneAssets) {
  return { trunk: assets.own(trunkGeometry()), crown: assets.own(crownGeometry(mulberry(3))), cedar: assets.own(cedarGeometry()),
    sign: assets.own(signTexture()) };
}
