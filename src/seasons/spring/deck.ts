/**
 * The v3 bridge: drawn from above over the crossing the child chose. The visible bridge is the
 * ink only (v2 saves retain their filled silhouette). Its alpha outline supplies vertical sides and
 * optional low outer curbs; nothing fills the holes. Only the stone footings under each bank are generated.
 *
 * Art frame: the deck rectangle seen from above, x along the crossing (community end at 0), y across it, at
 * DECK_PX pixels per metre. The same frame is used while drawing, for the art, and for the texture.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import type { NavMap } from "../../world/nav.ts";
import { Parts } from "../../world/parts.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { BUS_STOP, FARM, LAND, LOTS_V2 } from "../layout.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Problem, XZ } from "./api.ts";
import type { BridgeSite } from "./bridge.ts";
import { bridgeRails, RAIL_HEIGHT, railPosts, type RailLine, type RailPoint } from "./rails.ts";
import { BANK, WIDTH_V2, type RiverShape } from "./river.ts";
import { PLANTS, decorTrunkClearance } from "./vegetation.ts";
import type { BridgeSupport } from "./support.ts";

export const DECK_PX = 64;
/** Across the crossing: the saved drawing frame (m), independent of the recommended walking guide. */
export const DECK_WIDTH = 3.4;
export const WALK_HALF = 0.95;
/** The drawing area runs this far past each end of the crossing (m). */
export const DECK_OVERRUN = 0.8;
export const DECK_Y = 0.14;
const WALL_DEPTH = 0.16;
const CURB_HEIGHT = 0.07;
const CURB_WIDTH = 0.09;
const CURB_RUN = 0.4;
const ARCH_STEP = 0.15;
const RAIL_POST = 0.08;
/** Widest water a flat deck may cross. */
export const MAX_WATER = WIDTH_V2.max + 0.01;

export function deckLength(site: BridgeSite) { return site.span + DECK_OVERRUN * 2; }

/** World point → deck frame pixels. */
export function toDeck(site: BridgeSite, x: number, z: number): [number, number] {
  const dx = x - site.community.x, dz = z - site.community.z;
  const along = -(dx * site.across.x + dz * site.across.z) + DECK_OVERRUN;
  const side = dx * -site.across.z + dz * site.across.x + DECK_WIDTH / 2;
  return [along * DECK_PX, side * DECK_PX];
}

/** Deck frame pixels → world point. */
export function fromDeck(site: BridgeSite, px: number, py: number): XZ {
  const along = px / DECK_PX - DECK_OVERRUN, side = py / DECK_PX - DECK_WIDTH / 2;
  return {
    x: site.community.x - site.across.x * along - site.across.z * side,
    z: site.community.z - site.across.z * along + site.across.x * side
  };
}

// ───────────── where a bridge may go ─────────────

const FARM_GATE: XZ = { x: FARM.minX - 0.8, z: FARM.maxZ - 0.5 };

