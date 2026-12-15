import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artToDrawing, type Art } from "../../draw/art.ts";
import { DEFAULT_WIDTH, drawingBounds, type Drawing } from "../../draw/drawing.ts";
import type { Game } from "../../game/game.ts";
import { shopMenu, type ShopOption } from "../../game/toys/shopMenu.ts";
import { rdp } from "../../recognition/strokes.ts";
import { h } from "../../ui/dom.ts";
import type { DrawingProblem } from "../../ui/drawPanel.ts";
import type { Spot } from "../../world/areas/room.ts";
import { buildHouse, checkHouse, type HouseModel, type HouseParts, type HouseProblem } from "../gen/house.ts";
import { SEASON_PALETTE, type Season } from "../gen/season.ts";
import type { HouseDesign } from "../save.ts";

const STEPS = ["walls", "roof", "door", "windows"] as const;
type Step = typeof STEPS[number];
type Floors = 1 | 2 | 3;
type Draft = Partial<Record<Step, Drawing>>;
type Frame = { width: number; height: number };

const PROMPTS = {
  walls: ["Walls", "Draw the walls.", "いえの かべを かこう！"],
  roof: ["Roof", "Draw a roof.", "やねを かこう！"],
  door: ["Door", "Draw a door.", "ドアを かこう！"],
  windows: ["Windows", "Draw windows.", "まどを かこう！"]
} as const;

const REVISIONS: readonly ShopOption<Step>[] = [
  { value: "walls", test: "seasons-house-revise-walls", label: ["Edit walls", "かべを かきなおす"] },
  { value: "roof", test: "seasons-house-revise-roof", label: ["Edit roof", "やねを かきなおす"] },
  { value: "door", test: "seasons-house-revise-door", label: ["Edit door", "ドアを かきなおす"] },
  { value: "windows", test: "seasons-house-revise-windows", label: ["Edit windows", "まどを かきなおす"] }
];

/** House parts use the same paper coordinates. Cropping each layer would move the openings. */
function partArt(drawing: Drawing, frame: Frame): Art {
  const strokes = drawing.strokes.map(({ color, points, width }) => ({
    c: color, p: (points.length > 2 ? rdp(points, 0.6) : points).flat(), w: width
  }));
  const art: Art = { w: Math.ceil(frame.width), h: Math.ceil(frame.height), lw: DEFAULT_WIDTH, strokes };
  if (drawing.fills?.length) art.fills = drawing.fills.map(({ x, y, color }) => ({ x, y, c: color }));
  return art;
}

function fittedDraft(drawing: Drawing, old: Frame, next: Frame): Drawing {
  const scale = Math.min(next.width / old.width, next.height / old.height);
  const offsetX = (next.width - old.width * scale) / 2;
  const offsetY = (next.height - old.height * scale) / 2;
  return {
    strokes: drawing.strokes.map(({ color, points, width }) => ({
      color, width: (width ?? DEFAULT_WIDTH) * scale,
      points: points.map(([x, y]) => [x * scale + offsetX, y * scale + offsetY])
    })),
    fills: drawing.fills?.map(({ color, x, y }) => ({ color, x: x * scale + offsetX, y: y * scale + offsetY }))
  };
}

function houseParts(draft: Draft, frame: Frame, through: Step = "windows"): HouseParts {
  const last = STEPS.indexOf(through);
  return {
    walls: partArt(draft.walls!, frame),
    roof: last >= 1 && draft.roof ? partArt(draft.roof, frame) : null,
    door: last >= 2 && draft.door ? partArt(draft.door, frame) : null,
    windows: last >= 3 && draft.windows ? partArt(draft.windows, frame) : null
  };
}

