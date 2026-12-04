import type { BikeDesign, P } from "../postgame.ts";
import { wheelContour, type WheelContour } from "./contour.ts";
import { bikeHeading, bikeScale, bikeWheelbase } from "./layout.ts";
import { WHEEL_SIZE_DIFFERENCE } from "./validate.ts";

const TURN = 2 * Math.PI;
export const BIKE_FIXED_STEP = 1 / 120;
export const BIKE_RUN_DISTANCE = 10;
const MAX_SUBSTEPS = 16;
const PEDAL_SPEED = 2.1;
const PEDAL_ACCEL = 2.2;
const DRAG = 0.35;
const BRAKE = 1.8;

// Distance-weighted vertical variation in metres and frame twist in radians.
// These thresholds only choose the ride feedback. They do not gate riding.
export const SMOOTH_HEIGHT_RMS = 0.012;
export const SMOOTH_PITCH_RMS = 0.018;

interface ContactSpan {
  start: number;
  end: number;
  vertex: P;
  startX: number;
  distance: number;
}

const forwardAt = (p: P, theta: number) => p.x * Math.cos(theta) + p.y * Math.sin(theta);
const heightAt = (p: P, theta: number) => p.x * Math.sin(theta) - p.y * Math.cos(theta);

export interface WheelContact {
  /** Hub-to-ground distance and horizontal contact offset in metres. */
  height: number;
  x: number;
}

/**
 * The supporting vertex changes when an edge lies flat on the ground. While
 * a vertex p supports the wheel, d(rotated p.x)/dtheta = -h(theta). Each
 * segment's exact rolling distance is thus the decrease in rotated p.x.
 * The integral across one turn equals the perimeter of the convex hull.
 */
export function wheelRolling(hull: readonly P[]) {
  const edges = hull.map((p, i) => {
    const next = hull[(i + 1) % hull.length];
    const angle = Math.atan2(next.y - p.y, next.x - p.x);
    return { angle: angle < 0 ? angle + TURN : angle, next };
  }).sort((a, b) => a.angle - b.angle);
  const spans: ContactSpan[] = [];
  let vertex = edges[edges.length - 1].next;
  let start = 0;
  let perimeter = 0;
  function addSpan(end: number) {
    if (end <= start) return;
    const startX = forwardAt(vertex, start);
    const length = startX - forwardAt(vertex, end);
    if (length > 0) {
      spans.push({ start, end, vertex, startX, distance: perimeter });
      perimeter += length;
    }
    start = end;
  }
  for (const { angle, next } of edges) {
    addSpan(angle);
    vertex = next;
  }
  addSpan(TURN);

  function spanAt(value: number, key: "start" | "distance"): ContactSpan {
    let lo = 0;
    let hi = spans.length;
    while (hi - lo > 1) {
      const mid = (lo + hi) >>> 1;
      if (spans[mid][key] <= value) lo = mid;
      else hi = mid;
    }
    return spans[lo];
  }

  return {
    perimeter,
    contactAt(theta: number, out: WheelContact = { height: 0, x: 0 }): WheelContact {
      const angle = theta - Math.floor(theta / TURN) * TURN;
      const { vertex } = spanAt(angle, "start");
      out.height = heightAt(vertex, angle);
      out.x = forwardAt(vertex, angle);
      return out;
    },
    distanceAtAngle(theta: number) {
      const turns = Math.floor(theta / TURN);
      const angle = theta - turns * TURN;
      const span = spanAt(angle, "start");
      return turns * perimeter + span.distance + span.startX - forwardAt(span.vertex, angle);
    },
    angleAtDistance(x: number) {
      const turns = Math.floor(x / perimeter);
      const distance = x - turns * perimeter;
      const { start, end, vertex, startX, distance: offset } = spanAt(distance, "distance");
      const radius = Math.hypot(vertex.x, vertex.y);
      const contactX = Math.max(-radius, Math.min(radius, startX - (distance - offset)));
      const contactY = -Math.sqrt(Math.max(0, (radius + contactX) * (radius - contactX)));
      let angle = Math.atan2(vertex.y, vertex.x) - Math.atan2(contactY, contactX);
      angle += TURN * Math.round(((start + end) * 0.5 - angle) / TURN);
      return turns * TURN + Math.max(start, Math.min(end, angle));
    }
  };
}

