import * as THREE from "three";
import { mainColour, type Art } from "../../draw/art.ts";
import type { Point } from "../../recognition/strokes.ts";
import { SEASON_PALETTE, type Season } from "./season.ts";

export interface RidgeOptions {
  width: number;
  height: number;
  depth: number;
  seed?: number;
}

export interface Ridge {
  group: THREE.Group;
  setSeason(s: Season, snow: number): void;
  setOutline(on: boolean): void;
  dispose(): void;
}

const COLUMNS = 56;
const PLACEHOLDER: Point[] = [[0, 0], [0.15, 0.24], [0.29, 0.68], [0.43, 0.4], [0.65, 1], [0.8, 0.49], [1, 0]];

/** Sample the upper edges of the ink strokes. Bucket fills stay inside those edges. */
function topProfile(art: Art): Point[] | null {
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity, peakX = 0;
  for (const stroke of art.strokes) {
    const radius = Math.max(0.5, (stroke.w ?? art.lw) / 2);
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      const x = stroke.p[i], y = stroke.p[i + 1];
      left = Math.min(left, x - radius);
      right = Math.max(right, x + radius);
      bottom = Math.max(bottom, y + radius);
      if (y - radius < top) {
        top = y - radius;
        peakX = x;
      }
    }
  }
  if (!Number.isFinite(left)) return null;

  const step = (right - left) / COLUMNS;
  const xs = Array.from({ length: COLUMNS + 1 }, (_, i) => left + i * step);
  // Include the drawn apex even if it falls between two regular columns.
  if (!xs.includes(peakX)) xs.splice(Math.ceil((peakX - left) / step), 0, peakX);
  const ys = new Float64Array(xs.length).fill(Infinity);
  for (const stroke of art.strokes) {
    const radius = Math.max(0.5, (stroke.w ?? art.lw) / 2);
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      const x = stroke.p[i], y = stroke.p[i + 1];
      // Round stroke ends, including single dots.
      const first = Math.max(0, Math.floor((x - radius - left) / step));
      for (let column = first; column < xs.length && xs[column] <= x + radius + 1e-9; column++) {
        const dx = xs[column] - x;
        if (Math.abs(dx) <= radius + 1e-9) {
          const edge = y - Math.sqrt(Math.max(0, radius * radius - dx * dx));
          ys[column] = Math.min(ys[column], edge);
        }
      }
      if (i === 0 || x === stroke.p[i - 2]) continue;

      // The straight upper edge of the round-ended segment.
      const ax = stroke.p[i - 2], ay = stroke.p[i - 1];
      const dx = x - ax, dy = y - ay;
      const normal = Math.sign(dx) * radius / Math.hypot(dx, dy);
      const startX = ax + dy * normal, startY = ay - dx * normal;
      const segmentLeft = Math.min(startX, startX + dx);
      const segmentRight = Math.max(startX, startX + dx);
      const from = Math.max(0, Math.floor((segmentLeft - left) / step));
      for (let column = from; column < xs.length && xs[column] <= segmentRight; column++) {
        const t = (xs[column] - startX) / dx;
        if (t >= 0 && t <= 1) ys[column] = Math.min(ys[column], startY + t * dy);
      }
    }
  }

  // Bridge pen lifts between strokes, keeping the measured valleys and peaks.
  let previous = 0;
  for (let next = 1; next < xs.length; next++) {
    if (ys[next] === Infinity) continue;
    for (let i = previous + 1; i < next; i++) {
      const t = (xs[i] - xs[previous]) / (xs[next] - xs[previous]);
      ys[i] = THREE.MathUtils.lerp(ys[previous], ys[next], t);
    }
    previous = next;
  }
  return xs.map((x, i) => [(x - left) / (right - left), (bottom - ys[i]) / (bottom - top)]);
}

const BANDS = [0, 0.18, 0.38, 0.56, 0.72, 0.86, 1];
const LAYERS = [
  { offset: 0, width: 1, height: 1, start: -0.48, run: 0.34, tint: 1.06 },
  { offset: -0.07, width: 0.86, height: 0.72, start: -0.14, run: 0.33, tint: 0.91 },
  { offset: 0.08, width: 0.84, height: 0.49, start: 0.19, run: 0.29, tint: 0.81 },
];

function noise(x: number, band: number, seed: number): number {
  const n = Math.sin(x * 17.1 + band * 3.41 + seed * 0.173) * 43758.5453;
  return n - Math.floor(n);
}

