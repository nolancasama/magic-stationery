/**
 * Autumn clothes (2026-12-28): the child's scarf and Momo's clothes stall. A scarf is a cloth colour plus the
 * child's pattern drawing, printed along a strip with fringed ends; it wraps the neck (a torus at the hoodie's neck
 * height) with one end hanging down the front. Added to the character's model like the yukata (no change to
 * characters.ts). One shared texture and material per design; two meshes per wearer.
 */
import * as THREE from "three";
import { drawArtInto } from "../../draw/artTexture.ts";
import type { Art } from "../../draw/art.ts";
import type { Character } from "../../world/characters.ts";
import { Parts } from "../../world/parts.ts";
import type { Rect } from "../../world/nav.ts";
import { RESERVES } from "../layout.ts";
import type { SceneAssets } from "../scenery.ts";

export interface ScarfDesign { colour: string; art: Art | null }

export const SCARF_COLOURS = ["#c0392b", "#e67e22", "#f1c40f", "#27ae60", "#2e86c1", "#8e44ad", "#f5f0e6"] as const;
export const SCARF_PAPER = { w: 560, h: 200 } as const;

/** The strip: the cloth colour, the child's pattern twice along its length, soft knit ribs and fringed ends. */
export function scarfCanvas(design: ScarfDesign): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 512; c.height = 96;
  const g = c.getContext("2d")!;
  g.fillStyle = design.colour;
  g.fillRect(0, 0, c.width, c.height);
  if (design.art) {
    for (const x of [0, 256]) drawArtInto(g, design.art, x + 8, 6, 240, 84, { pad: 0, autoFill: false });
  }
  g.fillStyle = "rgba(0,0,0,0.07)";
  for (let x = 0; x < c.width; x += 6) g.fillRect(x, 0, 2, c.height);
  g.fillStyle = "rgba(255,255,255,0.08)";
  g.fillRect(0, 0, c.width, 6);
  g.fillRect(0, c.height - 6, c.width, 6);
  return c;
}

const materials = new WeakMap<object, Map<string, THREE.MeshLambertMaterial>>();
const NO_ART = {};
function materialFor(design: ScarfDesign) {
  const key = design.art ?? NO_ART;
  let byColour = materials.get(key);
  if (!byColour) materials.set(key, byColour = new Map());
  let material = byColour.get(design.colour);
  if (!material) {
    const map = new THREE.CanvasTexture(scarfCanvas(design));
    map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = THREE.RepeatWrapping;
    map.anisotropy = 2;
    material = new THREE.MeshLambertMaterial({ map });
    byColour.set(design.colour, material);
  }
  return material;
}

/** Shared geometry: the wrap (a slightly flattened ring, front lower than back) and the hanging end with a fringe. */
let shared: { wrap: THREE.BufferGeometry; tail: THREE.BufferGeometry } | null = null;
function geometry() {
  if (shared) return shared;
  const wrap = new THREE.TorusGeometry(0.165, 0.058, 8, 22);
  wrap.rotateX(Math.PI / 2);
  wrap.scale(1, 1.25, 1);
  wrap.rotateX(-0.16);
  wrap.translate(0, 0.725, 0.005);
  const uv = wrap.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.75, uv.getY(i));
  const tail = new THREE.BoxGeometry(0.12, 0.3, 0.035, 1, 4, 1);
  const pos = tail.getAttribute("position");
  // Hang it down the chest following the body's slight taper; the fringe end is the strip's start.
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setZ(i, pos.getZ(i) + (0.15 - y) * 0.06);
  }
  tail.translate(-0.075, 0.55, 0.205);
  tail.rotateZ(0.08);
  const tuv = tail.getAttribute("uv");
  for (let i = 0; i < tuv.count; i++) tuv.setXY(i, 0.75 + tuv.getY(i) * 0.25, tuv.getX(i));
  shared = { wrap, tail };
  return shared;
}

interface Worn { wrap: THREE.Mesh; tail: THREE.Mesh }
const worn = new WeakMap<Character, Worn>();

export function wearScarf(c: Character, design: ScarfDesign | null) {
  const old = worn.get(c);
  if (old) {
    old.wrap.removeFromParent();
    old.tail.removeFromParent();
    worn.delete(c);
  }
  if (!design) return;
  const { wrap, tail } = geometry();
  const material = materialFor(design);
  const meshes = [new THREE.Mesh(wrap, material), new THREE.Mesh(tail, material)];
  for (const mesh of meshes) {
    mesh.name = "autumn-scarf";
    // The body's sibling, following its pose (as the yukata robe does).
    c.body.parent!.add(mesh);
    mesh.onBeforeRender = () => { mesh.position.copy(c.body.position); mesh.quaternion.copy(c.body.quaternion); mesh.updateMatrix(); mesh.updateMatrixWorld(); };
  }
  worn.set(c, { wrap: meshes[0], tail: meshes[1] });
}

