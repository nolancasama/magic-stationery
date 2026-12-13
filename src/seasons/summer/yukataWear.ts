/**
 * The child's yukata on a character (2026-12-13). Added to the character's own body and arm groups (no change to
 * characters.ts): a lathe robe from the hem to the neck carrying the template's body region (front, and mirrored on
 * the back) with the obi band and a bow, and two hanging sleeves carrying the sleeve regions. The plain body mesh
 * hides while the robe is on (it would only poke through). Three draw calls per wearer; textures and materials are
 * shared by everyone wearing the same design.
 */
import * as THREE from "three";
import { drawArtInto } from "../../draw/artTexture.ts";
import type { Character } from "../../world/characters.ts";
import { YUKATA_TEMPLATE as T, type YukataDesign } from "./api.ts";

/** Model-space heights: the template's collar top (y 60) at the neck, its hem (y 580) just above the shoes. */
const NECK_Y = 0.8, HEM_Y = 0.07;
const tplToY = (y: number) => NECK_Y - (y - T.body.y) / T.body.h * (NECK_Y - HEM_Y);

/** Robe profile (radius, model y) from the hem up; the top closes round the shoulders to the neck. */
const PROFILE: [number, number][] = [
  [0.215, HEM_Y], [0.205, 0.2], [0.2, 0.34], [0.205, 0.46], [0.2, 0.6], [0.192, 0.7], [0.17, 0.75], [0.12, 0.785], [0.06, NECK_Y]
];
const SEGMENTS = 18;

// Atlas: [front body | back body] on top, [left sleeve | right sleeve] below.
const PX = 1.25;
const BW = Math.round(T.body.w * PX), BH = Math.round(T.body.h * PX);
const SW = Math.round(T.sleeves[0].w * PX), SH = Math.round(T.sleeves[0].h * PX);
const ATLAS_W = BW * 2, ATLAS_H = BH + SH;

function robeGeometry() {
  const geometry = new THREE.LatheGeometry(PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), SEGMENTS, -Math.PI / 2, Math.PI * 2);
  const position = geometry.getAttribute("position"), uv = geometry.getAttribute("uv");
  const rows = PROFILE.length;
  for (let j = 0; j <= SEGMENTS; j++) {
    const phi = -Math.PI / 2 + j / SEGMENTS * Math.PI * 2;
    const front = j / SEGMENTS < 0.5;
    const across = (Math.sin(phi) + 1) / 2;
    const u = front ? across / 2 : 0.5 + (1 - across) / 2;
    for (let i = 0; i < rows; i++) {
      const k = j * rows + i;
      const y = position.getY(k);
      const tplY = T.body.y + (NECK_Y - y) / (NECK_Y - HEM_Y) * T.body.h;
      uv.setXY(k, u, 1 - (tplY - T.body.y) / T.body.h * (BH / ATLAS_H));
    }
  }
  uv.needsUpdate = true;
  // The obi bow at the back: a small box whose UVs sit in the obi band.
  // A plain part of the obi band (the cord runs through its middle).
  const obiV = 1 - ((T.obi.y + T.obi.h * 0.22) - T.body.y) / T.body.h * (BH / ATLAS_H);
  const bow = new THREE.BoxGeometry(0.2, 0.11, 0.07);
  bow.translate(0, (tplToY(T.obi.y) + tplToY(T.obi.y + T.obi.h)) / 2, -0.225);
  const bowUv = bow.getAttribute("uv");
  for (let k = 0; k < bowUv.count; k++) bowUv.setXY(k, 0.75, obiV);
  const merged = mergeTwo(geometry, bow);
  geometry.dispose(); bow.dispose();
  return merged;
}

function mergeTwo(a: THREE.BufferGeometry, b: THREE.BufferGeometry) {
  const A = a.index ? a.toNonIndexed() : a, B = b.index ? b.toNonIndexed() : b;
  const out = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "uv"] as const) {
    const x = A.getAttribute(name).array as Float32Array, y = B.getAttribute(name).array as Float32Array;
    const both = new Float32Array(x.length + y.length);
    both.set(x); both.set(y, x.length);
    out.setAttribute(name, new THREE.BufferAttribute(both, name === "uv" ? 2 : 3));
  }
  if (A !== a) A.dispose();
  if (B !== b) B.dispose();
  return out;
}

/** A hanging sleeve under the upper arm (arm-group space: shoulder at the origin, the arm hangs down -y). */
function sleeveGeometry(side: 0 | 1) {
  const g = new THREE.BoxGeometry(0.085, 0.3, 0.24);
  g.translate(side ? 0.012 : -0.012, -0.16, -0.015);
  const uv = g.getAttribute("uv");
  const u0 = side / 2, v0 = 0, v1 = SH / ATLAS_H;
  for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.5, v0 + uv.getY(k) * (v1 - v0));
  return g;
}

