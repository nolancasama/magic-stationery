import type { Game } from "../game.ts";
import type { Design } from "../save.ts";
import { playStage, STAGE_HEIGHT, STAGE_WIDTH } from "../../ui/playStage.ts";
import { carSprite, drawCar } from "../../toys/toyArt.ts";

type Lane = 0 | 1;
interface Obstacle { at: number; lane: Lane; kind: "cone" | "puddle" }
// About 16.5 s clean, leaving room for mistakes within a short 15–20 s race.
export const RACE_LENGTH = 1800;
export const RIVAL_SPEED = 102;
export const MAX_SPEED = 110;
export const LAUNCH_SPEED = 55;
export const ACCELERATION = 110;
export const COAST_SPEED = 45;
export const BRAKING = 57;
export const HIT_SPEED_FRACTION = 0.45;
export const HIT_RECOVERY_SECONDS = 0.45;
export const RECOVERY_ACCELERATION = 140;
const LANE_RESPONSE = 9;
// Roughly two seconds between hazards: enough time to see and change lanes.
export const OBSTACLES: readonly Obstacle[] = [
  { at: 180, lane: 0, kind: "cone" }, { at: 390, lane: 1, kind: "puddle" },
  { at: 620, lane: 0, kind: "puddle" }, { at: 850, lane: 1, kind: "cone" },
  { at: 1080, lane: 1, kind: "puddle" }, { at: 1310, lane: 0, kind: "cone" },
  { at: 1550, lane: 1, kind: "cone" }
];

export interface CarState {
  phase: "ready" | "running" | "won" | "finished";
  seconds: number;
  distance: number;
  speed: number;
  lane: Lane;
  lanePosition: number;
  bump: number;
  nextObstacle: number;
}

export function newRace(): CarState {
  return { phase: "ready", seconds: 0, distance: 0, speed: 0, lane: 1, lanePosition: 1, bump: 0, nextObstacle: 0 };
}

export function stepRace(s: CarState, dt: number, accelerate: boolean, lane = s.lane): CarState {
  if (s.phase === "won" || s.phase === "finished") return s;
  const lanePosition = s.lanePosition + (lane - s.lanePosition) * Math.min(1, LANE_RESPONSE * dt);
  if (s.phase === "ready" && !accelerate) return { ...s, lane, lanePosition };
  const acceleration = s.bump > 0 ? RECOVERY_ACCELERATION : ACCELERATION;
  const startingSpeed = s.phase === "ready" ? LAUNCH_SPEED : s.speed;
  let speed = accelerate
    ? Math.min(MAX_SPEED, Math.max(COAST_SPEED, startingSpeed + dt * acceleration))
    : Math.max(Math.min(COAST_SPEED, s.speed), s.speed - dt * BRAKING);
  let bump = Math.max(0, s.bump - dt);
  const distance = Math.min(RACE_LENGTH, s.distance + speed * dt);
  let nextObstacle = s.nextObstacle;
  const obstacle = OBSTACLES[nextObstacle];
  if (obstacle && distance >= obstacle.at) {
    nextObstacle++;
    if (Math.abs(lanePosition - obstacle.lane) < 0.5) {
      speed *= HIT_SPEED_FRACTION;
      bump = HIT_RECOVERY_SECONDS;
    }
  }
  const seconds = s.seconds + dt;
  const phase = distance === RACE_LENGTH ? (seconds * RIVAL_SPEED < RACE_LENGTH ? "won" : "finished") : "running";
  return { phase, seconds, speed, distance, lane, lanePosition, bump, nextObstacle };
}

const PLAYER_X = 192;
const COURSE_SCALE = 1.55;
const laneY = (lane: number) => 210 + lane * 100;

function courseX(at: number, s: CarState) {
  return PLAYER_X + (at - s.distance) * COURSE_SCALE;
}

function drawTrack(g: CanvasRenderingContext2D, s: CarState) {
  g.fillStyle = "#b7e5f7";
  g.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  g.fillStyle = "#fff0a0";
  g.beginPath();
  g.arc(804, 74, 40, 0, Math.PI * 2);
  g.fill();
  // Distant hills move more slowly than the track to make space for the cars ahead.
  for (const [r, y, colour, parallax] of [
    [136, 215, "#aed2b0", 0.20], [94, 230, "#78b996", 0.34]
  ] as const) {
    g.fillStyle = colour;
    for (let x = -(s.distance * parallax % (r * 1.65)); x < STAGE_WIDTH + r; x += r * 1.65) {
      g.beginPath();
      g.ellipse(x, y, r, r * 0.82, 0, Math.PI, 0);
      g.fill();
    }
  }
  g.fillStyle = "#d8af76";
  g.fillRect(0, 111, STAGE_WIDTH, 232);
  g.fillStyle = "#586479";
  g.fillRect(0, 120, STAGE_WIDTH, 200);
  g.fillStyle = "#fcf0cf";
  g.fillRect(0, 120, STAGE_WIDTH, 4);
  g.fillRect(0, 316, STAGE_WIDTH, 4);
  for (let x = -(s.distance * COURSE_SCALE % 84); x < STAGE_WIDTH; x += 84) g.fillRect(x, 218, 48, 4);
  g.fillStyle = "#97ba7a";
  g.fillRect(0, 343, STAGE_WIDTH, 97);

  const finishX = courseX(RACE_LENGTH, s) + 58;
  if (finishX < STAGE_WIDTH + 40) {
    for (let row = 0; row < 12; row++) for (let col = 0; col < 2; col++) {
      g.fillStyle = (row + col) % 2 ? "#fdf9eb" : "#17273b";
      g.fillRect(finishX - 14 + col * 14, 124 + row * 16, 14, 16);
    }
    g.fillStyle = "#fff7da";
    g.font = "bold 20px sans-serif";
    g.textAlign = "center";
    g.fillText("FINISH", finishX, 106);
  }
}