export function wearsScarf(c: Character) { return worn.has(c); }

/** Momo's clothes stall on the clothing-store reserve: a wooden yatai with a canopy and a rail of scarves. */
const STORE = RESERVES.clothingStore;
export const STALL = { x: (STORE.minX + STORE.maxX) / 2, z: (STORE.minZ + STORE.maxZ) / 2 - 0.3, w: 3, d: 1.1 } as const;
/** Where Momo stands (behind the counter) and where a customer stands (in front, facing it). */
export const STALL_KEEPER = { x: STALL.x + 0.3, z: STALL.z - 0.95, look: { x: STALL.x, z: STALL.z + 2 } } as const;
export const STALL_FRONT = { x: STALL.x - 0.4, z: STALL.z + 1.35, look: { x: STALL.x, z: STALL.z } } as const;

export class ClothesStall {
  readonly root = new THREE.Group();
  private readonly scarves: THREE.Mesh[] = [];
  private readonly plain: THREE.MeshLambertMaterial[] = [];

  constructor(assets: SceneAssets) {
    this.root.name = "autumn-clothes-stall";
    const p = new Parts();
    const { x, z, w, d } = STALL;
    p.box(w, 0.95, d, "#a0754d", { p: [x, 0.475, z] });
    p.box(w + 0.12, 0.06, d + 0.16, "#c79a68", { p: [x, 0.98, z] });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) p.box(0.09, 2.2, 0.09, "#7b5536", { p: [x + sx * (w / 2 - 0.08), 1.1, z + sz * (d / 2 - 0.05)] });
    // Striped canopy, sloping to the front.
    for (let i = 0; i < 6; i++) {
      p.box(w / 6 + 0.01, 0.05, d + 0.7, i % 2 ? "#f3e6cf" : "#c0533a", { p: [x - w / 2 + w / 12 + i * w / 6, 2.3, z + 0.12], r: [0.2, 0, 0] });
    }
    p.box(w + 0.2, 0.32, 0.05, "#f3e6cf", { p: [x, 2.05, z + d / 2 + 0.42] });
    // Rail for the scarves, in front under the canopy.
    p.cyl(0.02, 0.02, w - 0.2, "#5e4a3a", { p: [x, 1.72, z + d / 2 + 0.12], r: [0, 0, Math.PI / 2] }, 6);
    // Folded sweaters on the counter.
    ["#d98c4a", "#7a9c5a", "#b55d6e"].forEach((c, i) => p.rbox(0.42, 0.12, 0.32, 0.04, c, { p: [x - 0.9 + i * 0.6, 1.07, z + 0.12] }));
    const mesh = p.mesh(assets.own(new THREE.MeshLambertMaterial({ vertexColors: true })));
    mesh.geometry = assets.own(mesh.geometry);
    this.root.add(mesh);
    // Sign board.
    const sign = document.createElement("canvas");
    sign.width = 256; sign.height = 64;
    const g = sign.getContext("2d")!;
    g.fillStyle = "#f3e6cf"; g.fillRect(0, 0, 256, 64);
    g.fillStyle = "#6b3b2a"; g.font = "800 24px sans-serif"; g.textAlign = "center";
    g.fillText("Clothes · ふく", 128, 42);
    const map = assets.own(new THREE.CanvasTexture(sign));
    map.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(assets.own(new THREE.PlaneGeometry(1.5, 0.37)), assets.own(new THREE.MeshLambertMaterial({ map })));
    board.position.set(x, 2.05, z + d / 2 + 0.45);
    board.rotation.x = -0.05;
    this.root.add(board);
    // Hanging scarves: plain wool until the child designs one.
    const strip = assets.own(new THREE.PlaneGeometry(0.2, 0.7));
    for (let i = 0; i < 5; i++) {
      const material = assets.own(new THREE.MeshLambertMaterial({ color: SCARF_COLOURS[(i * 2) % SCARF_COLOURS.length], side: THREE.DoubleSide }));
      this.plain.push(material);
      const scarf = new THREE.Mesh(strip, material);
      scarf.position.set(x - w / 2 + 0.45 + i * (w - 0.9) / 4, 1.36, z + d / 2 + 0.13);
      scarf.rotation.y = (i - 2) * 0.12;
      this.scarves.push(scarf);
      this.root.add(scarf);
    }
  }

  /** The child's design on the rail (null: plain wool). */
  setDesign(design: ScarfDesign | null) {
    this.scarves.forEach((scarf, i) => {
      if (design && i % 2 === 0) {
        const material = materialFor(design);
        scarf.material = material;
      } else scarf.material = this.plain[i];
    });
  }

  obstacles(): Rect[] {
    const { x, z, w, d } = STALL;
    return [{ minX: x - w / 2 - 0.05, maxX: x + w / 2 + 0.05, minZ: z - d / 2 - 0.05, maxZ: z + d / 2 + 0.25 }];
  }
}
