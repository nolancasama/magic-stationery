/**
 * Matsuri scenery (2026-12-13): three yatai stalls with the child's food, lantern strings, and the glow.
 *
 * Stall: posts, counter, back table, a striped awning, a sign board with the food drawing and its name, the food
 * on the counter (a few copies of the drawing standing on little plates), and a tarp over the counter while closed.
 * Per stall: frame (1 draw), sign + food (1 draw, one texture). Lanterns: one instanced mesh of paper globes that
 * glow with the shared `litUniform`, one line set for the strings, one Points set for soft halos. No lights.
 */
import * as THREE from "three";
import { renderArt, type Art } from "../../draw/art.ts";
import { Parts } from "../../world/parts.ts";
import { litUniform } from "../gen/timeOfDay.ts";
import type { SceneAssets } from "../scenery.ts";
import type { StallItem } from "./api.ts";
import { LANTERN_POLES, STALLS, STALL_SIZE, stallPoint } from "./festivalPlan.ts";

const AWNINGS = [["#d8413a", "#fff4e6"], ["#2f6fb3", "#fff4e6"], ["#e08a2c", "#fff4e6"]] as const;
const WOOD = "#9a6a43", DARK_WOOD = "#6e4a2f";

/** A generated fallback dish (shaved ice: a cup with a coloured dome) when a stall has no drawing. */
export function fallbackFood(label: string): Art {
  const dome: number[] = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI + i / 12 * Math.PI; dome.push(60 + Math.cos(a) * 40, 70 + Math.sin(a) * 34); }
  return {
    w: 120, h: 130, lw: 8,
    strokes: [
      { c: label === "kakigori" ? "#e2444f" : "#e0a33a", p: dome },
      { c: "#5aa0d8", p: [22, 72, 98, 72, 84, 122, 36, 122, 22, 72] }
    ],
    fills: [{ x: 60, y: 55, c: label === "kakigori" ? "#ff8a8f" : "#ffd27a" }, { x: 60, y: 100, c: "#cfe8fb" }]
  };
}

const NAMES: Record<string, string> = {
  "ice cream": "ICE CREAM", "hot dog": "HOT DOGS", hamburger: "BURGERS", kakigori: "KAKIGORI"
};
const stallName = (label: string) => NAMES[label] ?? (label === "?" ? "" : label.toUpperCase());

