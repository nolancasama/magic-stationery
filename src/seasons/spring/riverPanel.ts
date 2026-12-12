import { artFromDrawing, type Art } from "../../draw/art.ts";
import type { Game } from "../../game/game.ts";
import { h } from "../../ui/dom.ts";
import { BUS_STOP, FARM, FARMER_START, LAND, MAIN_ROAD, RIVER_SPINE } from "../layout.ts";
import type { RiverParams, XZ } from "./api.ts";
import { corridorAt, fitRiver, RiverShape, stationS } from "./river.ts";

/** World area shown on the map (a little beyond the land so the entry and exit read). */
const MAP = { minX: LAND.minX - 2, maxX: LAND.maxX + 4, minZ: LAND.minZ - 5, maxZ: MAIN_ROAD.maxZ + 1.5 };
const W = 840, H = Math.round(W * (MAP.maxZ - MAP.minZ) / (MAP.maxX - MAP.minX));

const toCanvas = (x: number, z: number) => [(x - MAP.minX) / (MAP.maxX - MAP.minX) * W, (z - MAP.minZ) / (MAP.maxZ - MAP.minZ) * H] as const;
const toWorld = (cx: number, cy: number): XZ => ({ x: MAP.minX + cx / W * (MAP.maxX - MAP.minX), z: MAP.minZ + cy / H * (MAP.maxZ - MAP.minZ) });

const CSS = `
.river-panel { position: absolute; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center;
  background: rgba(30, 44, 40, 0.42); }
.river-card { background: var(--panel, #fffaf0); border-radius: 22px; box-shadow: var(--shadow); padding: 12px 14px 14px;
  display: flex; flex-direction: column; gap: 8px; max-width: calc(100vw - 24px); }
.river-card h2 { margin: 0; font-size: 22px; text-align: center; }
.river-card h2 small { display: block; font-size: 14px; color: var(--ink-soft, #6b6155); font-weight: 700; }
.river-card canvas { width: min(${W}px, calc(100vw - 52px), calc((100vh - 170px) * ${(W / H).toFixed(3)})); aspect-ratio: ${W} / ${H};
  border-radius: 14px; touch-action: none; cursor: crosshair; background: #a8c98a; }
.river-row { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
.river-row button { min-height: 46px; min-width: 104px; border-radius: 14px; font-weight: 800; font-size: 16px; }
.river-row button small { display: block; font-size: 12px; font-weight: 700; }
.river-row .primary { background: #3d8ea0; color: #fff; }
.river-tip { text-align: center; font-weight: 800; color: #9a3d2e; min-height: 20px; }
`;