/** Null when the crossing at `s` is usable, otherwise why not (said to the child). */
export function checkCrossing(shape: RiverShape, s: number, nav: NavMap, angle = 0): Problem | null {
  const site = shape.siteAt(s, angle);
  if (site.water > MAX_WATER) return { en: "The river is too wide here!", ja: "ここは かわが ひろすぎるよ！" };
  const bend = { en: "Let's find firm ground for both ends!", ja: "はしの りょうはしが じょうぶな じめんに のる ばしょを さがそう！" };
  // Check the actual straight drawing frame, including its overruns, across its whole width.
  // Each longitudinal strip must cross one stretch of water and finish beyond both soft banks.
  const length = deckLength(site), cols = Math.ceil(length / 0.15), rows = Math.ceil(DECK_WIDTH / 0.2);
  for (let r = 0; r <= rows; r++) {
    let waterRuns = 0, wet = false;
    for (let c = 0; c <= cols; c++) {
      const along = length * c / cols;
      const p = fromDeck(site, along * DECK_PX, DECK_WIDTH * r / rows * DECK_PX);
      const near = shape.nearest(p.x, p.z, shape.maxWidth / 2 + BANK + 1);
      const water = !!near && near.distance < near.point.width / 2;
      if (water && !wet) waterRuns++;
      wet = water;
      if (waterRuns > 1) return bend;
      // The landing cross-sections (not only their centres) must be on stable ground.
      if ((c === 0 || c === cols || Math.abs(along - DECK_OVERRUN) < 0.08 || Math.abs(along - length + DECK_OVERRUN) < 0.08)
        && near && near.distance < near.point.width / 2 + BANK + 0.15) return bend;
      if (p.x < LAND.minX + 1 || p.x > LAND.maxX - 1 || p.z < LAND.minZ + 1 || p.z > LAND.maxZ - 1) {
        return { en: "Too close to the edge of town!", ja: "まちの はしに ちかすぎるよ！" };
      }
      if (LOTS_V2.some((lot) => Math.abs(p.x - lot.x) < lot.w / 2 + 1 && Math.abs(p.z - lot.z) < lot.d / 2 + 1)) {
        return { en: "Too close to a house!", ja: "いえに ちかすぎるよ！" };
      }
      // Water is deliberately excluded here; furniture, trees, farm and bounds still block the deck.
      if (nav.obstacles.some((o) => p.x > o.minX - 0.12 && p.x < o.maxX + 0.12 && p.z > o.minZ - 0.12 && p.z < o.maxZ + 0.12)
        || nav.ovals.some((o) => ((p.x - o.x) / (o.rx + 0.12)) ** 2 + ((p.z - o.z) / (o.rz + 0.12)) ** 2 < 1)
        || PLANTS.some((tree) => tree.kind !== "shrub" && Math.hypot(p.x - tree.x, p.z - tree.z) < decorTrunkClearance(tree) + 0.12)) {
        return { en: "Something is in the way!", ja: "じゃまな ものが あるよ！" };
      }
    }
    if (waterRuns !== 1) return bend;
  }
  for (const end of [site.community, site.farm]) {
    if (end.x < LAND.minX + 1 || end.x > LAND.maxX - 1 || end.z < LAND.minZ + 1 || end.z > LAND.maxZ - 1) {
      return { en: "Too close to the edge of town!", ja: "まちの はしに ちかすぎるよ！" };
    }
    for (const lot of LOTS_V2) {
      if (Math.abs(end.x - lot.x) < lot.w / 2 + 1 && Math.abs(end.z - lot.z) < lot.d / 2 + 1) {
        return { en: "Too close to a house!", ja: "いえに ちかすぎるよ！" };
      }
    }
    if (nav.collides(end.x, end.z, nav.agentRadius * 1.6)) return { en: "Something is in the way!", ja: "じゃまな ものが あるよ！" };
  }
  const town = nav.route(site.community.x, site.community.z, BUS_STOP.x, BUS_STOP.z - 1.2);
  const farm = nav.route(site.farm.x, site.farm.z, FARM_GATE.x, FARM_GATE.z);
  if (!town.length || !farm.length) return { en: "People can't walk to this place!", ja: "ここには あるいて いけないよ！" };
  return null;
}

export type Crossing = { s: number; ok: boolean; angle?: number };
const CROSSING_ANGLES = [0, Math.PI / 24, -Math.PI / 24, Math.PI / 12, -Math.PI / 12];

/** Every actual sample (~0.35 m), finer than the former half-metre search. */
export function crossingMap(shape: RiverShape, nav: NavMap): Crossing[] {
  const out: Crossing[] = [];
  for (const p of shape.points) {
    if (p.x < LAND.minX || p.x > LAND.maxX || p.z < LAND.minZ || p.z > LAND.maxZ) continue;
    const angle = CROSSING_ANGLES.find((angle) => !checkCrossing(shape, p.s, nav, angle));
    out.push({ s: p.s, ok: angle !== undefined, ...(angle ? { angle } : {}) });
  }
  return out;
}