function drawObstacle(g: CanvasRenderingContext2D, obstacle: Obstacle, x: number) {
  const y = laneY(obstacle.lane);
  if (obstacle.kind === "puddle") {
    g.fillStyle = "#48769b";
    g.beginPath();
    g.ellipse(x, y - 2, 29, 9, -0.05, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#9bd4ef";
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x - 16, y - 3);
    g.lineTo(x - 3, y - 4);
    g.moveTo(x + 4, y);
    g.lineTo(x + 18, y - 1);
    g.stroke();
    return;
  }
  g.fillStyle = "#ea8453";
  g.fillRect(x - 19, y - 5, 38, 7);
  g.beginPath();
  g.moveTo(x, y - 37);
  g.lineTo(x - 13, y - 5);
  g.lineTo(x + 13, y - 5);
  g.closePath();
  g.fill();
  g.fillStyle = "#fff4c5";
  g.beginPath();
  g.moveTo(x - 6, y - 23);
  g.lineTo(x + 6, y - 23);
  g.lineTo(x + 9, y - 15);
  g.lineTo(x - 9, y - 15);
  g.fill();
}

export function playCar(game: Game, design: Design, confirmStop?: () => Promise<boolean>) {
  const player = carSprite(design);
  const rival = carSprite({ art: { w: 1, h: 1, lw: 1, strokes: [] }, color: "#667dcc" });
  let s = newRace();
  return playStage(game, {
    kind: "car",
    confirmStop,
    title: { en: "Toy Car Race", ja: "おもちゃの くるまレース" },
    instruction: { en: "Hold Space or click and hold to go. ↑ ↓ or the upper / lower track to change lanes.",
      ja: "スペースキーか マウスを おしつづけて すすもう。↑ ↓ キーか コースの うえ・したを おして レーンを かえよう。" },
    keys: ["Space", "ArrowUp", "ArrowDown", "KeyW", "KeyS"],
    retry: () => { s = newRace(); },
    state: () => ({ ...s, nextObstacleLane: OBSTACLES[s.nextObstacle]?.lane }),
    status: () => {
      switch (s.phase) {
        case "ready": return { en: "Go!", ja: "スタート！" };
        case "won": return { en: "I win!", ja: "かったよ！" };
        case "finished": return { en: "Good race!", ja: "いい レースだったね！" };
        default: return s.bump ? { en: "Keep going!", ja: "そのまま すすもう！" } : { en: "Race to the finish!", ja: "ゴールまで はしろう！" };
      }
    },
    update: (dt, input) => {
      const tap = input.touches[0];
      let lane = s.lane;
      if (input.pressed("ArrowUp") || input.pressed("KeyW") || (tap && tap.y < 0.5)) lane = 0;
      if (input.pressed("ArrowDown") || input.pressed("KeyS") || (tap && tap.y >= 0.5)) lane = 1;
      s = stepRace(s, dt, input.held("Space") || input.held("Pointer") || input.pressed("Pointer"), lane);
      if (s.phase === "won" || s.phase === "finished") return { seconds: s.seconds, won: s.phase === "won" };
    },
    draw: (g) => {
      drawTrack(g, s);
      for (const ob of OBSTACLES) {
        const x = courseX(ob.at, s) + 58;
        if (x > -40 && x < STAGE_WIDTH + 40) drawObstacle(g, ob, x);
      }
      const rivalDistance = Math.min(RACE_LENGTH, s.seconds * RIVAL_SPEED);
      const rivalX = courseX(rivalDistance, s) - 92;
      g.globalAlpha = 0.55;
      drawCar(g, rival, rivalX, laneY(0) - 30, 118, rivalDistance / 12);
      g.globalAlpha = 1;
      const bounce = s.bump ? -24 * Math.sin(Math.PI * s.bump / HIT_RECOVERY_SECONDS) : 0;
      drawCar(g, player, PLAYER_X - 72, laneY(s.lanePosition) + bounce, 176, s.distance / 10);
      drawProgress(g, s.distance / RACE_LENGTH, rivalDistance / RACE_LENGTH);
    }
  }).result;
}

function drawProgress(g: CanvasRenderingContext2D, player: number, rival: number) {
  const x = 48, w = 588;
  g.fillStyle = "#ebf6fb";
  g.beginPath();
  g.roundRect(x - 18, 20, w + 36, 54, 14);
  g.fill();
  g.fillStyle = "#a8bbd0";
  g.fillRect(x, 45, w, 5);
  for (const [fraction, y, colour] of [[rival, 57, "#667dcc"], [player, 37, "#dc634e"]] as const) {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(x + fraction * w, y, 7, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#223455";
  g.font = "bold 19px sans-serif";
  g.textAlign = "left";
  g.fillText("⚑", x + w - 8, 41);
}