function hillsAndLand(g: CanvasRenderingContext2D, corridor: boolean) {
  g.fillStyle = "#a9cb8a";
  g.fillRect(0, 0, W, H);
  // Hills along the top: the river comes from them.
  g.fillStyle = "#87a873";
  g.beginPath(); g.moveTo(0, 0);
  for (let x = 0; x <= W; x += 20) g.lineTo(x, 26 + Math.sin(x * 0.02) * 12 + Math.sin(x * 0.051) * 6);
  g.lineTo(W, 0); g.fill();
  // Soft meadow patches.
  g.fillStyle = "#b6d494";
  for (const [x, z, r] of [[-18, -14, 5], [-9, -4, 4], [-2, -18, 4], [16, -3, 3]] as const) {
    const [cx, cy] = toCanvas(x, z); g.beginPath(); g.ellipse(cx, cy, r * W / 62, r * W / 80, 0, 0, Math.PI * 2); g.fill();
  }
  if (corridor) {
    g.save();
    g.globalAlpha = 0.18;
    g.strokeStyle = "#3d8ea0";
    g.lineCap = g.lineJoin = "round";
    const [ax] = toCanvas(0, 0), [bx] = toCanvas(1, 0);
    const scale = bx - ax;
    // Corridor band: the spine drawn thick, width = 2 × corridor + river.
    for (let i = 0; i + 1 < RIVER_SPINE.length; i++) {
      const [x1, z1] = RIVER_SPINE[i], [x2, z2] = RIVER_SPINE[i + 1];
      const [c1x, c1y] = toCanvas(x1, z1), [c2x, c2y] = toCanvas(x2, z2);
      const s = stationS(Math.min(47, Math.max(0, i * 4)));
      g.lineWidth = (corridorAt(s) * 2 + 2.6) * scale;
      g.beginPath(); g.moveTo(c1x, c1y); g.lineTo(c2x, c2y); g.stroke();
    }
    g.restore();
  }
  // Farm: dry beds.
  const [fx, fy] = toCanvas(FARM.minX, FARM.minZ), [gx, gy] = toCanvas(FARM.maxX, FARM.maxZ);
  g.fillStyle = "#c9b48a"; g.fillRect(fx, fy, gx - fx, gy - fy);
  g.fillStyle = "#8d6d4f";
  for (let i = 0; i < 3; i++) g.fillRect(fx + 10, fy + (gy - fy) * (0.25 + i * 0.22), gx - fx - 28, 7);
  label(g, (fx + gx) / 2, fy - 10, "Farm", "はたけ");
  // Road and bus stop.
  const [, ry1] = toCanvas(0, MAIN_ROAD.minZ), [, ry2] = toCanvas(0, MAIN_ROAD.maxZ);
  g.fillStyle = "#9aa1a2"; g.fillRect(0, ry1, W, ry2 - ry1);
  g.fillStyle = "#e7e3cd";
  for (let x = 0; x < W; x += 46) g.fillRect(x, (ry1 + ry2) / 2 - 2, 22, 4);
  const [bx, by] = toCanvas(BUS_STOP.x, BUS_STOP.z + 2.2);
  g.fillStyle = "#52746f"; g.fillRect(bx - 16, by - 8, 32, 16);
  label(g, bx, by + 22, "Bus stop", "バスてい");
  // Farmer.
  const [px, py] = toCanvas(FARMER_START.x, FARMER_START.z);
  g.fillStyle = "#e7c06d"; g.beginPath(); g.arc(px, py - 4, 9, 0, Math.PI * 2); g.fill();
  g.fillStyle = "#6a8f4e"; g.fillRect(px - 6, py + 3, 12, 12);
  label(g, px, py + 30, "Farmer", "のうか");
  // Entry and exit arrows.
  const entry = RIVER_SPINE.find(([, z]) => z > MAP.minZ + 1) ?? RIVER_SPINE[0];
  arrow(g, ...toCanvas(entry[0], MAP.minZ + 0.6), 0, 1, "From the hills", "やまから");
  const exit = RIVER_SPINE.find(([x]) => x > MAP.maxX - 1) ?? RIVER_SPINE[RIVER_SPINE.length - 1];
  arrow(g, ...toCanvas(MAP.maxX - 2.2, exit[1]), 1, 0, "", "");
}

function label(g: CanvasRenderingContext2D, x: number, y: number, en: string, ja: string) {
  g.font = "bold 15px sans-serif"; g.textAlign = "center";
  g.lineWidth = 4; g.strokeStyle = "rgba(255,255,255,0.85)"; g.strokeText(`${en} ${ja}`, x, y);
  g.fillStyle = "#3b3128"; g.fillText(`${en} ${ja}`, x, y);
}

function arrow(g: CanvasRenderingContext2D, x: number, y: number, dx: number, dy: number, en: string, ja: string) {
  g.save();
  g.translate(x, y); g.rotate(Math.atan2(dy, dx));
  g.fillStyle = "#2f7f93";
  g.beginPath(); g.moveTo(14, 0); g.lineTo(-6, -11); g.lineTo(-6, 11); g.fill();
  g.restore();
  if (en) label(g, x + 70, y + 6, en, ja);
}