/** Prefer the story site when it is valid, otherwise the nearest mapped valid site. */
export function initialCrossing(map: readonly { s: number; ok: boolean }[], preferredS: number): number | null {
  let best: number | null = null, distance = Infinity;
  for (const entry of map) if (entry.ok && Math.abs(entry.s - preferredS) < distance) {
    best = entry.s; distance = Math.abs(entry.s - preferredS);
  }
  return best;
}

/** Preserve arbitrary valid choices; unsuitable points snap to the closest usable sample. */
export function snapCrossing(shape: RiverShape, nav: NavMap, map: readonly Crossing[], preferredS: number): { s: number; angle: number } | null {
  const s = shape.siteAt(preferredS).s;
  const angle = CROSSING_ANGLES.find((angle) => !checkCrossing(shape, s, nav, angle));
  if (angle !== undefined) return { s, angle };
  const next = initialCrossing(map, s);
  if (next === null) return null;
  return { s: next, angle: map.find((entry) => entry.s === next && entry.ok)?.angle ?? 0 };
}

/** A river is accepted only if the same chooser/Build rules can find a real crossing. */
export function riverCrossingProblem(shape: RiverShape, nav: NavMap): Problem | null {
  // Search near the story location first, stopping as soon as one usable crossing is found.
  const preferred = shape.bridgeSite().s;
  const samples = [...shape.points].sort((a, b) => Math.abs(a.s - preferred) - Math.abs(b.s - preferred));
  for (const p of samples) for (const angle of CROSSING_ANGLES) {
    if (!checkCrossing(shape, p.s, nav, angle)) return null;
  }
  return { en: "Your bridge needs a safe place to cross. Try painting a gentler bend!", ja: "あんぜんに はしを かけられる ばしょが ほしいな。かわの まがりかたを すこし ゆるく してみよう！" };
}

// ───────────── the drawing ─────────────

/** Ink and silhouette (strokes plus everything they enclose) on a coarse grid of the deck frame. */
export function deckMask(art: Art, cell = 4) {
  const cols = Math.ceil(art.w / cell), rows = Math.ceil(art.h / cell);
  const canvas = document.createElement("canvas");
  canvas.width = cols; canvas.height = rows;
  const pen = canvas.getContext("2d", { willReadFrequently: true })!;
  pen.scale(1 / cell, 1 / cell);
  pen.lineCap = pen.lineJoin = "round";
  for (const stroke of art.strokes) {
    pen.strokeStyle = "#000";
    pen.lineWidth = Math.max(cell, stroke.w ?? art.lw);
    pen.beginPath();
    for (let i = 0; i + 1 < stroke.p.length; i += 2) i ? pen.lineTo(stroke.p[i], stroke.p[i + 1]) : pen.moveTo(stroke.p[i], stroke.p[i + 1]);
    if (stroke.p.length <= 2) pen.lineTo(stroke.p[0] + 0.5, stroke.p[1]);
    pen.stroke();
  }
  const data = pen.getImageData(0, 0, cols, rows).data;
  const ink = new Uint8Array(cols * rows);
  for (let i = 0; i < ink.length; i++) ink[i] = data[i * 4 + 3] > 40 ? 1 : 0;
  // Outside = reachable from the border without crossing ink; the rest is the silhouette.
  const outside = new Uint8Array(cols * rows), stack: number[] = [];
  const push = (c: number, r: number) => {
    if (c < 0 || r < 0 || c >= cols || r >= rows) return;
    const i = r * cols + c;
    if (outside[i] || ink[i]) return;
    outside[i] = 1; stack.push(i);
  };
  for (let c = 0; c < cols; c++) { push(c, 0); push(c, rows - 1); }
  for (let r = 0; r < rows; r++) { push(0, r); push(cols - 1, r); }
  while (stack.length) {
    const i = stack.pop()!, c = i % cols, r = (i - c) / cols;
    push(c + 1, r); push(c - 1, r); push(c, r + 1); push(c, r - 1);
  }
  const solid = new Uint8Array(cols * rows);
  for (let i = 0; i < solid.length; i++) solid[i] = outside[i] ? 0 : 1;
  return { cols, rows, cell, ink, solid };
}

