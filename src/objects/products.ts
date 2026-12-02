/**
 * The graphics shop's products (2026-12-02): premade low-poly shapes with the child's real artwork
 * printed on a designated, UV-mapped region. A T-shirt's print is the same curved chest patch a
 * character wears (characters.ts CHEST_PRINT), a balloon's a cap on its front (never wrapped round
 * the sphere), a banner's cloth waves gently. One texture per design, made once (never per frame).
 *
 * Each product's root sits on the floor / hook point the caller chooses; `size` gives its frame.
 */
import * as THREE from "three";
import { artCanvas, canvasTexture } from "../draw/artTexture.ts";
import type { Design, ProductKind } from "../game/save.ts";
import { PRINT_ASPECT, chestPrintGeometry } from "../world/characters.ts";
import { vividMat } from "../world/materials.ts";
import { Parts, shade } from "../world/parts.ts";

/** Natural colours when the customer did not ask for one. */
export const PRODUCT_COLOURS: Record<ProductKind, string> = {
  tshirt: "#ffffff", poster: "#ffffff", banner: "#fff8e1", balloon: "#ff7043", tote: "#efe3c8"
};

/** Width / height of each product's printable region. */
export const PRINT_ASPECTS: Record<ProductKind, number> = {
  tshirt: PRINT_ASPECT, poster: 0.72, banner: 2.6, balloon: 1.1, tote: 0.9
};

/** The print for a design, at its product's aspect (the poster and banner carry their paper colour). */
export function printCanvas(kind: ProductKind, d: Design, px = 384): HTMLCanvasElement {
  const a = PRINT_ASPECTS[kind];
  const w = a >= 1 ? px : px * a, h = a >= 1 ? px / a : px;
  const paper = kind === "poster" || kind === "banner" ? d.color ?? PRODUCT_COLOURS[kind] : null;
  return artCanvas(d.art, w, h, { bg: paper, pad: kind === "poster" ? 0.1 : 0.05 });
}

export interface Product {
  kind: ProductKind;
  root: THREE.Group;
  /** Height (m) for framing and effects. */
  size: { w: number; h: number };
  /** Gentle life (banner waving, balloon bobbing); cheap, called by the scene's update. */
  update(t: number): void;
  dispose(): void;
}

const lambert = (map: THREE.Texture) => new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: 0.04 });

function product(kind: ProductKind, root: THREE.Group, size: { w: number; h: number }, textures: THREE.Texture[], update: (t: number) => void = () => {}): Product {
  return {
    kind, root, size, update,
    dispose() {
      for (const t of textures) t.dispose();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        if (m.material !== vividMat) (m.material as THREE.Material).dispose();
      });
    }
  };
}

/** A T-shirt on a dress form's shoulders: the character torso's shape, scaled, with its chest print. */
export const SHIRT_SCALE = 2.1;

function shirt(d: Design | null): Product {
  const colour = d?.color ?? PRODUCT_COLOURS.tshirt;
  const root = new THREE.Group();
  const p = new Parts();
  // Torso band and shoulders as on characters (SHIRT 0.34-0.72, widths 0.2 / 0.17), then short sleeves and a collar.
  p.cyl(0.17, 0.2, 0.38, colour, { p: [0, 0.53, 0] }, 16);
  p.sphere(0.17, colour, { p: [0, 0.71, 0], s: [1, 0.45, 1] }, 16, 6);
  for (const sx of [-1, 1]) p.cyl(0.06, 0.075, 0.16, colour, { p: [sx * 0.215, 0.64, 0], r: [0, 0, sx * 0.9] }, 10);
  p.torus(0.075, 0.016, shade(colour, 0.85), { p: [0, 0.775, 0.0], r: [Math.PI / 2, 0, 0] }, Math.PI * 2, 6, 14);
  p.cyl(0.2, 0.2, 0.025, shade(colour, 0.9), { p: [0, 0.35, 0] }, 16);
  const body = p.mesh(vividMat);
  root.add(body);
  const textures: THREE.Texture[] = [];
  if (d) {
    const map = canvasTexture(printCanvas("tshirt", d));
    textures.push(map);
    const print = new THREE.Mesh(chestPrintGeometry(), lambert(map));
    print.name = "print";
    root.add(print);
  }
  root.scale.setScalar(SHIRT_SCALE);
  // Origin at the bottom hem.
  const g = new THREE.Group();
  root.position.y = -0.34 * SHIRT_SCALE;
  g.add(root);
  return product("tshirt", g, { w: 0.5 * SHIRT_SCALE, h: 0.48 * SHIRT_SCALE }, textures);
}

function poster(d: Design | null): Product {
  const root = new THREE.Group();
  const w = 0.62, h = w / PRINT_ASPECTS.poster;
  const frame = new Parts();
  frame.box(w + 0.06, h + 0.06, 0.03, "#37474f", { p: [0, h / 2, -0.02] });
  root.add(frame.mesh(vividMat));
  const textures: THREE.Texture[] = [];
  const map = d ? canvasTexture(printCanvas("poster", d)) : null;
  if (map) textures.push(map);
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(w, h), map ? new THREE.MeshLambertMaterial({ map }) : new THREE.MeshLambertMaterial({ color: "#eef1f3" }));
  sheet.position.set(0, h / 2, 0.001);
  root.add(sheet);
  return product("poster", root, { w, h }, textures);
}

