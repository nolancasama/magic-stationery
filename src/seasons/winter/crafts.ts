import * as THREE from "three";
import { mainColour, type Art } from "../../draw/art.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { artVolume } from "../../objects/drawnVolume.ts";
import { mix, Parts } from "../../world/parts.ts";
import type { XZ } from "./layout.ts";

const snow = "#fffefa";
const packed = "#d9eaf5";
const shade = "#a9c4dc";
const coal = "#3f3840";
const berry = "#b92f39";
const warm = "#ffb05c";
const litNiche = new THREE.Color("#ffca77");

function snowMaterial() {
  return new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
}

/** The carving has its own colours and scale. Never recolour the converter's cached geometry. */
function carving(art: Art): THREE.BufferGeometry {
  const volume = artVolume(art, "food", { w: 4, h: 2.1 });
  if (volume) {
    const geometry = volume.mesh.geometry.clone();
    volume.dispose();
    geometry.deleteAttribute("uv");
    return geometry;
  }
  const parts = new Parts();
  const cutout = silhouette(art, { preservePieces: true });
  for (const outline of cutout?.outlines ?? []) {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, -y)));
    parts.extrude(shape, Math.max(art.w, art.h) * 0.14, snow);
  }
  if (parts.empty) parts.sphere(1, snow);
  return parts.build();
}

export function buildSnowSculpture(art: Art): THREE.Group {
  const group = new THREE.Group();
  const geometry = carving(art);
  geometry.computeBoundingBox();
  const bounds = geometry.boundingBox!;
  const size = bounds.getSize(new THREE.Vector3());
  const center = bounds.getCenter(new THREE.Vector3());
  const scale = 2.1 / size.y;
  geometry.translate(-center.x, -bounds.min.y, -center.z);
  geometry.scale(Math.min(scale, 4 / size.x), scale, Math.min(scale, 1.8 / size.z));
  const ink = mainColour(art);
  const top = mix(snow, ink, 0.08);
  const bottom = mix(shade, ink, 0.08);
  const normals = geometry.getAttribute("normal");
  const colours = new THREE.BufferAttribute(new Float32Array(normals.count * 3), 3);
  const colour = new THREE.Color();
  for (let i = 0; i < normals.count; i++) {
    colour.copy(bottom).lerp(top, 0.65 + normals.getY(i) * 0.35);
    colours.setXYZ(i, colour.r, colour.g, colour.b);
  }
  geometry.setAttribute("color", colours);
  const material = snowMaterial();
  const figure = new THREE.Mesh(geometry, material);
  figure.position.y = 0.3;
  const radius = Math.max(0.8, Math.min(4, size.x * scale) * 0.55);
  const plinth = new Parts()
    .cyl(radius, radius + 0.08, 0.23, packed, { p: [0, 0.115, 0] }, 20)
    .cyl(radius - 0.03, radius, 0.08, snow, { p: [0, 0.26, 0] }, 20);
  group.add(plinth.mesh(material), figure);
  return group;
}

function glowTexture(): THREE.DataTexture {
  const size = 32;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const distance = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) * 2 / size;
      pixels.set([255, 255, 255, 255 * Math.max(0, 1 - distance) ** 2], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function glow(texture: THREE.Texture, size: number) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, color: warm, blending: THREE.AdditiveBlending, depthWrite: false
  }));
  sprite.scale.setScalar(size);
  return sprite;
}

/** Shared within one festival. Sprite geometry belongs to Three.js. */
export function disposeCrafts(group: THREE.Group): void {
  const assets = new Set<THREE.BufferGeometry | THREE.Material | THREE.Texture>();
  group.traverse(object => {
    if (object instanceof THREE.Mesh) assets.add(object.geometry);
    if (object instanceof THREE.InstancedMesh) object.dispose();
    if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) {
      assets.add(object.material);
      if (object.material.map) assets.add(object.material.map);
    }
  });
  group.removeFromParent();
  group.clear();
  for (const asset of assets) asset.dispose();
}

function lanternBlocks() {
  const parts = new Parts()
    .rbox(0.72, 0.22, 0.68, 0.07, packed, { p: [0, 0.11, 0] }, 1)
    .rbox(0.6, 0.27, 0.58, 0.06, snow, { p: [0, 0.34, 0] }, 1)
    .box(0.56, 0.44, 0.12, shade, { p: [0, 0.68, -0.22] })
    .rbox(0.74, 0.17, 0.7, 0.06, snow, { p: [0, 0.96, 0] }, 1)
    .dome(0.33, snow, { p: [0, 1.01, 0], s: [1, 0.4, 1] })
    .cyl(0.045, 0.05, 0.15, "#ffe6b3", { p: [0, 0.55, 0.12] }, 8);
  for (const side of [-1, 1]) {
    parts.rbox(0.13, 0.45, 0.54, 0.035, packed, { p: [side * 0.22, 0.68, 0] }, 1);
  }
  return parts.build();
}