/** Imperfect bridges are tested by walking, never rejected for missing support. */
export function checkDeckArt(art: Art, site: BridgeSite, shape?: RiverShape): Problem | null {
  if (!art.strokes.length) return { en: "Draw your bridge over the river!", ja: "かわの うえに はしを かこう！" };
  const canvas = deckTexture(art);
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, art.w, art.h).data;
  for (let r = 0; r < art.h; r++) for (let c = 0; c < art.w; c++) {
    if (pixels[(r * art.w + c) * 4 + 3] < 128) continue;
    const p = fromDeck(site, c + 0.5, r + 0.5);
    const near = shape?.nearest(p.x, p.z);
    if (near ? near.distance < near.point.width / 2
      : Math.abs((p.x - site.centre.x) * site.across.x + (p.z - site.centre.z) * site.across.z) < site.water / 2) return null;
  }
  return { en: "Draw your bridge over the river!", ja: "かわの うえに はしを かこう！" };
}

/** The most-used ink colour (by stroke length), the deck's base tint. */
function mainColour(art: Art): string {
  const length = new Map<string, number>();
  for (const stroke of art.strokes) {
    let l = 0;
    for (let i = 2; i + 1 < stroke.p.length; i += 2) l += Math.hypot(stroke.p[i] - stroke.p[i - 2], stroke.p[i + 1] - stroke.p[i - 1]);
    length.set(stroke.c, (length.get(stroke.c) ?? 0) + l * (stroke.w ?? art.lw));
  }
  return [...length.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "#8a5a3b";
}

/** V3 is exactly the ink. Only legacy v2 asks for the filled silhouette. */
export function deckTexture(art: Art, exact = true): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = art.w; canvas.height = art.h;
  const pen = canvas.getContext("2d")!;
  if (!exact) {
    const mask = deckMask(art);
    const base = new THREE.Color(mainColour(art)).lerp(new THREE.Color("#f2e3c4"), 0.42);
    pen.fillStyle = `#${base.getHexString()}`;
    for (let r = 0; r < mask.rows; r++) for (let c = 0; c < mask.cols; c++) {
      if (mask.solid[r * mask.cols + c]) pen.fillRect(c * mask.cell, r * mask.cell, mask.cell + 0.5, mask.cell + 0.5);
    }
  }
  pen.lineCap = pen.lineJoin = "round";
  for (const stroke of art.strokes) {
    pen.strokeStyle = stroke.c;
    pen.lineWidth = stroke.w ?? art.lw;
    pen.beginPath();
    for (let i = 0; i + 1 < stroke.p.length; i += 2) i ? pen.lineTo(stroke.p[i], stroke.p[i + 1]) : pen.moveTo(stroke.p[i], stroke.p[i + 1]);
    if (stroke.p.length <= 2) pen.lineTo(stroke.p[0] + 0.5, stroke.p[1]);
    pen.stroke();
  }
  return canvas;
}

/**
 * Mid-span rise of a bridge's arch (metres). 2026-12-15 (DESIGN_DECISIONS "Plan review: picnic cinematic, … arched
 * bridge …" §4): a Japanese arched footbridge, about 30 % of the span (was min(0.35, 0.12·span)), capped so the
 * steepest walking slope stays near 30° on the widest rivers.
 */
export const ARCH_RISE_SHARE = 0.3;
export const ARCH_RISE_MAX = 1.15;
export function deckArchRise(span: number) { return Math.min(ARCH_RISE_MAX, ARCH_RISE_SHARE * span); }