/** Coordinates are world metres (+y up). Wheel angles are clockwise radians. */
export interface BikeState {
  x: number;
  v: number;
  thetaR: number;
  thetaF: number;
  hR: number;
  hF: number;
  pitch: number;
  frameY: number;
  frontX: number;
  seat: P;
  contactR: P;
  contactF: P;
  done: boolean;
}

function getWheelContours(design: BikeDesign): [WheelContour, WheelContour] {
  const scale = bikeScale(design);
  const rear = wheelContour(design.rear, scale);
  const front = wheelContour(design.front, scale);
  if (!rear.ok || !front.ok) throw new Error("Both bicycle wheels need a closed outline and an interior hub.");
  return [rear, front];
}

function createRun(design: BikeDesign, wheels: [WheelContour, WheelContour], distance: number) {
  const wheelbase = bikeWheelbase(design);
  if (!(wheelbase > 0)) throw new Error("The bicycle needs two separate hubs.");
  if (!(distance > 0 && Number.isFinite(distance))) throw new Error("The ride needs a positive finite distance.");
  const rear = wheelRolling(wheels[0].hull);
  const front = wheelRolling(wheels[1].hull);
  const scale = bikeScale(design);
  const localSeatX = (design.seat.x - design.rear.hub.x) * scale;
  const localSeatY = (design.rear.hub.y - design.seat.y) * scale;
  const drawingPitch = bikeHeading(design);
  const state: BikeState = {
    x: 0, v: 0, thetaR: 0, thetaF: 0, hR: 0, hF: 0, pitch: 0, frameY: 0, frontX: 0,
    seat: { x: 0, y: 0 }, contactR: { x: 0, y: 0 }, contactF: { x: 0, y: 0 }, done: false
  };
  const rearContact: WheelContact = { x: 0, height: 0 };
  const frontContact: WheelContact = { x: 0, height: 0 };
  let accumulator = 0;

  function pose() {
    // Invert each wheel's own integral of dx = h(theta) dtheta. This advances
    // dtheta/dt = v/h with no angular Euler error, even when the hub is near the rim.
    state.thetaR = rear.angleAtDistance(state.x);
    state.thetaF = front.angleAtDistance(state.x);
    rear.contactAt(state.thetaR, rearContact);
    front.contactAt(state.thetaF, frontContact);
    state.hR = rearContact.height;
    state.hF = frontContact.height;
    state.frameY = state.hR;
    const rise = state.hF - state.hR;
    // Use the horizontal projection of the rigid wheelbase so the drawn frame
    // stays attached at both ends. Shared rolling speed approximates the slight
    // difference in hub speed that this projection would introduce.
    const run = Math.sqrt(Math.max(0, (wheelbase - rise) * (wheelbase + rise)));
    state.pitch = Math.atan2(rise, run);
    state.frontX = state.x + run;
    state.contactR.x = state.x + rearContact.x;
    state.contactF.x = state.frontX + frontContact.x;
    const c = Math.cos(state.pitch - drawingPitch);
    const s = Math.sin(state.pitch - drawingPitch);
    state.seat.x = state.x + localSeatX * c - localSeatY * s;
    state.seat.y = state.frameY + localSeatX * s + localSeatY * c;
  }

  function reset() {
    accumulator = 0;
    state.x = state.v = 0;
    state.done = false;
    pose();
  }

  function integrate() {
    const remaining = distance - state.x;
    const targetSpeed = Math.min(PEDAL_SPEED, Math.sqrt(2 * BRAKE * remaining));
    const previousSpeed = state.v;
    state.v = state.v < targetSpeed
      ? Math.min(targetSpeed, state.v + (PEDAL_ACCEL - DRAG * state.v) * BIKE_FIXED_STEP)
      : Math.max(targetSpeed, state.v - BRAKE * BIKE_FIXED_STEP);
    const dx = (previousSpeed + state.v) * 0.5 * BIKE_FIXED_STEP;
    state.x = Math.min(distance, state.x + dx);
    if (state.x === distance) {
      state.done = true;
      state.v = 0;
    }
    pose();
  }

  reset();
  return {
    state: state as Readonly<BikeState>,
    step(dt: number) {
      if (!Number.isFinite(dt) || dt <= 0 || state.done) return;
      accumulator = Math.min(accumulator + dt, MAX_SUBSTEPS * BIKE_FIXED_STEP);
      for (let i = 0; i < MAX_SUBSTEPS && accumulator + 1e-12 >= BIKE_FIXED_STEP && !state.done; i++) {
        accumulator -= BIKE_FIXED_STEP;
        integrate();
      }
    },
    reset
  };
}

