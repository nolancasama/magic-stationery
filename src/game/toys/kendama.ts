import type { Game } from "../game.ts";
import type { Design } from "../save.ts";
import { playStage, STAGE_HEIGHT, STAGE_WIDTH } from "../../ui/playStage.ts";
import { kendamaSprite } from "../../toys/toyArt.ts";

export type KendamaChallenge = 1 | 2 | 3;
const TARGETS = ["bigCup", "smallCup", "spike"] as const;
export const CHALLENGE_NAMES = [
  { en: "Big Cup", ja: "おおざら" },
  { en: "Small Cup", ja: "こざら" },
  { en: "Spike", ja: "けんさき" }
] as const;
const CATCH_CENTER = 1.34;
const CATCH_RADIUS = [0.17, 0.125, 0.09];
const FLIGHT_SECONDS = 1.62;
const SETTLE_SECONDS = 0.17;
export const STRING_LENGTH = 224.5;

interface Point { x: number; y: number }

export interface KendamaState {
  phase: "ready" | "flying" | "missed" | "settling" | "caught";
  seconds: number;
  elapsed: number;
  earlyPress: boolean;
  catchAt: number;
}

export function newKendama(): KendamaState {
  return { phase: "ready", seconds: 0, elapsed: 0, earlyPress: false, catchAt: 0 };
}

export function kendamaTiming(challenge: KendamaChallenge, elapsed: number): boolean {
  return Math.abs(elapsed - CATCH_CENTER) <= CATCH_RADIUS[challenge - 1];
}

export function stepKendama(s: KendamaState, dt: number, press: boolean, challenge: KendamaChallenge): KendamaState {
  if (s.phase === "caught") return s;
  if (s.phase === "ready" || s.phase === "missed") {
    if (press) return { ...newKendama(), phase: "flying" };
    return s.phase === "missed" ? { ...s, elapsed: Math.min(3, s.elapsed + dt) } : s;
  }
  const elapsed = s.elapsed + dt;
  const seconds = s.seconds + dt;
  if (s.phase === "settling") {
    return { ...s, elapsed, seconds, phase: elapsed >= SETTLE_SECONDS ? "caught" : "settling" };
  }
  if (press && !s.earlyPress && kendamaTiming(challenge, s.elapsed)) {
    return { ...s, phase: "settling", catchAt: s.elapsed, elapsed: 0, seconds };
  }
  if (elapsed >= FLIGHT_SECONDS) return { ...s, phase: "missed", elapsed: 0, seconds };
  return { ...s, elapsed, seconds, earlyPress: press || s.earlyPress };
}

const sideFor = (challenge: KendamaChallenge) => challenge === 2 ? -1 : 1;

/** A parabolic lift alongside the cup or spike. A missed ball drops on the same side of the ken. */
export function swingPoint(challenge: KendamaChallenge, elapsed: number): Point {
  const u = Math.min(1, Math.max(0, elapsed / FLIGHT_SECONDS));
  const side = sideFor(challenge);
  const nearTarget = Math.max(0, 1 - Math.abs(u - 0.83) / 0.29);
  return {
    x: side * (129 - 58 * nearTarget),
    y: 112 - 580 * u + 455 * u * u
  };
}

/** Slack hangs below the straight segment. The two control segments bound the full curve length. */
export function kendamaString(tie: Point, ball: Point, maxLength = STRING_LENGTH) {
  const dx = ball.x - tie.x;
  const dy = ball.y - tie.y;
  const distance = Math.hypot(dx, dy);
  const scale = distance > maxLength ? maxLength / distance : 1;
  const end = { x: tie.x + dx * scale, y: tie.y + dy * scale };
  const chord = distance * scale;
  if (chord >= maxLength * 0.995) return { end, control: null };
  const sag = Math.min(22, Math.sqrt(maxLength ** 2 - chord ** 2) / 2);
  const normal = distance > 0 ? { x: -dy / distance * Math.sign(dx || 1), y: Math.abs(dx / distance) } : { x: 0, y: 1 };
  return {
    end,
    control: { x: (tie.x + end.x) / 2 + sag * normal.x, y: (tie.y + end.y) / 2 + sag * normal.y }
  };
}

function background(g: CanvasRenderingContext2D) {
  g.fillStyle = "#dce9df";
  g.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  g.fillStyle = "#cee1d6";
  g.fillRect(0, 284, STAGE_WIDTH, 156);
  g.strokeStyle = "#f1f6e8";
  g.lineWidth = 3;
  for (const x of [88, 872]) {
    g.beginPath();
    g.roundRect(x - 19, 28, 38, 358, 19);
    g.stroke();
  }
  g.fillStyle = "#e3ba86";
  g.fillRect(0, 402, STAGE_WIDTH, 38);
  g.fillStyle = "#bd8a60";
  g.fillRect(0, 419, STAGE_WIDTH, 21);
}