function drawGuide(ctx: CanvasRenderingContext2D, width: number, height: number, step: Step, layers: Drawing[], floors: Floors) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = 0.35;
  for (const drawing of layers) for (const stroke of drawing.strokes) {
    ctx.strokeStyle = ctx.fillStyle = stroke.color;
    ctx.lineWidth = stroke.width ?? DEFAULT_WIDTH;
    ctx.beginPath();
    if (stroke.points.length === 1) {
      const [x, y] = stroke.points[0];
      ctx.arc(x, y, ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      stroke.points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.stroke();
    }
  }
  ctx.strokeStyle = "#8476a2";
  ctx.globalAlpha = 0.30;
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 9]);
  if (step === "walls") {
    const wallHeight = height * 0.5;
    const wallWidth = Math.min(width * 0.65, wallHeight * 1.42);
    ctx.strokeRect((width - wallWidth) / 2, height * 0.36, wallWidth, wallHeight);
    for (let floor = 1; floor < floors; floor++) {
      const y = height * 0.36 + wallHeight * floor / floors;
      ctx.beginPath(); ctx.moveTo((width - wallWidth) / 2, y); ctx.lineTo((width + wallWidth) / 2, y); ctx.stroke();
    }
  } else {
    const wall = drawingBounds(layers[0]);
    const centre = (wall.minX + wall.maxX) / 2;
    if (step === "roof") {
      const eave = wall.minY + wall.h * 0.02;
      ctx.beginPath();
      ctx.moveTo(wall.minX - wall.w * 0.045, eave);
      ctx.lineTo(centre, Math.max(height * 0.05, eave - wall.h * 0.38));
      ctx.lineTo(wall.maxX + wall.w * 0.045, eave);
      ctx.stroke();
    } else if (step === "door") {
      const doorWidth = Math.min(wall.w * 0.34, wall.h * 0.31), doorHeight = wall.h * 0.61 / floors;
      ctx.strokeRect(centre - doorWidth / 2, wall.maxY - doorHeight - 1, doorWidth, doorHeight);
    } else {
      const side = Math.min(wall.h * 0.24, wall.w * 0.20);
      for (const x of [wall.minX + wall.w * 0.24, wall.maxX - wall.w * 0.24]) {
        ctx.strokeRect(x - side / 2, wall.minY + wall.h * 0.23, side, side);
      }
    }
  }
  ctx.restore();
}

export class HouseDesigner {
  private step: Step | "preview" | "floors" | null = null;
  private floors: Floors = 1;
  private guideLayers = 0;
  private angle = 0;
  private problem: HouseProblem["code"] | null = null;

  constructor(private readonly g: Game) {}

  state() {
    return this.step ? { step: this.step, floors: this.floors, guideLayers: this.guideLayers, problem: this.problem, angle: this.angle } : null;
  }

  async run(spot: Spot, season: Season, snow: number, saved?: HouseDesign["parts"], savedFloors: Floors = 1): Promise<{ parts: HouseParts; model: HouseModel; floors: Floors } | null> {
    if (this.step) return null;
    const { draw } = this.g;
    this.floors = savedFloors;
    const draft: Draft = {};
    const savedFrame: Frame = { width: 0, height: 0 };
    for (const step of STEPS) {
      const art = saved?.[step];
      if (!art) continue;
      const drawing = artToDrawing(art);
      for (const stroke of drawing.strokes) stroke.width ??= art.lw;
      draft[step] = drawing;
      savedFrame.width = Math.max(savedFrame.width, art.w);
      savedFrame.height = Math.max(savedFrame.height, art.h);
    }
    let frame: Frame | null = savedFrame.width > 0 ? savedFrame : null;
    let index = 0;
    let revising = false;
    let savedPreview: HouseParts | null = null;
    if (saved?.walls && saved.roof && saved.door && saved.windows) {
      const parts = { walls: saved.walls, roof: saved.roof, door: saved.door, windows: saved.windows, floors: this.floors };
      if (checkHouse(parts).ok) {
        savedPreview = parts;
        index = STEPS.length;
      }
    }
    try {
      if (!savedPreview) {
        const chosen = await this.chooseFloors();
        if (!chosen) return null;
        this.floors = chosen;
      }
      for (;;) {
        if (index === STEPS.length) {
          const parts = savedPreview ?? { ...houseParts(draft, frame!), floors: this.floors };
          const model = buildHouse(parts);
          this.step = "preview";
          this.guideLayers = 0;
          this.problem = null;
          this.angle = Math.PI / 6;
          let choice: "build" | "floors" | Step | null = null;
          try {
            model.setSeason(season, snow);
            choice = await this.preview(model, season, !!saved);
            if (choice === "build") return { parts, model, floors: this.floors };
            if (choice === null) return null;
          } finally {
            model.group.removeFromParent();
            if (choice !== "build") model.dispose();
          }
          if (choice === "floors") {
            const chosen = await this.chooseFloors();
            if (chosen && chosen !== this.floors) {
              // Uniformly refit all layers together, retaining their alignment and proportions.
              const ratios = [1, 1.7, 2.3];
              let scale = ratios[this.floors - 1] / ratios[chosen - 1];
              if (frame) {
                // Keep every layer on the paper when enlarging; use one transform for all of them.
                for (const key of STEPS) if (draft[key]?.strokes.length) {
                  const box = drawingBounds(draft[key]!);
                  const extentX = Math.max(Math.abs(box.minX - frame.width / 2), Math.abs(box.maxX - frame.width / 2));
                  const extentY = Math.max(Math.abs(box.minY - frame.height / 2), Math.abs(box.maxY - frame.height / 2));
                  if (extentX) scale = Math.min(scale, frame.width / 2 / extentX);
                  if (extentY) scale = Math.min(scale, frame.height / 2 / extentY);
                }
                for (const key of STEPS) if (draft[key]) {
                  const drawing = draft[key]!;
                  const x = frame.width * (1 - scale) / 2, y = frame.height * (1 - scale) / 2;
                  draft[key] = {
                    strokes: drawing.strokes.map((stroke) => ({ ...stroke, width: (stroke.width ?? DEFAULT_WIDTH) * scale,
                      points: stroke.points.map(([px, py]) => [px * scale + x, py * scale + y]) })),
                    fills: drawing.fills?.map((fill) => ({ ...fill, x: fill.x * scale + x, y: fill.y * scale + y }))
                  };
                }
              }
              this.floors = chosen;
              savedPreview = null;
            }
            continue;
          }
          index = STEPS.indexOf(choice);
          revising = true;
          continue;
        }
        const step = STEPS[index];
        const earlier = STEPS.slice(0, index);
        this.step = step;
        this.guideLayers = earlier.length;
        this.problem = null;
        const [label, en, ja] = PROMPTS[step];
        let wentBack = false;
        const back = h("button", {
          class: "tool", type: "button", "data-test": "seasons-house-back", style: { height: "38px" },
          onclick: () => {
            audio.click();
            wentBack = true;
            if (!revising) draft[step] = draw.drawing;
            draw.cancel();
          }
        }, revising ? "← Preview" : "← Back");
        if (index > 0 || revising) draw.veil.querySelector("[data-test=draw-close]")?.before(back);
        const result = await this.g.drawFree(spot, {
          title: `${label} · <span class="word">${en}</span>`, ja, say: en,
          shapes: true, eraser: true,
          guide: (ctx, width, height) => drawGuide(ctx, width, height, step, earlier.map((key) => draft[key]!), this.floors),
          initial: (width, height) => {
            const next = { width, height };
            if (frame && (frame.width !== width || frame.height !== height)) {
              for (const key of STEPS) if (draft[key]) draft[key] = fittedDraft(draft[key], frame, next);
            }
            frame = next;
            return draft[step] ?? { strokes: [] };
          },
          validate: (drawing) => this.validate(step, drawing, draft, frame!, revising),
          confirmCancel: async () => true
        }, { celebrate: false }).finally(() => back.remove());
        if (!result) {
          if (!wentBack) return null;
          index = revising ? STEPS.length : index - 1;
          continue;
        }
        draft[step] = result.drawing;
        savedPreview = null;
        index = revising ? STEPS.length : index + 1;
      }
    } finally {
      this.step = null;
      this.g.markDrawingSaved();
    }
  }