/** The overhead panel. Resolves with the drawing and its fitted shape, or null on Cancel. */
export function drawRiverPanel(g: Game): Promise<{ art: Art; params: RiverParams } | null> {
  return new Promise((resolve) => {
    const canvas = h("canvas", { width: W, height: H, "data-test": "seasons-river-canvas",
      "data-map": `${MAP.minX},${MAP.maxX},${MAP.minZ},${MAP.maxZ}` }) as HTMLCanvasElement;
    const tip = h("div", { class: "river-tip", "data-test": "seasons-river-tip" });
    const button = (test: string, en: string, ja: string, primary = false) =>
      h("button", { type: "button", "data-test": test, class: primary ? "primary" : "" }, en, h("small", { lang: "ja" }, ja)) as HTMLButtonElement;
    const cancel = button("seasons-river-cancel", "Cancel", "やめる");
    const undo = button("seasons-river-undo", "Undo", "もどす");
    const clear = button("seasons-river-clear", "Clear", "けす");
    const done = button("seasons-river-done", "Done", "できた", true);
    const accept = button("seasons-river-accept", "Make the river!", "かわを つくる！", true);
    const again = button("seasons-river-again", "Draw again", "かきなおす");
    const drawRow = h("div", { class: "river-row" }, cancel, undo, clear, done);
    const checkRow = h("div", { class: "river-row", hidden: true }, again, accept);
    const card = h("div", { class: "river-card", "data-test": "seasons-river-panel" },
      h("h2", {}, "Draw a river from the hills!", h("small", { lang: "ja" }, "やまから かわを かこう！")), canvas, tip, drawRow, checkRow);
    const panel = h("div", { class: "river-panel" }, h("style", {}, CSS), card);
    g.ui.append(panel);
    const pen = canvas.getContext("2d")!;
    const strokes: [number, number][][] = [];
    let current: [number, number][] | null = null;
    let fitted: { params: RiverParams } | null = null;

    function paint() {
      hillsAndLand(pen, !fitted);
      pen.lineCap = pen.lineJoin = "round";
      if (fitted) {
        const shape = new RiverShape(fitted.params);
        const [ax] = toCanvas(0, 0), [bx] = toCanvas(1, 0);
        pen.strokeStyle = "#3f8c98";
        pen.beginPath();
        shape.points.forEach((p, i) => { const [x, y] = toCanvas(p.x, p.z); if (i) pen.lineTo(x, y); else pen.moveTo(x, y); });
        pen.lineWidth = 2.7 * (bx - ax);
        pen.stroke();
        pen.globalAlpha = 0.35;
      }
      pen.strokeStyle = "#1f5f9e";
      pen.lineWidth = 9;
      for (const stroke of current ? [...strokes, current] : strokes) {
        pen.beginPath();
        stroke.forEach(([x, y], i) => i ? pen.lineTo(x, y) : pen.moveTo(x, y));
        if (stroke.length === 1) pen.lineTo(stroke[0][0] + 0.1, stroke[0][1]);
        pen.stroke();
      }
      pen.globalAlpha = 1;
    }

    const point = (e: PointerEvent): [number, number] => {
      const r = canvas.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H];
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (fitted) return;
      canvas.setPointerCapture(e.pointerId);
      current = [point(e)];
      tip.textContent = "";
      paint();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!current) return;
      const p = point(e), last = current[current.length - 1];
      if (Math.hypot(p[0] - last[0], p[1] - last[1]) > 2) { current.push(p); paint(); }
    });
    const end = () => { if (current) { strokes.push(current); current = null; paint(); } };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);

    function finish(result: { art: Art; params: RiverParams } | null) {
      panel.remove();
      resolve(result);
    }
    cancel.addEventListener("click", () => finish(null));
    undo.addEventListener("click", () => { strokes.pop(); paint(); });
    clear.addEventListener("click", () => { strokes.length = 0; paint(); });
    done.addEventListener("click", () => {
      const points: XZ[] = [];
      for (const stroke of strokes) {
        for (let i = 0; i < stroke.length; i++) {
          points.push(toWorld(...stroke[i]));
          // Fill long jumps between samples so fast strokes count everywhere they passed.
          const next = stroke[i + 1];
          if (next) for (let t = 0.25; t < 1; t += 0.25) points.push(toWorld(stroke[i][0] + (next[0] - stroke[i][0]) * t, stroke[i][1] + (next[1] - stroke[i][1]) * t));
        }
      }
      const fit = fitRiver(points);
      if (!fit.ok) {
        tip.textContent = "Draw one long river from the hills to the side! · やまから よこまで ながい かわを かこう！";
        g.hud.say("Draw one long river from the hills to the side!", "やまから よこまで ながい かわを かこう！");
        return;
      }
      fitted = { params: fit.params };
      drawRow.hidden = true;
      checkRow.hidden = false;
      tip.textContent = "";
      paint();
    });
    again.addEventListener("click", () => { fitted = null; strokes.length = 0; drawRow.hidden = false; checkRow.hidden = true; paint(); });
    accept.addEventListener("click", () => {
      if (!fitted) return;
      const art = artFromDrawing({ strokes: strokes.map((stroke) => ({ color: "#1f5f9e", points: stroke })) });
      finish({ art, params: fitted.params });
    });
    paint();
    g.hud.say("Draw a river from the hills!", "やまから かわを かこう！");
  });
}