export function playKendama(game: Game, design: Design, challenge: KendamaChallenge = 1, confirmStop?: () => Promise<boolean>) {
  const sprite = kendamaSprite(design);
  const name = CHALLENGE_NAMES[challenge - 1];
  const target = { x: 480, y: 220 };
  const anchor = sprite.points[TARGETS[challenge - 1]];
  const rotation = [Math.PI / 2, -Math.PI / 2, 0][challenge - 1];
  const scale = 0.76;
  const r = sprite.ballR * scale;
  const side = sideFor(challenge);
  const transform = (p: Point): Point => {
    const x = scale * (p.x - anchor.x);
    const y = scale * (p.y - anchor.y);
    return {
      x: target.x + x * Math.cos(rotation) - y * Math.sin(rotation),
      y: target.y + x * Math.sin(rotation) + y * Math.cos(rotation)
    };
  };
  const tie = transform(sprite.points.tie);
  const grip = transform(sprite.points.grip);
  const rim = (challenge === 1 ? sprite.bigCupR : sprite.smallCupR) * scale * 0.66;
  const settled = { x: 0, y: challenge === 3 ? -(sprite.ballR - 7) * scale : -Math.sqrt(r ** 2 - rim ** 2) };
  let s = newKendama();
  const timing = () => s.phase === "flying" && !s.earlyPress && kendamaTiming(challenge, s.elapsed);
  const ballPose = (): Point => {
    if (s.phase === "caught") return settled;
    if (s.phase === "settling") {
      const from = swingPoint(challenge, s.catchAt);
      const t = Math.min(1, s.elapsed / SETTLE_SECONDS);
      // Lift the ball over the edge before seating it in the cup or on the spike.
      return {
        x: from.x * (1 - t),
        y: from.y * (1 - t) + settled.y * t - 24 * Math.sin(Math.PI * t)
      };
    }
    if (s.phase === "flying") return swingPoint(challenge, s.elapsed);
    if (s.phase === "missed") {
      const t = s.elapsed;
      const end = swingPoint(challenge, FLIGHT_SECONDS);
      return {
        x: side * (129 + (Math.abs(end.x) - 129 + 17 * Math.sin(t * 10)) * Math.exp(-t * 4)),
        y: 112 + (end.y - 112) * Math.exp(-t * 5)
      };
    }
    return swingPoint(challenge, 0);
  };

  return playStage(game, {
    kind: "kendama",
    confirmStop,
    title: { en: `Kendama · ${name.en}`, ja: `けんだま · ${name.ja}` },
    instruction: { en: "Press Space or click to swing. Press again when the ring turns green!",
      ja: "スペースキーか クリックで たまを あげよう。わっかが みどりに なったら、もういちど おしてね！" },
    keys: ["Space"],
    retry: () => { s = newKendama(); },
    state: () => ({ ...s, timing: timing(), challenge }),
    status: () => {
      if (s.phase === "caught") return { en: "I did it!", ja: "できた！" };
      if (s.phase === "missed" || s.earlyPress) return { en: "Almost! Try again!", ja: "おしい！ もういちど！" };
      if (timing()) return { en: "Catch it!", ja: "いま キャッチ！" };
      if (s.phase === "ready") return { en: "Let's try!", ja: "やってみよう！" };
      return { en: "Watch the ball!", ja: "たまを よく みよう！" };
    },
    update: (dt, input) => {
      s = stepKendama(s, dt, input.pressed("Space") || input.pressed("Pointer"), challenge);
      if (s.phase === "caught") return { seconds: s.seconds };
    },
    draw: (g) => {
      background(g);
      const ball = ballPose();
      const bx = target.x + ball.x, by = target.y + ball.y;
      const good = timing() || s.phase === "caught";
      g.strokeStyle = good ? "#227652" : "#7ea996";
      g.lineWidth = good ? 6 : 3;
      g.setLineDash(good ? [] : [7, 5]);
      g.beginPath();
      g.arc(target.x, target.y + settled.y, r + 11, 0, Math.PI * 2);
      g.stroke();
      g.setLineDash([]);

      g.fillStyle = "#8881b1";
      g.beginPath();
      g.moveTo(grip.x - 43, STAGE_HEIGHT);
      g.lineTo(grip.x - 22, grip.y + 27);
      g.lineTo(grip.x + 20, grip.y + 27);
      g.lineTo(grip.x + 45, STAGE_HEIGHT);
      g.closePath();
      g.fill();
      g.fillStyle = "#dda579";
      g.beginPath();
      g.ellipse(grip.x, grip.y + 12, 27, 30, 0, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.translate(target.x, target.y);
      g.rotate(rotation);
      g.scale(scale, scale);
      g.drawImage(sprite.ken, -anchor.x, -anchor.y);
      g.restore();
      g.fillStyle = "#efd1a7";
      g.beginPath();
      g.roundRect(grip.x - 15, grip.y - 8, 24, 31, 9);
      g.fill();

      const turn = challenge === 3 ? (s.phase === "caught" ? Math.PI : s.phase === "settling" ? Math.PI * s.elapsed / SETTLE_SECONDS : 0) : 0;
      const connection: Point = { x: bx + r * 0.92 * Math.sin(turn), y: by - r * 0.92 * Math.cos(turn) };
      const string = kendamaString(tie, connection);
      g.strokeStyle = "#695349";
      g.lineWidth = 2.6;
      g.beginPath();
      g.moveTo(tie.x, tie.y);
      if (string.control) g.quadraticCurveTo(string.control.x, string.control.y, string.end.x, string.end.y);
      else g.lineTo(string.end.x, string.end.y);
      g.stroke();
      g.save();
      g.translate(bx, by);
      g.rotate(turn);
      g.scale(scale, scale);
      g.drawImage(sprite.ball, -sprite.ball.width / 2, -sprite.ball.height / 2);
      g.restore();
    }
  }).result;
}