function signTexture(item: StallItem, colour: string) {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 256;
  const g = c.getContext("2d")!;
  // Top half: the sign board. Bottom half: the food picture for the counter.
  g.fillStyle = "#fff4dc"; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = colour; g.lineWidth = 10; g.strokeRect(5, 5, 502, 118);
  const art = item.art ?? fallbackFood(item.label);
  const pic = renderArt(art, 104).canvas;
  const s = Math.min(104 / pic.width, 104 / pic.height);
  g.drawImage(pic, 18, 12 + (104 - pic.height * s) / 2, pic.width * s, pic.height * s);
  const name = stallName(item.label);
  g.fillStyle = "#3a2a1e";
  g.font = `900 ${name.length > 8 ? 44 : 56}px sans-serif`;
  g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(name, 316, 66, 360);
  const food = renderArt(art, 120).canvas;
  const f = Math.min(124 / food.width, 124 / food.height);
  g.clearRect(0, 128, 512, 128);
  for (let k = 0; k < 4; k++) g.drawImage(food, k * 128 + (128 - food.width * f) / 2, 130 + (124 - food.height * f) / 2, food.width * f, food.height * f);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function stallFrame(index: number) {
  const p = new Parts();
  const { w, d } = STALL_SIZE;
  const [stripe, white] = AWNINGS[index % AWNINGS.length];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(0.07, 2.15, 0.07, WOOD, { p: [sx * (w / 2 - 0.05), 1.075, sz * (d / 2 - 0.05)] });
  p.box(w - 0.1, 0.92, 0.5, WOOD, { p: [0, 0.46, d / 2 - 0.28] });
  p.box(w - 0.04, 0.05, 0.58, DARK_WOOD, { p: [0, 0.945, d / 2 - 0.27] });
  p.box(w - 0.2, 0.75, 0.4, DARK_WOOD, { p: [0, 0.375, -d / 2 + 0.25] });
  // Roof: a sloping board, then the striped awning valance at the front.
  p.box(w + 0.2, 0.05, d + 0.35, white, { p: [0, 2.2, 0.08], r: [0.16, 0, 0] });
  const stripes = 8;
  for (let k = 0; k < stripes; k++) {
    const x = -w / 2 - 0.1 + (k + 0.5) * (w + 0.2) / stripes;
    p.box((w + 0.2) / stripes, 0.32, 0.03, k % 2 ? white : stripe, { p: [x, 1.98, d / 2 + 0.26] });
  }
  // Short noren at the sides.
  for (const sx of [-1, 1]) p.box(0.02, 0.5, d * 0.8, stripe, { p: [sx * (w / 2 + 0.01), 1.75, 0] });
  return p;
}

function tarp() {
  const p = new Parts();
  p.box(STALL_SIZE.w - 0.02, 0.5, 0.62, "#5b7fa6", { p: [0, 1.15, STALL_SIZE.d / 2 - 0.27] });
  return p;
}

export class Stalls {
  readonly group = new THREE.Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly tarps: THREE.Object3D[] = [];
  private readonly foods: THREE.Object3D[] = [];

  constructor(items: StallItem[], assets: SceneAssets) {
    this.group.name = "seasons-stalls";
    // A faint warm glow at night, as if lit by the lanterns.
    const frameMat = assets.own(glowing(new THREE.MeshLambertMaterial({ vertexColors: true }), 0.2));
    items.slice(0, STALLS.length).forEach((item, i) => {
      const s = STALLS[i];
      const stall = new THREE.Group();
      stall.position.set(s.x, 0, s.z);
      stall.rotation.y = s.heading;
      const frame = stallFrame(i).mesh(frameMat);
      this.owned.push(frame.geometry);
      const cover = tarp().mesh(frameMat);
      this.owned.push(cover.geometry);
      const texture = signTexture(item, AWNINGS[i % AWNINGS.length][0]);
      const signMat = new THREE.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide });
      this.owned.push(texture, signMat);
      // Sign board above the awning (top half of the texture).
      const sign = new THREE.PlaneGeometry(1.5, 0.375);
      setV(sign, 0.5, 1);
      sign.translate(0, 2.42, STALL_SIZE.d / 2 + 0.2);
      // Food on the counter: four pictures standing in a row (bottom half), on a plate strip.
      const food = new THREE.PlaneGeometry(1.8, 0.45);
      setV(food, 0, 0.5);
      food.translate(0, 1.2, STALL_SIZE.d / 2 - 0.25);
      const signMesh = new THREE.Mesh(sign, signMat), foodMesh = new THREE.Mesh(food, signMat);
      this.owned.push(sign, food);
      signMesh.name = "stall-sign"; foodMesh.name = "stall-food";
      stall.add(frame, signMesh, foodMesh, cover);
      this.tarps.push(cover);
      this.foods.push(foodMesh);
      this.group.add(stall);
    });
  }

  setOpen(open: boolean) {
    for (const t of this.tarps) t.visible = !open;
    for (const f of this.foods) f.visible = open;
  }

  dispose() { for (const o of this.owned) o.dispose(); this.group.removeFromParent(); }
}

function setV(g: THREE.BufferGeometry, v0: number, v1: number) {
  const uv = g.getAttribute("uv");
  for (let k = 0; k < uv.count; k++) uv.setY(k, v0 + uv.getY(k) * (v1 - v0));
}