interface Lantern {
  target: THREE.Mesh;
  niche: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  halo: THREE.Sprite;
  lit: boolean;
  intensity: number;
}

export class SnowLanterns {
  private readonly group = new THREE.Group();
  private readonly lamps: Lantern[];
  private evening = 0;
  private time = 0;

  constructor(root: THREE.Group, spots: readonly XZ[], groundAt: (x: number, z: number) => number) {
    root.add(this.group);
    if (!spots.length) {
      this.lamps = [];
      return;
    }
    const blocks = lanternBlocks();
    const shells = new THREE.InstancedMesh(blocks, snowMaterial(), spots.length);
    this.group.add(shells);
    // Keep individual raycast targets with the exact block silhouette.
    const pickMaterial = new THREE.MeshLambertMaterial({ visible: false });
    const nicheGeometry = new Parts()
      .box(0.32, 0.41, 0.02, "#ffffff", { p: [0, 0.685, -0.15] })
      .sphere(0.045, "#fff7cd", { p: [0, 0.68, 0.12], s: [0.8, 1.35, 0.8] }, 8, 5)
      .build();
    const texture = glowTexture();
    this.lamps = spots.map(({ x, z }, index) => {
      const target = new THREE.Mesh(blocks, pickMaterial);
      target.userData.lantern = index;
      target.position.set(x, groundAt(x, z), z);
      target.updateMatrix();
      shells.setMatrixAt(index, target.matrix);
      const niche = new THREE.Mesh(nicheGeometry, snowMaterial());
      const halo = glow(texture, 1.45);
      halo.position.set(0, 0.68, 0.3);
      target.add(niche, halo);
      this.group.add(target);
      const lamp = { target, niche, halo, lit: false, intensity: 0 };
      this.paint(lamp, index);
      return lamp;
    });
  }

  private paint(lamp: Lantern, index: number) {
    const flicker = 1 + 0.06 * Math.sin(this.time * 7 + index) + 0.04 * Math.sin(this.time * 11 + index * 3);
    const amount = lamp.intensity * flicker;
    lamp.niche.material.color.set("#343854").lerp(litNiche, lamp.intensity);
    lamp.niche.material.emissive.set(warm).multiplyScalar(amount * (0.35 + this.evening * 0.85));
    lamp.halo.visible = amount > 0;
    lamp.halo.material.opacity = amount * (0.32 + this.evening * 0.56);
  }

  setLit(index: number, on: boolean, animate = false): void {
    const lamp = this.lamps[index];
    if (!lamp) return;
    lamp.lit = on;
    if (!animate) lamp.intensity = on ? 1 : 0;
    this.paint(lamp, index);
  }

  setEvening(t: number): void {
    this.evening = THREE.MathUtils.clamp(t, 0, 1);
    this.lamps.forEach((lamp, index) => this.paint(lamp, index));
  }

  targets(): THREE.Object3D[] {
    return this.lamps.map(lamp => lamp.target);
  }

  update(dt: number): void {
    this.time += dt;
    this.lamps.forEach((lamp, index) => {
      if (!lamp.lit && !lamp.intensity) return;
      lamp.intensity = THREE.MathUtils.clamp(lamp.intensity + (lamp.lit ? 1 : -1) * dt * 4, 0, 1);
      this.paint(lamp, index);
    });
  }

  dispose(): void {
    disposeCrafts(this.group);
    this.lamps.length = 0;
  }
}

