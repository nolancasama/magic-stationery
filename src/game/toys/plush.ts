import type { Game } from "../game.ts";
import type { Design } from "../save.ts";
import { playStage, STAGE_HEIGHT, STAGE_WIDTH } from "../../ui/playStage.ts";
import { plushSprite } from "../../toys/toyArt.ts";

export type PlushCommand = "jump" | "walk" | "turn" | "stop";
export const COMMAND_LABELS: Record<PlushCommand, { en: string; ja: string }> = {
  jump: { en: "Jump!", ja: "ジャンプ！" }, walk: { en: "Walk!", ja: "あるいて！" },
  turn: { en: "Turn!", ja: "まわって！" }, stop: { en: "Stop!", ja: "とまって！" }
};
const LESSON: readonly PlushCommand[] = ["walk", "turn", "stop"];
const MOTIONS = {
  jump: { animation: "hop", duration: 1.10 },
  walk: { animation: "waddle", duration: 1.45 },
  turn: { animation: "flip", duration: 0.58 },
  stop: { animation: "settle", duration: 0.75 }
} as const;

export function plushMotion(command: PlushCommand) {
  return MOTIONS[command];
}

export interface PlushState {
  phase: "demo" | "awaiting" | "animating" | "finished";
  seconds: number;
  elapsed: number;
  idle: number;
  completed: number;
  x: number;
  facing: -1 | 1;
  command: PlushCommand | null;
}

export function newPlush(): PlushState {
  return { phase: "demo", seconds: 0, elapsed: 0, idle: 0, completed: 0, x: 425, facing: 1, command: "jump" };
}

export function stepPlush(s: PlushState, dt: number, command?: PlushCommand): PlushState {
  if (s.phase === "finished") return { ...s, idle: s.idle + dt };
  if (s.phase === "awaiting") {
    return command ? { ...s, phase: "animating", elapsed: 0, idle: 0, command }
      : { ...s, idle: s.idle + dt };
  }
  const elapsed = s.elapsed + dt;
  const seconds = s.seconds + dt;
  if (!s.command || elapsed < plushMotion(s.command).duration) return { ...s, elapsed, seconds };
  const completed = s.completed + (s.phase === "demo" ? 0 : 1);
  return {
    phase: completed === LESSON.length ? "finished" : "awaiting",
    elapsed: 0, seconds, idle: 0, completed,
    x: s.command === "walk" ? walkX(s.x, s.facing, 1) : s.x,
    facing: s.command === "turn" ? (s.facing === 1 ? -1 : 1) : s.facing,
    command: null
  };
}

const walkX = (x: number, facing: number, progress: number) =>
  Math.max(140, Math.min(STAGE_WIDTH - 140, x + facing * progress * 156));

export function plushPose(s: PlushState) {
  const pose = { x: s.x, lift: 0, sx: s.facing as number, sy: 1, angle: 0, sleeping: s.idle >= 5 };
  if (!s.command) {
    if (pose.sleeping) pose.sy = 0.93 + Math.sin(s.idle * 3) * 0.035;
    return pose;
  }
  const progress = Math.min(1, s.elapsed / plushMotion(s.command).duration);
  switch (s.command) {
    case "jump": {
      const airborne = Math.min(1, Math.max(0, (progress - 0.12) / 0.73));
      pose.lift = 130 * 4 * airborne * (1 - airborne);
      const squash = 0.19 * Math.max(0, 1 - Math.abs(progress - 0.105) / 0.105, 1 - Math.abs(progress - 0.90) / 0.10);
      pose.sx *= 1 + squash;
      pose.sy = 1 - squash;
      break;
    }
    case "walk": {
      pose.x = walkX(s.x, s.facing, progress);
      pose.lift = Math.abs(Math.sin(progress * Math.PI * 6)) * 10;
      pose.angle = Math.sin(progress * Math.PI * 6) * 0.095;
      break;
    }
    case "turn": {
      pose.sx *= Math.cos(progress * Math.PI);
      break;
    }
    case "stop": {
      pose.sy = 1 - 0.17 * Math.sin(progress * Math.PI) * (1 - progress);
      pose.angle = Math.sin(progress * Math.PI * 4) * (1 - progress) * 0.13;
      break;
    }
  }
  return pose;
}

function drawFloor(g: CanvasRenderingContext2D) {
  g.fillStyle = "#f1e4eb";
  g.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
  g.fillStyle = "#f8eef2";
  for (let x = 12; x < STAGE_WIDTH; x += 46) g.fillRect(x, 0, 22, 279);
  g.fillStyle = "#e3b181";
  g.fillRect(0, 268, STAGE_WIDTH, 172);
  g.fillStyle = "#aa7758";
  g.fillRect(0, 265, STAGE_WIDTH, 9);
  const rug = (x: number, y: number, w: number, h: number, colour: string) => {
    g.fillStyle = colour;
    g.beginPath();
    g.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    g.fill();
  };
  rug(480, 360, 358, 69, "#a97d76");
  rug(480, 354, 358, 66, "#f7d69e");
  rug(480, 354, 331, 57, "#f8e9c9");
}

