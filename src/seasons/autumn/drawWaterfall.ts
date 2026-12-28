/**
 * The waterfall in landscape mode (2026-12-28): the camera faces the dry cliff in Waterfall Valley and the child
 * paints falling water straight onto the rock. Pointer positions are projected onto the curved rock face (not the
 * ground), strokes are kept in face metres (x across, y up) and re-projected every frame. Done shows the waterfall
 * it will become, cell by cell on the cliff, with a note when the water was carried up to the lip or down to the
 * pool; "Make the waterfall!" accepts it. Same tool, buttons and rules as the river and the lake.
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { LandscapeMode, type LandscapeHost } from "../spring/landscape.ts";
import { CLIFF, CLIFF_FOOT, cliffZ, VALLEY_VIEWS } from "./valleyLayout.ts";
import { decodeWaterfall, FALL_BRUSH, FALL_COLS, FALL_ORIGIN, FALL_ROWS, FALL_CELL, fitWaterfall,
  type FaceDab, type FallMask, type WaterfallParams } from "./waterfall.ts";

export interface FacePoint { x: number; y: number }
export interface FaceStroke { erase: boolean; r: number; points: FacePoint[] }

const WATER = "#2f78b7";
const ERASER = 0.8;
/** The face the child paints on sits a little in front of the rock (the water's own surface). */
const faceZ = (x: number) => cliffZ(x) + 0.55;
const LEFT = FALL_ORIGIN[0], RIGHT = FALL_ORIGIN[0] + FALL_COLS * FALL_CELL, TOP = CLIFF.top, BOTTOM = CLIFF.top - FALL_ROWS * FALL_CELL;

/** The cliff straight on, a little above the basin (the same view the story uses to show the dry cliff). */
export function cliffView() {
  const v = VALLEY_VIEWS.cliff;
  return { pos: new THREE.Vector3(...v.pos), look: new THREE.Vector3(...v.look) };
}

const ART_SCALE = 30;
const ART_W = Math.round((RIGHT - LEFT) * ART_SCALE), ART_H = Math.round((TOP - BOTTOM) * ART_SCALE);

/** The painted water as saved art (face metres → pixels, the lip at the top edge). */
export function waterfallArt(strokes: readonly FaceStroke[]): Art {
  const to = (p: FacePoint) => [(p.x - LEFT) * ART_SCALE, (TOP - p.y) * ART_SCALE];
  return {
    w: ART_W, h: ART_H, lw: 9,
    strokes: strokes.filter((s) => !s.erase && s.points.length).map((s) => ({
      c: WATER, w: Math.round(s.r * 2 * ART_SCALE), p: s.points.flatMap((p) => to(p).map((v) => Math.round(v * 10) / 10))
    }))
  };
}

/** Paint that survives later erasing, as dabs along each stroke (one array per stroke). */
export function faceDabs(strokes: readonly FaceStroke[]): FaceDab[][] {
  const out: FaceDab[][] = [];
  strokes.forEach((stroke, index) => {
    if (stroke.erase) return;
    const dabs: FaceDab[] = [];
    for (const p of densify(stroke.points, 0.12)) {
      const erased = strokes.slice(index + 1).some((later) => later.erase
        && later.points.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < later.r));
      if (!erased) dabs.push({ x: p.x, y: p.y, r: stroke.r });
    }
    if (dabs.length) out.push(dabs);
  });
  return out;
}

function densify(points: readonly FacePoint[], step: number): FacePoint[] {
  const out: FacePoint[] = [];
  for (let i = 0; i < points.length; i++) {
    out.push(points[i]);
    const next = points[i + 1];
    if (!next) break;
    const n = Math.floor(Math.hypot(next.x - points[i].x, next.y - points[i].y) / step);
    for (let k = 1; k < n; k++) out.push({ x: points[i].x + (next.x - points[i].x) * k / n, y: points[i].y + (next.y - points[i].y) * k / n });
  }
  return out;
}

export interface WaterfallDrawing { art: Art; params: WaterfallParams; extendedUp: boolean; extendedDown: boolean; falls: number }