export function buildKamakura(): THREE.Group {
  const group = new THREE.Group();
  const body = new Parts()
    .dome(1.65, snow, { s: [1, 2.2 / 1.65, 1] }, Math.PI / 2, 24, 10)
    .cyl(1.65, 1.74, 0.16, packed, { p: [0, 0.08, 0] }, 24);
  // An open arch through the snow, with the candle recessed behind its lip.
  const arch = new THREE.Shape();
  arch.moveTo(0.5, 0);
  arch.lineTo(0.5, 0.82);
  arch.absarc(0, 0.82, 0.5, 0, Math.PI, false);
  arch.lineTo(-0.5, 0);
  arch.lineTo(-0.73, 0);
  arch.lineTo(-0.73, 0.82);
  arch.absarc(0, 0.82, 0.73, Math.PI, 0, true);
  arch.lineTo(0.73, 0);
  arch.closePath();
  const opening = new THREE.Shape();
  opening.moveTo(-0.5, 0);
  opening.lineTo(0.5, 0);
  opening.absarc(0, 0.82, 0.5, 0, Math.PI, false);
  opening.closePath();
  body.extrude(arch, 0.96, packed, { p: [0, 0, 1.68] })
    .extrude(opening, 0.04, "#4c5061", { p: [0, 0, 1.72] })
    .torus(0.61, 0.13, snow, { p: [0, 0.82, 2.14] }, Math.PI)
    .cyl(0.1, 0.13, 0.25, "#ffe0a8", { p: [0, 0.125, 1.9] });
  for (const side of [-1, 1]) {
    body.rbox(0.25, 0.88, 0.25, 0.07, snow, { p: [side * 0.61, 0.44, 2.14] }, 1);
  }
  const flame = new Parts().sphere(0.065, "#fff2bc", { p: [0, 0.34, 1.9], s: [0.8, 1.4, 0.8] }).mesh(snowMaterial());
  flame.userData.candle = true;
  const halo = glow(glowTexture(), 1.45);
  halo.position.set(0, 0.34, 1.99);
  group.add(body.mesh(snowMaterial()), flame, halo);
  setCraftsEvening(group, 0);
  return group;
}

export function buildResidentSculpture(kind: "rabbit" | "bear" | "daruma"): THREE.Group {
  const group = new THREE.Group();
  const parts = new Parts();
  if (kind === "rabbit") {
    parts.sphere(0.69, snow, { p: [0, 0.47, 0], s: [1, 0.69, 1.32] }, 16, 10);
    for (const side of [-1, 1]) {
      parts.sphere(0.075, berry, { p: [side * 0.26, 0.65, 0.77] }, 8, 6)
        .sphere(0.35, "#4b8154", { p: [side * 0.19, 1.06, 0.22], s: [0.37, 1, 0.14], r: [-0.65, 0, -side * 0.38] });
    }
  } else if (kind === "bear") {
    parts.sphere(0.7, packed, { p: [0, 0.67, 0], s: [1, 0.96, 0.86] })
      .sphere(0.56, snow, { p: [0, 1.49, 0.08] })
      .sphere(0.22, "#fff5df", { p: [0, 1.39, 0.55], s: [1.2, 0.79, 0.65] })
      .sphere(0.068, coal, { p: [0, 1.45, 0.69] });
    for (const side of [-1, 1]) {
      parts.sphere(0.2, packed, { p: [side * 0.41, 1.89, 0.07] })
        .sphere(0.052, coal, { p: [side * 0.19, 1.57, 0.59] }, 8, 6)
        .sphere(0.26, snow, { p: [side * 0.41, 0.29, 0.44], s: [1, 1.12, 1.34] })
        .sphere(0.23, snow, { p: [side * 0.53, 0.81, 0.27], s: [0.87, 1.5, 0.86], r: [0, 0, side * 0.44] });
    }
  } else {
    parts.sphere(0.85, packed, { p: [0, 0.83, 0], s: [1, 0.98, 0.93] }, 18, 12)
      .sphere(0.56, snow, { p: [0, 1.09, 0.54], s: [1.08, 0.79, 0.52] })
      .torus(0.58, 0.045, berry, { p: [0, 1.09, 0.57], s: [1, 0.76, 1] }, Math.PI * 2, 6, 24);
    for (const side of [-1, 1]) {
      parts.sphere(0.1, coal, { p: [side * 0.21, 1.13, 0.8] })
        .sphere(0.14, coal, { p: [side * 0.25, 1.32, 0.74], s: [1.15, 0.3, 0.28], r: [0, 0, side * 0.42] })
        .sphere(0.14, berry, { p: [side * 0.32, 0.56, 0.68], s: [0.27, 1, 0.3], r: [0, 0, -side * 0.46] });
    }
  }
  group.add(parts.mesh(snowMaterial()));
  return group;
}

export function setCraftsEvening(group: THREE.Group, t: number): void {
  const evening = THREE.MathUtils.clamp(t, 0, 1);
  group.traverse(object => {
    if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshLambertMaterial) {
      const intensity = object.userData.candle ? 0.75 + 0.5 * evening : 0.14 * evening;
      object.material.emissive.set(warm).multiplyScalar(intensity);
    }
    if (object instanceof THREE.Sprite) object.material.opacity = 0.38 + 0.55 * evening;
  });
}
