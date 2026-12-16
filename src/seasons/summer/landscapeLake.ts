/**
 * The lake in landscape mode (2026-12-13): the camera rises over the farm and the lake zone (north-east and east of
 * the farm); the child paints water on the real land, sees the fitted lake on the land, and makes it or paints
 * again. Same tool, buttons and rules as the river (spring/landscape.ts).
 */
import * as THREE from "three";
import type { Art } from "../../draw/art.ts";
import { FARM, LAKE_ZONE } from "../layout.ts";
import { LandscapeMode, liveDabs, type LandscapeHost } from "../spring/landscape.ts";
import type { LakeParams, XZ } from "./api.ts";
import { decodeLake, fitLake, LAKE_BRUSH, type LakeMask } from "./lake.ts";

interface PaintStroke { erase: boolean; r: number; points: XZ[] }

const WATER = "#2f78b7";
const BRUSHES = { normal: LAKE_BRUSH, wide: 2.1 } as const;
const ERASER = 1.4;

/**
 * Straight down over the farm's east edge and the whole (expanded, 2026-12-16) zone, a slight tilt keeping people
 * upright. The height follows the window's shape so the zone's width fits at 16:9 and at 4:3 alike.
 */
export function lakeLandView(aspect = typeof window === "undefined" ? 16 / 9 : window.innerWidth / Math.max(1, window.innerHeight)) {
  const cx = (FARM.maxX - 3 + LAKE_ZONE.maxX) / 2 + 0.4, cz = (LAKE_ZONE.minZ + LAKE_ZONE.maxZ) / 2 + 1.2;
  const width = LAKE_ZONE.maxX - (FARM.maxX - 3) + 3;
  const halfH = Math.atan(Math.tan(THREE.MathUtils.degToRad(19)) * aspect);
  const height = Math.max(31, width / (2 * Math.tan(halfH)) * 0.97);
  return { pos: new THREE.Vector3(cx, height, cz + height * 0.26), look: new THREE.Vector3(cx, 0, cz) };
}

const ART_MAP = { minX: LAKE_ZONE.minX - 1, maxX: LAKE_ZONE.maxX + 1, minZ: LAKE_ZONE.minZ - 1, maxZ: LAKE_ZONE.maxZ + 1 };
const ART_SCALE = 40;
const ART_W = Math.round((ART_MAP.maxX - ART_MAP.minX) * ART_SCALE), ART_H = Math.round((ART_MAP.maxZ - ART_MAP.minZ) * ART_SCALE);

export function lakeArt(strokes: readonly PaintStroke[]): Art {
  const to = (p: XZ) => [(p.x - ART_MAP.minX) * ART_SCALE, (p.z - ART_MAP.minZ) * ART_SCALE];
  return {
    w: ART_W, h: ART_H, lw: 9,
    strokes: strokes.filter((s) => !s.erase && s.points.length).map((s) => ({
      c: WATER, w: Math.round(s.r * 2 * ART_SCALE), p: s.points.flatMap((p) => to(p).map((v) => Math.round(v * 10) / 10))
    }))
  };
}

/**
 * The lake already made, as painted rows: each run of wet cells becomes one stroke, so the child adds to their own
 * lake ("Let's make the lake bigger!", 2026-12-16) and the fitted result keeps it where it was.
 */
export function seedStrokes(initial: LakeParams): PaintStroke[] {
  const m = decodeLake(initial), out: PaintStroke[] = [];
  for (let r = 0; r < m.rows; r++) {
    let start = -1;
    for (let c = 0; c <= m.cols; c++) {
      const wet = c < m.cols && m.at(c, r);
      if (wet && start < 0) start = c;
      if (!wet && start >= 0) {
        out.push({ erase: false, r: m.cell * 0.75, points: [m.centre(start, r), m.centre(c - 1, r)] });
        start = -1;
      }
    }
  }
  return out;
}

