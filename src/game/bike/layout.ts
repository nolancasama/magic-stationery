import type { BikeDesign, P } from "../postgame.ts";
import type { WheelContourResult } from "./contour.ts";
import { BIKE_RIDER, torsoPoses } from "./riderFit.ts";

/** World width in metres of the entire shared side-view drawing canvas. */
export const BIKE_WIDTH_M = 2.2;
export const BIKE_CANVAS_WIDTH = 800;
export const BIKE_CANVAS_HEIGHT = 420;
export const REAR_HUB: P = { x: 175, y: 285 };
export const FRONT_HUB: P = { x: 625, y: 285 };
export const DEFAULT_SEAT: P = { x: 332, y: 105 };
export const DEFAULT_BARS: P = { x: 565, y: 80 };
export const GUIDE_RADIUS = 115;

export function bikeRegionSplit(width: number): number {
  return width * (REAR_HUB.x + FRONT_HUB.x) / (2 * BIKE_CANVAS_WIDTH);
}

export function bikeScale(design: Pick<BikeDesign, "frame">): number {
  return BIKE_WIDTH_M / design.frame.w;
}

export function bikeWheelbase(design: BikeDesign): number {
  const { rear, front } = design;
  return Math.hypot(front.hub.x - rear.hub.x, front.hub.y - rear.hub.y) * bikeScale(design);
}

/** The inclination in the drawing, in world coordinates (+y up). */
export function bikeHeading({ rear, front }: BikeDesign): number {
  return Math.atan2(rear.hub.y - front.hub.y, front.hub.x - rear.hub.x);
}

export function bikeCrank(rear: P, front: P): P {
  return { x: rear.x + (front.x - rear.x) * 0.42, y: rear.y + (front.y - rear.y) * 0.42 + 8 };
}

export function bikeSteering(rear: P, front: P): P {
  return { x: front.x - (front.x - rear.x) * 0.11, y: front.y - Math.abs(front.x - rear.x) * 0.32 };
}

export type BikeWheelContours = { rear: WheelContourResult; front: WheelContourResult };
type Span = readonly [left: number, right: number];
type PlacementProblem = "low" | "high" | "far" | "close";
export interface PlacementRegion {
  readonly outline: readonly P[];
  clamp(point: P): P;
  problem(point: P): PlacementProblem | null;
}

export function tyreRadius(wheel: WheelContourResult, inkWidth: number, scale: number): number {
  return (wheel.ok ? wheel.maxRadius : GUIDE_RADIUS * BIKE_WIDTH_M / BIKE_CANVAS_WIDTH) + inkWidth * scale / 2;
}

function widestInk(art: BikeDesign["frame"]): number {
  return art.strokes.reduce((width, stroke) => Math.max(width, stroke.w ?? art.lw), art.lw);
}

const halfChord = (radius: number, height: number) => Math.sqrt(Math.max(0, (radius + height) * (radius - height)));
const between = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

/** The horizontal slices drive both the drawing guide and the drag constraint.
 * Project to the guide, then check against the exact slice at the projected height. */
function region(top: number, bottom: number, scale: number, slice: (y: number) => Span | null,
  problem: PlacementRegion["problem"]): PlacementRegion {
  const left: P[] = [], right: P[] = [];
  if (bottom >= top) {
    const rows = Math.max(1, Math.ceil((bottom - top) * scale / 0.008));
    for (let i = 0; i <= rows; i++) {
      const y = top + (bottom - top) * i / rows;
      const span = slice(y);
      if (span) {
        left.push({ x: span[0], y });
        right.push({ x: span[1], y });
      }
    }
  }
  const outline = left.concat(right.reverse());
  return {
    outline, problem,
    clamp(point) {
      const span = slice(point.y);
      if (span && point.x >= span[0] && point.x <= span[1]) return point;
      let closest = point, distance = Infinity;
      for (let i = 0; i < outline.length; i++) {
        const a = outline[i], b = outline[(i + 1) % outline.length];
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = dx * dx + dy * dy;
        const t = d ? between(((point.x - a.x) * dx + (point.y - a.y) * dy) / d, 0, 1) : 0;
        const y = a.y + t * dy;
        const available = slice(y);
        const x = available ? between(a.x + t * dx, ...available) : a.x;
        const cy = available ? y : a.y;
        const squared = (x - point.x) ** 2 + (cy - point.y) ** 2;
        if (squared < distance) {
          closest = { x, y: cy };
          distance = squared;
        }
      }
      return closest;
    }
  };
}

