/**
 * Landscape creation mode (2026-12-13): the child draws on the real town, seen from high above, instead of on a
 * separate map. A transparent canvas lies over the 3D view; pointer positions become ground points by intersecting
 * the camera ray with the level ground (y = 0); strokes are kept in world metres and re-projected every frame, so
 * the camera may still be gliding while the child draws. Nothing in the world changes until a creation is accepted.
 *
 * Reusable pieces: `LandscapeMode` (camera hold, overlay, projection, buttons, the fading tip). The river and the
 * bridge flows below are its first two uses.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { floodRegion } from "../../draw/fill.ts";
import type { DrawnStroke } from "../../draw/drawing.ts";
import { ShapeTools } from "../../ui/shapeTools.ts";
import type { Game } from "../../game/game.ts";
import { audioKey, guardAudioButton } from "../../speech/audioGuard.ts";
import { tts } from "../../speech/tts.ts";
import { h } from "../../ui/dom.ts";
import type { View } from "../../world/areas/room.ts";
import type { NavMap } from "../../world/nav.ts";
import { BUS_STOP, FARM, FARMER_START, LAND, MAIN_ROAD, RIVER_SPINE } from "../layout.ts";
import type { BridgeParams, RiverParams, XZ } from "./api.ts";
import { checkCrossing, checkDeckArt, crossingMap, fallbackCrossing, initialCrossing, DECK_PX, DECK_WIDTH, DECK_Y, deckLength, deckTexture, fromDeck, toDeck, WALK_HALF } from "./deck.ts";
import { fitRiverV2, riverCorridor, RiverShape, type Dab } from "./river.ts";

export interface LandscapeHost {
  g: Game;
  /** Hold the camera on a view (null releases it to the normal follow). */
  holdCamera(view: View | null, snap?: boolean): void;
}

const CSS = `
.ls-root { position: absolute; inset: 0; z-index: 38; pointer-events: none; }
.ls-canvas { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: auto; touch-action: none; }
.ls-canvas.draw { cursor: crosshair; }
.ls-canvas.erase { cursor: cell; }
.ls-strip { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 10px;
  background: var(--panel, #fffaf0); border-radius: 18px; box-shadow: var(--shadow); padding: 6px 8px 6px 16px;
  pointer-events: auto; max-width: calc(100vw - 24px); }
.ls-strip .en { font-weight: 800; font-size: 18px; }
.ls-strip .ja { font-size: 13px; color: var(--ink-soft, #6b6155); font-weight: 700; }
.ls-strip { transition: opacity 0.45s; pointer-events: none; }
.ls-strip.hidden { opacity: 0; }
.ls-strip button { min-width: 44px; min-height: 44px; border-radius: 14px; font-size: 20px; }
.ls-mode { position: absolute; left: 16px; bottom: 18px; padding: 4px 14px; border-radius: 14px;
  font-weight: 800; font-size: 14px; color: #fff; background: #3d8ea0; pointer-events: none; }
.ls-mode.explore { background: #6b8f4e; }
.ls-mode.erase { background: #a0603d; }
.ls-bar { position: absolute; left: 50%; bottom: 12px; transform: translateX(-50%); display: flex; gap: 8px; flex-wrap: wrap; width: max-content;
  justify-content: center; pointer-events: auto; max-width: calc(100vw - 24px); }
.ls-bar button { min-height: 48px; min-width: 88px; border-radius: 14px; font-weight: 800; font-size: 15px; }
.ls-bar button small { display: block; font-size: 11px; font-weight: 700; }
.ls-bar button.primary { background: #3d8ea0; color: #fff; }
.ls-bar button[aria-pressed="true"] { outline: 3px solid #3d8ea0; }
.ls-bar .swatch { min-width: 44px; width: 44px; border: 3px solid #fff; box-shadow: 0 0 0 1px #0003; }
.ls-bar .swatch[aria-pressed="true"] { outline: 3px solid #222; }
.ls-bar .ls-audio { width: 44px; height: 44px; min-width: 44px; min-height: 44px; font-size: 20px; }
.ls-tip { position: absolute; left: 50%; bottom: 76px; transform: translateX(-50%); padding: 8px 16px; border-radius: 16px;
  background: rgba(255, 250, 240, 0.94); box-shadow: var(--shadow); font-weight: 800; text-align: center;
  pointer-events: none; transition: opacity 0.45s; max-width: min(560px, calc(100vw - 40px)); }
.ls-tip small { display: block; font-size: 13px; font-weight: 700; color: var(--ink-soft, #6b6155); }
.ls-tip.problem { background: rgba(255, 238, 226, 0.96); color: #9a3d2e; }
.ls-tip.hidden { opacity: 0; }
.ls-shapes { position: absolute; right: 8px; top: 50%; transform: translateY(-50%); pointer-events: auto;
  display: flex; flex-direction: column; gap: 3px; padding: 5px; background: var(--panel, #fffaf0); border-radius: 14px; box-shadow: var(--shadow); }
.ls-shapes .shape-bar { display: flex; flex-direction: column; gap: 3px; }
.ls-shapes button { min-width: 44px; min-height: 36px; padding: 2px 5px; font-size: 13px; }
.ls-shapes button[aria-pressed="true"], .ls-shapes button.on { outline: 2px solid #3d8ea0; }
`;

type Button = HTMLButtonElement;

/** Camera hold, overlay canvas, projection, instruction strip, button bar and the self-hiding tip. */
export class LandscapeMode {
  readonly canvas = h("canvas", { class: "ls-canvas", "data-test": "landscape-canvas" }) as HTMLCanvasElement;
  readonly pen = this.canvas.getContext("2d")!;
  readonly bar = h("div", { class: "ls-bar" });
  private readonly root: HTMLElement;
  private readonly strip = h("div", { class: "ls-strip" });
  private readonly modeTag = h("div", { class: "ls-mode", "data-test": "landscape-mode" });
  private readonly tip = h("div", { class: "ls-tip hidden", "data-test": "landscape-tip" });
  private readonly ray = new THREE.Raycaster();
  private readonly ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hit = new THREE.Vector3();
  private readonly v = new THREE.Vector3();
  private stopFrame: () => void;
  private tipTimer = 0;
  private stripTimer = 0;
  private idleTimer = 0;
  private tipWords: [string, string] | null = null;
  private pointerDown = false;
  /** Redraws the overlay; set by the flow. */
  render: () => void = () => {};

