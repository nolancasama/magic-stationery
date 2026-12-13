/**
 * Simple drawings for Four Seasons Town tests (browser specs and the recognition check in
 * testArt.test.ts). Canvas units 0-255; colours are pen colours from the draw panel.
 */
import type { Drawing } from "../draw/drawing.ts";
import { artFromDrawing } from "../draw/art.ts";
import type { SeasonsSave } from "./save.ts";
import { atLeastSummer, fireworkKey, type SummerStage } from "./stories/summer/progress.ts";
import { YUKATA_TEMPLATE } from "./summer/api.ts";
import { defaultLakeParams } from "./summer/lake.ts";

type Pt = [number, number];

function circle(cx: number, cy: number, r: number, n = 28): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r] as Pt;
  });
}

function line(a: Pt, b: Pt, n = 6): Pt[] {
  return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n] as Pt);
}

export function sunDrawing(color = "#fb8c00"): Drawing {
  const strokes = [{ color, points: circle(128, 128, 48) }];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    strokes.push({ color, points: line([128 + Math.cos(a) * 64, 128 + Math.sin(a) * 64], [128 + Math.cos(a) * 104, 128 + Math.sin(a) * 104]) });
  }
  return { strokes };
}

export function swimmingRingDrawing(): Drawing {
  const oval = (radius: number) => circle(128, 128, radius).map(([x, y]): Pt => [x, 128 + (y - 128) * 0.72]);
  return { strokes: [{ color: "#e53935", points: oval(101) }, { color: "#e53935", points: oval(48) }] };
}

/** Populate only missing creations from before the selected activity. */
export function seedSummerStage(save: SeasonsSave, stage: SummerStage) {
  if (save.stories.spring?.stage !== "complete") {
    save.stories.spring = { ...save.stories.spring, stage: "complete", done: true };
  }
  save.calendarUnlocked = true;
  const data = { ...save.stories.summer?.data };
  const art = save.creations;
  if (atLeastSummer(stage, "swim")) {
    save.geography.lake ??= defaultLakeParams();
    art["summer-lake"] ??= artFromDrawing({ strokes: [{ color: "#3d8ea0", points: circle(128, 128, 95) }] });
    data.namedLake = true;
  }
  if (atLeastSummer(stage, "festival")) {
    art["summer-ring"] ??= artFromDrawing(swimmingRingDrawing());
    data.ringMade = true;
  }
  if (atLeastSummer(stage, "yukata")) data.festivalSetUp = true;
  if (atLeastSummer(stage, "food")) {
    art["summer-yukata"] ??= { w: YUKATA_TEMPLATE.w, h: YUKATA_TEMPLATE.h, lw: 9,
      strokes: [{ c: "#ffdce8", p: [200, 348, 220, 372, 202, 398, 181, 372, 200, 348] }] };
    data.yukataBase ??= "#3f5fa8";
    data.yukataObi ??= "#e0a33a";
  }
  if (atLeastSummer(stage, "stalls")) {
    if (!art["summer-food-0"]) {
      art["summer-food-0"] = artFromDrawing(strawberryDrawing());
      data.food0 = "strawberry";
    }
  }
  if (atLeastSummer(stage, "fireworks") && !art["summer-food-1"]) {
    art["summer-food-1"] = artFromDrawing(sandwichDrawing());
    data.food1 = "sandwich";
  }
  if (atLeastSummer(stage, "evening")) {
    art[fireworkKey(0)] ??= artFromDrawing(sunDrawing("#fdd835"));
    data.fireworksDone = true;
  }
  return data;
}

export function cloudDrawing(color = "#1e88e5"): Drawing {
  const points: Pt[] = [];
  const bumps: [number, number, number][] = [[60, 150, 32], [100, 110, 38], [150, 100, 42], [196, 130, 34]];
  for (const [cx, cy, r] of bumps) {
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI + (i / 10) * Math.PI;
      points.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  }
  points.push([230, 170], [40, 170], [28, 150]);
  return { strokes: [{ color, points }] };
}

export function snowflakeDrawing(color = "#1e88e5"): Drawing {
  const strokes: Drawing["strokes"] = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI;
    const dx = Math.cos(a) * 100, dy = Math.sin(a) * 100;
    strokes.push({ color, points: line([128 - dx, 128 - dy], [128 + dx, 128 + dy], 10) });
    for (const s of [-1, 1]) {
      const tx = 128 + s * dx * 0.7, ty = 128 + s * dy * 0.7;
      const b = a + Math.PI / 2;
      strokes.push({ color, points: line([tx - Math.cos(b) * 18 + s * dx * 0.12, ty - Math.sin(b) * 18 + s * dy * 0.12], [tx, ty], 3).concat(
        line([tx, ty], [tx + Math.cos(b) * 18 + s * dx * 0.12, ty + Math.sin(b) * 18 + s * dy * 0.12], 3)) });
    }
  }
  return { strokes };
}

export function rainDrawing(color = "#1e88e5"): Drawing {
  const strokes: Drawing["strokes"] = [];
  for (let i = 0; i < 9; i++) {
    const x = 40 + (i % 3) * 80 + (i > 2 ? 20 : 0), y = 40 + Math.floor(i / 3) * 70;
    strokes.push({ color, points: line([x, y], [x - 8, y + 34], 4) });
  }
  return { strokes };
}