export function seatRegion(design: BikeDesign, wheels: BikeWheelContours): PlacementRegion {
  const scale = bikeScale(design), edge = 0.035 / scale;
  const rear = design.rear.hub, front = design.front.hub;
  const crank = bikeCrank(rear, front);
  const { thigh, shin, crankArm, hipHalf, pedalHalf, ankleRise } = BIKE_RIDER;
  const leg = thigh + shin;
  // All ankle positions lie on this circle. Reserve a little flexion at full
  // extension, including the side-to-side offset between hips and pedals.
  const reach = (halfChord(leg - 0.009, pedalHalf - hipHalf) - crankArm) / scale;
  const ankleCentreY = crank.y - ankleRise / scale;
  const rearRadius = (tyreRadius(wheels.rear, widestInk(design.rear.art), scale) + 0.016) / scale;
  const frontRadius = (tyreRadius(wheels.front, widestInk(design.front.art), scale) + 0.016) / scale;
  const top = Math.max(edge, ankleCentreY - reach);
  const bottom = Math.min(design.frame.h - edge,
    crank.y - 0.756 * leg / scale, Math.min(rear.y, front.y) - 0.04 / scale);
  function slice(y: number): Span | null {
    if (y < top || y > bottom) return null;
    const span = halfChord(reach, ankleCentreY - y);
    const left = Math.max(edge, rear.x - 0.025 / scale, crank.x - span,
      y > rear.y - rearRadius ? rear.x + halfChord(rearRadius, rear.y - y) : -Infinity);
    const right = Math.min(design.frame.w - edge, crank.x + 0.135 / scale, crank.x + span,
      y > front.y - frontRadius ? front.x - halfChord(frontRadius, front.y - y) : Infinity);
    return left <= right ? [left, right] : null;
  }
  return region(top, bottom, scale, slice, (point) => {
    if (point.y > bottom) return "low";
    if (point.y < top) return "high";
    const span = slice(point.y);
    return span && point.x >= span[0] && point.x <= span[1] ? null : "far";
  });
}

export function handlebarRegion(design: BikeDesign, wheels: BikeWheelContours,
  seat = seatRegion(design, wheels).clamp(design.seat)): PlacementRegion {
  const scale = bikeScale(design), edge = 0.035 / scale;
  const { shoulderHalf, gripHalf, upperArm, forearm } = BIKE_RIDER;
  const reach = halfChord(upperArm + forearm - 0.014, shoulderHalf - gripHalf);
  const poses = torsoPoses(design, seat, scale, tyreRadius(wheels.front, widestInk(design.front.art), scale))
    .filter((p) => p.clearance >= 0);
  const top = Math.max(edge, seat.y - Math.max(0, ...poses.map((p) => p.shoulderY + reach)) / scale);
  const bottom = Math.min(design.frame.h - edge, seat.y + 0.13 / scale,
    Math.min(design.rear.hub.y, design.front.hub.y) - 0.065 / scale);
  const ahead = seat.x + 0.14 / scale;
  function slice(y: number): Span | null {
    if (y < top || y > bottom) return null;
    const height = (seat.y - y) * scale;
    let left = Infinity, right = -Infinity;
    for (const pose of poses) {
      const rise = height - pose.shoulderY;
      if (Math.abs(rise) > reach) continue;
      const span = halfChord(reach, rise);
      left = Math.min(left, seat.x + (pose.shoulderX - span) / scale);
      right = Math.max(right, seat.x + (pose.shoulderX + span) / scale);
    }
    left = Math.max(left, ahead, edge);
    right = Math.min(right, design.frame.w - edge);
    return left <= right ? [left, right] : null;
  }
  return region(top, bottom, scale, slice, (point) => {
    if (point.y > bottom) return "low";
    if (point.x < ahead) return "close";
    const span = slice(point.y);
    if (!span || point.x > span[1] || point.x < span[0]) return "far";
    return null;
  });
}