/** Share of the bell (sin²) in the profile: eases the toes onto the banks while the crown stays round. */
const ARCH_TOE = 0.35;

/**
 * Arch height at `along` metres from the community bank. The arch spans the whole deck, overruns included (they rest
 * on the banks), so it starts at the deck's ends with a gentle toe; 0 beyond them.
 */
export function deckArch(along: number, span: number, rise: number) {
  const u = (along + DECK_OVERRUN) / (span + DECK_OVERRUN * 2);
  if (u <= 0 || u >= 1) return 0;
  const s = Math.sin(Math.PI * u);
  return rise * ((1 - ARCH_TOE) * s + ARCH_TOE * s * s);
}

/** Trace the rendered alpha at native resolution (about 1.6 cm), including every interior hole.
 * Kept separate from support: neither thickness nor a curb can support a footstep. Pure raster input
 * also lets unit tests check the actual triangles without a browser/canvas implementation.
 */
export function deckEdgeGeometry(image: Pick<ImageData, "width" | "height" | "data">, span: number, legacy = false, rails: readonly RailLine[] = []) {
  const { width: cols, height: rows, data } = image;
  const length = span + DECK_OVERRUN * 2, rise = deckArchRise(span);
  const dx = length / cols, dz = DECK_WIDTH / rows;
  const ink = new Uint8Array(cols * rows), curbs = new Uint8Array(ink.length);
  const colours = new Uint32Array(ink.length);
  for (let i = 0; i < ink.length; i++) {
    ink[i] = data[i * 4 + 3] >= 128 ? 1 : 0;
    colours[i] = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2];
  }
  // Each side uses only the outermost visible ink, never an inner hole's edge. Narrow the curb when
  // necessary to keep it on thin ink; adjacent strips must touch so disconnected dots cannot form a run.
  const curbCells = Math.max(1, Math.ceil(CURB_WIDTH / dz));
  for (const side of [-1, 1]) {
    let run: { c: number; lo: number; hi: number }[] = [];
    const flush = () => {
      if (run.length * dx >= CURB_RUN) for (const { c, lo, hi } of run) {
        for (let r = lo; r <= hi; r++) curbs[r * cols + c] = 1;
      }
      run = [];
    };
    for (let c = 0; c < cols; c++) {
      let edge = side < 0 ? 0 : rows - 1;
      while (edge >= 0 && edge < rows && !ink[edge * cols + c]) edge -= side;
      let lo = edge, hi = edge;
      for (let n = 1; n < curbCells; n++) {
        const r = edge - side * n;
        if (r < 0 || r >= rows || !ink[r * cols + c]) break;
        lo = Math.min(lo, r); hi = Math.max(hi, r);
      }
      const outer = side < 0 ? DECK_WIDTH / 2 - edge * dz : (edge + 1) * dz - DECK_WIDTH / 2;
      const valid = lo >= 0 && hi < rows && outer > WALK_HALF;
      const previous = run[run.length - 1];
      if (!valid || (previous && (lo > previous.hi + 1 || hi < previous.lo - 1))) flush();
      if (valid) run.push({ c, lo, hi });
    }
    flush();
  }

  const positions: number[] = [], vertexColours: number[] = [];
  const colourCache = new Map<number, THREE.Color>();
  const quad = (points: [number, number, number][], rgb: number, shade: number) => {
    let colour = colourCache.get(rgb);
    if (!colour) { colour = new THREE.Color(rgb); colourCache.set(rgb, colour); }
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [c, r, lift] = points[i], x = c * dx - DECK_OVERRUN;
      positions.push(x, DECK_Y + deckArch(x, span, rise) + lift, (legacy ? -1 : 1) * (DECK_WIDTH / 2 - r * dz));
      vertexColours.push(colour.r * shade, colour.g * shade, colour.b * shade);
    }
  };
  const maxColumns = Math.max(1, Math.floor(ARCH_STEP / dx));
  // Merge collinear boundary edges of the same colour. Only edges along the crossing need arch
  // subdivisions; sides across it are exactly vertical/straight. No triangles bridge empty cells.
  const walls = (mask: Uint8Array, bottom: number, top: number) => {
    const inside = (c: number, r: number) => c >= 0 && c < cols && r >= 0 && r < rows && !!mask[r * cols + c];
    for (let c = 0; c <= cols; c++) for (let r = 0; r < rows;) {
      const left = inside(c - 1, r), right = inside(c, r);
      if (left === right) { r++; continue; }
      const rgb = colours[r * cols + (left ? c - 1 : c)];
      let end = r + 1;
      while (end < rows && inside(c - 1, end) === left && inside(c, end) === right
        && colours[end * cols + (left ? c - 1 : c)] === rgb) end++;
      quad([[c, r, top], [c, end, top], [c, end, bottom], [c, r, bottom]], rgb, 0.8);
      r = end;
    }
    for (let r = 0; r <= rows; r++) for (let c = 0; c < cols;) {
      const above = inside(c, r - 1), below = inside(c, r);
      if (above === below) { c++; continue; }
      const rgb = colours[(above ? r - 1 : r) * cols + c];
      let end = c + 1;
      while (end < cols && end - c < maxColumns && inside(end, r - 1) === above && inside(end, r) === below
        && colours[(above ? r - 1 : r) * cols + end] === rgb) end++;
      quad([[c, r, top], [end, r, top], [end, r, bottom], [c, r, bottom]], rgb, 0.8);
      c = end;
    }
  };
  walls(ink, -WALL_DEPTH, 0);
  const wallTriangles = positions.length / 9;
  walls(curbs, 0, CURB_HEIGHT);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols;) {
    if (!curbs[r * cols + c]) { c++; continue; }
    const rgb = colours[r * cols + c];
    let end = c + 1;
    while (end < cols && end - c < maxColumns && curbs[r * cols + end] && colours[r * cols + end] === rgb) end++;
    quad([[c, r, CURB_HEIGHT], [end, r, CURB_HEIGHT], [end, r + 1, CURB_HEIGHT], [c, r + 1, CURB_HEIGHT]], rgb, 1);
    c = end;
  }
  const curbEnd = positions.length / 9;
  // Railings (2026-12-15): posts and two rails on the outermost ink of each side, in that ink's colour,
  // following the arch. Same mesh, so still one extra draw call. Faces are shaded by direction (unlit material).
  const flip = legacy ? 1 : -1;
  const at = (along: number, side: number, lift: number): THREE.Vector3 =>
    new THREE.Vector3(along, DECK_Y + deckArch(along, span, rise) + lift, flip * side);
  const face = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, colour: THREE.Color, shade: number) => {
    for (const p of [a, b, c, a, c, d]) {
      positions.push(p.x, p.y, p.z);
      vertexColours.push(colour.r * shade, colour.g * shade, colour.b * shade);
    }
  };
  const tint = (css: string) => {
    const key = new THREE.Color(css).getHex();
    let colour = colourCache.get(key);
    if (!colour) { colour = new THREE.Color(key); colourCache.set(key, colour); }
    return colour;
  };
  /** A beam between two centre points, `w` wide across and `h` tall, without end caps (posts cover them). */
  const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, h: number, colour: THREE.Color) => {
    const dir = b.clone().sub(a); dir.y = 0;
    if (dir.lengthSq() < 1e-8) return;
    const across = new THREE.Vector3(-dir.z, 0, dir.x).normalize().multiplyScalar(w / 2);
    const up = new THREE.Vector3(0, h / 2, 0);
    const corner = (p: THREE.Vector3, s: number, u: number) => p.clone().addScaledVector(across, s).addScaledVector(up, u);
    face(corner(a, -1, 1), corner(b, -1, 1), corner(b, 1, 1), corner(a, 1, 1), colour, 1);
    face(corner(a, 1, 1), corner(b, 1, 1), corner(b, 1, -1), corner(a, 1, -1), colour, 0.82);
    face(corner(a, -1, -1), corner(b, -1, -1), corner(b, -1, 1), corner(a, -1, 1), colour, 0.82);
    face(corner(a, -1, -1), corner(a, 1, -1), corner(b, 1, -1), corner(b, -1, -1), colour, 0.6);
  };
  const post = (p: RailPoint, side: number) => {
    const colour = tint(p.colour), half = RAIL_POST / 2;
    // Stand on the ink edge: the post's outer face is at the drawn edge.
    const centre = p.offset - side * half;
    const y0 = DECK_Y + deckArch(p.along, span, rise) - 0.03, y1 = y0 + 0.03 + RAIL_HEIGHT + 0.04;
    const c = (da: number, ds: number, y: number) => new THREE.Vector3(p.along + da, y, flip * (centre + ds));
    face(c(-half, -half, y1), c(half, -half, y1), c(half, half, y1), c(-half, half, y1), colour, 1);
    face(c(-half, -half, y0), c(half, -half, y0), c(half, -half, y1), c(-half, -half, y1), colour, 0.75);
    face(c(half, half, y0), c(-half, half, y0), c(-half, half, y1), c(half, half, y1), colour, 0.75);
    face(c(-half, half, y0), c(-half, -half, y0), c(-half, -half, y1), c(-half, half, y1), colour, 0.9);
    face(c(half, -half, y0), c(half, half, y0), c(half, half, y1), c(half, -half, y1), colour, 0.9);
  };
  for (const line of rails) {
    const inset = (p: RailPoint) => p.offset - line.side * RAIL_POST / 2;
    for (let k = 1; k < line.points.length; k++) {
      const a = line.points[k - 1], b = line.points[k], colour = tint(a.colour);
      beam(at(a.along, inset(a), RAIL_HEIGHT), at(b.along, inset(b), RAIL_HEIGHT), 0.07, 0.06, colour);
      beam(at(a.along, inset(a), RAIL_HEIGHT * 0.5), at(b.along, inset(b), RAIL_HEIGHT * 0.5), 0.05, 0.045, colour);
    }
    for (const p of railPosts(line)) post(p, line.side);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(vertexColours, 3));
  // Basic material needs no lighting normals; all faces are double-sided, and snow stays on the top mesh.
  return { geometry, wallTriangles, curbTriangles: curbEnd - wallTriangles, railTriangles: positions.length / 9 - curbEnd };
}

