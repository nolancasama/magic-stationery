import * as THREE from "three";
import { mainColour, type Art } from "../../draw/art.ts";
import type { Point } from "../../recognition/strokes.ts";
import { seasonPalette, type Season } from "./season.ts";
import { applySnowCover } from "./snowCover.ts";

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
    const palette = seasonPalette(season);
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

/** These floors are in world units, chosen against the town's skyline camera. */
export const MOUNTAIN_SIZE_FLOOR = { width: 34, height: 16 } as const;

export interface MountainOptions extends RidgeOptions {
  minWidth?: number;
  minHeight?: number;
}

export interface MountainCheck {
  ok: boolean;
  reason: string;
  width: number;
  height: number;
  depth: number;
  vertices: number;
  triangles: number;
}

export interface Mountain {
  group: THREE.Group;
  /** Normalized crest, retained for tests and for locating the child's main peaks. */
  profile: Point[];
  profileSource: "silhouette" | "ink-fallback";
  validation: MountainCheck;
  setSeason(s: Season, snow: number): void;
  dispose(): void;
}

function inkPoints(art: Art): Point[] {
  return art.strokes.flatMap((stroke) => {
    const points: Point[] = [];
    for (let i = 0; i + 1 < stroke.p.length; i += 2) {
      const x = stroke.p[i], y = stroke.p[i + 1];
      if (Number.isFinite(x) && Number.isFinite(y)) points.push([x, y]);
    }
    return points;
  });
}

