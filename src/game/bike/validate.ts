/**
 * Is the child's bicycle buildable? Missing or broken structure makes it "incomplete"
 * (with a friendly note where to fix it); odd but sound shapes are only "imperfect" and
 * still ride. Nothing is repaired behind the child's back.
 */
import type { BikeDesign, P } from "../postgame.ts";
import { wheelContour, type WheelContourResult } from "./contour.ts";
import { bikeCrank, bikeScale, bikeSteering, handlebarRegion, seatRegion, type PlacementRegion } from "./layout.ts";

/** Effective radii differing by more than this fraction read as "different wheels". */
export const WHEEL_SIZE_DIFFERENCE = 0.2;
/** Two frame strokes closer than this (canvas units) are joined. */
export const FRAME_JOIN = 14;
/** Frame ink within this distance of a hub, the steering point or the crank reaches it. */
export const FRAME_REACH = 36;
/** The seat and handlebars must sit this close to the frame ink. */
export const PART_REACH = 40;
/** Below this min/max hull radius a wheel is noticeably out of round. */
export const ROUND_ENOUGH = 0.9;
/** A hub further than this fraction of the radius from the outline's centre is off-centre. */
export const HUB_OFFSET = 0.1;

export type Part = "rear" | "front" | "frame" | "seat" | "bars";
export interface Problem {
  code: string;
  part: Part;
  severity: "incomplete" | "imperfect";
  at: P;
  en: string;
  ja: string;
}
export interface Validation {
  status: "complete" | "imperfect" | "incomplete";
  problems: Problem[];
  wheels: { rear: WheelContourResult; front: WheelContourResult };
  placement: { seat: PlacementRegion; bars: PlacementRegion };
}

type Seg = [P, P];

function strokes(points: number[]): P[] {
  const out: P[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) if (Number.isFinite(points[i]) && Number.isFinite(points[i + 1])) out.push({ x: points[i], y: points[i + 1] });
  return out;
}

function segments(line: P[]): Seg[] {
  if (line.length === 1) return [[line[0], line[0]]];
  const out: Seg[] = [];
  for (let i = 1; i < line.length; i++) out.push([line[i - 1], line[i]]);
  return out;
}

function pointToSeg(p: P, [a, b]: Seg): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function segToSeg(s: Seg, t: Seg): number {
  // Crossing segments touch; otherwise the closest pair involves an endpoint.
  const o = (a: P, b: P, c: P) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
  if (o(s[0], s[1], t[0]) !== o(s[0], s[1], t[1]) && o(t[0], t[1], s[0]) !== o(t[0], t[1], s[1])) return 0;
  return Math.min(pointToSeg(s[0], t), pointToSeg(s[1], t), pointToSeg(t[0], s), pointToSeg(t[1], s));
}

const near = (p: P, segs: Seg[], reach: number) => segs.some((s) => pointToSeg(p, s) <= reach);

/** Connected pieces of the frame drawing (strokes joined when they touch or nearly touch). */
export function framePieces(frame: BikeDesign["frame"]): Seg[][] {
  const lines = frame.strokes.map((s) => segments(strokes(s.p))).filter((s) => s.length);
  const parent = lines.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      if (find(i) === find(j)) continue;
      if (lines[i].some((a) => lines[j].some((b) => segToSeg(a, b) <= FRAME_JOIN))) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, Seg[]>();
  lines.forEach((l, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), ...l]));
  return [...groups.values()];
}

const WHEEL_TEXT: Record<"rear" | "front", { en: string; ja: string }> = {
  rear: { en: "back wheel", ja: "うしろの タイヤ" },
  front: { en: "front wheel", ja: "まえの タイヤ" }
};

function wheelProblems(part: "rear" | "front", r: WheelContourResult): Problem[] {
  const name = WHEEL_TEXT[part];
  const bad = (code: string, at: P, en: string, ja: string): Problem[] => [{ code, part, severity: "incomplete", at, en, ja }];
  if (!r.ok) {
    if (r.reason === "missing") return bad(`${part}Missing`, r.at, `Draw the ${name.en}!`, `${name.ja}を かこう！`);
    if (r.reason === "open") return bad(`${part}Open`, r.at, `Close the ${name.en}: join the line!`, `${name.ja}の せんを つなげよう！`);
    if (r.reason === "area") return bad(`${part}Small`, r.at, `Make the ${name.en} bigger!`, `${name.ja}を おおきく しよう！`);
    return bad(`${part}Hub`, r.at, `Put the hub inside the ${name.en}!`, `じくを ${name.ja}の なかに おこう！`);
  }
  const out: Problem[] = [];
  if (r.minRadius / r.maxRadius < ROUND_ENOUGH) {
    out.push({ code: `${part}Round`, part, severity: "imperfect", at: r.hub, en: `The ${name.en} is not round. Let's see how it rolls!`, ja: `${name.ja}が まるくないね。 どう はしるかな？` });
  }
  return out;
}