/** Find the visible bottom of the silhouette so the child's drawing stands on the rug. */
function artBottom(sprite: HTMLCanvasElement) {
  const { width, height } = sprite;
  const pixels = sprite.getContext("2d")!.getImageData(0, 0, width, height).data;
  for (let y = height - 1; y >= 0; y--) {
    for (let x = 0; x < width; x++) if (pixels[(y * width + x) * 4 + 3] > 38) return y / height;
  }
  return 0.9;
}

/**
 * `askCommand` (a customer is watching): the child says any of the four commands and the toy does
 * that one (2026-12-02 speech investigation: a fixed expected word, under "Say three commands", made
 * correct but different commands count as misses). Three commands finish the play.
 */
export function playPlush(
  game: Game, design: Design, askCommand?: (signal: AbortSignal) => Promise<PlushCommand>, confirmStop?: () => Promise<boolean>
) {
  const sprite = plushSprite(design);
  const bottom = artBottom(sprite);
  const commands = Object.keys(COMMAND_LABELS) as PlushCommand[];
  let s = newPlush();
  let asking = false;
  let heard: PlushCommand | undefined;
  const stage: ReturnType<typeof playStage> = playStage(game, {
    kind: "plush",
    confirmStop,
    title: { en: "Stuffed Animal", ja: "ぬいぐるみ" },
    instruction: askCommand
      ? { en: "Say three commands. Watch your toy move!", ja: "３つの ことばを いって、ぬいぐるみを うごかそう！" }
      : { en: "Pick three commands, or press Space. Watch your toy move!", ja: "３つの ことばを えらぶか スペースキーを おして、ぬいぐるみを うごかそう！" },
    keys: ["Space"],
    buttons: askCommand ? undefined : commands.map((key) => ({ key, text: COMMAND_LABELS[key] })),
    retry: () => { s = newPlush(); },
    canRetry: () => !asking,
    state: () => ({
      ...s,
      command: s.phase === "awaiting" ? (askCommand ? null : LESSON[s.completed]) : s.command,
      animation: s.command ? plushMotion(s.command).animation : s.idle >= 5 ? "sleep" : "idle",
      lift: plushPose(s).lift
    }),
    status: () => {
      if (s.phase === "finished") return { en: "Well done!", ja: "よくできたね！" };
      if (s.command) return COMMAND_LABELS[s.command];
      if (askCommand) return { en: `Jump, walk, turn or stop? (${s.completed} / 3)`, ja: `ジャンプ・あるく・まわる・とまる (${s.completed} / 3)` };
      return { en: `${s.completed} / 3 moves`, ja: `${s.completed} / 3 できたよ` };
    },
    update: (dt, input) => {
      let command = heard;
      heard = undefined;
      if (!askCommand && s.phase === "awaiting") {
        command = commands.find((key) => input.pressed(key));
        if (input.pressed("Space") || input.pressed("Pointer")) command = LESSON[s.completed];
      }
      s = stepPlush(s, dt, command);
      if (askCommand && s.phase === "awaiting" && !asking) {
        asking = true;
        stage.setPromptActive(true);
        void askCommand(stage.signal).then((said) => {
          if (!stage.signal.aborted) heard = said;
        }).catch((err: unknown) => {
          if (!stage.signal.aborted) {
            console.error("Toy Store command failed", err);
            stage.close();
          }
        }).finally(() => {
          asking = false;
          stage.setPromptActive(false);
        });
      }
      if (s.phase === "finished") return { seconds: s.seconds };
    },
    draw: (g) => {
      drawFloor(g);
      const { x, lift, sx, sy, angle, sleeping } = plushPose(s);
      const size = 246, floor = 355;
      g.fillStyle = lift > 35 ? "#806a572d" : "#806a5757";
      g.beginPath();
      g.ellipse(x, floor + 4, 52 - lift * 0.18, 10, 0, 0, Math.PI * 2);
      g.fill();
      g.save();
      g.translate(x, floor - lift);
      g.rotate(angle);
      g.scale(sx, sy);
      g.drawImage(sprite, -size / 2, -size * bottom, size, size);
      g.restore();
      if (sleeping) {
        g.fillStyle = "#735886";
        g.font = "bold 30px sans-serif";
        g.textAlign = "left";
        g.fillText("Zzz", x + 97, 165 - Math.sin(s.idle * 3) * 8);
      }
    }
  });
  return stage.result;
}