  constructor(readonly host: LandscapeHost, test: string) {
    const { g } = host;
    this.root = h("div", { class: "ls-root", "data-test": test }, h("style", {}, CSS), this.canvas, this.strip, this.modeTag, this.tip, this.bar);
    g.ui.append(this.root);
    this.stopFrame = g.engine.onUpdate(() => { this.resize(); this.render(); });
    this.canvas.addEventListener("pointerdown", () => { this.pointerDown = true; this.strip.classList.add("hidden"); this.hideTip(); this.touchIdle(); }, true);
    const up = () => { this.pointerDown = false; this.touchIdle(); };
    this.canvas.addEventListener("pointerup", up, true);
    this.canvas.addEventListener("pointercancel", up, true);
    this.canvas.addEventListener("pointermove", (e) => {
      // The tip steps aside when the pointer comes near it (never under a stroke).
      if (this.tip.classList.contains("hidden")) return;
      const r = this.tip.getBoundingClientRect(), m = 56;
      if (e.clientX > r.left - m && e.clientX < r.right + m && e.clientY > r.top - m && e.clientY < r.bottom + m) this.hideTip();
    });
  }

  private resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.round(r.width * Math.min(2, devicePixelRatio)), hh = Math.round(r.height * Math.min(2, devicePixelRatio));
    if (this.canvas.width !== w || this.canvas.height !== hh) { this.canvas.width = w; this.canvas.height = hh; }
    this.tip.style.bottom = `${this.bar.offsetHeight + 20}px`;
  }

  /** Instruction strip: English, Japanese and a replay button. */
  instruct(en: string, ja: string) {
    const play = h("button", { type: "button", class: "ls-audio", "data-test": "landscape-audio", "aria-label": "Listen" }, "🔊") as Button;
    // The shared replay guard (2026-12-13): taps while the line plays are ignored, spam gets "Please listen!".
    const say = (button?: HTMLButtonElement) => guardAudioButton(button, audioKey(en), () => tts.speak(en));
    play.addEventListener("click", () => { void say(play); });
    this.strip.replaceChildren(h("div", {}, h("div", { class: "en" }, en), h("div", { class: "ja", lang: "ja" }, ja)));
    // The replay button stays last in every bar state (drawing, checking, bridge choose/draw).
    const replace = this.bar.replaceChildren.bind(this.bar);
    this.bar.replaceChildren = (...nodes: (Node | string)[]) => replace(...nodes, play);
    this.bar.append(play);
    clearTimeout(this.stripTimer);
    this.stripTimer = window.setTimeout(() => this.strip.classList.add("hidden"), 4000);
    this.touchIdle();
    void say();
  }

  setMode(mode: "draw" | "erase" | "explore" | "check", en: string, ja: string) {
    this.modeTag.className = `ls-mode ${mode}`;
    this.modeTag.textContent = `${en} · ${ja}`;
    this.canvas.classList.toggle("draw", mode === "draw");
    this.canvas.classList.toggle("erase", mode === "erase");
  }

  /** A floating tip over the land: shown ~4 s, hidden at once by a stroke or a near pointer, back after ~10 s idle. */
  showTip(en: string, ja: string, problem = false) {
    this.tipWords = problem ? null : [en, ja];
    if (this.pointerDown) return;
    this.tip.className = `ls-tip${problem ? " problem" : ""}`;
    this.tip.replaceChildren(en, h("small", { lang: "ja" }, ja));
    clearTimeout(this.tipTimer);
    this.tipTimer = window.setTimeout(() => this.hideTip(), problem ? 6000 : 4000);
  }

  hideTip() {
    clearTimeout(this.tipTimer);
    this.tip.classList.add("hidden");
  }

  private touchIdle() {
    clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (!this.pointerDown && this.tipWords) this.showTip(...this.tipWords);
    }, 10000);
  }

  button(test: string, en: string, ja: string, primary = false): Button {
    const b = h("button", { type: "button", "data-test": test, class: primary ? "primary" : "" }, en, h("small", { lang: "ja" }, ja)) as Button;
    return b;
  }

  /** Ground point under a client position, or null above the horizon. */
  toGround(clientX: number, clientY: number, y = 0): XZ | null {
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.host.g.engine.camera);
    this.ground.constant = -y;
    return this.ray.ray.intersectPlane(this.ground, this.hit) ? { x: this.hit.x, z: this.hit.z } : null;
  }

  /** Canvas pixels of a ground point. */
  toScreen(x: number, z: number, y = 0): [number, number] {
    this.v.set(x, y, z).project(this.host.g.engine.camera);
    return [(this.v.x + 1) / 2 * this.canvas.width, (1 - this.v.y) / 2 * this.canvas.height];
  }

  /** Canvas pixels per metre around a ground point. */
  scaleAt(x: number, z: number) {
    const [ax, ay] = this.toScreen(x - 0.5, z), [bx, by] = this.toScreen(x + 0.5, z);
    return Math.hypot(bx - ax, by - ay);
  }

  /** A ground polyline, `width` metres wide. */
  line(points: readonly XZ[], width: number, colour: string, alpha = 1) {
    if (!points.length) return;
    const pen = this.pen;
    pen.save();
    pen.globalAlpha = alpha;
    pen.strokeStyle = colour;
    pen.lineCap = pen.lineJoin = "round";
    pen.lineWidth = Math.max(1, width * this.scaleAt(points[0].x, points[0].z));
    pen.beginPath();
    points.forEach((p, i) => { const [x, y] = this.toScreen(p.x, p.z); if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
    if (points.length === 1) { const [x, y] = this.toScreen(points[0].x, points[0].z); pen.lineTo(x + 0.1, y); }
    pen.stroke();
    pen.restore();
  }

  label(x: number, z: number, en: string, ja: string) {
    const [px, py] = this.toScreen(x, z);
    const pen = this.pen, k = this.canvas.width / this.canvas.getBoundingClientRect().width;
    pen.save();
    pen.font = `800 ${Math.round(15 * k)}px sans-serif`;
    pen.textAlign = "center";
    pen.lineWidth = 4 * k; pen.strokeStyle = "rgba(255,255,255,0.9)"; pen.strokeText(`${en} ${ja}`, px, py);
    pen.fillStyle = "#3b3128"; pen.fillText(`${en} ${ja}`, px, py);
    pen.restore();
  }

  clear() { this.pen.clearRect(0, 0, this.canvas.width, this.canvas.height); }

  mount(element: HTMLElement) { this.root.append(element); }

  close() {
    this.stopFrame();
    clearTimeout(this.tipTimer);
    clearTimeout(this.idleTimer);
    clearTimeout(this.stripTimer);
    this.root.remove();
    this.host.holdCamera(null);
  }
}

// ───────────── views ─────────────

/** The whole land from high above (slightly tilted so houses and people still read as upright). */
export function landView(): View {
  const cx = (LAND.minX + LAND.maxX) / 2 + 1.5, cz = (LAND.minZ + MAIN_ROAD.maxZ) / 2 - 1;
  return { pos: new THREE.Vector3(cx, 52, cz + 9), look: new THREE.Vector3(cx, 0, cz) };
}

function overView(x: number, z: number, height: number): View {
  return { pos: new THREE.Vector3(x, height, z + height * 0.28), look: new THREE.Vector3(x, 0, z) };
}

// ───────────── the river ─────────────

interface PaintStroke { erase: boolean; r: number; points: XZ[] }

/** Cut each segment at every polygon intersection, including outside-to-outside crossings. */
export function clipRiverStroke(stroke: PaintStroke): PaintStroke[] {
  const { polygon, inside } = riverCorridor();
  const runs: PaintStroke[] = [];
  let points: XZ[] = [];
  const flush = () => { if (points.length) runs.push({ ...stroke, points }); points = []; };
  if (stroke.points.length === 1 && inside(stroke.points[0].x, stroke.points[0].z)) return [{ ...stroke, points: [...stroke.points] }];
  for (let i = 1; i < stroke.points.length; i++) {
    const a = stroke.points[i - 1], b = stroke.points[i], dx = b.x - a.x, dz = b.z - a.z;
    const cuts = [0, 1];
    for (let j = 0; j < polygon.length; j++) {
      const c = polygon[j], d = polygon[(j + 1) % polygon.length], ex = d.x - c.x, ez = d.z - c.z;
      const cross = dx * ez - dz * ex;
      if (Math.abs(cross) < 1e-10) continue;
      const t = ((c.x - a.x) * ez - (c.z - a.z) * ex) / cross;
      const u = ((c.x - a.x) * dz - (c.z - a.z) * dx) / cross;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1) cuts.push(t);
    }
    cuts.sort((x, y) => x - y);
    for (let j = 1; j < cuts.length; j++) {
      const lo = cuts[j - 1], hi = cuts[j], mid = (lo + hi) / 2;
      if (hi - lo < 1e-9) continue;
      if (inside(a.x + dx * mid, a.z + dz * mid)) {
        if (!points.length) points.push({ x: a.x + dx * lo, z: a.z + dz * lo });
        points.push({ x: a.x + dx * hi, z: a.z + dz * hi });
      } else flush();
    }
  }
  flush();
  return runs;
}

