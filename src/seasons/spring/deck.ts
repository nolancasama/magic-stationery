/**
 * The v3 bridge: drawn from above over the crossing the child chose. The visible bridge is the
 * ink only (v2 saves retain their filled silhouette), and darker copies
 * underneath give it thickness from the oblique camera. Only the stone footings under each bank are generated.
 *
 * Art frame: the deck rectangle seen from above, x along the crossing (community end at 0), y across it, at
 * DECK_PX pixels per metre. The same frame is used while drawing, for the art, and for the texture.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Art } from "../../draw/art.ts";
import type { NavMap } from "../../world/nav.ts";
import { Parts } from "../../world/parts.ts";
import { applySnowCover } from "../gen/snowCover.ts";
import { BUS_STOP, FARM, LAND, LOTS_V2 } from "../layout.ts";
import type { SceneAssets } from "../scenery.ts";
import type { Problem, XZ } from "./api.ts";
import type { BridgeSite } from "./bridge.ts";
import type { RiverShape } from "./river.ts";
import type { BridgeSupport } from "./support.ts";

export const DECK_PX = 64;
/** Across the crossing: the drawing area (m). The walking strip is the middle WALK_HALF * 2. */
export const DECK_WIDTH = 3.4;
export const WALK_HALF = 0.55;
/** The drawing area runs this far past each end of the crossing (m). */
export const DECK_OVERRUN = 0.8;
export const DECK_Y = 0.14;
const EDGE_LAYERS = 6;
const EDGE_STEP = 0.018;
/** Widest water a flat deck may cross. */
export const MAX_WATER = 3.5;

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
export function checkCrossing(shape: RiverShape, s: number, nav: NavMap): Problem | null {
  const site = shape.siteAt(s);
  if (site.water > MAX_WATER) return { en: "The river is too wide here!", ja: "ここは かわが ひろすぎるよ！" };
  const before = shape.at(s - 1.6), after = shape.at(s + 1.6);
  if (before.tx * after.tx + before.tz * after.tz < 0.9) return { en: "The river bends too much here!", ja: "ここは かわが まがりすぎて いるよ！" };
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

/** Every 0.5 m of river: valid crossings, for the guide while choosing. */
export function crossingMap(shape: RiverShape, nav: NavMap): { s: number; ok: boolean }[] {
  const out: { s: number; ok: boolean }[] = [];
  for (let s = 0; s < shape.length; s += 0.5) {
    const p = shape.at(s);
    if (p.x < LAND.minX || p.x > LAND.maxX || p.z < LAND.minZ || p.z > LAND.maxZ) continue;
    out.push({ s, ok: !checkCrossing(shape, s, nav) });
  }
  return out;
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

/** Mid-span rise of a bridge's arch (metres): gentle, and smaller on short spans. */
export function deckArchRise(span: number) { return Math.min(0.35, 0.12 * span); }

/** Arch height at `along` metres from the community bank (0 beyond the banks). */
export function deckArch(along: number, span: number, rise: number) {
  if (along <= 0 || along >= span) return 0;
  return rise * Math.sin(Math.PI * along / span);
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
    const map = assets.own(new THREE.CanvasTexture(deckTexture(art, !!support)));
    if (support) map.flipY = false;
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 4;
    // Thickness: the silhouette repeated in thin, darkening layers just below the top, one mesh and one draw
    // call; from the oblique camera the stack reads as the deck's edge in the child's colours.
    const layers: THREE.BufferGeometry[] = [];
    for (let i = 0; i < EDGE_LAYERS; i++) {
      const layer = new THREE.PlaneGeometry(length, DECK_WIDTH, 28, 1).rotateX(-Math.PI / 2)
        .translate(length / 2 - DECK_OVERRUN, DECK_Y - i * EDGE_STEP, 0);
      // Only heights change: x and z, and so the drawing seen from above, stay exactly where they were.
      const position = layer.getAttribute("position");
      for (let k = 0; k < position.count; k++) position.setY(k, position.getY(k) + deckArch(position.getX(k), site.span, this.rise));
      const shade = i === 0 ? 1 : 0.68 - i * 0.04;
      const count = layer.getAttribute("position").count;
      layer.setAttribute("color", new THREE.Float32BufferAttribute(new Array(count * 3).fill(shade), 3));
      layers.push(layer);
    }
    const slab = assets.own(mergeGeometries(layers)!);
    layers.forEach((layer) => layer.dispose());
    const paint = assets.own(applySnowCover(new THREE.MeshLambertMaterial({ map, alphaTest: 0.5, side: THREE.DoubleSide, vertexColors: true })));
    const compile = paint.onBeforeCompile;
    const cacheKey = paint.customProgramCacheKey;
    paint.onBeforeCompile = (shader, renderer) => {
      compile.call(paint, shader, renderer);
      shader.uniforms.uBridgeReveal = this.reveal;
      shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vBridgeX;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvBridgeX = position.x;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vBridgeX;\nuniform float uBridgeReveal;")
        .replace("#include <alphatest_fragment>", "#include <alphatest_fragment>\nif (vBridgeX > uBridgeReveal) discard;");
    };
    paint.customProgramCacheKey = () => `${cacheKey.call(paint)}|bridge-reveal`;
    const mesh = new THREE.Mesh(slab, paint);
    mesh.name = "seasons-bridge-deck";
    this.slab.add(mesh);
    this.group.add(this.slab);
    // Footings under each bank end, mostly hidden by the deck and the bank.
    const frame = new Parts();
    for (const x of [0.2, site.span - 0.2]) frame.box(0.7, 0.5, WALK_HALF * 2 + 0.5, "#8b8a80", { p: [x, -0.18, 0] });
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
    if (Math.abs(side) > WALK_HALF + 0.2 || along < -0.4 || along > this.site.span + 0.4) return null;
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
