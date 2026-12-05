import type { BikeDesign, P } from "../postgame.ts";

/** Dimensions of Hana's seated rig and the bicycle hardware, in metres. */
export const BIKE_RIDER = {
  hipHeight: 0.355, modelScale: 1.18,
  torso: (0.69 - 0.355) * 1.18, head: (0.74 + 0.27 - 0.355) * 1.18,
  shoulderHalf: 0.215 * 1.18, hipHalf: 0.09 * 1.18,
  upperArm: 0.28, forearm: 0.32, thigh: 0.31, shin: 0.31,
  gripHalf: 0.126, pedalHalf: 0.146, crankArm: 0.092, ankleRise: 0.046,
  maxLean: 38 * Math.PI / 180
};

export interface TorsoPose {
  angle: number;
  shoulderX: number;
  shoulderY: number;
  clearance: number;
}

/** Check the upper body against frame ink and the spinning front tyre envelope.
 * Coordinates are saddle-relative, with +y up. This runs when a fitting changes,
 * never during animation. */
export function torsoPoses(design: BikeDesign, seat: P, scale: number, frontRadius: number): TorsoPose[] {
  const headRadius = 0.365, shoulderRadius = 0.21;
  const { torso, head, maxLean } = BIKE_RIDER;
  const fx = (design.front.hub.x - seat.x) * scale;
  const fy = (seat.y - design.front.hub.y) * scale;
  const poses = Array.from({ length: 20 }, (_, i) => {
    const angle = maxLean * i / 19;
    const sin = Math.sin(angle), cos = Math.cos(angle);
    const sx = torso * sin, sy = torso * cos, hx = head * sin, hy = head * cos;
    const clearance = Math.min(
      Math.hypot(sx - fx, sy - fy) - frontRadius - shoulderRadius,
      Math.hypot(hx - fx, hy - fy) - frontRadius - headRadius);
    return { angle, shoulderX: sx, shoulderY: sy, hx, hy, clearance };
  });
  const top = head + headRadius, right = head * Math.sin(maxLean) + headRadius;
  const bottom = Math.min(head * Math.cos(maxLean) - headRadius, torso * Math.cos(maxLean) - shoulderRadius);
  for (const { p, w = design.frame.lw } of design.frame.strokes) {
    const ink = w * scale / 2 + 0.014;
    for (let i = 0; i + 1 < p.length; i += 2) {
      const j = Math.min(i + 2, p.length - 2);
      const ax = (p[i] - seat.x) * scale, ay = (seat.y - p[i + 1]) * scale;
      const bx = (p[j] - seat.x) * scale, by = (seat.y - p[j + 1]) * scale;
      if (Math.max(ay, by) + ink < bottom || Math.min(ay, by) - ink > top ||
          Math.min(ax, bx) - ink > right || Math.max(ax, bx) + ink < -headRadius) continue;
      for (const pose of poses) {
        pose.clearance = Math.min(pose.clearance,
          segmentDistance(pose.shoulderX, pose.shoulderY, ax, ay, bx, by) - ink - shoulderRadius,
          segmentDistance(pose.hx, pose.hy, ax, ay, bx, by) - ink - headRadius);
      }
    }
  }
  return poses;
}

function segmentDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax, dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared)) : 0;
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

/** Prefer an upright pose for high grips and a forward lean for lower grips.
 * Choose a clear pose that reaches, or the closest clear pose on a legacy bike. */
export function riderLean(poses: readonly TorsoPose[], gripX: number, gripY: number, pitch: number) {
  const { gripHalf, shoulderHalf, maxLean, upperArm, forearm } = BIKE_RIDER;
  const preferred = Math.max(0, Math.min(maxLean,
    0.28 + 0.62 * (gripX - 0.52) - 2.8 * gripY + pitch * 0.6));
  const reachSquared = (upperArm + forearm - 0.009) ** 2 - (shoulderHalf - gripHalf) ** 2;
  let best = poses[0], score = Infinity;
  for (const pose of poses) {
    const distanceSquared = (gripX - pose.shoulderX) ** 2 + (gripY - pose.shoulderY) ** 2;
    const angleFromVertical = pose.angle - pitch;
    const excessLean = Math.max(0, Math.abs(angleFromVertical) - maxLean);
    // Clear the frame first. Among clear poses, reaching the grip takes priority
    // over keeping an exact angle as the bike pitches.
    const reachExcess = Math.max(0, distanceSquared - reachSquared);
    const cost = (pose.clearance < 0 ? 10000 - 1000 * pose.clearance : 0) +
      (reachExcess > 0 ? 100 + 1000 * reachExcess : 0) +
      2 * excessLean + Math.abs(pose.angle - preferred);
    if (cost < score) { best = pose; score = cost; }
  }
  return best;
}
