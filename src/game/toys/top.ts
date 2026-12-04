import type { Game } from "../game.ts";
import type { Design } from "../save.ts";
import { playStage, STAGE_HEIGHT, STAGE_WIDTH } from "../../ui/playStage.ts";
import { drawTop, topSprite } from "../../toys/toyArt.ts";
import { CircularInput, newTop, stepTop, TOP_GOAL } from "./spinInput.ts";

const STATUS = {
  ready: { en: "Let's try!", ja: "やってみよう！" },
  spinning: { en: "Keep it spinning for 10 seconds!", ja: "10びょう まわそう！" },
  wobbling: { en: "It's wobbling! Keep spinning!", ja: "ぐらぐら してるよ！ まわしつづけよう！" },
  fallen: { en: "The top fell. Try again?", ja: "こまが たおれたよ。もういちど？" },
  finished: { en: "It spun for 10 seconds!", ja: "10びょう まわったよ！" }
};

function tableEdge(g: CanvasRenderingContext2D) {
  g.beginPath();
  g.ellipse(480, 288, 410, 124, 0, 0, Math.PI * 2);
}

function drawTable(g: CanvasRenderingContext2D) {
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
  tableEdge(g);
  g.fill();
  g.restore();
  tableEdge(g);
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
  const rotation = new CircularInput();
  const japanese = game.save.settings.japanese;
  let s = newTop();
  const wobbling = () => s.phase === "spinning" && s.momentum < 0.36;
  return playStage(game, {
    kind: "top",
    confirmStop,
    title: { en: "Spinning Top", ja: "こまを まわそう" },
    instruction: { en: "Trace circles on the dial or tap Space to keep spinning!",
      ja: "わっかを なぞるか、スペースキーを おして まわしつづけよう！" },
    keys: ["Space"],
    dial: {
      label: { en: "Spin dial", ja: "こまを まわす わっか" },
      sample: (x, y, seconds) => rotation.sample(x, y, seconds),
      reset: () => rotation.reset()
    },
    retry: () => { s = newTop(); },
    canRetry: () => s.phase === "fallen" || s.phase === "finished",
    state: () => ({ ...s, wobbling: wobbling() }),
    status: () => STATUS[wobbling() ? "wobbling" : s.phase],
    update: (dt, input) => {
      stepTop(s, dt, rotation.turnsPerSecond(performance.now() / 1000), input.pressed("Space"));
      if (s.phase === "finished") return { seconds: s.seconds };
    },
    draw: (g) => {
      drawTable(g);
      const running = s.phase === "spinning";
      g.fillStyle = "#96613946";
      g.beginPath();
      g.ellipse(414, 317, 64, 18, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = wobbling() ? "#a34f28" : "#fbf0ca";
      g.lineWidth = 5;
      g.beginPath();
      g.ellipse(414, 317, 111, 35, 0, 0, Math.PI * 2);
      g.stroke();
      const tilt = s.phase === "fallen" ? 1.17 : running ? (1 - s.momentum) ** 2 * 0.8 * Math.sin(s.seconds * 19) : 0;
      drawTop(g, sprite, 414, 316, 210, s.angle, tilt, 0.58);
      const progress = s.seconds / TOP_GOAL;
      g.font = "bold 26px sans-serif";
      g.textAlign = "left";
      g.fillStyle = "#2f3a66";
      g.fillText(`${s.seconds.toFixed(1)} / 10 s`, 42, 49);
      g.fillStyle = "#b9cec6";
      g.fillRect(42, 61, 180, 9);
      g.fillStyle = "#299466";
      g.fillRect(42, 61, 180 * progress, 9);
      g.textAlign = "center";
      g.fillStyle = "#2f3a66";
      g.fillText("Momentum", 758, 49);
      g.fillStyle = "#b9cec6";
      g.fillRect(665, 61, 186, 13);
      g.fillStyle = wobbling() ? "#a34f28" : "#299466";
      g.fillRect(665, 61, 186 * s.momentum, 13);
      if (japanese) {
        g.fillStyle = "#2f3a66";
        g.font = "bold 16px sans-serif";
        g.fillText("まわる ちから", 758, 96);
      }
    }
  }).result;
}