/** A cloth banner hanging from a rod (origin at the rod's centre); the cloth waves a little. */
function banner(d: Design | null): Product {
  const root = new THREE.Group();
  const w = 1.3, h = w / PRINT_ASPECTS.banner;
  const rod = new Parts();
  rod.cyl(0.018, 0.018, w + 0.16, "#8d6e63", { p: [0, 0, 0], r: [0, 0, Math.PI / 2] }, 8);
  for (const sx of [-1, 1]) rod.sphere(0.03, "#ffca28", { p: [sx * (w / 2 + 0.08), 0, 0] }, 8, 6);
  root.add(rod.mesh(vividMat));
  const geo = new THREE.PlaneGeometry(w, h, 12, 1);
  geo.translate(0, -h / 2 - 0.02, 0);
  const textures: THREE.Texture[] = [];
  const map = d ? canvasTexture(printCanvas("banner", d)) : null;
  if (map) textures.push(map);
  const cloth = new THREE.Mesh(geo, map ? new THREE.MeshLambertMaterial({ map, side: THREE.DoubleSide }) : new THREE.MeshLambertMaterial({ color: "#eef1f3", side: THREE.DoubleSide }));
  root.add(cloth);
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const base = Float32Array.from(pos.array as Float32Array);
  const phase = Math.random() * 6;
  return product("banner", root, { w, h }, textures, (t) => {
    for (let i = 0; i < pos.count; i++) {
      const x = base[i * 3], y = base[i * 3 + 1];
      // Fixed along the rod; the lower edge moves most.
      const k = Math.min(1, -y / h);
      pos.setZ(i, Math.sin(t * 1.6 + x * 3.2 + phase) * 0.035 * k);
    }
    pos.needsUpdate = true;
  });
}

/** A balloon on its string (origin at the string's lower end); the print is a cap on its front. */
export const BALLOON = { r: 0.3, string: 1.15 };

function balloon(d: Design | null): Product {
  const colour = d?.color ?? PRODUCT_COLOURS.balloon;
  const root = new THREE.Group();
  const float = new THREE.Group();
  root.add(float);
  const { r, string } = BALLOON;
  const p = new Parts();
  p.sphere(r, colour, { p: [0, string + r * 1.08, 0], s: [1, 1.12, 1] }, 18, 14);
  p.cone(0.045, 0.06, shade(colour, 0.8), { p: [0, string + 0.02, 0] }, 8);
  p.sphere(0.05, "#ffffff", { p: [-r * 0.4, string + r * 1.5, r * 0.75], s: [1, 1.4, 0.4] }, 8, 6);
  float.add(p.mesh(vividMat));
  const line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, string, 4), new THREE.MeshBasicMaterial({ color: "#eeeeee" }));
  line.position.y = string / 2;
  float.add(line);
  const textures: THREE.Texture[] = [];
  if (d) {
    const map = canvasTexture(printCanvas("balloon", d, 256));
    textures.push(map);
    // A front cap of the (stretched) sphere: 95 degrees across, 85 degrees tall.
    const across = (95 * Math.PI) / 180, tall = (85 * Math.PI) / 180;
    const geo = new THREE.SphereGeometry(r * 1.012, 14, 12, Math.PI / 2 - across / 2, across, Math.PI / 2 - tall / 2, tall);
    geo.scale(1, 1.12, 1);
    const cap = new THREE.Mesh(geo, lambert(map));
    cap.position.y = string + r * 1.08;
    float.add(cap);
  }
  const phase = Math.random() * 6;
  return product("balloon", root, { w: r * 2, h: string + r * 2.3 }, textures, (t) => {
    float.position.y = Math.sin(t * 1.3 + phase) * 0.04;
    float.rotation.z = Math.sin(t * 0.9 + phase) * 0.04;
  });
}

/** A canvas tote bag (origin at the top of its handles, where a hook or a hand holds it). */
export const TOTE = { w: 0.42, h: 0.46, d: 0.08, handle: 0.17 };

function tote(d: Design | null): Product {
  const colour = d?.color ?? PRODUCT_COLOURS.tote;
  const root = new THREE.Group();
  const { w, h, d: depth, handle } = TOTE;
  const p = new Parts();
  // 2026-12-02: the body stops 4 cm below the top; a rim of four thin walls stands on it, so the
  // opening is a real recess (the old trim box shared the body's top face and flickered).
  const rimH = 0.04, wall = 0.012;
  p.box(w, h - rimH, depth, colour, { p: [0, -handle - rimH - (h - rimH) / 2, 0] });
  const rim = shade(colour, 0.85);
  for (const sz of [-1, 1]) p.box(w, rimH, wall, rim, { p: [0, -handle - rimH / 2, sz * (depth / 2 - wall / 2)] });
  for (const sx of [-1, 1]) p.box(wall, rimH, depth - wall * 2, rim, { p: [sx * (w / 2 - wall / 2), -handle - rimH / 2, 0] });
  for (const sz of [-1, 1]) p.torus(handle, 0.012, shade(colour, 0.7), { p: [0, -handle, sz * depth * 0.3] }, Math.PI, 5, 12);
  root.add(p.mesh(vividMat));
  const textures: THREE.Texture[] = [];
  if (d) {
    const map = canvasTexture(printCanvas("tote", d, 256));
    textures.push(map);
    const pw = w * 0.82, ph = pw / PRINT_ASPECTS.tote;
    const face = new THREE.Mesh(new THREE.PlaneGeometry(pw, ph), lambert(map));
    face.position.set(0, -handle - 0.04 - h / 2, depth / 2 + 0.002);
    root.add(face);
  }
  return product("tote", root, { w, h: h + handle }, textures);
}

export function buildProduct(kind: ProductKind, d: Design | null): Product {
  if (kind === "tshirt") return shirt(d);
  if (kind === "poster") return poster(d);
  if (kind === "banner") return banner(d);
  if (kind === "balloon") return balloon(d);
  return tote(d);
}