const shared = { robe: null as THREE.BufferGeometry | null, sleeves: null as [THREE.BufferGeometry, THREE.BufferGeometry] | null };

function atlas(design: YukataDesign): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = ATLAS_W; c.height = ATLAS_H;
  const g = c.getContext("2d")!;
  const panel = (x: number, y: number, region: { x: number; y: number; w: number; h: number }, mirror: boolean) => {
    g.save();
    g.beginPath(); g.rect(x, y, region.w * PX, region.h * PX); g.clip();
    g.fillStyle = design.base;
    g.fillRect(x, y, region.w * PX, region.h * PX);
    g.translate(x, y);
    if (mirror) { g.translate(region.w * PX, 0); g.scale(-1, 1); }
    g.scale(PX, PX);
    g.translate(-region.x, -region.y);
    drawArtInto(g, design.art, 0, 0, T.w, T.h, { pad: 0, autoFill: false });
    g.restore();
  };
  panel(0, 0, T.body, false);
  panel(BW, 0, T.body, true);
  panel(0, BH, T.sleeves[0], false);
  panel(SW, BH, T.sleeves[1], false);
  // Obi band across both body panels, with a thin cord.
  const oy = (T.obi.y - T.body.y) * PX, oh = T.obi.h * PX;
  g.fillStyle = design.obi;
  g.fillRect(0, oy, BW * 2, oh);
  g.fillStyle = "rgba(255,255,255,0.55)";
  g.fillRect(0, oy + oh * 0.45, BW * 2, Math.max(2, oh * 0.08));
  // Collar: the left panel crosses over the right (front only), in a darker band.
  g.strokeStyle = "rgba(30,30,40,0.55)";
  g.lineWidth = 16 * PX;
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(BW * 0.28, 0); g.lineTo(BW * 0.56, T.collarDepth * PX);
  g.moveTo(BW * 0.72, 0); g.lineTo(BW * 0.5, T.collarDepth * PX * 0.82);
  g.stroke();
  // Soft fold shading down the robe so it reads as cloth.
  const fold = g.createLinearGradient(0, 0, BW, 0);
  fold.addColorStop(0, "rgba(0,0,0,0.12)"); fold.addColorStop(0.5, "rgba(0,0,0,0)"); fold.addColorStop(1, "rgba(0,0,0,0.12)");
  g.fillStyle = fold;
  g.fillRect(0, 0, BW, BH);
  return c;
}

const materials = new WeakMap<YukataDesign["art"], Map<string, THREE.MeshLambertMaterial>>();
function materialFor(design: YukataDesign) {
  let byColour = materials.get(design.art);
  if (!byColour) materials.set(design.art, byColour = new Map());
  const key = `${design.base}|${design.obi}`;
  let material = byColour.get(key);
  if (!material) {
    const texture = new THREE.CanvasTexture(atlas(design));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 2;
    material = new THREE.MeshLambertMaterial({ map: texture, side: THREE.DoubleSide });
    byColour.set(key, material);
  }
  return material;
}

interface Worn { robe: THREE.Mesh; sleeves: THREE.Mesh[] }
const worn = new WeakMap<Character, Worn>();

export function wearYukata(c: Character, design: YukataDesign | null) {
  const old = worn.get(c);
  if (old) {
    old.robe.removeFromParent();
    for (const s of old.sleeves) s.removeFromParent();
    worn.delete(c);
    c.body.visible = true;
  }
  if (!design) return;
  const robeGeo = shared.robe ??= robeGeometry();
  const sleeveGeo = shared.sleeves ??= [sleeveGeometry(0), sleeveGeometry(1)];
  const material = materialFor(design);
  const robe = new THREE.Mesh(robeGeo, material);
  robe.name = "yukata-robe";
  // The robe is the body's sibling in the model group so hiding the body keeps it; it follows the body's pose.
  c.body.parent!.add(robe);
  robe.position.copy(c.body.position);
  robe.quaternion.copy(c.body.quaternion);
  robe.onBeforeRender = () => { robe.position.copy(c.body.position); robe.quaternion.copy(c.body.quaternion); robe.updateMatrix(); robe.updateMatrixWorld(); };
  const sleeves = [c.armL, c.armR].map((arm, side) => {
    const m = new THREE.Mesh(sleeveGeo[side], material);
    m.name = "yukata-sleeve";
    arm.add(m);
    return m;
  });
  c.body.visible = false;
  worn.set(c, { robe, sleeves });
}

export function wearsYukata(c: Character) { return worn.has(c); }