export function drawWaterfallOnCliff(host: LandscapeHost): Promise<WaterfallDrawing | null> {
  return new Promise((resolve) => {
    const mode = new LandscapeMode(host, "landscape-waterfall");
    host.holdCamera(cliffView());
    const strokes: FaceStroke[] = [];
    let current: FaceStroke | null = null;
    let tool: "normal" | "wide" | "erase" = "normal";
    let fitted: FallMask | null = null;
    let result: WaterfallDrawing | null = null;
    const pointer = new Map<number, true>();
    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hit = new THREE.Vector3(), v = new THREE.Vector3();

    /** Face point under a client position: the camera ray meets the curved face (two refinements of a plane). */
    const toFace = (clientX: number, clientY: number): FacePoint | null => {
      const r = mode.canvas.getBoundingClientRect();
      ndc.set((clientX - r.left) / r.width * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, host.g.engine.camera);
      let x = 0;
      for (let k = 0; k < 3; k++) {
        plane.constant = -faceZ(x);
        if (!ray.ray.intersectPlane(plane, hit)) return null;
        x = hit.x;
      }
      return { x: hit.x, y: hit.y };
    };
    const toScreen = (x: number, y: number): [number, number] => {
      v.set(x, y, faceZ(x)).project(host.g.engine.camera);
      return [(v.x + 1) / 2 * mode.canvas.width, (1 - v.y) / 2 * mode.canvas.height];
    };
    const pxPerMetre = (x: number, y: number) => {
      const [ax, ay] = toScreen(x - 0.5, y), [bx, by] = toScreen(x + 0.5, y);
      return Math.hypot(bx - ax, by - ay);
    };

    const paintB = mode.button("landscape-brush", "Water", "みず");
    const wideB = mode.button("landscape-brush-wide", "Wide", "ふとい");
    const eraseB = mode.button("landscape-erase", "Erase", "けしゴム");
    const undoB = mode.button("landscape-undo", "Undo", "もどす");
    const clearB = mode.button("landscape-clear", "Clear", "ぜんぶ けす");
    const cancelB = mode.button("landscape-cancel", "Cancel", "やめる");
    const doneB = mode.button("landscape-done", "Done", "できた", true);
    const againB = mode.button("landscape-again", "Draw again", "かきなおす");
    const okB = mode.button("landscape-ok", "Make the waterfall!", "たきを つくる！", true);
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
      fitted = null;
      result = null;
      mode.bar.replaceChildren(...drawing);
      setTool(tool === "erase" ? "normal" : tool);
    }

    const polygon = (pen: CanvasRenderingContext2D, points: [number, number][]) => {
      pen.beginPath();
      points.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y));
      pen.closePath();
    };
    const label = (x: number, y: number, en: string, ja: string) => {
      const [px, py] = toScreen(x, y);
      const pen = mode.pen, k = mode.canvas.width / Math.max(1, mode.canvas.getBoundingClientRect().width);
      pen.save();
      pen.font = `800 ${Math.round(15 * k)}px sans-serif`;
      pen.textAlign = "center";
      pen.lineWidth = 4 * k; pen.strokeStyle = "rgba(255,255,255,0.9)"; pen.strokeText(`${en} ${ja}`, px, py);
      pen.fillStyle = "#3b3128"; pen.fillText(`${en} ${ja}`, px, py);
      pen.restore();
    };

    mode.render = () => {
      mode.clear();
      const pen = mode.pen;
      if (!fitted) {
        // The paintable face, its edge following the cliff's curve.
        const edge: [number, number][] = [];
        for (let i = 0; i <= 12; i++) edge.push(toScreen(LEFT + (RIGHT - LEFT) * i / 12, TOP));
        for (let i = 12; i >= 0; i--) edge.push(toScreen(LEFT + (RIGHT - LEFT) * i / 12, BOTTOM));
        pen.save();
        pen.fillStyle = "rgba(255,255,255,0.13)";
        pen.strokeStyle = "rgba(255,255,255,0.6)";
        pen.setLineDash([10, 8]);
        pen.lineWidth = 2;
        polygon(pen, edge);
        pen.fill();
        pen.stroke();
        pen.restore();
        label(0, TOP + 0.45, "Top of the cliff", "がけの うえ");
        label(0, CLIFF_FOOT - 0.55, "Pool", "いけ");
      }
      pen.save();
      pen.lineCap = pen.lineJoin = "round";
      for (const stroke of current ? [...strokes, current] : strokes) {
        if (!stroke.points.length) continue;
        pen.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
        pen.globalAlpha = stroke.erase ? 1 : fitted ? 0.3 : 0.82;
        pen.strokeStyle = stroke.erase ? "#000" : WATER;
        pen.lineWidth = Math.max(1, stroke.r * 2 * pxPerMetre(stroke.points[0].x, stroke.points[0].y));
        pen.beginPath();
        stroke.points.forEach((p, i) => { const [x, y] = toScreen(p.x, p.y); if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
        if (stroke.points.length === 1) { const [x, y] = toScreen(stroke.points[0].x, stroke.points[0].y); pen.lineTo(x + 0.1, y); }
        pen.stroke();
      }
      pen.restore();
      if (fitted) {
        pen.save();
        pen.globalAlpha = 0.82;
        pen.fillStyle = "#7cc4e4";
        pen.strokeStyle = "#7cc4e4";
        pen.lineWidth = 1;
        const m = fitted, [ox, top] = m.params.origin;
        for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) {
          if (!m.at(c, r)) continue;
          const x0 = ox + c * m.cell, y0 = top - r * m.cell;
          polygon(pen, [toScreen(x0, y0), toScreen(x0 + m.cell, y0), toScreen(x0 + m.cell, y0 - m.cell), toScreen(x0, y0 - m.cell)]);
          pen.fill();
          pen.stroke();
        }
        pen.restore();
      }
    };

    mode.canvas.addEventListener("pointerdown", (e) => {
      if (fitted || pointer.size) return;
      const p = toFace(e.clientX, e.clientY);
      if (!p) return;
      pointer.set(e.pointerId, true);
      mode.canvas.setPointerCapture(e.pointerId);
      current = { erase: tool === "erase", r: tool === "erase" ? ERASER : FALL_BRUSH[tool === "wide" ? "wide" : "normal"], points: [p] };
    });
    mode.canvas.addEventListener("pointermove", (e) => {
      if (!current || !pointer.has(e.pointerId)) return;
      const p = toFace(e.clientX, e.clientY);
      const last = current.points[current.points.length - 1];
      if (p && Math.hypot(p.x - last.x, p.y - last.y) > 0.08) current.points.push(p);
    });
    const end = (e: PointerEvent) => {
      if (!pointer.delete(e.pointerId)) return;
      if (current?.points.length) strokes.push(current);
      current = null;
    };
    mode.canvas.addEventListener("pointerup", end);
    mode.canvas.addEventListener("pointercancel", end);

    function finish(out: WaterfallDrawing | null) {
      mode.close();
      resolve(out);
    }
    paintB.addEventListener("click", () => setTool("normal"));
    wideB.addEventListener("click", () => setTool("wide"));
    eraseB.addEventListener("click", () => setTool("erase"));
    undoB.addEventListener("click", () => { strokes.pop(); });
    clearB.addEventListener("click", () => { strokes.length = 0; });
    cancelB.addEventListener("click", () => finish(null));
    doneB.addEventListener("click", () => {
      const fit = fitWaterfall(faceDabs(strokes));
      if (!fit.ok) {
        if (fit.reason === "empty") mode.showTip("Paint water on the cliff!", "がけに みずを かこう！", true);
        else mode.showTip("Make it bigger! Paint the water from the top!", "もっと おおきく！ うえから みずを かこう！", true);
        return;
      }
      fitted = decodeWaterfall(fit.params);
      result = { art: waterfallArt(strokes), params: fit.params, extendedUp: fit.extendedUp, extendedDown: fit.extendedDown, falls: fit.falls };
      mode.bar.replaceChildren(...checking);
      mode.setMode("check", "Your waterfall", "きみの たき");
      if (fit.extendedUp && fit.extendedDown) mode.showTip("The water starts at the top and falls into the pool. Make it?", "みずは うえから いけまで おちるよ。つくる？");
      else if (fit.extendedUp) mode.showTip("The water starts at the top of the cliff. Make it?", "みずは がけの うえから おちるよ。つくる？");
      else if (fit.extendedDown) mode.showTip("The water falls all the way into the pool. Make it?", "みずは いけまで おちるよ。つくる？");
      else mode.showTip("This is your waterfall. Make it?", "これが きみの たきだよ。つくる？");
    });
    againB.addEventListener("click", () => { strokes.length = 0; showDrawing(); });
    okB.addEventListener("click", () => { if (result) finish(result); });

    showDrawing();
    mode.instruct("Draw a waterfall!", "たきを かこう！");
    mode.showTip("Paint water on the cliff. Start at the top!", "がけに みずを かこう。うえから かいてね！");
  });
}