/** Long open curls, for the rule-checked wind request (there is no wind model label). */
export function windDrawing(color = "#1e88e5"): Drawing {
  return { strokes: [70, 125, 180].map((y) => ({
    color,
    points: Array.from({ length: 33 }, (_, i) => [25 + i * 6, y + Math.sin(i / 32 * Math.PI * 2) * 19] as Pt)
  })) };
}

export function mountainDrawing(color = "#43a047"): Drawing {
  return { strokes: [{ color, points: [
    ...line([10, 220], [90, 70]), ...line([90, 70], [130, 140]), ...line([130, 140], [180, 40]), ...line([180, 40], [250, 220])
  ] }] };
}

/** A lollipop tree: round crown and a trunk. */
export function treeDrawing(crown: string, trunk = "#8d6e63"): Drawing {
  // A bumpy crown (round bumps all the way round) on a tall trunk that opens into it.
  const crownLine: Pt[] = [];
  const bumps = 9;
  for (let i = 0; i <= bumps * 6; i++) {
    const a = Math.PI / 2 + 0.35 + (i / (bumps * 6)) * (Math.PI * 2 - 0.7);
    const r = 62 + 12 * Math.abs(Math.sin((i / 6) * Math.PI));
    crownLine.push([128 + Math.cos(a) * r, 84 + Math.sin(a) * r * 0.85]);
  }
  return { strokes: [
    { color: crown, points: crownLine },
    { color: trunk, points: [...line([114, 140], [108, 250]), ...line([108, 250], [150, 250]), ...line([150, 250], [142, 140])] }
  ], fills: [{ color: crown, x: 128, y: 84 }, { color: trunk, x: 128, y: 210 }] };
}

/** A bare winter tree: trunk and branching lines in brown. */
export function bareTreeDrawing(color = "#5d4037"): Drawing {
  return { strokes: [
    { color, points: line([128, 250], [128, 110], 8) },
    { color, points: line([128, 170], [70, 100], 6) },
    { color, points: line([128, 150], [190, 80], 6) },
    { color, points: line([128, 120], [100, 40], 6) },
    { color, points: line([128, 115], [160, 30], 6) },
    { color, points: line([84, 118], [50, 90], 4) }
  ] };
}

/** Two triangular bread slices with a filling line. */
export function sandwichDrawing(): Drawing {
  return { strokes: [
    { color: "#8d6e63", points: [...line([30, 170], [155, 35]), ...line([155, 35], [225, 170]), ...line([225, 170], [30, 170])] },
    { color: "#8d6e63", points: [...line([30, 170], [30, 195]), ...line([30, 195], [225, 195]), ...line([225, 195], [225, 170])] },
    { color: "#43a047", points: line([35, 183], [220, 183], 12) }
  ] };
}

/** Pointed berry with a leafy crown and seed marks. */
export function strawberryDrawing(): Drawing {
  const body: Pt[] = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36 * Math.PI * 2;
    body.push([128 + Math.sin(t) * (56 + Math.cos(t) * 22), 135 - Math.cos(t) * 88]);
  }
  return { strokes: [
    { color: "#e53935", points: body },
    { color: "#43a047", points: [[90, 60], [112, 65], [114, 30], [130, 60], [150, 35], [148, 67], [171, 58]] },
    ...[[110, 96], [143, 100], [95, 133], [128, 140], [156, 137], [115, 172], [140, 178]].map(([x, y]) => ({ color: "#e53935", points: line([x, y], [x - 2, y + 6], 2) }))
  ] };
}

/** A handled cup, also used for the child's picnic juice. */
export function juiceDrawing(): Drawing {
  return { strokes: [
    { color: "#fb8c00", points: [...line([45, 65], [55, 205]), ...line([55, 205], [170, 205]), ...line([170, 205], [185, 65]), ...line([185, 65], [45, 65])] },
    { color: "#fb8c00", points: [[183, 90], [220, 90], [235, 110], [235, 145], [215, 165], [175, 165]] }
  ] };
}

/** A closed triangular onigiri with a small seaweed rectangle. */
export function riceBallDrawing(): Drawing {
  return { strokes: [
    { color: "#222222", points: [...line([128, 35], [35, 210]), ...line([35, 210], [220, 210]), ...line([220, 210], [128, 35])] },
    { color: "#222222", points: [[100, 210], [100, 155], [150, 155], [150, 210]] }
  ] };
}

/** A house drawn in four layers on one 0-255 page (walls, roof, door, windows). */
export function houseLayers({ openRoof = false } = {}): Record<"walls" | "roof" | "door" | "windows", Drawing> {
  const box = (x0: number, y0: number, x1: number, y1: number): Pt[] =>
    [...line([x0, y0], [x1, y0]), ...line([x1, y0], [x1, y1]), ...line([x1, y1], [x0, y1]), ...line([x0, y1], [x0, y0])];
  const roof = [...line([50, 122], [128, 52]), ...line([128, 52], [206, 122])];
  if (!openRoof) roof.push(...line([206, 122], [50, 122]));
  return {
    walls: { strokes: [{ color: "#fb8c00", points: box(60, 120, 196, 240) }] },
    roof: { strokes: [{ color: "#e53935", points: roof }] },
    door: { strokes: [{ color: "#6d4c41", points: [...line([110, 240], [110, 172]), ...line([110, 172], [146, 172]), ...line([146, 172], [146, 240])] }] },
    windows: { strokes: [{ color: "#1e88e5", points: box(72, 140, 98, 166) }, { color: "#1e88e5", points: box(158, 140, 184, 166) }] }
  };
}