export function createBikeSim(design: BikeDesign, distance = BIKE_RUN_DISTANCE) {
  return createRun(design, getWheelContours(design), distance);
}

export interface RideMetrics {
  rearRoundness: number;
  frontRoundness: number;
  heightPeakToPeak: number;
  heightRms: number;
  pitchPeakToPeak: number;
  pitchRms: number;
  averageSpeed: number;
  pitchRateRms: number;
}

interface RideFeedback { en: string; ja: string }
const TRY_AGAIN: RideFeedback = { en: "Let's try again!", ja: "もういちど やってみよう！" };

export function rideFeedback(metrics: RideMetrics | null, rearRadius = 0, frontRadius = 0): RideFeedback {
  if (!metrics) return TRY_AGAIN;
  if (Math.abs(rearRadius - frontRadius) > WHEEL_SIZE_DIFFERENCE * Math.min(rearRadius, frontRadius)) {
    return { en: "The wheels are different!", ja: "タイヤの おおきさが ちがうね！" };
  }
  return metrics.heightRms > SMOOTH_HEIGHT_RMS || metrics.pitchRms > SMOOTH_PITCH_RMS
    ? { en: "It's bumpy!", ja: "ガタガタだね！" }
    : { en: "It's smooth!", ja: "なめらかだね！" };
}

function variation(initial: number) {
  let low = initial;
  let high = initial;
  let integral = 0;
  let squareIntegral = 0;
  return {
    measure(previous: number, value: number, dx: number) {
      low = Math.min(low, value);
      high = Math.max(high, value);
      // Integrate the change from the start to avoid subtracting large nearly equal values.
      const a = previous - initial;
      const b = value - initial;
      integral += (a + b) * 0.5 * dx;
      squareIntegral += (a * a + a * b + b * b) * dx / 3;
    },
    range: () => high - low,
    rms: (distance: number) => Math.sqrt(Math.max(0, squareIntegral / distance - (integral / distance) ** 2))
  };
}

/** Sample a full accelerating and braking ride at the same ticks as the live scene. */
export function sample(design: BikeDesign, distance = BIKE_RUN_DISTANCE) {
  const wheels = getWheelContours(design);
  const sim = createRun(design, wheels, distance);
  const { state } = sim;
  const height = variation(state.frameY);
  const pitch = variation(state.pitch);
  let time = 0;
  let pitchRateSquareIntegral = 0;
  while (!state.done) {
    const oldX = state.x;
    const oldHeight = state.frameY;
    const oldPitch = state.pitch;
    sim.step(BIKE_FIXED_STEP);
    const dx = state.x - oldX;
    height.measure(oldHeight, state.frameY, dx);
    pitch.measure(oldPitch, state.pitch, dx);
    pitchRateSquareIntegral += (state.pitch - oldPitch) ** 2 / BIKE_FIXED_STEP;
    time += BIKE_FIXED_STEP;
  }
  const metrics: RideMetrics = {
    rearRoundness: wheels[0].minRadius / wheels[0].maxRadius,
    frontRoundness: wheels[1].minRadius / wheels[1].maxRadius,
    heightPeakToPeak: height.range(),
    heightRms: height.rms(distance),
    pitchPeakToPeak: pitch.range(),
    pitchRms: pitch.rms(distance),
    averageSpeed: distance / time,
    pitchRateRms: Math.sqrt(pitchRateSquareIntegral / time)
  };
  return { distance, time, state, metrics, feedback: rideFeedback(metrics, wheels[0].effectiveRadius, wheels[1].effectiveRadius) };
}