  private validate(step: Step, drawing: Drawing, draft: Draft, frame: Frame, revising: boolean): DrawingProblem | null {
    const parts = { ...houseParts({ ...draft, [step]: drawing }, frame, revising ? "windows" : step), floors: this.floors };
    const problem = checkHouse(parts).problems[0];
    this.problem = problem?.code ?? null;
    if (!problem) return null;
    const { minX, minY, w, h } = drawingBounds(drawing);
    return { en: problem.en, ja: problem.ja, at: [minX + w / 2, minY + h / 2] };
  }

  private async chooseFloors(): Promise<Floors | null> {
    this.step = "floors";
    const picture = (floors: Floors) => {
      const canvas = h("canvas", { width: 80, height: 72, "aria-hidden": "true", style: { width: "80px", height: "72px" } });
      const ctx = canvas.getContext("2d")!;
      const top = 55 - floors * 14;
      ctx.strokeStyle = "#655371"; ctx.lineWidth = 2.5;
      ctx.strokeRect(17, top, 46, 55 - top);
      ctx.beginPath(); ctx.moveTo(13, top); ctx.lineTo(40, top - 10); ctx.lineTo(67, top); ctx.stroke();
      for (let i = 1; i < floors; i++) { ctx.beginPath(); ctx.moveTo(17, top + i * 14); ctx.lineTo(63, top + i * 14); ctx.stroke(); }
      ctx.strokeRect(35, 46, 10, 9);
      return canvas;
    };
    return shopMenu<Floors>(this.g.ui, ["How many floors?", "なんかいだてに する？"], ([1, 2, 3] as Floors[]).map((floors) => ({
      value: floors, test: `seasons-house-floors-${floors}`,
      label: [["One floor", "1階建て"], ["Two floors", "2階建て"], ["Three floors", "3階建て"]][floors - 1] as [string, string],
      current: floors === this.floors, picture: picture(floors)
    })), { cancel: ["Cancel", "キャンセル"] });
  }

