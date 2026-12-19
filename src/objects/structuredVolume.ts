/**
 * Structural reconstruction for drawn objects whose physical form is not one
 * extruded or inflated silhouette (2026-12-19 plan "2D-to-3D for school, sport
 * and furniture objects"): chairs and desks (separate seat/top, backrest and
 * legs), the racket (rounded frame, handle, open strung head) and the hoop
 * (circular rim with an open centre and a net).
 *
 * Frozen interface (drawnVolume.ts calls it; keep the signature):
 * - `raw` is the drawing rendered without automatic fill (openings intact),
 *   `filled` the same drawing with the soft auto-fill, both the same size.
 * - Return null whenever the drawing cannot be reconstructed believably; the
 *   caller then keeps the flat drawing.
 * - The result must satisfy drawnVolume's acceptance checks (ok, texture,
 *   properties, closed manifold parts, triangles <= maxTriangles, finite
 *   positive dimensions). Positions use the engine's convention (metres from
 *   metersPerPixel, +y up, bottom at y = 0); volumeMesh fits and scales them.
 * - `alphaTest` / `doubleSided` ask volumeMesh for a cut-out material (open
 *   nets and string beds whose texture keeps real transparency).
 */
import { convert } from "../vendor/draw-to-3d/convert";
import { defaultSettings } from "../vendor/draw-to-3d/settings";
import { labelComponents, squaredDistance } from "../vendor/draw-to-3d/pipeline/mask";
import { validateMesh } from "../vendor/draw-to-3d/mesh/validate";
import { computeProperties } from "../vendor/draw-to-3d/mesh/properties";
import { faceNormals } from "../vendor/draw-to-3d/methods/shared";
import type { ConversionResult, MethodSettings, RasterImage, RGBA } from "../vendor/draw-to-3d/types";

export const STRUCTURED_CATEGORIES: ReadonlySet<string> = new Set(["chair", "desk", "racket", "hoop"]);

export interface StructuredResult {
  result: ConversionResult;
  alphaTest?: number;
  doubleSided?: boolean;
}

export function reconstructStructured(
  input: { raw: RasterImage; filled: RasterImage },
  category: string,
  maxTriangles: number
): StructuredResult | null {
  const start = performance.now();
  try {
    const { raw, filled } = input;
    if (!STRUCTURED_CATEGORIES.has(category) || !validRaster(raw) || !validRaster(filled) ||
        raw.width !== filled.width || raw.height !== filled.height || !Number.isFinite(maxTriangles) || maxTriangles < 12) return null;
    const ink = maskOf(raw), silhouette = maskOf(filled), bounds = box(ink, raw.width);
    if (!bounds || width(bounds) < 12 || height(bounds) < 12) return null;
    const builder = new Assembly(raw, bounds, Math.floor(maxTriangles));
    const built = category === "chair" || category === "desk"
      ? furniture(builder, filled, silhouette, category)
      : category === "racket" ? racket(builder, ink) : hoop(builder, ink);
    return built ? builder.finish(start) : null;
  } catch {
    // Invalid input or a failed engine method always keeps the original flat drawing.
    return null;
  }
}

const MPP = 1 / 128;
const base = defaultSettings("assisted", "low");
type Box = { x0: number; y0: number; x1: number; y1: number };
type Run = { x0: number; x1: number };
type Band = { y0: number; y1: number };
interface Piece { result: ConversionResult; color: RGBA; role: string; solid: boolean; buildMs: number }
const width = (b: Box | Run) => b.x1 - b.x0 + 1;
const height = (b: Box | Band) => b.y1 - b.y0 + 1;
const cx = (b: Box | Run) => (b.x0 + b.x1) / 2;

