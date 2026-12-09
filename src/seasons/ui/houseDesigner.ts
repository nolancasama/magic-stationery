import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import type { Art } from "../../draw/art.ts";
import { DEFAULT_WIDTH, drawingBounds, type Drawing } from "../../draw/drawing.ts";
import { silhouette } from "../../draw/silhouette.ts";
import type { Game } from "../../game/game.ts";
import { shopMenu } from "../../game/toys/shopMenu.ts";
import { rdp } from "../../recognition/strokes.ts";
import { h } from "../../ui/dom.ts";
import type { DrawingProblem } from "../../ui/drawPanel.ts";
import type { Spot } from "../../world/areas/room.ts";
import { buildHouse, checkHouse, type HouseModel, type HouseParts, type HouseProblem } from "../gen/house.ts";
import { bounds, houseProfile } from "../gen/houseFit.ts";
import { SEASON_PALETTE, type Season } from "../gen/season.ts";

const STEPS = ["walls", "roof", "door", "windows"] as const;
type Step = typeof STEPS[number];
type Draft = Partial<Record<Step, Drawing>>;
type Frame = { width: number; height: number };
type ProblemCode = HouseProblem["code"] | "roof" | "windows";

const PROMPTS = {
  walls: ["Walls", "Draw a big house!", "おおきな いえの かべを かこう！"],
  roof: ["Roof", "Draw a roof!", "やねを かこう！"],
  door: ["Door", "Draw a door!", "ドアを かこう！"],
  windows: ["Windows", "Draw two windows!", "まどを ふたつ かこう！"]
} as const;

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

function houseParts(draft: Draft, frame: Frame): HouseParts {
  return {
    walls: partArt(draft.walls!, frame),
    roof: draft.roof ? partArt(draft.roof, frame) : null,
    door: draft.door ? partArt(draft.door, frame) : null,
    windows: draft.windows ? partArt(draft.windows, frame) : null
  };
}

function drawGuide(ctx: CanvasRenderingContext2D, width: number, height: number, step: Step, layers: Drawing[]) {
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
  } else if (step === "roof" || step === "door") {
    const wall = drawingBounds(layers[0]);
    const centre = (wall.minX + wall.maxX) / 2;
    if (step === "roof") {
      const eave = wall.minY + wall.h * 0.02;
      ctx.beginPath();
      ctx.moveTo(wall.minX - wall.w * 0.045, eave);
      ctx.lineTo(centre, Math.max(height * 0.05, eave - wall.h * 0.38));
      ctx.lineTo(wall.maxX + wall.w * 0.045, eave);
      ctx.closePath();
      ctx.stroke();
    } else {
      const doorWidth = wall.h * 0.31, doorHeight = wall.h * 0.61;
      ctx.strokeRect(centre - doorWidth / 2, wall.maxY - doorHeight - 1, doorWidth, doorHeight);
    }
  }
  ctx.restore();
}

export class HouseDesigner {
  private step: Step | "preview" | null = null;
  private guideLayers = 0;
  private angle = 0;
  private problem: ProblemCode | null = null;

  constructor(private readonly g: Game) {}

  state() {
    return this.step ? { step: this.step, guideLayers: this.guideLayers, problem: this.problem, angle: this.angle } : null;
  }

  async run(spot: Spot, season: Season, snow: number): Promise<{ parts: HouseParts; model: HouseModel } | null> {
    if (this.step) return null;
    const { draw } = this.g;
    const draft: Draft = {};
    let frame: Frame | null = null;
    let index = 0;
    try {
      for (;;) {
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
            draft[step] = draw.drawing;
            draw.cancel();
          }
        }, "← Back");
        if (index > 0) draw.veil.querySelector("[data-test=draw-close]")?.before(back);
        const result = await this.g.drawFree(spot, {
          title: `${label} · <span class="word">${en}</span>`, ja, say: en,
          guide: (ctx, width, height) => drawGuide(ctx, width, height, step, earlier.map((key) => draft[key]!)),
          initial: (width, height) => {
            const next = { width, height };
            if (frame && (frame.width !== width || frame.height !== height)) {
              for (const key of STEPS) if (draft[key]) draft[key] = fittedDraft(draft[key], frame, next);
            }
            frame = next;
            return draft[step] ?? { strokes: [] };
          },
          validate: (drawing) => this.validate(step, drawing, draft, frame!),
          confirmCancel: async () => true
        }, { celebrate: false }).finally(() => back.remove());
        if (!result) {
          if (!wentBack) return null;
          index--;
          continue;
        }
        draft[step] = result.drawing;
        if (step !== "windows") {
          index++;
          continue;
        }

        const parts = houseParts(draft, frame!);
        const model = buildHouse(parts);
        this.step = "preview";
        this.angle = Math.PI / 6;
        let choice: "build" | "revise" | null = null;
        try {
          model.setSeason(season, snow);
          choice = await this.preview(model, season);
          if (choice === "build") return { parts, model };
          if (choice === null) return null;
        } finally {
          model.group.removeFromParent();
          if (choice !== "build") model.dispose();
        }
      }
    } finally {
      this.step = null;
      this.g.markDrawingSaved();
    }
  }

  private validate(step: Step, drawing: Drawing, draft: Draft, frame: Frame): DrawingProblem | null {
    const { minX, minY, maxX, maxY, w, h } = drawingBounds(drawing);
    const reject = (code: ProblemCode, en: string, ja: string): DrawingProblem => {
      this.problem = code;
      return { en, ja, at: [minX + w / 2, minY + h / 2] };
    };
    const parts = houseParts({ ...draft, [step]: drawing }, frame);
    // A later layer may need its own revision after Back. Check the current assembly in order.
    if (step === "walls" || step === "roof") parts.door = null;
    if (step !== "windows") parts.windows = null;
    if (step === "walls") {
      if (w < 50 || h < 45 || !silhouette(parts.walls)?.closed) {
        return reject("noWalls", "Draw a big shape for the walls!", "かべを おおきな かたちで かこもう！");
      }
      const profile = houseProfile(parts);
      if (profile) {
        const wall = bounds(profile.walls);
        if (wall.right - wall.left > 4.55) return reject("noWalls", "Make the walls a little narrower!", "かべの はばを すこし せまく してね！");
      }
    }
    if (step === "roof") {
      const wall = drawingBounds(draft.walls!);
      const overlap = Math.min(wall.maxX, maxX) - Math.max(wall.minX, minX);
      if (w < 35 || h < 12 || overlap < wall.w * 0.55 || Math.abs(maxY - wall.minY) > wall.h * 0.17 || !silhouette(parts.roof!)) {
        return reject("roof", "Draw a roof on top of the walls!", "かべの うえに やねを かこう！");
      }
    }
    const result = checkHouse(parts);
    const problem = result.problems[0];
    if (problem) return reject(problem.code, problem.en, problem.ja);
    if (step === "windows" && result.windows.length === 0) {
      return reject("windows", "Draw the windows inside the walls!", "かべの なかに まどを かこう！");
    }
    this.problem = null;
    return null;
  }

  private async preview(model: HouseModel, season: Season) {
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
      const choice = shopMenu(this.g.ui, ["Your house!", "きみの いえ！"], [
        { value: "build" as const, test: "seasons-house-build", label: ["Build it!", "たてよう！"] },
        { value: "revise" as const, test: "seasons-house-revise", label: ["Change it", "かきなおす"] }
      ], { preview: canvas, cancel: false });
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