  private async preview(model: HouseModel, season: Season, renovation: boolean) {
    const width = 480, height = 288;
    const canvas = h("canvas", {
      width, height, tabindex: 0,
      "data-test": "seasons-house-preview", "aria-label": "House preview. Use the arrow keys to turn.",
      style: { width: "100%", height: "auto", borderRadius: "14px", display: "block", touchAction: "none", cursor: "grab" }
    });
    const paint = canvas.getContext("2d")!;
    const image = paint.createImageData(width, height);
    const pixels = new Uint8Array(image.data.length);
    const target = new THREE.WebGLRenderTarget(width, height);
    const { renderer } = this.g.engine;
    const scene = new THREE.Scene();
    const palette = SEASON_PALETTE[season];
    scene.background = new THREE.Color(palette.sky);
    scene.add(new THREE.HemisphereLight("#fff9e9", "#a2b9a6", 2.1), model.group);
    const sun = new THREE.DirectionalLight("#fff3df", 1.6);
    sun.position.set(-4, 8, 8);
    scene.add(sun);
    const bounds = new THREE.Box3().setFromObject(model.group);
    const centre = bounds.getCenter(new THREE.Vector3());
    const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius * 1.16;
    const wide = radius * width / height;
    const camera = new THREE.OrthographicCamera(-wide, wide, radius, -radius, 0.1, radius * 10);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(radius * 1.18, 40), new THREE.MeshLambertMaterial({ color: palette.ground }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(centre.x, -0.03, centre.z);
    scene.add(ground);
    let scheduled = 0;
    const draw = () => {
      scheduled = 0;
      camera.position.set(Math.sin(this.angle) * radius * 3, radius * 1.08, Math.cos(this.angle) * radius * 3).add(centre);
      camera.lookAt(centre);
      const previous = renderer.getRenderTarget();
      try {
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.readRenderTargetPixels(target, 0, 0, width, height, pixels);
      } finally {
        renderer.setRenderTarget(previous);
      }
      const stride = width * 4;
      for (let y = 0; y < height; y++) {
        const from = (height - 1 - y) * stride;
        const to = y * stride;
        for (let x = 0; x < stride; x += 4) {
          for (let channel = 0; channel < 3; channel++) image.data[to + x + channel] = SRGB[pixels[from + x + channel]];
          image.data[to + x + 3] = 255;
        }
      }
      paint.putImageData(image, 0, 0);
    };
    const turn = (angle: number) => {
      this.angle += angle;
      if (!scheduled) scheduled = requestAnimationFrame(draw);
    };
    let lastX = 0;
    canvas.addEventListener("pointerdown", (e) => {
      lastX = e.clientX;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!canvas.hasPointerCapture(e.pointerId)) return;
      turn((lastX - e.clientX) * 0.014);
      lastX = e.clientX;
    });
    canvas.addEventListener("keydown", (e) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      e.preventDefault();
      turn(e.key === "ArrowLeft" ? -Math.PI / 8 : Math.PI / 8);
    });
    const turnButton = (label: string, icon: string, direction: number) => h("button", {
      type: "button", "aria-label": label, style: { minWidth: "44px" },
      onclick: () => { audio.click(); turn(direction * Math.PI / 8); }
    }, icon);
    try {
      draw();
      const choice = shopMenu<"build" | "floors" | Step>(this.g.ui, ["Your house!", "きみの いえ！"], [
        { value: "build", test: "seasons-house-build", label: renovation ? ["Save changes", "へんこうを ほぞん"] : ["Build it!", "たてよう！"] },
        { value: "floors", test: "seasons-house-revise-floors", label: ["Change floors", "かいすうを かえる"] },
        ...REVISIONS
      ], { preview: canvas, cancel: ["Cancel", "キャンセル"] });
      const dialog = canvas.closest("dialog")!;
      dialog.style.width = "min(640px, calc(100vw - 32px))";
      const viewer = h("div", {
        style: { display: "grid", gridTemplateColumns: "auto minmax(0, 480px) auto", alignItems: "center", gap: "8px", margin: "0 auto 16px", justifyContent: "center" }
      });
      canvas.before(viewer);
      viewer.append(turnButton("Turn left", "←", -1), canvas, turnButton("Turn right", "→", 1));
      return await choice;
    } finally {
      cancelAnimationFrame(scheduled);
      ground.geometry.dispose();
      ground.material.dispose();
      target.dispose();
    }
  }
}

const SRGB = Uint8Array.from({ length: 256 }, (_, i) => {
  const linear = i / 255;
  return Math.round((linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055) * 255);
});
