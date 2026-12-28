/**
 * Simple drawings for Four Seasons Town tests (browser specs and the recognition check in
 * testArt.test.ts). Canvas units 0-255; colours are pen colours from the draw panel.
 */
import type { Drawing } from "../draw/drawing.ts";
import { artFromDrawing, type Art } from "../draw/art.ts";
import type { HouseDesign, SeasonsSave } from "./save.ts";
import { exampleFor } from "../recognition/examples.ts";
import { RIVER_SPINE } from "./layout.ts";
import { fitRiverV2, RiverShape } from "./spring/river.ts";
import type { RiverParams } from "./spring/api.ts";
import { atLeastSummer, fireworkKey, type SummerStage } from "./stories/summer/progress.ts";
import { YUKATA_TEMPLATE } from "./summer/api.ts";
import { defaultLakeParams } from "./summer/lake.ts";

type Pt = [number, number];

/** Shared spring evidence/checkpoint fixtures. The river follows the real designer spine. */
export function springRiverFixture(): { params: RiverParams; art: Art } {
  const meander: { x: number; z: number }[] = [];
  for (let i = 0; i < RIVER_SPINE.length - 1; i++) for (let k = 0; k < 12; k++) {
    const t = k / 12;
    const x = RIVER_SPINE[i][0] + (RIVER_SPINE[i + 1][0] - RIVER_SPINE[i][0]) * t;
    const z = RIVER_SPINE[i][1] + (RIVER_SPINE[i + 1][1] - RIVER_SPINE[i][1]) * t;
    meander.push({ x: x - Math.sin(z * 0.35) * 1.6 * (z < -3 ? 1 : 0), z });
  }
  const fit = fitRiverV2(meander.map((p) => ({ ...p, r: p.z > -15 && p.z < -11 ? 1.7 : 1.2 })));
  if (!fit.ok) throw new Error("fixture river did not fit");
  return { params: fit.params, art: artFromDrawing({ strokes: [{ color: "#1f5f9e", points: meander.map(({ x, z }): Pt => [x * 10 + 300, z * 10 + 300]) }] }) };
}

/** Top-down bridge sized for this river's offered crossing; gap is the fall-test fixture. */
export function springBridgeArt(river: RiverParams, style: "planks" | "deck" | "gap" = "planks"): Art {
  const L = new RiverShape(river).bridgeSite().span + 1.6, P = 64, mid = L / 2;
  const stroke = (c: string, w: number, points: Pt[]) => ({ c, w, p: points.flatMap(([a, b]) => [Math.round(a * P), Math.round(b * P)]) });
  const strokes: Art["strokes"] = [];
  if (style === "deck") {
    strokes.push(stroke("#b5793f", 16, [[0.5, 1.0], [L - 0.5, 0.9], [L - 0.4, 2.5], [0.6, 2.4], [0.5, 1.0]]));
    for (let a = 0.9; a < L - 0.6; a += 0.38) strokes.push(stroke("#7a4a2b", 6, [[a, 1.05], [a + 0.05, 2.35]]));
    strokes.push(stroke("#c0392b", 16, [[0.6, 0.95], [L * 0.5, 0.75], [L - 0.5, 0.95]]), stroke("#c0392b", 16, [[0.6, 2.45], [L * 0.5, 2.65], [L - 0.5, 2.45]]));
  } else {
    for (let a = 0.9; a < L - 0.6; a += 0.3) if (style !== "gap" || Math.abs(a - mid) > 0.55) strokes.push(stroke("#7a4a2b", 14, [[a, 1.0], [a, 2.4]]));
    for (const c of [0.95, 2.45]) {
      if (style === "gap") strokes.push(stroke("#c0392b", 16, [[0.6, c], [mid - 0.55, c]]), stroke("#c0392b", 16, [[mid + 0.55, c], [L - 0.5, c]]));
      else strokes.push(stroke("#c0392b", 16, [[0.6, c], [L - 0.5, c]]));
    }
  }
  return { w: Math.round(L * P), h: Math.round(3.4 * P), lw: 16, strokes };
}