function validRaster(r: RasterImage): boolean {
  return !!r && Number.isInteger(r.width) && Number.isInteger(r.height) && r.width >= 4 && r.height >= 4 &&
    r.width <= 128 && r.height <= 128 && !!r.data && r.data.length === r.width * r.height * 4;
}
function maskOf(r: RasterImage): Uint8Array {
  return Uint8Array.from({ length: r.width * r.height }, (_, i) => r.data[i * 4 + 3] >= 128 ? 1 : 0);
}
function box(mask: Uint8Array, w: number): Box | null {
  let x0 = w, y0 = mask.length / w, x1 = -1, y1 = -1;
  for (let i = 0; i < mask.length; i++) if (mask[i]) {
    const x = i % w, y = Math.floor(i / w);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  return x1 >= x0 ? { x0, y0, x1, y1 } : null;
}
function select(mask: Uint8Array, w: number, keep: (x: number, y: number) => boolean): Uint8Array {
  return mask.map((v, i) => v && keep(i % w, Math.floor(i / w)) ? 1 : 0);
}
function runs(mask: Uint8Array, w: number, y: number): Run[] {
  const out: Run[] = [];
  for (let x = 0; x < w; x++) if (mask[y * w + x]) {
    const x0 = x;
    while (x + 1 < w && mask[y * w + x + 1]) x++;
    out.push({ x0, x1: x });
  }
  return out;
}
function bands(rows: boolean[], from: number, to: number): Band[] {
  const out: Band[] = [];
  for (let y = from; y <= to; y++) if (rows[y]) {
    const y0 = y;
    while (y + 1 <= to && rows[y + 1]) y++;
    out.push({ y0, y1: y });
  }
  return out;
}
function sample(image: RasterImage, mask: Uint8Array): RGBA {
  let n = 0, r = 0, g = 0, b = 0;
  for (let i = 0; i < mask.length; i++) if (mask[i] && image.data[i * 4 + 3] >= 128) {
    n++; r += image.data[i * 4]; g += image.data[i * 4 + 1]; b += image.data[i * 4 + 2];
  }
  return [Math.round(r / Math.max(1, n)), Math.round(g / Math.max(1, n)), Math.round(b / Math.max(1, n)), 255];
}
function clonePiece(p: Piece, role: string): Piece {
  return { ...p, role, buildMs: 0, result: { ...p.result, parts: p.result.parts.map(m => ({ ...m,
    positions: m.positions.slice(), normals: m.normals.slice(), uvs: m.uvs.slice(), indices: m.indices.slice() })) } };
}
function move(p: Piece, dx = 0, dy = 0, dz = 0): void {
  for (const m of p.result.parts) for (let i = 0; i < m.positions.length; i += 3) {
    m.positions[i] += dx; m.positions[i + 1] += dy; m.positions[i + 2] += dz;
  }
}

/** Host equivalent of the engine's private multipart crop/atlas/assembly helpers. */
class Assembly {
  pieces: Piece[] = [];
  constructor(readonly raw: RasterImage, readonly bounds: Box, readonly cap: number) {}

  part(image: RasterImage, mask: Uint8Array, depth: number, role: string, method?: MethodSettings, solid = false, smoothing = 0): Piece | null {
    const b = box(mask, image.width);
    if (!b) return null;
    const color = sample(image, mask), w = width(b) + 4, h = height(b) + 4;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (mask[y * image.width + x]) {
      const src = (y * image.width + x) * 4, dst = ((y - b.y0 + 2) * w + x - b.x0 + 2) * 4;
      const c = image.data[src + 3] >= 128 ? image.data : color, offset = c === color ? 0 : src;
      for (let k = 0; k < 4; k++) data[dst + k] = c[offset + k];
    }
    const result = convert({ drawing: { width: w, height: h, data }, settings: {
      ...base, metersPerPixel: MPP,
      extraction: { ...base.extraction, analysisResolution: 140, simplifyTolerance: 0.65, smoothing },
      repairs: { closeGapsRadius: 0, removeSpecksBelowArea: 0, fillHolesBelowArea: 0, fillEnclosedRegions: false },
      limits: { ...base.limits, maxInputPixels: 140 * 140, maxContourPoints: 2500, maxTriangles: this.cap },
      method: method ?? { method: "extrude", depth, sideColoring: "solid", sideColor: color, backFace: "solid", backColor: color }
    } });
    if (!result.ok || !result.texture || !result.properties || !result.parts.length) return null;
    const p = { result, color, role, solid, buildMs: result.diagnostics.totalMs };
    move(p, (cx(b) - cx(this.bounds)) * MPP, (this.bounds.y1 - b.y1) * MPP);
    this.pieces.push(p);
    return p;
  }

  finish(start: number): StructuredResult | null {
    const assemblyStart = performance.now();
    const parts = this.pieces.flatMap(p => p.result.parts);
    const triangles = parts.reduce((n, p) => n + p.indices.length / 3, 0);
    if (!parts.length || triangles > this.cap) return null;
    // Normalize once for the entire assembly, never independently for attached parts.
    let left = Infinity, right = -Infinity, bottom = Infinity, near = Infinity, far = -Infinity;
    for (const p of parts) for (let i = 0; i < p.positions.length; i += 3) {
      left = Math.min(left, p.positions[i]); right = Math.max(right, p.positions[i]);
      bottom = Math.min(bottom, p.positions[i + 1]); near = Math.min(near, p.positions[i + 2]); far = Math.max(far, p.positions[i + 2]);
    }
    for (const p of this.pieces) move(p, -(left + right) / 2, -bottom, -(near + far) / 2);
    // Each tile has a repeated two-pixel gutter and a separate opaque colour swatch.
    const tw = Math.max(...this.pieces.map(p => p.result.texture!.width + 8));
    const th = this.pieces.reduce((n, p) => n + p.result.texture!.height + 4, 0);
    const data = new Uint8ClampedArray(tw * th * 4);
    let row = 0;
    for (const p of this.pieces) {
      const im = p.result.texture!;
      for (let y = -2; y < im.height + 2; y++) {
        const dst = (row + y + 2) * tw * 4, sy = Math.max(0, Math.min(im.height - 1, y)), src = sy * im.width * 4;
        // Copy a whole source scanline; avoid one short-lived typed array per texel.
        for (let x = 0; x < tw; x++) {
          const i = dst + x * 4;
          data[i] = p.color[0]; data[i + 1] = p.color[1]; data[i + 2] = p.color[2]; data[i + 3] = 255;
        }
        data.set(im.data.subarray(src, src + im.width * 4), dst + 8);
        for (let k = 0; k < 4; k++) {
          data[dst + k] = data[dst + 4 + k] = im.data[src + k];
          data[dst + (im.width + 2) * 4 + k] = data[dst + (im.width + 3) * 4 + k] = im.data[src + (im.width - 1) * 4 + k];
        }
      }
      for (const m of p.result.parts) {
        for (let i = 0; i < m.uvs.length; i += 2) {
          m.uvs[i] = (2 + m.uvs[i] * im.width) / tw;
          m.uvs[i + 1] = (row + 2 + m.uvs[i + 1] * im.height) / th;
        }
        // All current consumers merge into one textured material, ignoring material groups.
        for (const g of m.groups) if (p.solid || g.group !== "front") for (let i = g.start; i < g.start + g.count; i++) {
          const v = m.indices[i] * 2;
          m.uvs[v] = (im.width + 6) / tw; m.uvs[v + 1] = (row + 2.5) / th;
        }
      }
      row += im.height + 4;
    }
    let vertices = 0;
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i]; p.id = `part-${i}`; p.componentIndex = i;
      p.validation = validateMesh(p.positions, p.indices);
      const v = p.validation;
      if (!v.closed || !v.manifold || !v.consistentWinding || !v.outwardOriented || v.nonFiniteValues || v.degenerateTriangles) return null;
      p.properties = computeProperties(p.positions, p.indices, base.material.densityKgPerM3, true);
      vertices += p.positions.length / 3;
    }
    const positions = new Float32Array(vertices * 3), indices = new Uint32Array(triangles * 3);
    let po = 0, io = 0;
    for (const p of parts) {
      positions.set(p.positions, po);
      for (const i of p.indices) indices[io++] = i + po / 3;
      po += p.positions.length;
    }
    const properties = computeProperties(positions, indices, base.material.densityKgPerM3, false, "Structural joints overlap; combined mass requires a Boolean union.");
    if (properties.dimensions.some(d => !Number.isFinite(d) || d <= 0)) return null;
    const first = this.pieces[0].result;
    const result: ConversionResult = { ...first, parts, properties, texture: { width: tw, height: th, data },
      materials: first.materials.map(m => ({ ...m, source: "texture" })), spines: undefined,
      collision: parts.map(p => ({ kind: "triangle-mesh", partId: p.id, convex: false })),
      diagnostics: { ...first.diagnostics,
        messages: this.pieces.flatMap(p => p.result.parts.map(m => ({ severity: "info" as const, code: "STRUCTURED_PART", componentIndex: m.componentIndex, message: p.role }))),
        timings: [...this.pieces.filter(p => p.buildMs > 0).map(p => ({ stage: p.role, ms: p.buildMs })),
          { stage: "assembly", ms: performance.now() - assemblyStart }],
        totalMs: performance.now() - start,
        stats: { ...first.diagnostics.stats, documentPixels: this.raw.width * this.raw.height, components: parts.length,
          triangles, vertices, textureWidth: tw, textureHeight: th,
          holes: this.pieces.reduce((n, p) => n + p.result.diagnostics.stats.holes, 0) }
      } };
    return { result };
  }
}