/** Material that glows by `litUniform` (0 day … 1 night). */
function glowing<M extends THREE.MeshLambertMaterial>(m: M, strength: number): M {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uLit = litUniform;
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform float uLit;")
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * uLit * ${strength.toFixed(2)};`);
  };
  m.customProgramCacheKey = () => `seasons-lit-${strength}`;
  return m;
}

export class Lanterns {
  readonly group = new THREE.Group();
  private readonly halo: THREE.Points;
  private readonly haloMat: THREE.PointsMaterial;

  constructor(assets: SceneAssets) {
    this.group.name = "seasons-lanterns";
    const poles = new Parts();
    const spots: THREE.Vector3[] = [];
    const strings: number[] = [];
    const TOP = 2.75;
    LANTERN_POLES.forEach((p) => {
      poles.box(0.09, TOP + 0.1, 0.09, "#7a5434", { p: [p.x, (TOP + 0.1) / 2, p.z] });
    });
    for (let i = 0; i + 1 < LANTERN_POLES.length; i++) {
      const a = LANTERN_POLES[i], b = LANTERN_POLES[i + 1];
      const len = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(3, Math.round(len / 0.85));
      let prev: THREE.Vector3 | null = null;
      for (let k = 0; k <= n; k++) {
        const t = k / n, sag = Math.sin(t * Math.PI) * 0.35;
        const pt = new THREE.Vector3(a.x + (b.x - a.x) * t, TOP - sag, a.z + (b.z - a.z) * t);
        if (prev) strings.push(prev.x, prev.y, prev.z, pt.x, pt.y, pt.z);
        prev = pt;
        if (k > 0 && k < n) spots.push(pt.clone().setY(pt.y - 0.22));
      }
    }
    // Two lanterns at each stall's front corners, under the awning.
    for (let i = 0; i < STALLS.length; i++) for (const side of [-1, 1]) {
      const p = stallPoint(i, side * (STALL_SIZE.w / 2 + 0.02), STALL_SIZE.d / 2 + 0.28);
      spots.push(new THREE.Vector3(p.x, 1.62, p.z));
    }
    // Pools of warm light on the ground in front of the stalls and under the strings (additive, no lights).
    const pools: THREE.BufferGeometry[] = [];
    for (let i = 0; i < STALLS.length; i++) {
      const p = stallPoint(i, 0, STALL_SIZE.d / 2 + 0.9);
      pools.push(new THREE.PlaneGeometry(4.2, 3.2).rotateX(-Math.PI / 2).rotateY(STALLS[i].heading).translate(p.x, 0.03, p.z));
    }
    for (const p of LANTERN_POLES) pools.push(new THREE.PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2).translate(p.x, 0.025, p.z));
    this.poolMat = assets.own(new THREE.MeshBasicMaterial({ map: assets.own(haloTexture()), color: "#ffb05c", transparent: true,
      depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0, polygonOffset: true, polygonOffsetFactor: -2 }));
    const poolGeo = assets.own(mergeAll(pools));
    pools.forEach((g) => g.dispose());
    this.pools = new THREE.Mesh(poolGeo, this.poolMat);
    this.pools.name = "seasons-lantern-light";
    const poleMesh = poles.mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    assets.own(poleMesh.geometry);
    const lineGeo = assets.own(new THREE.BufferGeometry());
    lineGeo.setAttribute("position", new THREE.Float32BufferAttribute(strings, 3));
    const lines = new THREE.LineSegments(lineGeo, assets.own(new THREE.LineBasicMaterial({ color: "#3a2f28" })));
    const globe = assets.own(new THREE.SphereGeometry(0.17, 10, 7).scale(1, 1.3, 1));
    const lanterns = new THREE.InstancedMesh(globe, assets.own(glowing(new THREE.MeshLambertMaterial({ color: "#ffffff" }), 1.35)), spots.length);
    const colours = ["#e8463c", "#fff1d6", "#f2b33d"];
    const m = new THREE.Matrix4();
    spots.forEach((p, i) => { lanterns.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z)); lanterns.setColorAt(i, new THREE.Color(colours[i % 3])); });
    lanterns.instanceMatrix.needsUpdate = true;
    lanterns.computeBoundingSphere();
    lanterns.name = "seasons-lantern-globes";
    // Halos: soft additive discs that only show as the evening falls.
    const haloGeo = assets.own(new THREE.BufferGeometry().setFromPoints(spots));
    this.haloMat = assets.own(new THREE.PointsMaterial({ size: 1.7, map: assets.own(haloTexture()), color: "#ffb36b",
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    this.halo = new THREE.Points(haloGeo, this.haloMat);
    this.halo.name = "seasons-lantern-halos";
    this.group.add(poleMesh, lines, lanterns, this.halo, this.pools);
  }
  private readonly pools: THREE.Mesh;
  private readonly poolMat: THREE.MeshBasicMaterial;

  update() {
    const lit = Math.max(0, litUniform.value - 0.25) / 0.75;
    this.haloMat.opacity = lit * 0.9;
    this.halo.visible = lit > 0.01;
    this.poolMat.opacity = lit * 0.55;
    this.pools.visible = lit > 0.01;
  }
}

function mergeAll(list: THREE.BufferGeometry[]) {
  const parts = list.map((g) => g.index ? g.toNonIndexed() : g);
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "uv"] as const) {
    const size = parts[0].getAttribute(name).itemSize;
    const total = parts.reduce((n, g) => n + g.getAttribute(name).array.length, 0);
    const arr = new Float32Array(total);
    let at = 0;
    for (const g of parts) { arr.set(g.getAttribute(name).array as Float32Array, at); at += g.getAttribute(name).array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, size));
  }
  parts.forEach((g, i) => { if (g !== list[i]) g.dispose(); });
  return out;
}

function haloTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,0.9)"); grad.addColorStop(0.35, "rgba(255,255,255,0.35)"); grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