export function validate(design: BikeDesign): Validation {
  const scale = bikeScale(design);
  const rear = wheelContour(design.rear, scale);
  const front = wheelContour(design.front, scale);
  const wheels = { rear, front };
  const seat = seatRegion(design, wheels);
  const bars = handlebarRegion(design, wheels, seat.clamp(design.seat));
  const problems: Problem[] = [...wheelProblems("rear", rear), ...wheelProblems("front", front)];
  // Off-centre hubs (in metres via the contour's hub-relative coordinates).
  for (const [part, r] of [["rear", rear], ["front", front]] as const) {
    if (!r.ok) continue;
    const offset = Math.hypot(r.hub.x - r.centroid.x, r.hub.y - r.centroid.y) * scale;
    if (offset > HUB_OFFSET * r.effectiveRadius) {
      problems.push({ code: `${part}OffCentre`, part, severity: "imperfect", at: r.hub, en: `The ${WHEEL_TEXT[part].en}'s hub is off-centre. Bumpy?`, ja: `${WHEEL_TEXT[part].ja}の じくが まんなかじゃないね。` });
    }
  }
  if (rear.ok && front.ok && Math.abs(rear.effectiveRadius - front.effectiveRadius) > WHEEL_SIZE_DIFFERENCE * Math.min(rear.effectiveRadius, front.effectiveRadius)) {
    problems.push({ code: "sizes", part: "front", severity: "imperfect", at: front.hub, en: "The wheels are different sizes!", ja: "タイヤの おおきさが ちがうね！" });
  }

  const rearHub = design.rear.hub, frontHub = design.front.hub;
  const steering = bikeSteering(rearHub, frontHub);
  const crank = bikeCrank(rearHub, frontHub);
  const pieces = framePieces(design.frame);
  const frameBad = (code: string, at: P, en: string, ja: string, part: Part = "frame") =>
    problems.push({ code, part, severity: "incomplete", at, en, ja });
  if (!pieces.length) {
    frameBad("frameMissing", { x: (rearHub.x + frontHub.x) / 2, y: crank.y - 60 }, "Draw the frame!", "フレームを かこう！");
  } else {
    const seatProblem = seat.problem(design.seat);
    const barsProblem = bars.problem(design.bars);
    if (seatProblem === "low") frameBad("seatLow", design.seat, "Move the seat higher!", "サドルを もっと うえに！", "seat");
    if (seatProblem === "high") frameBad("seatHigh", design.seat, "Move the seat lower!", "サドルを もっと したに！", "seat");
    if (seatProblem === "far") frameBad("seatFar", design.seat, "Move the seat closer to the pedals!", "サドルを ペダルに ちかづけよう！", "seat");
    if (barsProblem === "low") frameBad("barsLow", design.bars, "Move the handlebars higher!", "ハンドルを もっと うえに！", "bars");
    if (barsProblem === "far") frameBad("barsFar", design.bars, "The handlebars are too far away!", "ハンドルが とおすぎるよ！", "bars");
    if (barsProblem === "close") frameBad("barsClose", design.bars, "Move the handlebars forward!", "ハンドルを もっと まえに！", "bars");
    const toRear = pieces.filter((p) => near(rearHub, p, FRAME_REACH));
    const toFront = pieces.filter((p) => near(frontHub, p, FRAME_REACH) || near(steering, p, FRAME_REACH));
    const main = toRear.find((p) => toFront.includes(p));
    if (!toRear.length) frameBad("frameRear", rearHub, "Join the frame to the back wheel!", "フレームを うしろの タイヤに つなげよう！");
    if (!toFront.length) frameBad("frameFront", steering, "Join the frame to the front wheel!", "フレームを まえの タイヤに つなげよう！");
    if (toRear.length && toFront.length && !main) {
      frameBad("frameSplit", { x: (rearHub.x + frontHub.x) / 2, y: (rearHub.y + steering.y) / 2 }, "The frame is in pieces. Join it!", "フレームが はなれているよ。 つなげよう！");
    }
    if (main) {
      if (!near(crank, main, FRAME_REACH)) frameBad("crank", crank, "The pedals need the frame here!", "ペダルの ところにも フレームを かこう！");
      if (!near(design.seat, main, PART_REACH)) frameBad("seatAir", design.seat, "The seat is in the air. Put it on the frame!", "サドルが ういているよ。 フレームに のせよう！", "seat");
      if (!near(design.bars, main, PART_REACH)) frameBad("barsAir", design.bars, "Put the handlebars on the frame!", "ハンドルを フレームに つけよう！", "bars");
    }
  }
  const status = problems.some((p) => p.severity === "incomplete") ? "incomplete" : problems.length ? "imperfect" : "complete";
  return { status, problems, wheels, placement: { seat, bars } };
}