function furniture(a: Assembly, image: RasterImage, mask: Uint8Array, category: "chair" | "desk"): boolean {
  const w = image.width, b = a.bounds, bw = width(b), bh = height(b);
  const analyze = (source: Uint8Array) => {
    const wide = Array.from({ length: image.height }, (_, y) => runs(source, w, y).some(r => width(r) >= bw * 0.55));
    const panels = bands(wide, b.y0, b.y1).filter(p => p.y1 < b.y1 - bh * 0.2);
    // A side-view back may be only a thin post, leaving one broad seat band.
    const seat = category === "desk" ? panels[0] : panels.find((p, i) =>
      (i > 0 || panels.length === 1) && p.y0 > b.y0 + bh * 0.25);
    if (!seat) return null;
    const seatMask = select(source, w, (_x, y) => y >= seat.y0 && y <= seat.y1), sb = box(seatMask, w)!;
    const thinRows = Array.from({ length: image.height }, (_, y) => runs(source, w, y).filter(r => width(r) <= width(sb) * 0.2));
    const probes = thinRows.slice(seat.y1 + 2, b.y1 + 1).filter(rs => rs.length === 2 && cx(rs[1]) - cx(rs[0]) > width(sb) * 0.3);
    if (probes.length < Math.max(4, (b.y1 - seat.y1) * 0.45)) return null;
    return { source, wide, seat, seatMask, sb, thinRows, probes };
  };
  // Legs can start at the backrest and enclose every gap down to a cross rail.
  // Auto-fill then merges the panels/frame; raw still contains the explicit fills.
  const plan = analyze(mask) ?? analyze(maskOf(a.raw));
  if (!plan) return false;
  const { source, wide, seat, seatMask, sb, thinRows, probes } = plan;
  const depth = width(sb) * MPP * (category === "desk" ? 0.7 : 0.95);
  if (!a.part(image, seatMask, depth, category === "desk" ? "tabletop" : "seat")) return false;
  if (category === "chair") {
    const back = select(source, w, (_x, y) => y < seat.y0);
    const backBounds = box(back, w);
    if (!backBounds || height(backBounds) < bh * 0.2) return false;
    const panel = a.part(image, back, Math.max(3, width(sb) * 0.07) * MPP, "backrest");
    if (!panel) return false;
    move(panel, 0, 0, -depth / 2 + width(sb) * 0.035 * MPP);
  }
  for (let side = 0; side < 2; side++) {
    const typical = probes.map(rs => width(rs[side])).sort((x, y) => x - y)[Math.floor(probes.length / 2)];
    const center = probes.reduce((n, rs) => n + cx(rs[side]), 0) / probes.length;
    const legMask = new Uint8Array(mask.length);
    for (let y = seat.y1 + 1; y <= b.y1; y++) {
      const rs = thinRows[y].filter(r => Math.abs(cx(r) - center) < width(sb) * 0.22);
      const r = rs.sort((r, s) => Math.abs(cx(r) - center) - Math.abs(cx(s) - center))[0];
      const x0 = r?.x0 ?? Math.round(center - typical / 2), x1 = r?.x1 ?? Math.round(center + typical / 2);
      for (let x = x0; x <= x1; x++) if (x >= 0 && x < w && source[y * w + x]) legMask[y * w + x] = 1;
    }
    const lb = box(legMask, w);
    if (!lb || height(lb) < (b.y1 - seat.y1) * 0.8) return false;
    const rodDepth = Math.max(2, typical) * MPP;
    const front = a.part(image, legMask, rodDepth, `leg-front-${side}`);
    if (!front) return false;
    move(front, 0, 0, (depth - rodDepth) / 2);
    const rear = clonePiece(front, `leg-back-${side}`);
    rear.solid = true;
    move(rear, 0, 0, -(depth - rodDepth)); a.pieces.push(rear);
  }
  // Broad thin strokes below the seat are rails; preserve them without closing leg gaps.
  for (const rail of bands(wide, seat.y1 + 1, b.y1)) {
    const railMask = select(source, w, (_x, y) => y >= rail.y0 && y <= rail.y1);
    if (height(rail) > bh * 0.12) return false;
    const p = a.part(image, railMask, Math.max(2, height(rail)) * MPP, "rail-front");
    if (!p) return false;
    move(p, 0, 0, depth / 2 - height(rail) * MPP / 2);
    const rear = clonePiece(p, "rail-back"); rear.solid = true;
    move(rear, 0, 0, -depth + height(rail) * MPP); a.pieces.push(rear);
  }
  return true;
}

