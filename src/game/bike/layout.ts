import type { BikeDesign, P } from "../postgame.ts";

/** World width in metres of the entire shared side-view drawing canvas. */
export const BIKE_WIDTH_M = 2.2;
export const BIKE_CANVAS_WIDTH = 800;
export const BIKE_CANVAS_HEIGHT = 420;
export const REAR_HUB: P = { x: 175, y: 285 };
export const FRONT_HUB: P = { x: 625, y: 285 };
export const DEFAULT_SEAT: P = { x: 332, y: 105 };
export const DEFAULT_BARS: P = { x: 565, y: 80 };
export const GUIDE_RADIUS = 115;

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