/** Closed pink cloud crown, blossom dots and a separate brown trunk. */
export function sakuraDrawing(): Drawing {
  const crown: Pt[] = [];
  for (let i = 0; i <= 72; i++) {
    const a = i / 72 * Math.PI * 2, r = 70 + 13 * Math.abs(Math.sin(a * 4.5));
    crown.push([128 + Math.cos(a) * r * 1.12, 96 + Math.sin(a) * r * 0.82]);
  }
  const trunk: Pt[] = [[112, 250], [118, 168], [104, 148], [110, 144], [124, 160], [128, 146], [136, 146], [138, 162], [154, 142], [160, 148], [142, 172], [148, 250], [112, 250]];
  return { strokes: [
    { color: "#ec407a", points: crown }, { color: "#6d4c41", points: trunk },
    ...[[84, 80], [118, 60], [160, 72], [190, 104], [70, 118], [104, 104], [146, 112], [176, 136], [96, 140]]
      .map(([x, y]) => ({ color: "#d81b60", points: [[x, y], [x + 4, y + 4], [x - 3, y + 5], [x, y]] as Pt[] }))
  ], fills: [{ color: "#f8bbd0", x: 128, y: 96 }, { color: "#8d6e63", x: 130, y: 210 }] };
}

export function springStrawberryDrawing(): Drawing {
  return exampleFor("strawberry") ?? strawberryDrawing();
}

export function springFoodDrawing(): Drawing {
  const apple = exampleFor("apple");
  if (!apple) throw new Error("fixture apple is missing");
  return apple;
}

export function houseFixture(floors: 1 | 2 | 3 = 1): HouseDesign {
  return { floors, params: {}, parts: Object.fromEntries(Object.entries(houseLayers()).map(([key, drawing]) => [key, {
    w: 255, h: 255, lw: 9, strokes: drawing.strokes.map((s) => ({ c: s.color, p: s.points.flat() }))
  }])) };
}

/** Complete prerequisite scenery without replacing any existing child's artwork. */
export function seedSpringComplete(save: SeasonsSave) {
  const river = springRiverFixture();
  save.geography.river ??= river.params;
  save.creations["spring-river"] ??= river.art;
  const site = new RiverShape(save.geography.river).bridgeSite();
  save.geography.bridge ??= { v: 3, s: site.s, verified: true };
  save.creations["spring-bridge"] ??= springBridgeArt(save.geography.river);
  save.creations["spring-sakura"] ??= artFromDrawing(sakuraDrawing());
  save.creations["spring-strawberry"] ??= artFromDrawing(springStrawberryDrawing());
  save.creations["spring-food"] ??= artFromDrawing(springFoodDrawing());
  for (let lot = 0; lot < 2; lot++) {
    save.houses[lot] ??= houseFixture();
    save.stories[`house-lot-${lot + 1}`] = { ...save.stories[`house-lot-${lot + 1}`], stage: "complete", done: true };
  }
  save.weatherDrawings.sun ??= artFromDrawing(sunDrawing());
  save.weatherDrawings.rain ??= artFromDrawing(rainDrawing());
  save.stories.spring = { ...save.stories.spring, stage: "complete", done: true,
    data: { growth: 1, picked: 1, irrigated: true, harvestCount: 3, handedOver: true, handoverThanks: true, foodLabel: "apple", ...save.stories.spring?.data } };
}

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

export function goldfishDrawing(): Drawing {
  const body = circle(102, 128, 57).map(([x, y]): Pt => [x, 128 + (y - 128) * 0.7]);
  const tail: Pt[] = [[153, 117], [211, 90], [194, 128], [211, 166], [153, 139]];
  return { strokes: [
    { color: "#fb8c00", points: body }, { color: "#fb8c00", points: tail },
    { color: "#5d4037", points: circle(73, 120, 4, 8) }
  ], fills: [{ color: "#ffc25b", x: 102, y: 128 }] };
}