function enclosed(ink: Uint8Array, w: number, h: number): { holes: Uint8Array; boxes: Box[] } {
  const labels = labelComponents({ width: w, height: h, data: ink }, 0, false);
  const holes = ink.map((_v, i) => labels.label[i] && !labels.touchesBorder[labels.label[i]] ? 1 : 0);
  const byId = new Map<number, Box>();
  for (let i = 0; i < holes.length; i++) if (holes[i] && labels.area[labels.label[i]] >= 6) {
    const id = labels.label[i], x = i % w, y = Math.floor(i / w), b = byId.get(id);
    if (!b) byId.set(id, { x0: x, y0: y, x1: x, y1: y });
    else { b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y1 = y; }
  }
  return { holes, boxes: [...byId.values()] };
}

function rounded(depth: number): MethodSettings {
  return { method: "bevel", depth, bevelSize: depth * 0.45, bevelSegments: 1,
    sideColoring: "edge-sample", sideColor: [0, 0, 0, 255], backFace: "solid", backColor: [0, 0, 0, 255] };
}

function racket(a: Assembly, ink: Uint8Array): boolean {
  const { width: w, height: h } = a.raw, b = a.bounds;
  const { holes } = enclosed(ink, w, h);
  const envelope = ink.map((v, i) => v || holes[i] ? 1 : 0);
  const spans = Array.from({ length: h }, (_, y) => {
    const row = runs(envelope, w, y);
    return row.length ? row[row.length - 1].x1 - row[0].x0 + 1 : 0;
  });
  const widest = spans.indexOf(Math.max(...spans));
  let neck = -1;
  for (let y = widest + 1; y <= b.y1 - 3; y++) {
    if (spans.slice(y,y+4).every(span => span > 0 && span <= width(b) * 0.35)) { neck = y; break; }
  }
  if (neck < 0) return false;
  // Strings split the head into cells; grip bands also enclose cells. Only the
  // holes above the sustained narrow neck belong to the head.
  const headHoles = select(holes, w, (_x,y) => y < neck), hb = box(headHoles, w);
  if (!hb || width(hb) < width(b) * 0.4 || height(hb) < height(b) * 0.2 || hb.y1 > b.y1 - height(b) * 0.18) return false;
  const stroke = Math.max(2, Math.min(6, (width(b) - width(hb)) / 2));
  const head = select(envelope, w, (_x, y) => y < neck);
  const distance = squaredDistance(head.map(v => v ? 0 : 1), w, h);
  const band = head.map((v, i) => v && distance[i] <= stroke * stroke ? 1 : 0);
  const frame = a.part(a.raw, band, stroke * MPP, "racket-frame", rounded(stroke * MPP));
  if (!frame || frame.result.diagnostics.stats.holes !== 1) return false;
  const handle = select(ink, w, (_x, y) => y >= neck), handleBounds = box(handle, w);
  if (!handleBounds || width(handleBounds) > width(b) * 0.35 || height(handleBounds) < height(b) * 0.18) return false;
  // A U outline and grip bands describe one shaft, not a branching tube. Fill
  // each drawn row's span before sweeping, retaining its actual front colours.
  for (let y = neck; y <= handleBounds.y1; y++) {
    const row = runs(handle, w, y);
    if (row.length) for (let x = row[0].x0; x <= row[row.length-1].x1; x++) handle[y*w+x] = 1;
  }
  return !!a.part(a.raw, handle, stroke * MPP, "handle", { method: "tube", depthRatio: 1, segments: 6,
    backFace: "solid", backColor: sample(a.raw, handle) });
}