function inkBounds(points: Point[]) {
  return points.reduce((box, [x, y]) => ({
    left: Math.min(box.left, x), right: Math.max(box.right, x),
    top: Math.min(box.top, y), bottom: Math.max(box.bottom, y)
  }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
}

/** A second extraction path uses the ink itself, even for a dot or a flat line. */
function fallbackProfile(art: Art, points: Point[]): Point[] {
  if (!points.length) return [];
  const { left, right, top, bottom } = inkBounds(points);
  const span = right - left;
  const rise = bottom - top;
  // A dot/flat scribble has no usable crest. Its ink bounds still determine the
  // foot and its highest ink determines the apex (centred when all ink is flat).
  if (span < 1 || rise < 0.001) {
    const highest = points.filter(([, y]) => y <= top + Math.max(0.5, rise * 0.03));
    const apex = span > 0 ? THREE.MathUtils.clamp(
      highest.reduce((sum, [x]) => sum + (x - left) / span, 0) / highest.length, 0.15, 0.85
    ) : 0.5;
    return [[0, 0.04], [apex, 1], [1, 0.04]];
  }
  const highest = points.filter(([, y]) => y <= top + rise * 0.04);
  const xs = [...new Set([
    ...Array.from({ length: COLUMNS + 1 }, (_, i) => left + span * i / COLUMNS),
    ...highest.filter((_, i) => i % Math.max(1, Math.ceil(highest.length / 64)) === 0).map(([x]) => x)
  ])].sort((a, b) => a - b);
  const profile: Point[] = xs.map((x) => {
    let y = Infinity;
    for (const stroke of art.strokes) {
      for (let i = 0; i + 1 < stroke.p.length; i += 2) {
        const ax = stroke.p[i], ay = stroke.p[i + 1];
        if (Math.abs(ax - x) < span / COLUMNS / 2) y = Math.min(y, ay);
        if (i < 2) continue;
        const bx = stroke.p[i - 2], by = stroke.p[i - 1];
        if (ax === bx || x < Math.min(ax, bx) || x > Math.max(ax, bx)) continue;
        y = Math.min(y, THREE.MathUtils.lerp(by, ay, (x - bx) / (ax - bx)));
      }
    }
    if (!Number.isFinite(y)) {
      const nearest = points.reduce((a, b) => Math.abs(a[0] - x) < Math.abs(b[0] - x) ? a : b);
      y = nearest[1];
    }
    return [(x - left) / span, Math.max(0.02, (bottom - y) / rise)];
  });
  return profile;
}

function mountainProfile(art: Art): { profile: Point[]; source: Mountain["profileSource"] } {
  const points = inkPoints(art);
  if (!points.length) return { profile: [], source: "ink-fallback" };
  const { left, right, top, bottom } = inkBounds(points);
  const span = right - left, rise = bottom - top;
  let length = 0;
  for (const stroke of art.strokes) for (let i = 2; i + 1 < stroke.p.length; i += 2) {
    length += Math.hypot(stroke.p[i] - stroke.p[i - 2], stroke.p[i + 1] - stroke.p[i - 1]);
  }
  const profile = span > 1 && rise > art.lw && length < (span + rise) * 6 ? topProfile(art) : null;
  if (profile && profile.length > 2 && profile.every(([x, y]) => Number.isFinite(x) && Number.isFinite(y)) &&
    Math.max(...profile.map(([, y]) => y)) - Math.min(...profile.map(([, y]) => y)) > 0.15) {
    return { profile, source: "silhouette" };
  }
  return { profile: fallbackProfile(art, points), source: "ink-fallback" };
}

function slopePatch(x: number, z: number, seed: number) {
  const column = Math.floor(x), row = Math.floor(z);
  const tx = THREE.MathUtils.smoothstep(x - column, 0, 1);
  const tz = THREE.MathUtils.smoothstep(z - row, 0, 1);
  const near = THREE.MathUtils.lerp(noise(column, row, seed), noise(column + 1, row, seed), tx);
  const far = THREE.MathUtils.lerp(noise(column, row + 1, seed), noise(column + 1, row + 1, seed), tx);
  return THREE.MathUtils.lerp(near, far, tz);
}

/** Validate the actual mesh before allowing the request to advance. */
export function checkMountainGeometry(geometry: THREE.BufferGeometry, minWidth: number = MOUNTAIN_SIZE_FLOOR.width,
  minHeight: number = MOUNTAIN_SIZE_FLOOR.height): MountainCheck {
  const p = geometry.getAttribute("position"), index = geometry.getIndex();
  const vertices = p?.count ?? 0, triangles = (index?.count ?? 0) / 3;
  const fail = (reason: string, width = 0, height = 0, depth = 0): MountainCheck =>
    ({ ok: false, reason, width, height, depth, vertices, triangles });
  if (vertices < 12 || !index || triangles < 12) return fail("Draw a mountain with a clear peak and two sides.");
  for (let i = 0; i < p.count; i++) {
    if (![p.getX(i), p.getY(i), p.getZ(i)].every(Number.isFinite)) return fail("Please redraw the mountain with a clear peak.");
  }
  geometry.computeBoundingBox();
  const size = geometry.boundingBox!.getSize(new THREE.Vector3());
  if (size.x < minWidth - 0.001 || size.y < minHeight - 0.001 || size.z < minWidth * 0.25) {
    return fail("Draw one big mountain with a clear peak and wide sides.", size.x, size.y, size.z);
  }
  const edges = new Map<string, number>();
  for (let i = 0; i < index.count; i += 3) {
    for (let edge = 0; edge < 3; edge++) {
      const a = index.getX(i + edge), b = index.getX(i + (edge + 1) % 3);
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  if ([...edges.values()].some((count) => count !== 2)) return fail("Please draw both sides of your mountain again.", size.x, size.y, size.z);
  if (triangles > 20000) return fail("Try a simpler mountain with one or two big peaks.", size.x, size.y, size.z);
  return { ok: true, reason: "", width: size.x, height: size.y, depth: size.z, vertices, triangles };
}

/** One closed landform. Every cross-section has front/back slopes and a base. */
export function buildMountain(art: Art, opts: MountainOptions): Mountain {
  const { profile, source } = mountainProfile(art);
  const group = new THREE.Group();
  group.name = "winter-mountain";
  const minWidth = opts.minWidth ?? MOUNTAIN_SIZE_FLOOR.width;
  const minHeight = opts.minHeight ?? MOUNTAIN_SIZE_FLOOR.height;
  // Apply a single scale factor to all dimensions: the floors never squash peaks.
  const scale = Math.max(1, minWidth / opts.width, minHeight / opts.height);
  const width = opts.width * scale, height = opts.height * scale, depth = opts.depth * scale;
  const seed = opts.seed ?? 317;
  const ring = [0, 0.18, 0.38, 0.56, 0.72, 0.86, 1, 0.86, 0.72, 0.56, 0.38, 0.18, 0];
  const positions: number[] = [], indices: number[] = [], floorIndices: number[] = [];
  for (const [column, [x, crest]] of profile.entries()) {
    for (let band = 0; band < ring.length; band++) {
      const fraction = ring[band];
      const front = band <= 6;
      positions.push((x - 0.5) * width, crest * fraction * height,
        (front ? 1 : -1) * (1 - fraction) * depth / 2);
      if (column < profile.length - 1) {
        const a = column * ring.length + band, b = a + ring.length;
        const c = column * ring.length + (band + 1) % ring.length, d = c + ring.length;
        const surface = band === ring.length - 1 ? floorIndices : indices;
        surface.push(a, b, c, b, d, c);
      }
    }
  }
  for (const column of [0, profile.length - 1]) {
    if (!profile.length) break;
    const center = positions.length / 3;
    positions.push((profile[column][0] - 0.5) * width, profile[column][1] * height * 0.3, 0);
    for (let band = 0; band < ring.length; band++) {
      const a = column * ring.length + band, b = column * ring.length + (band + 1) % ring.length;
      indices.push(...(column === 0 ? [center, a, b] : [center, b, a]));
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  const colours = new THREE.BufferAttribute(new Float32Array(positions.length), 3).setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute("color", colours);
  geometry.setIndex(indices);
  // The underground floor closes the mesh but contributes no normals to the visible slopes.
  geometry.computeVertexNormals();
  geometry.setIndex([...indices, ...floorIndices]);
  const material = applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "winter-mountain-landform";
  group.add(mesh);
  const validation = checkMountainGeometry(geometry, minWidth, minHeight);

  // One instanced mesh, no per-tree objects/materials or extra terrain layers.
  const treeGeometry = new THREE.ConeGeometry(0.32, 1.15, 5, 1);
  const treeMaterial = applySnowCover(new THREE.MeshLambertMaterial());
  const conifers = new THREE.InstancedMesh(treeGeometry, treeMaterial, profile.length ? 64 : 0);
  conifers.name = "winter-mountain-conifers";
  const transform = new THREE.Object3D(), treeColour = new THREE.Color();
  for (let i = 0; i < conifers.count; i++) {
    const x = 0.06 + noise(i, 1, seed) * 0.88;
    const next = Math.max(1, profile.findIndex(([px]) => px >= x));
    const a = profile[next - 1], b = profile[next];
    const crest = THREE.MathUtils.lerp(a[1], b[1], (x - a[0]) / (b[0] - a[0]));
    const fraction = 0.10 + noise(i, 2, seed) * 0.42;
    const side = noise(i, 3, seed) > 0.22 ? 1 : -1;
    const treeScale = 0.65 + noise(i, 4, seed) * 0.8;
    transform.position.set((x - 0.5) * width, crest * fraction * height + 0.575 * treeScale,
      side * (1 - fraction) * depth / 2);
    transform.scale.setScalar(treeScale);
    transform.rotation.y = noise(i, 5, seed) * Math.PI;
    transform.updateMatrix();
    conifers.setMatrixAt(i, transform.matrix);
  }
  group.add(conifers);
  const foothill = new THREE.Color(), low = new THREE.Color(), high = new THREE.Color();
  const colour = new THREE.Color(), accent = new THREE.Color(), snowColour = new THREE.Color("#ffffff");
  const p = geometry.getAttribute("position");
  const patches = Float32Array.from({ length: p.count }, (_, i) =>
    slopePatch(p.getX(i) / width * 9, p.getZ(i) / depth * 5, seed));
  const setSeason = (season: Season, snow: number) => {
    const palette = seasonPalette(season);
    const leaves = palette.foliage.map((leaf) => new THREE.Color(leaf));
    const cover = THREE.MathUtils.clamp(snow, 0, 1);
    foothill.set(palette.mountainFoothill);
    low.set(palette.mountainLow);
    high.set(palette.mountainHigh);
    for (let i = 0; i < p.count; i++) {
      const h = p.getY(i) / height;
      const patch = patches[i];
      colour.copy(low).lerp(high, THREE.MathUtils.smoothstep(h + (patch - 0.5) * 0.25, 0.11, 0.97));
      if (season === "autumn") {
        const band = THREE.MathUtils.smoothstep(h + (patch - 0.5) * 0.42, 0.04, 0.69) * (leaves.length - 1);
        const lower = Math.floor(band), upper = Math.min(lower + 1, leaves.length - 1);
        accent.copy(leaves[lower]).lerp(leaves[upper], band - lower);
        colour.lerp(accent, 0.78 * (1 - THREE.MathUtils.smoothstep(h, 0.57, 0.96)));
      }
      colour.multiplyScalar(0.92 + patch * 0.16);
      colour.lerp(foothill, 1 - THREE.MathUtils.smoothstep(h, 0, 0.22));
      if (season === "winter" && cover > 0) {
        const snowLine = 0.77 - cover * 0.33 + (patch - 0.5) * 0.12;
        const cap = THREE.MathUtils.smoothstep(h, snowLine, snowLine + 0.15);
        colour.lerp(snowColour, cap * Math.min(1, cover * 6));
      }
      colours.setXYZ(i, colour.r, colour.g, colour.b);
    }
    colours.needsUpdate = true;
    for (let i = 0; i < conifers.count; i++) {
      treeColour.set(palette.evergreen);
      treeColour.multiplyScalar(0.82 + noise(i, 8, seed) * 0.34);
      conifers.setColorAt(i, treeColour);
    }
    if (conifers.instanceColor) conifers.instanceColor.needsUpdate = true;
  };
  setSeason("spring", 0);
  return {
    group, profile, profileSource: source, validation, setSeason,
    dispose: () => { geometry.dispose(); material.dispose(); treeGeometry.dispose(); treeMaterial.dispose(); conifers.dispose(); }
  };
}