export function undoRiverGesture(gestures: PaintStroke[][]) { gestures.pop(); }

const WATER = "#2f78b7";
const BRUSHES = { normal: 1.2, wide: 1.8 } as const;
const ERASER = 1.5;

/** Paint that survives later erasing, as dabs for the fit. */
export function liveDabs(strokes: readonly PaintStroke[], mask: Pick<ReturnType<typeof riverCorridor>, "inside" | "clearance"> | null = riverCorridor()): Dab[] {
  const out: Dab[] = [];
  // The river's corridor by default; the summer lake (its own fit and zone) passes null (2026-12-14).
  const corridor = mask ?? { inside: () => true, clearance: () => Infinity };
  strokes.forEach((stroke, index) => {
    if (stroke.erase) return;
    for (const p of densify(stroke.points, 0.3)) {
      const erased = strokes.slice(index + 1).some((later) => later.erase
        && later.points.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < later.r));
      if (!erased && corridor.inside(p.x, p.z)) {
        const r = Math.min(stroke.r, corridor.clearance(p.x, p.z));
        if (r > 1e-8) out.push({ x: p.x, z: p.z, r });
      }
    }
  });
  return out;
}

function densify(points: readonly XZ[], step: number): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < points.length; i++) {
    out.push(points[i]);
    const next = points[i + 1];
    if (!next) break;
    const n = Math.floor(Math.hypot(next.x - points[i].x, next.z - points[i].z) / step);
    for (let k = 1; k < n; k++) out.push({ x: points[i].x + (next.x - points[i].x) * k / n, z: points[i].z + (next.z - points[i].z) * k / n });
  }
  return out;
}

/** World → art pixels for the saved river drawing (the same frame the old map panel used). */
const ART_MAP = { minX: LAND.minX - 2, maxX: LAND.maxX + 4, minZ: LAND.minZ - 5, maxZ: MAIN_ROAD.maxZ + 1.5 };
const ART_W = 840, ART_H = Math.round(ART_W * (ART_MAP.maxZ - ART_MAP.minZ) / (ART_MAP.maxX - ART_MAP.minX));
const ART_SCALE = ART_W / (ART_MAP.maxX - ART_MAP.minX);
const toArt = (p: XZ) => [(p.x - ART_MAP.minX) * ART_SCALE, (p.z - ART_MAP.minZ) * ART_SCALE] as const;