function hoop(a: Assembly, ink: Uint8Array): boolean {
  const { width: w, height: h } = a.raw, b = a.bounds;
  const { boxes } = enclosed(ink, w, h);
  const opening = boxes.find(r => width(r) >= width(b) * 0.55 && width(r) / height(r) >= 2.2 && r.y0 < b.y0 + height(b) * 0.25);
  if (!opening) return false;
  const rimRows = select(ink, w, (_x, y) => y <= opening.y1 + 3), rb = box(rimRows, w)!;
  const diameter = width(rb), rimY = (opening.y0 + opening.y1) / 2;
  const thickness = Math.max(2, Math.min(5, (diameter - width(opening)) / 2));
  const radius = (diameter - thickness) / 2;
  // Circular raster band -> existing rounded extrusion -> proper XY-to-XZ rotation.
  const size = Math.ceil(diameter) + 4;
  const ring = new Uint8Array(size * size), color = sample(a.raw, rimRows), data = new Uint8ClampedArray(size * size * 4);
  const center = { x: (size - 1) / 2, y: (size - 1) / 2 };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    if (Math.abs(Math.hypot(x - center.x, y - center.y) - radius) <= thickness / 2) {
      ring[y * size + x] = 1; data.set(color, (y * size + x) * 4);
    }
  }
  const rim = a.part({ width: size, height: size, data }, ring, thickness * MPP, "rim", rounded(thickness * MPP), true);
  if (!rim || rim.result.diagnostics.stats.holes !== 1) return false;
  const rimHeight = (b.y1 - rimY) * MPP;
  const ringBounds = box(ring, size)!;
  for (const m of rim.result.parts) {
    const bounds = m.properties.bounds, xmid = (bounds.min[0] + bounds.max[0]) / 2, ymid = (bounds.min[1] + bounds.max[1]) / 2;
    for (let i = 0; i < m.positions.length; i += 3) {
      const y = m.positions[i + 1], z = m.positions[i + 2];
      m.positions[i] -= xmid + (cx(ringBounds) - cx(b)) * MPP;
      m.positions[i + 1] = z + rimHeight;
      m.positions[i + 2] = -(y - ymid - (b.y1 - ringBounds.y1) * MPP);
    }
    m.normals = faceNormals(m.positions, m.indices);
  }
  const netTop = Math.ceil(opening.y1 + thickness), net = select(ink, w, (_x, y) => y >= netTop);
  const nb = box(net, w);
  if (!nb || height(nb) < height(b) * 0.25) return false;
  // The actual net strokes become closed slender extrusions, then wrap around the
  // inferred cone. Two half-wraps preserve the child's holes and taper on all sides.
  // One smoothing pass removes collinear cap/side T-junctions in dense net cells.
  const netPiece = a.part(a.raw, net, MPP * 0.8, "net-front", undefined, false, 0.34);
  if (!netPiece || netPiece.result.diagnostics.stats.holes < 1) return false;
  const bottomRows = select(net, w, (_x, y) => y >= nb.y1 - Math.max(3, height(nb) * 0.15));
  const bottom = box(bottomRows, w)!;
  const topRadius = radius * MPP, bottomRadius = Math.min(topRadius, Math.max(topRadius * 0.25, width(bottom) * MPP / 2));
  const topY = (b.y1 - netTop) * MPP, lowY = (b.y1 - nb.y1) * MPP;
  for (const m of netPiece.result.parts) {
    for (let i = 0; i < m.positions.length; i += 3) {
      const y = m.positions[i + 1], t = Math.max(0, Math.min(1, (topY - y) / Math.max(MPP, topY - lowY)));
      const r = topRadius * (1 - t) + bottomRadius * t;
      const sourceRadius = (width(nb) * (1 - t) + width(bottom) * t) * MPP / 2;
      const angle = (m.positions[i] - (cx(nb) - cx(b)) * MPP) / sourceRadius * Math.PI / 2;
      const rr = r + m.positions[i + 2];
      m.positions[i] = rr * Math.sin(angle); m.positions[i + 2] = rr * Math.cos(angle);
      m.positions[i + 1] = lowY + (y - lowY) * (rimHeight - lowY) / Math.max(MPP, topY - lowY);
    }
    m.normals = faceNormals(m.positions, m.indices);
  }
  const rear = clonePiece(netPiece, "net-back");
  for (const m of rear.result.parts) for (let i = 0; i < m.positions.length; i += 3) {
    m.positions[i] = -m.positions[i]; m.positions[i + 2] = -m.positions[i + 2];
    m.normals[i] = -m.normals[i]; m.normals[i + 2] = -m.normals[i + 2];
  }
  a.pieces.push(rear);
  return true;
}