/** Populate only missing creations from before the selected activity. */
export function seedSummerStage(save: SeasonsSave, stage: SummerStage) {
  seedSpringComplete(save);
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

// ───────────── autumn fixtures (2026-12-28) ─────────────

/** A red apple: round body, a stem and a leaf, filled. */
export function appleDrawing(): Drawing {
  return { strokes: [
    { color: "#d32f2f", points: circle(128, 140, 80, 36) },
    { color: "#6d4c41", points: line([128, 62], [136, 30], 4) },
    { color: "#43a047", points: [[138, 46], [170, 30], [182, 44], [150, 58], [138, 46]] }
  ], fills: [{ color: "#e53935", x: 128, y: 140 }, { color: "#66bb6a", x: 160, y: 44 }] };
}

/** A purple sweet potato: a long tapered body with root tips. */
export function sweetPotatoDrawing(): Drawing {
  const body: Pt[] = [];
  for (let i = 0; i <= 40; i++) {
    const a = i / 40 * Math.PI * 2;
    const taper = 1 - 0.35 * Math.cos(a) ** 8;
    body.push([128 + Math.cos(a) * 110, 128 + Math.sin(a) * 46 * taper]);
  }
  return { strokes: [
    { color: "#7b1fa2", points: body },
    { color: "#6d4c41", points: line([18, 128], [2, 120], 3) }, { color: "#6d4c41", points: line([238, 128], [254, 138], 3) }
  ], fills: [{ color: "#9c4f96", x: 128, y: 128 }] };
}

/** An orange pumpkin: three lobes and a stem. */
export function pumpkinDrawing(): Drawing {
  return { strokes: [
    { color: "#ef6c00", points: circle(128, 150, 92, 40).map(([x, y]): Pt => [x, 150 + (y - 150) * 0.78]) },
    { color: "#e65100", points: line([128, 80], [128, 220], 8) },
    { color: "#e65100", points: [[90, 84], [70, 150], [90, 216]] }, { color: "#e65100", points: [[166, 84], [186, 150], [166, 216]] },
    { color: "#558b2f", points: [[118, 82], [122, 48], [140, 44], [138, 82]] }
  ], fills: [{ color: "#fb8c00", x: 105, y: 150 }, { color: "#fb8c00", x: 150, y: 150 }] };
}

/** A scarf pattern: stars and stripes across a wide paper. */
export function scarfPatternDrawing(): Drawing {
  const strokes: Drawing["strokes"] = [];
  for (const x of [60, 200, 340, 480]) {
    const star: Pt[] = [];
    for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2, r = i % 2 ? 14 : 34; star.push([x + Math.cos(a) * r, 100 + Math.sin(a) * r]); }
    strokes.push({ color: "#ffffff", points: star });
  }
  strokes.push({ color: "#ffffff", points: line([10, 30], [550, 30], 12) }, { color: "#ffffff", points: line([10, 170], [550, 170], 12) });
  return { strokes };
}

// ───────────── Winter (2026-12-28) ─────────────

/** A lift chair from the side: seat, back and the hanger bar. */
export function liftChairDrawing(): Drawing {
  return { strokes: [
    { color: "#e53935", points: [...line([60, 150], [200, 150]), ...line([200, 150], [200, 60]), ...line([200, 60], [180, 60]), ...line([180, 60], [180, 130]), ...line([180, 130], [60, 130]), ...line([60, 130], [60, 150])] },
    { color: "#455a64", points: [...line([190, 60], [190, 10]), ...line([150, 10], [230, 10])] }
  ] };
}

/** Two skis seen from above with a stripe. */
export function skisDrawing(): Drawing {
  return { strokes: [
    { color: "#1e88e5", points: [...line([80, 30], [80, 230]), ...line([80, 230], [110, 230]), ...line([110, 230], [110, 30]), ...line([110, 30], [95, 10]), ...line([95, 10], [80, 30])] },
    { color: "#1e88e5", points: [...line([150, 30], [150, 230]), ...line([150, 230], [180, 230]), ...line([180, 230], [180, 30]), ...line([180, 30], [165, 10]), ...line([165, 10], [150, 30])] },
    { color: "#fdd835", points: [...line([82, 120], [108, 120]), ...line([152, 120], [178, 120])] }
  ] };
}

/** A round-nosed sled from above. */
export function sledDrawing(): Drawing {
  return { strokes: [
    { color: "#e53935", points: [...line([70, 60], [70, 220]), ...line([70, 220], [190, 220]), ...line([190, 220], [190, 60]), ...line([190, 60], [130, 20]), ...line([130, 20], [70, 60])] },
    { color: "#fb8c00", points: [...line([90, 120], [170, 120]), ...line([90, 170], [170, 170])] }
  ] };
}

/** A sitting rabbit for the snow sculpture. */
export function snowRabbitDrawing(): Drawing {
  return { strokes: [
    { color: "#5c6bc0", points: [...line([60, 220], [200, 220]), ...line([200, 220], [210, 150]), ...line([210, 150], [170, 110]), ...line([170, 110], [110, 110]), ...line([110, 110], [60, 160]), ...line([60, 160], [60, 220])] },
    { color: "#5c6bc0", points: [...line([150, 110], [140, 20]), ...line([140, 20], [165, 105]), ...line([175, 110], [190, 25]), ...line([190, 25], [195, 115])] }
  ] };
}