function terrain(profile: Point[], art: Art, opts: RidgeOptions) {
  const { width, height, depth, seed = 0 } = opts;
  const count = profile.length * BANDS.length * LAYERS.length;
  const position = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
  const colours = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const patches = new Float32Array(count);
  const indices: number[] = [];
  for (const [layerIndex, layer] of LAYERS.entries()) {
    for (const [column, [x, crest]] of profile.entries()) {
      const wx = (layer.offset + (x - 0.5) * layer.width) * width;
      for (const [band, fraction] of BANDS.entries()) {
        const i = (layerIndex * profile.length + column) * BANDS.length + band;
        const y = crest * layer.height * fraction * height;
        const fold = (noise(x, band, seed + layerIndex) - 0.5) * 0.09 * Math.sin(fraction * Math.PI);
        const z = (layer.start + (1 - fraction) * layer.run + fold) * depth;
        position.setXYZ(i, wx, y, z);
        patches[i] = noise(Math.floor(x * 16), band, seed + layerIndex * 20);
        if (column < profile.length - 1 && band < BANDS.length - 1) {
          const next = i + BANDS.length;
          indices.push(i, next, i + 1, next, next + 1, i + 1);
        }
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", position);
  geometry.setAttribute("color", colours);
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // The layers carry their own lighting through tint and height so the ridge is legible from afar.
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "ridge-terrain";

  const ink = new THREE.Color(mainColour(art));
  const fill = new THREE.Color(art.fills?.[0]?.c ?? ink);
  const low = new THREE.Color(), high = new THREE.Color(), colour = new THREE.Color();
  const accent = new THREE.Color(), white = new THREE.Color(0xffffff);
  const setSeason = (season: Season, snow: number) => {
    const palette = SEASON_PALETTE[season];
    low.set(palette.mountainLow);
    high.set(palette.mountainHigh);
    const snowLine = 1 - 0.52 * THREE.MathUtils.clamp(snow, 0, 1);
    for (let i = 0; i < count; i++) {
      const layer = LAYERS[Math.floor(i / (profile.length * BANDS.length))];
      const h = height > 0 ? THREE.MathUtils.clamp(position.getY(i) / height, 0, 1) : 0;
      const patch = patches[i];
      colour.copy(low).lerp(high, h);
      if (layer !== LAYERS[0]) colour.lerp(fill, 0.16 * (1 - h)).lerp(ink, 0.08 * (1 - h));
      if (season === "autumn" && h < 0.62) {
        const leaf = palette.foliage[Math.floor(patch * palette.foliage.length)];
        colour.lerp(accent.set(leaf), (0.62 - h) * 1.35);
      }
      if (season === "spring" && patch > 0.87 && h < 0.46 && palette.blossom) {
        colour.lerp(accent.set(palette.blossom), (0.46 - h) * 1.65);
      }
      colour.multiplyScalar(layer.tint * (0.95 + 0.1 * patch));
      if (season === "winter" && snow > 0) {
        colour.lerp(white, THREE.MathUtils.smoothstep(h, snowLine, snowLine + 0.12));
      }
      colours.setXYZ(i, colour.r, colour.g, colour.b);
    }
    colours.needsUpdate = true;
  };
  setSeason("spring", 0);
  return { mesh, setSeason, dispose: () => { geometry.dispose(); material.dispose(); } };
}

/** The crest is centred on x, starts at ground level, and faces +z. */
export function buildRidge(art: Art | null, opts: RidgeOptions): Ridge {
  const group = new THREE.Group();
  group.name = "mountain-ridge";
  const profile = art && topProfile(art);
  const solid = art && profile ? terrain(profile, art, opts) : null;
  if (solid) group.add(solid.mesh);

  const { width, height, depth } = opts;
  const line = (profile ?? PLACEHOLDER).map(([x, y]) => new THREE.Vector3((x - 0.5) * width, y * height, -0.48 * depth));
  line.push(new THREE.Vector3(width / 2, 0, -0.48 * depth), new THREE.Vector3(-width / 2, 0, -0.48 * depth), line[0]);
  const geometry = new THREE.BufferGeometry().setFromPoints(line);
  const material = new THREE.LineBasicMaterial({ color: "#728181", transparent: true, opacity: 0.38, depthWrite: false });
  const outline = new THREE.Line(geometry, material);
  outline.name = "ridge-outline";
  group.add(outline);
  const setOutline = (on: boolean) => {
    outline.visible = on;
    if (solid) solid.mesh.visible = !on;
  };
  setOutline(!solid);
  return {
    group, setOutline,
    setSeason: (season, snow) => solid?.setSeason(season, snow),
    dispose: () => {
      solid?.dispose();
      geometry.dispose();
      material.dispose();
    },
  };
}