/** Top-down bridge, with exact ink/support for v3 and the original filled deck/strip for v2; both arch gently. */
export class BridgeDeck {
  readonly group = new THREE.Group();
  /** Arch height at mid-span (2026-12-13): a gentle side-profile arch; the top view is the drawing, unchanged. */
  readonly rise: number;
  private readonly slab = new THREE.Group();
  private progress = 1;
  private readonly reveal = { value: 1e4 };

  constructor(readonly art: Art, readonly site: BridgeSite, assets: SceneAssets, readonly support: BridgeSupport | null = null) {
    this.group.name = "seasons-bridge";
    this.group.position.set(site.community.x, 0, site.community.z);
    // Local +x runs community -> farm (against `across`), +z across the deck.
    this.group.rotation.y = Math.atan2(site.across.z, -site.across.x);
    const length = deckLength(site);
    this.rise = deckArchRise(site.span);
    const canvas = deckTexture(art, !!support);
    const map = assets.own(new THREE.CanvasTexture(canvas));
    if (support) map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    // Keep the saved UV footprint, including legacy v2's orientation. Only y follows the arch.
    const slab = assets.own(new THREE.PlaneGeometry(length, DECK_WIDTH, Math.ceil(length / ARCH_STEP), 1)
      .rotateX(-Math.PI / 2).translate(length / 2 - DECK_OVERRUN, DECK_Y, 0));
    const position = slab.getAttribute("position");
    for (let k = 0; k < position.count; k++) position.setY(k, position.getY(k) + deckArch(position.getX(k), site.span, this.rise));
    slab.computeVertexNormals();
    const paint = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide })));
    const revealAlong = (material: THREE.Material) => {
      const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey;
      material.onBeforeCompile = (shader, renderer) => {
        compile.call(material, shader, renderer);
        shader.uniforms.uBridgeReveal = this.reveal;
        shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vBridgeX;")
          .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBridgeX = position.x;");
        shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vBridgeX;\nuniform float uBridgeReveal;")
          .replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\nif (vBridgeX > uBridgeReveal) discard;");
      };
      material.customProgramCacheKey = () => `${cacheKey.call(material)}|bridge-reveal`;
    };
    revealAlong(paint);
    const mesh = new THREE.Mesh(slab, paint);
    mesh.name = "seasons-bridge-deck";
    this.slab.add(mesh);
    // All sides and curbs share one unlit vertex-colour mesh / one additional draw call, built once.
    const rails = (support?.rails ?? bridgeRails(art, site.span, site.water)).lines;
    const edge = deckEdgeGeometry(canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height), site.span, !support, rails);
    const sidePaint = assets.own(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    revealAlong(sidePaint);
    const sides = new THREE.Mesh(assets.own(edge.geometry), sidePaint);
    sides.name = "seasons-bridge-edges";
    this.slab.add(sides);
    this.group.add(this.slab);
    // Stone abutments under each bank end, from below the bank up to the underside of the higher arch (2026-12-15).
    const frame = new Parts();
    // Tucked under the walking strip (narrower than the planks) so they read as supports, not slabs beside the deck.
    for (const x of [0.15, site.span - 0.15]) {
      const top = DECK_Y + deckArch(x, site.span, this.rise) - WALL_DEPTH - 0.03, bottom = -0.43;
      frame.box(0.5, top - bottom, WALK_HALF * 1.5, "#8b8a80", { p: [x, (top + bottom) / 2, 0] });
    }
    const stone = frame.mesh(assets.own(applySnowCover(new THREE.MeshLambertMaterial({ vertexColors: true }))));
    assets.own(stone.geometry);
    stone.name = "seasons-bridge-frame";
    this.group.add(stone);
    this.setProgress(1);
  }

  /** The arch's lift at a world point over the deck (0 off the span). */
  archAt(x: number, z: number) {
    const along = -((x - this.site.community.x) * this.site.across.x + (z - this.site.community.z) * this.site.across.z);
    return deckArch(along, this.site.span, this.rise);
  }

  /** Walkers' height on the deck (with short ramps at the ends), or null off it. */
  heightAt(x: number, z: number): number | null {
    const dx = x - this.site.community.x, dz = z - this.site.community.z;
    const along = -(dx * this.site.across.x + dz * this.site.across.z);
    if (this.support) {
      return this.support.contains(x, z) && this.support.supportedAt(x, z) ? DECK_Y + deckArch(along, this.site.span, this.rise) : null;
    }
    const side = dx * -this.site.across.z + dz * this.site.across.x;
    // Legacy v2 retains its original fixed walking strip; v3 uses the complete support query above.
    if (Math.abs(side) > 0.55 + 0.2 || along < -0.4 || along > this.site.span + 0.4) return null;
    const edge = Math.min(1, (along + 0.4) / 0.6, (this.site.span + 0.4 - along) / 0.6);
    return DECK_Y * Math.max(0, edge) + deckArch(along, this.site.span, this.rise);
  }

  /** Reveal strokes in place from the community end, without changing their scale. */
  setProgress(progress: number) {
    this.progress = progress;
    const k = progress * progress * (3 - 2 * progress);
    this.reveal.value = -DECK_OVERRUN - 0.001 + (deckLength(this.site) + 0.002) * k;
  }

  get built() { return this.progress >= 1; }
}
