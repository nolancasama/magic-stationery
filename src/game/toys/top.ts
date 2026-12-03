import type { Game } from "../game.ts";
import type { Design } from "../save.ts";
import { playStage, STAGE_HEIGHT, STAGE_WIDTH } from "../../ui/playStage.ts";
import { drawTop, topSprite } from "../../toys/toyArt.ts";

export const TOP_GOAL = 10;
const BEAT = 2.2;
const DECAY = 0.185;
const COOLDOWN = 0.46;

export interface TopState {
  phase: "ready" | "spinning" | "fallen" | "finished";
  seconds: number;
  speed: number;
  angle: number;
  cooldown: number;
}

export function newTop(): TopState {
  return { phase: "ready", seconds: 0, speed: 0, angle: 0, cooldown: 0 };
}

export function topTiming(seconds: number): boolean {
  const beatTime = seconds % BEAT;
  return beatTime >= 1.4 && beatTime <= 2.0;
}

export function stepTop(s: TopState, dt: number, press: boolean): TopState {
  if (s.phase === "ready") return press ? { ...s, phase: "spinning", speed: 1, cooldown: COOLDOWN } : s;
  if (s.phase !== "spinning") return s;
  let cooldown = Math.max(0, s.cooldown - dt);
  let speed = Math.max(0, s.speed - DECAY * dt);
  if (press && cooldown === 0) {
    speed = Math.min(1, speed + (topTiming(s.seconds) ? 0.48 : 0.025));
    cooldown = COOLDOWN;
  }
  const seconds = Math.min(TOP_GOAL, s.seconds + dt);
  const angle = (s.angle + speed * dt * 11) % (Math.PI * 2);
  const phase = speed === 0 ? "fallen" : seconds === TOP_GOAL ? "finished" : "spinning";
  return { phase, seconds, speed, angle, cooldown };
}

function drawTable(g: CanvasRenderingContext2D) {
  const table = () => {
    g.beginPath();
    g.ellipse(480, 288, 410, 124, 0, 0, Math.PI * 2);
  };
  g.fillStyle = "#e7eedf";
  g.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  g.fillStyle = "#c3d9d1";
  g.fillRect(0, 128, STAGE_WIDTH, 270);
  g.fillStyle = "#c8b68f";
  g.fillRect(0, 398, STAGE_WIDTH, 42);
  g.fillStyle = "#926b49";
  g.fillRect(254, 307, 27, 133);
  g.fillRect(675, 307, 27, 133);
  g.save();
  g.translate(0, 12);
  g.fillStyle = "#a17451";
  table();
  g.fill();
  g.restore();
  table();
  g.fillStyle = "#e5b878";
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = "#b486572f";
  g.lineWidth = 2;
  for (let y = 175; y < 438; y += 17) {
    g.beginPath();
    g.moveTo(58, y);
    g.bezierCurveTo(316, y + 11, 594, y - 9, 910, y + 3);
    g.stroke();
  }
  g.restore();
}

export function playTop(game: Game, design: Design, confirmStop?: () => Promise<boolean>) {
  const sprite = topSprite(design);
  let s = newTop();
  return playStage(game, {
    kind: "top",
    confirmStop,
    title: { en: "Spinning Top", ja: "こまを まわそう" },
    instruction: { en: "Press Space or click to spin. Press again when the ring turns green!",
      ja: "スペースキーか クリックで まわそう。わっかが みどりに なったら、もういちど おしてね！" },
    keys: ["Space"],
    retry: () => { s = newTop(); },
    state: () => ({ ...s, timing: s.phase === "spinning" && topTiming(s.seconds) }),
    status: () => {
      switch (s.phase) {
        case "ready": return { en: "Let's try!", ja: "やってみよう！" };
        case "fallen": return { en: "Almost! Try again?", ja: "おしい！ もういちど？" };
        case "finished": return { en: "It spun for 10 seconds!", ja: "10びょう まわったよ！" };
        default: return { en: "Keep it spinning for 10 seconds!", ja: "10びょう まわそう！" };
      }
    },
    update: (dt, input) => {
      s = stepTop(s, dt, input.pressed("Space") || input.pressed("Pointer"));
      if (s.phase === "finished") return { seconds: s.seconds };
    },
    draw: (g) => {
      drawTable(g);
      const running = s.phase === "spinning";
      const good = running && topTiming(s.seconds);
      g.fillStyle = "#96613946";
      g.beginPath();
      g.ellipse(480, 317, 64, 18, 0, 0, Math.PI * 2);
      g.fill();
      const radius = running ? 130 - 40 * (s.seconds % BEAT / BEAT) : 111;
      g.strokeStyle = good ? "#287a50" : "#fbf0ca";
      g.lineWidth = good ? 8 : 5;
      g.beginPath();
      g.ellipse(480, 317, radius, radius * 0.32, 0, 0, Math.PI * 2);
      g.stroke();
      const tilt = s.phase === "fallen" ? 1.17 : running ? (1 - s.speed) * 0.59 * Math.sin(s.angle * 0.84) : 0;
      drawTop(g, sprite, 480, 316, 210, s.angle, tilt, 0.58);
      const progress = s.seconds / TOP_GOAL;
      g.font = "bold 26px sans-serif";
      g.textAlign = "left";
      g.fillStyle = "#2f3a66";
      g.fillText(`${s.seconds.toFixed(1)} / 10 s`, 42, 49);
      g.fillStyle = "#b9cec6";
      g.fillRect(42, 61, 180, 9);
      g.fillStyle = "#299466";
      g.fillRect(42, 61, 180 * progress, 9);
      if (good) {
        g.textAlign = "center";
        g.fillStyle = "#275744";
        g.fillText("Now!", 480, 386);
      }
    }
  }).result;
}