export function drawLakeOnLand(host: LandscapeHost, initial?: LakeParams | null): Promise<{ art: Art; params: LakeParams } | null> {
  return new Promise((resolve) => {
    const mode = new LandscapeMode(host, "landscape-lake");
    host.holdCamera(lakeLandView());
    const seeds = initial ? seedStrokes(initial) : [];
    const strokes: PaintStroke[] = [...seeds];
    let current: PaintStroke | null = null;
    let tool: "normal" | "wide" | "erase" = "wide";
    let fitted: LakeMask | null = null;
    const pointer = new Map<number, true>();

    const paintB = mode.button("landscape-brush", "Water", "みず");
    const wideB = mode.button("landscape-brush-wide", "Wide", "ふとい");
    const eraseB = mode.button("landscape-erase", "Erase", "けしゴム");
    const undoB = mode.button("landscape-undo", "Undo", "もどす");
    const clearB = mode.button("landscape-clear", "Clear", "ぜんぶ けす");
    const cancelB = mode.button("landscape-cancel", "Cancel", "やめる");
    const doneB = mode.button("landscape-done", "Done", "できた", true);
    const againB = mode.button("landscape-again", "Draw again", "かきなおす");
    const okB = mode.button("landscape-ok", "Make the lake!", "みずうみを つくる！", true);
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
      mode.bar.replaceChildren(...drawing);
      setTool(tool === "erase" ? "wide" : tool);
    }

    const zone = (pen: CanvasRenderingContext2D) => {
      const corners = [[LAKE_ZONE.minX, LAKE_ZONE.minZ], [LAKE_ZONE.maxX, LAKE_ZONE.minZ], [LAKE_ZONE.maxX, LAKE_ZONE.maxZ], [LAKE_ZONE.minX, LAKE_ZONE.maxZ]]
        .map(([x, z]) => mode.toScreen(x, z));
      pen.save();
      pen.fillStyle = "rgba(255,255,255,0.16)";
      pen.strokeStyle = "rgba(255,255,255,0.5)";
      pen.setLineDash([10, 8]);
      pen.lineWidth = 2;
      pen.beginPath();
      corners.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y));
      pen.closePath();
      pen.fill();
      pen.stroke();
      pen.restore();
    };

    mode.render = () => {
      mode.clear();
      const pen = mode.pen;
      if (!fitted) {
        zone(pen);
        mode.label((FARM.minX + FARM.maxX) / 2, FARM.maxZ + 1.2, "Farm", "はたけ");
        mode.label((LAKE_ZONE.minX + LAKE_ZONE.maxX) / 2, LAKE_ZONE.minZ + 1.6, "The lake goes here", "ここに みずうみ");
      }
      pen.save();
      for (const stroke of current ? [...strokes, current] : strokes) {
        pen.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over";
        mode.line(stroke.points, stroke.r * 2, stroke.erase ? "#000" : WATER, stroke.erase ? 1 : fitted ? 0.3 : 0.82);
      }
      pen.restore();
      if (fitted) {
        // The lake it will become, cell by cell on the land.
        pen.save();
        pen.globalAlpha = 0.8;
        pen.fillStyle = "#3f8fb8";
        const m = fitted;
        for (let r = 0; r < m.rows; r++) for (let c = 0; c < m.cols; c++) {
          if (!m.at(c, r)) continue;
          const x0 = m.params.origin[0] + c * m.cell, z0 = m.params.origin[1] + r * m.cell;
          const quad = [mode.toScreen(x0, z0), mode.toScreen(x0 + m.cell, z0), mode.toScreen(x0 + m.cell, z0 + m.cell), mode.toScreen(x0, z0 + m.cell)];
          pen.beginPath();
          quad.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y));
          pen.closePath();
          pen.fill();
          // Seal hairline gaps between neighbouring cells.
          pen.strokeStyle = "#3f8fb8"; pen.lineWidth = 1; pen.stroke();
        }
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
    });
    mode.canvas.addEventListener("pointermove", (e) => {
      if (!current || !pointer.has(e.pointerId)) return;
      const p = mode.toGround(e.clientX, e.clientY);
      const last = current.points[current.points.length - 1];
      if (p && Math.hypot(p.x - last.x, p.z - last.z) > 0.2) current.points.push(p);
    });
    const end = (e: PointerEvent) => {
      if (!pointer.delete(e.pointerId)) return;
      if (current?.points.length) strokes.push(current);
      current = null;
    };
    mode.canvas.addEventListener("pointerup", end);
    mode.canvas.addEventListener("pointercancel", end);

    function finish(result: { art: Art; params: LakeParams } | null) {
      mode.close();
      resolve(result);
    }
    let fittedParams: LakeParams | null = null;
    paintB.addEventListener("click", () => setTool("normal"));
    wideB.addEventListener("click", () => setTool("wide"));
    eraseB.addEventListener("click", () => setTool("erase"));
    undoB.addEventListener("click", () => { if (strokes.length > seeds.length) strokes.pop(); });
    clearB.addEventListener("click", () => { strokes.length = 0; });
    cancelB.addEventListener("click", () => finish(null));
    doneB.addEventListener("click", () => {
      const fit = fitLake(liveDabs(strokes, null));
      if (!fit.ok) {
        if (fit.reason === "empty") mode.showTip("Paint the lake in the bright area!", "あかるい ところに みずうみを かこう！", true);
        else mode.showTip("Make it bigger! We want to swim!", "もっと おおきく！ およぎたいな！", true);
        return;
      }
      fittedParams = fit.params;
      fitted = decodeLake(fit.params);
      mode.bar.replaceChildren(...checking);
      mode.setMode("check", "Your lake", "きみの みずうみ");
      mode.showTip("This is your lake. Make it?", "これが きみの みずうみだよ。つくる？");
    });
    againB.addEventListener("click", () => { strokes.length = 0; strokes.push(...seeds); showDrawing(); });
    okB.addEventListener("click", () => { if (fittedParams) finish({ art: lakeArt(strokes), params: fittedParams }); });

    showDrawing();
    if (seeds.length) {
      mode.instruct("Make the lake bigger!", "みずうみを おおきく しよう！");
      mode.showTip("Paint more water next to your lake!", "みずうみの となりに もっと みずを かこう！");
    } else {
      mode.instruct("Draw a lake!", "みずうみを かこう！");
      mode.showTip("Paint the lake next to the farm. Any shape!", "はたけの となりに みずうみを かこう。どんな かたちでも いいよ！");
    }
  });
}