export function riverArt(strokes: readonly PaintStroke[]): Art {
  // The runs are cut at the corridor (idempotent for already clipped runs); one saved stroke per run keeps a long
  // river far below the art save's stroke limit. The fitted params, not this record, shape the built river.
  const clipped = strokes.flatMap(clipRiverStroke);
  return {
    w: ART_W, h: ART_H, lw: 9,
    strokes: clipped.filter((s) => !s.erase && s.points.length).map((s) => ({
      c: WATER, w: Math.round(s.r * 2 * ART_SCALE), p: s.points.flatMap((p) => toArt(p).map((v) => Math.round(v * 10) / 10))
    }))
  };
}

/** The river flow: paint on the land, preview the fitted river on the land, accept or redraw. */
export function drawRiverOnLand(host: LandscapeHost): Promise<{ art: Art; params: RiverParams } | null> {
  return new Promise((resolve) => {
    const mode = new LandscapeMode(host, "landscape-river");
    host.holdCamera(landView());
    const gestures: PaintStroke[][] = [];
    let committed: PaintStroke[] = [];
    let current: PaintStroke | null = null;
    let currentRuns: PaintStroke[] = [];
    const updateStrokes = () => { committed = gestures.flat(); };
    const corridor = riverCorridor();
    let tool: "normal" | "wide" | "erase" = "normal";
    let fitted: RiverShape | null = null;
    let fittedParams: RiverParams | null = null;
    const pointer = new Map<number, true>();

    const paintB = mode.button("landscape-brush", "Water", "みず");
    const wideB = mode.button("landscape-brush-wide", "Wide", "ふとい");
    const eraseB = mode.button("landscape-erase", "Erase", "けしゴム");
    const undoB = mode.button("landscape-undo", "Undo", "もどす");
    const clearB = mode.button("landscape-clear", "Clear", "ぜんぶ けす");
    const cancelB = mode.button("landscape-cancel", "Cancel", "やめる");
    const doneB = mode.button("landscape-done", "Done", "できた", true);
    const againB = mode.button("landscape-again", "Draw again", "かきなおす");
    const okB = mode.button("landscape-ok", "Make the river!", "かわを つくる！", true);
    const drawing = [paintB, wideB, eraseB, undoB, clearB, cancelB, doneB];
    const checking = [againB, okB];

    function setTool(next: typeof tool) {
      tool = next;
      paintB.setAttribute("aria-pressed", String(tool === "normal"));
      wideB.setAttribute("aria-pressed", String(tool === "wide"));
      eraseB.setAttribute("aria-pressed", String(tool === "erase"));
      if (tool === "erase") mode.setMode("erase", "Erase", "けしゴム");
      else mode.setMode("draw", "Draw mode", "かく モード");
    }
    function showDrawing() {
      fitted = null; fittedParams = null;
      mode.bar.replaceChildren(...drawing);
      setTool(tool === "erase" ? "normal" : tool);
    }

    mode.render = () => {
      mode.clear();
      const pen = mode.pen;
      if (!fitted) {
        // Faint corridor where the river can go, from the hills down to the right edge.
        pen.save(); pen.beginPath();
        corridor.polygon.forEach((p, i) => { const [x, y] = mode.toScreen(p.x, p.z); if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
        pen.closePath(); pen.fillStyle = "rgba(255,255,255,0.16)"; pen.fill();
        pen.strokeStyle = "rgba(255,255,255,0.65)"; pen.lineWidth = 2; pen.stroke(); pen.restore();
        mode.label(FARM.minX + (FARM.maxX - FARM.minX) / 2, FARM.minZ - 1, "Farm", "はたけ");
        mode.label(BUS_STOP.x, BUS_STOP.z + 2.6, "Bus stop", "バスてい");
        mode.label(FARMER_START.x, FARMER_START.z + 2, "Farmer", "のうか");
        const entry = RIVER_SPINE.find(([, z]) => z > LAND.minZ - 3) ?? RIVER_SPINE[0];
        mode.label(entry[0], LAND.minZ - 1.5, "From the hills ↓", "やまから");
      }
      // The child's paint: water strokes, erasers cut them (in order).
      const layer = pen;
      layer.save();
      layer.beginPath();
      corridor.polygon.forEach((p, i) => { const [x, y] = mode.toScreen(p.x, p.z); if (i) layer.lineTo(x, y); else layer.moveTo(x, y); });
      layer.closePath(); layer.clip();
      for (const stroke of committed) {
        layer.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
        mode.line(stroke.points, stroke.r * 2, stroke.erase ? "#000" : WATER, stroke.erase ? 1 : fitted ? 0.35 : 0.82);
      }
      for (const stroke of currentRuns) {
        layer.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
        mode.line(stroke.points, stroke.r * 2, stroke.erase ? "#000" : WATER, stroke.erase ? 1 : 0.82);
      }
      layer.restore();
      if (fitted) {
        // The river it will become, on the land.
        pen.save();
        pen.globalAlpha = 0.78;
        pen.fillStyle = "#3f8fb8";
        pen.beginPath();
        const left = fitted.points.map((p) => mode.toScreen(p.x + p.nx * p.width / 2, p.z + p.nz * p.width / 2));
        const right = fitted.points.map((p) => mode.toScreen(p.x - p.nx * p.width / 2, p.z - p.nz * p.width / 2)).reverse();
        [...left, ...right].forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y));
        pen.closePath();
        pen.fill();
        pen.restore();
      }
    };

    mode.canvas.addEventListener("pointerdown", (e) => {
      if (fitted || pointer.size) return;
      const p = mode.toGround(e.clientX, e.clientY);
      if (!p) return;
      pointer.set(e.pointerId, true);
      mode.canvas.setPointerCapture(e.pointerId);
      current = { erase: tool === "erase", r: tool === "erase" ? ERASER : BRUSHES[tool === "wide" ? "wide" : "normal"], points: [p] };
      currentRuns = clipRiverStroke(current);
    });
    mode.canvas.addEventListener("pointermove", (e) => {
      if (!current || !pointer.has(e.pointerId)) return;
      const p = mode.toGround(e.clientX, e.clientY);
      const last = current.points[current.points.length - 1];
      if (p && Math.hypot(p.x - last.x, p.z - last.z) > 0.25) { current.points.push(p); currentRuns = clipRiverStroke(current); }
    });
    const end = (e: PointerEvent) => {
      if (!pointer.delete(e.pointerId)) return;
      if (currentRuns.length) { gestures.push(currentRuns); updateStrokes(); }
      current = null;
      currentRuns = [];
    };
    mode.canvas.addEventListener("pointerup", end);
    mode.canvas.addEventListener("pointercancel", end);

    function finish(result: { art: Art; params: RiverParams } | null) {
      mode.close();
      resolve(result);
    }
    paintB.addEventListener("click", () => setTool("normal"));
    wideB.addEventListener("click", () => setTool("wide"));
    eraseB.addEventListener("click", () => setTool("erase"));
    undoB.addEventListener("click", () => { undoRiverGesture(gestures); updateStrokes(); });
    clearB.addEventListener("click", () => { gestures.length = 0; updateStrokes(); });
    cancelB.addEventListener("click", () => finish(null));
    doneB.addEventListener("click", () => {
      const fit = fitRiverV2(liveDabs(committed));
      if (!fit.ok) {
        mode.showTip("Paint one long river from the hills to the side!", "やまから よこまで ながい かわを かこう！", true);
        return;
      }
      fittedParams = fit.params;
      fitted = new RiverShape(fit.params);
      mode.bar.replaceChildren(...checking);
      mode.setMode("check", "Your river", "きみの かわ");
      mode.showTip("This is your river. Make it?", "これが きみの かわだよ。つくる？");
    });
    againB.addEventListener("click", () => { gestures.length = 0; updateStrokes(); showDrawing(); });
    okB.addEventListener("click", () => { if (fittedParams) finish({ art: riverArt(committed), params: fittedParams }); });

    showDrawing();
    mode.instruct("Draw a river from the hills!", "やまから かわを かこう！");
    mode.showTip("Paint the river on the land. Start at the hills!", "やまから はじめて、じめんに かわを かこう！");
  });
}

// ───────────── the bridge ─────────────

const INKS = ["#7a4a2b", "#b5793f", "#c0392b", "#2f6db5", "#3f8f4a", "#e0b43a", "#6d6d6d", "#222222"];
const PENS = { thin: 6, thick: 16, paint: 34 } as const;

type BridgeStroke = { c: string; w: number; p: number[] };

/**
 * Cut ink centre lines against the complete swept eraser, rather than just pointer samples. The cut includes
 * the ink radius so the retained round caps end outside the eraser. Live preview uses this very same result;
 * no erase operation or hidden fill has to survive the ordinary Art save sanitizer.
 */
function bridgeInk(strokes: readonly BridgeStroke[]): BridgeStroke[] {
  const kept: BridgeStroke[] = [];
  for (let si = 0; si < strokes.length; si++) {
    const stroke = strokes[si];
    if (stroke.c === "erase") continue;
    const erasers = strokes.slice(si + 1).filter((s) => s.c === "erase");
    if (!erasers.length) { kept.push({ ...stroke, p: [...stroke.p] }); continue; }
    let run: number[] = [];
    const flush = () => { if (run.length) kept.push({ ...stroke, p: run }); run = []; };
    const count = Math.max(1, stroke.p.length / 2 - 1);
    for (let i = 0; i < count; i++) {
      const ax = stroke.p[i * 2], ay = stroke.p[i * 2 + 1];
      const bx = stroke.p[Math.min(i * 2 + 2, stroke.p.length - 2)], by = stroke.p[Math.min(i * 2 + 3, stroke.p.length - 1)];
      const dx = bx - ax, dy = by - ay, length2 = dx * dx + dy * dy;
      const cuts: [number, number][] = [];
      for (const eraser of erasers) {
        const radius = (eraser.w + stroke.w) / 2;
        const circle = (x: number, y: number) => {
          const qx = ax - x, qy = ay - y;
          if (length2 < 1e-12) { if (qx * qx + qy * qy <= radius * radius) cuts.push([0, 1]); return; }
          const b = qx * dx + qy * dy, c = qx * qx + qy * qy - radius * radius;
          const det = b * b - length2 * c;
          if (det < 0) return;
          const root = Math.sqrt(det), lo = Math.max(0, (-b - root) / length2), hi = Math.min(1, (-b + root) / length2);
          if (lo <= hi) cuts.push([lo, hi]);
        };
        for (let j = 0; j + 1 < eraser.p.length; j += 2) {
          const ex = eraser.p[j], ey = eraser.p[j + 1];
          circle(ex, ey);
          if (j + 3 >= eraser.p.length) continue;
          const fx = eraser.p[j + 2] - ex, fy = eraser.p[j + 3] - ey, len = Math.hypot(fx, fy);
          if (len < 1e-8) continue;
          let lo = 0, hi = 1;
          const band = (origin: number, delta: number, min: number, max: number) => {
            if (Math.abs(delta) < 1e-10) { if (origin < min || origin > max) hi = -1; return; }
            const a = (min - origin) / delta, b = (max - origin) / delta;
            lo = Math.max(lo, Math.min(a, b)); hi = Math.min(hi, Math.max(a, b));
          };
          band(((ax - ex) * fx + (ay - ey) * fy) / len, (dx * fx + dy * fy) / len, 0, len);
          band(((ax - ex) * -fy + (ay - ey) * fx) / len, (dx * -fy + dy * fx) / len, -radius, radius);
          if (lo <= hi) cuts.push([lo, hi]);
        }
      }
      cuts.sort((a, b) => a[0] - b[0]);
      let start = 0;
      const append = (a: number, b: number) => {
        const x = ax + dx * a, y = ay + dy * a;
        if (!run.length) run.push(x, y);
        run.push(ax + dx * b, ay + dy * b);
      };
      for (const [lo, hi] of cuts) {
        if (lo > start + 1e-8) { append(start, lo); flush(); }
        else if (hi > start) flush();
        start = Math.max(start, hi);
      }
      if (start < 1) append(start, 1); else flush();
    }
    flush();
  }
  return kept;
}

/**
 * Choose a crossing (explore: tap or drag along the river, the child walks there, the nearest valid crossing
 * glows; arrow keys step along), then draw the bridge from above over it (draw mode).
 */
export function designBridgeOnLand(host: LandscapeHost, shape: RiverShape, nav: NavMap, startS: number,
  repair?: { art: Art; fall: XZ }): Promise<{ art: Art; params: BridgeParams } | null> {
  return new Promise((resolve) => {
    const mode = new LandscapeMode(host, "landscape-bridge");
    const map = crossingMap(shape, nav);
    const preferred = { s: startS, ok: !checkCrossing(shape, startS, nav) };
    const initial = initialCrossing([...map, preferred], startS);
    const fallback = !repair && initial === null ? fallbackCrossing(shape, nav, map) : null;
    if (fallback !== null) console.warn("bridge:fallback", fallback);
    let s = repair ? startS : initial ?? fallback ?? startS;
    let phase: "choose" | "draw" = "choose";
    let problem: { en: string; ja: string } | null = null;

    function crossingProblem(next: number) {
      const issue = checkCrossing(shape, next, nav);
      if (next !== fallback || !issue) return issue;
      const rule = issue.en === "The river is too wide here!" ? "width" : issue.en === "The river bends too much here!" ? "bend" : null;
      return rule ? checkCrossing(shape, next, nav, rule) : issue;
    }
    const site = () => shape.siteAt(s);
    const mark = () => { mode.canvas.dataset.s = String(s); };
    mark();

    // ── choose ──
    const buildB = mode.button("landscape-build-here", "Build here!", "ここに つくる！", true);
    buildB.disabled = true;
    const cancelB = mode.button("landscape-cancel", "Cancel", "やめる");
    function follow(snap = false) {
      const { centre } = site();
      host.holdCamera(overView(centre.x, centre.z, 15), snap);
    }
    function choose(next: number, walk: boolean) {
      const c = shape.siteAt(next);
      problem = crossingProblem(next);
      if (problem) { buildB.disabled = !!crossingProblem(s); mode.showTip(problem.en, problem.ja, true); return; }
      s = c.s;
      mark();
      buildB.disabled = false;
      follow();
      if (walk) void host.g.player.walkTo(c.community.x, c.community.z);
    }
    function showChoose() {
      phase = "choose";
      mode.bar.replaceChildren(cancelB, buildB);
      mode.setMode("explore", "Choose a place", "ばしょを えらぶ");
      mode.showTip("Walk along the river. Where do you want the bridge?", "かわに そって あるこう。どこに はしを つくる？");
      follow();
    }

    // ── draw ──
    const strokes: BridgeStroke[] = repair ? repair.art.strokes.map((st) => ({ c: st.c, w: st.w ?? repair.art.lw, p: [...st.p] })) : [];
    // Existing saved marks remain individually undoable; new multi-stroke shapes and fills are one gesture.
    const gestures = strokes.map(() => 1);
    let current: BridgeStroke | null = null;
    let shapePreview: BridgeStroke[] = [];
    let dirty = true;
    const previewGeometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const previewMaterial = new THREE.MeshLambertMaterial({ alphaTest: 0.5, side: THREE.DoubleSide });
    const preview = new THREE.Mesh(previewGeometry, previewMaterial);
    preview.name = "seasons-bridge-drawing-preview";
    preview.visible = false;
    host.g.engine.scene.add(preview);
    let ink = INKS[0];
    let size: keyof typeof PENS = "thick";
    let erasing = false;
    let filling = false;
    const convert = (items: DrawnStroke[]): BridgeStroke[] => items.map((item) => ({
      c: item.color, w: item.width ?? PENS[size], p: item.points.flatMap(([x, y]) => [x, y])
    }));
    const markGestures = () => { mode.canvas.dataset.gestures = String(gestures.length); };
    function commitGesture(items: BridgeStroke[]) {
      if (!items.length) return;
      strokes.push(...items);
      const saved = finalArt();
      if (saved.strokes.length > 200 || saved.strokes.some((st) => st.p.length > 4000)) {
        strokes.splice(strokes.length - items.length, items.length);
        mode.showTip("So many lines! Undo a little, then try again.", "せんが いっぱい！ すこし もどして みよう。", true);
      } else gestures.push(items.length);
      markGestures();
      dirty = true;
    }
    let lastPoint: [number, number] = [0, 0];
    const shapes = new ShapeTools({
      point: (e) => deckPoint(e) ?? lastPoint,
      style: () => ({ color: ink, width: PENS[size] }),
      preview: (items) => { shapePreview = convert(items); dirty = true; },
      commit: (items) => { shapePreview = []; commitGesture(convert(items)); },
      onSelect: () => { erasing = false; filling = false; syncPens(); }
    });
    const shapeStrip = h("div", { class: "ls-shapes", "data-test": "bridge-shape-tools" }, shapes.element);
    const fillB = mode.button("landscape-fill", "Fill", "ぬる");
    shapeStrip.append(fillB);
    mode.mount(shapeStrip);
    shapeStrip.hidden = true;
    markGestures();
    const swatches = INKS.map((colour, i) => {
      const b = h("button", { type: "button", class: "swatch", "data-test": `landscape-ink-${i}`, style: `background:${colour}`, "aria-label": colour }) as Button;
      b.addEventListener("click", () => { ink = colour; erasing = false; syncPens(); });
      return b;
    });
    const sizeB = (key: keyof typeof PENS, en: string, ja: string) => {
      const b = mode.button(`landscape-pen-${key}`, en, ja);
      b.addEventListener("click", () => { size = key; erasing = false; syncPens(); });
      return b;
    };
    const thinB = sizeB("thin", "Thin", "ほそい"), thickB = sizeB("thick", "Thick", "ふとい"), paintB = sizeB("paint", "Paint", "ぬる");
    const eraseB = mode.button("landscape-erase", "Erase", "けしゴム");
    const undoB = mode.button("landscape-undo", "Undo", "もどす");
    const clearB = mode.button("landscape-clear", "Clear", "ぜんぶ けす");
    const backB = mode.button("landscape-back", "Move", "ばしょを かえる");
    const doneB = mode.button("landscape-done", "Done", "できた", true);
    eraseB.addEventListener("click", () => { shapes.select("pen"); erasing = true; filling = false; syncPens(); });
    fillB.addEventListener("click", () => { shapes.select("pen"); filling = true; erasing = false; syncPens(); });
    function syncPens() {
      swatches.forEach((b, i) => b.setAttribute("aria-pressed", String(!erasing && INKS[i] === ink)));
      thinB.setAttribute("aria-pressed", String(!erasing && size === "thin"));
      thickB.setAttribute("aria-pressed", String(!erasing && size === "thick"));
      paintB.setAttribute("aria-pressed", String(!erasing && size === "paint"));
      eraseB.setAttribute("aria-pressed", String(erasing));
      fillB.setAttribute("aria-pressed", String(filling));
      if (erasing) mode.setMode("erase", "Erase", "けしゴム");
      else mode.setMode("draw", "Draw mode", "かく モード");
    }
    function showDraw() {
      phase = "draw";
      shapeStrip.hidden = false;
      const c = site();
      dirty = true;
      const centre = fromDeck(c, deckLength(c) * DECK_PX / 2, DECK_WIDTH * DECK_PX / 2);
      preview.position.set(centre.x, DECK_Y, centre.z);
      preview.rotation.y = Math.atan2(c.across.z, -c.across.x);
      preview.scale.set(deckLength(c), 1, DECK_WIDTH);
      host.holdCamera(overView(c.centre.x, c.centre.z, 7.5 + c.span * 0.55));
      mode.bar.replaceChildren(backB, ...swatches, thinB, thickB, paintB, eraseB, undoB, clearB, doneB);
      syncPens();
      mode.showTip("Draw your bridge from one bank to the other!", "こちらの きしから むこうの きしまで はしを かこう！");
      void host.g.player.walkTo(c.community.x + c.across.x * 1.2, c.community.z + c.across.z * 1.2);
    }

    mode.render = () => {
      mode.clear();
      const pen = mode.pen;
      preview.visible = phase === "draw";
      if (phase === "choose") {
        // Valid stretches glow softly along the river; the chosen crossing is a bright band.
        let run: XZ[] = [];
        const flush = () => { if (run.length > 1) mode.line(run, 0.5, "#fff6c9", 0.5); run = []; };
        for (const c of map) { if (c.ok) { const p = shape.at(c.s); run.push({ x: p.x, z: p.z }); } else flush(); }
        flush();
        const c = site();
        mode.line([c.community, c.farm], WALK_HALF * 2 + 0.2, "#ffe27a", 0.85);
        return;
      }
      const c = site();
      // Guides use the exact deck frame and elevation, as does the temporary world-space ink plane.
      const corner = (px: number, py: number) => fromDeck(c, px, py);
      const L = deckLength(c) * DECK_PX, W = DECK_WIDTH * DECK_PX;
      pen.save();
      pen.setLineDash([8, 8]);
      pen.strokeStyle = "rgba(255,255,255,0.7)";
      pen.lineWidth = 2;
      pen.beginPath();
      [[0, 0], [L, 0], [L, W], [0, W]].forEach(([px, py], i) => { const p = corner(px, py); const [x, y] = mode.toScreen(p.x, p.z, DECK_Y); if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
      pen.closePath(); pen.stroke();
      pen.restore();
      for (const end of [c.community, c.farm]) {
        const [x, y] = mode.toScreen(end.x, end.z, DECK_Y);
        pen.save(); pen.fillStyle = "rgba(255,226,122,0.8)"; pen.beginPath(); pen.arc(x, y, 0.35 * mode.scaleAt(end.x, end.z), 0, Math.PI * 2); pen.fill(); pen.restore();
      }
      // A real plane avoids a screen-space pen width changing the art's proportions with camera perspective.
      if (dirty) {
        previewMaterial.map?.dispose();
        previewMaterial.map = new THREE.CanvasTexture(deckTexture(finalArt(true)));
        // The deck's local +z points opposite fromDeck's positive art-y side.
        previewMaterial.map.flipY = false;
        previewMaterial.map.colorSpace = THREE.SRGBColorSpace;
        previewMaterial.map.anisotropy = 4;
        previewMaterial.needsUpdate = true;
        dirty = false;
      }
      if (repair) {
        const [x, y] = mode.toScreen(repair.fall.x, repair.fall.z, DECK_Y);
        const radius = 0.34 * mode.scaleAt(repair.fall.x, repair.fall.z);
        pen.save(); pen.strokeStyle = "rgba(220,75,65,0.55)"; pen.lineWidth = Math.max(3, radius * 0.16);
        pen.shadowColor = "rgba(220,75,65,0.4)"; pen.shadowBlur = 8;
        pen.beginPath(); pen.arc(x, y, radius, 0, Math.PI * 2); pen.stroke(); pen.restore();
      }
    };

    const deckPoint = (e: PointerEvent) => {
      const g = mode.toGround(e.clientX, e.clientY, DECK_Y);
      return g ? toDeck(site(), g.x, g.z) : null;
    };
    function fillAt(p: [number, number]) {
      const art = finalArt(), canvas = deckTexture(art), ctx = canvas.getContext("2d")!;
      const rgba = ctx.getImageData(0, 0, art.w, art.h).data;
      const mask = new Uint8Array(art.w * art.h);
      for (let i = 0; i < mask.length; i++) mask[i] = rgba[i * 4 + 3] ? 1 : 0;
      const region = floodRegion(mask, art.w, art.h, p[0], p[1]);
      if (!region) { mode.showTip("Close your shape first!", "かたちを とじてから ぬろう！", true); return; }
      // Rows every 4 px drawn 5 px wide cover the region solidly in few strokes (the 200-stroke guard counts them);
      // the round caps reach at most 2.5 px into the enclosing ink, never past it.
      const rows: BridgeStroke[] = [];
      for (let y = 2; y < art.h; y += 4) {
        let x = 0;
        while (x < art.w) {
          while (x < art.w && !region[y * art.w + x]) x++;
          const start = x;
          while (x < art.w && region[y * art.w + x]) x++;
          if (x > start) rows.push({ c: ink, w: 5, p: [start, y, x - 1, y] });
        }
      }
      commitGesture(rows);
    }
    let dragging = false;
    mode.canvas.addEventListener("pointerdown", (e) => {
      mode.canvas.setPointerCapture(e.pointerId);
      if (phase === "choose") {
        dragging = true;
        const g = mode.toGround(e.clientX, e.clientY);
        const near = g && shape.nearest(g.x, g.z, 6);
        if (near) choose(near.point.s, true);
        return;
      }
      const p = deckPoint(e);
      if (!p || current) return;
      lastPoint = p;
      if (filling) { fillAt(p); return; }
      if (!erasing && shapes.down(e, host.g.save.settings.touchpadPen)) return;
      current = { c: erasing ? "erase" : ink, w: erasing ? 40 : PENS[size], p: [Math.round(p[0]), Math.round(p[1])] };
      dirty = true;
    });
    mode.canvas.addEventListener("pointermove", (e) => {
      if (phase === "choose") {
        if (!dragging) return;
        const g = mode.toGround(e.clientX, e.clientY);
        const near = g && shape.nearest(g.x, g.z, 6);
        if (near && Math.abs(near.point.s - s) > 0.4) choose(near.point.s, false);
        return;
      }
      const p = deckPoint(e);
      if (!p) return;
      lastPoint = p;
      if (!erasing && !filling && shapes.move(e, host.g.save.settings.touchpadPen)) return;
      if (!current) return;
      const n = current.p.length;
      if (Math.hypot(p[0] - current.p[n - 2], p[1] - current.p[n - 1]) > 3) { current.p.push(Math.round(p[0]), Math.round(p[1])); dirty = true; }
    });
    const end = (e: PointerEvent) => {
      if (phase === "choose") {
        if (dragging) void host.g.player.walkTo(site().community.x, site().community.z);
        dragging = false;
        return;
      }
      if (!erasing && !filling && shapes.up(e, host.g.save.settings.touchpadPen)) return;
      if (current) commitGesture([current]);
      current = null;
      dirty = true;
    };
    mode.canvas.addEventListener("pointerup", end);
    mode.canvas.addEventListener("pointercancel", end);
    const keys = (e: KeyboardEvent) => {
      if (phase !== "choose" || (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "ArrowUp" && e.key !== "ArrowDown")) return;
      e.preventDefault();
      const step = e.key === "ArrowLeft" || e.key === "ArrowUp" ? -0.5 : 0.5;
      let next = s + step;
      while (next > 0 && next < shape.length && crossingProblem(next)) next += step;
      if (next > 0 && next < shape.length) choose(next, true);
      mark();
    };
    window.addEventListener("keydown", keys, true);

    /** Erase strokes become gaps in the art: the saved art keeps only ink. */
    function finalArt(live = false): Art {
      const c = site();
      const w = Math.round(deckLength(c) * DECK_PX), hh = Math.round(DECK_WIDTH * DECK_PX);
      return { w, h: hh, lw: PENS.thick, strokes: bridgeInk(live ? [...strokes, ...(current ? [current] : []), ...shapePreview] : strokes) };
    }

    function finish(result: { art: Art; params: BridgeParams } | null) {
      window.removeEventListener("keydown", keys, true);
      preview.removeFromParent();
      previewMaterial.map?.dispose();
      previewMaterial.dispose();
      previewGeometry.dispose();
      mode.close();
      resolve(result);
    }
    cancelB.addEventListener("click", () => finish(null));
    buildB.addEventListener("click", () => {
      problem = crossingProblem(s);
      if (problem) { buildB.disabled = true; mode.showTip(problem.en, problem.ja, true); return; }
      showDraw();
    });
    const dropShape = () => { shapes.cancel(); shapePreview = []; };
    backB.addEventListener("click", () => { dropShape(); shapeStrip.hidden = true; showChoose(); });
    undoB.addEventListener("click", () => { dropShape(); const count = gestures.pop() ?? 0; if (count) strokes.splice(-count); markGestures(); dirty = true; });
    clearB.addEventListener("click", () => { dropShape(); strokes.length = 0; gestures.length = 0; markGestures(); dirty = true; });
    doneB.addEventListener("click", () => {
      const art = finalArt();
      const issue = checkDeckArt(art, site(), shape);
      if (issue) { mode.showTip(issue.en, issue.ja, true); return; }
      finish({ art, params: { v: 3, s, verified: false } });
    });

    mode.instruct("Make a bridge!", "はしを つくろう！");
    if (repair) showDraw(); else { showChoose(); choose(s, false); }
  });
}
