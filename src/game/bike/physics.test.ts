import { describe, expect, it } from "vitest";
import type { BikeDesign, P, WheelDesign } from "../postgame.ts";
import { wheelContour } from "./contour.ts";
import { bikeScale, bikeWheelbase } from "./layout.ts";
import { createBikeSim, sample, wheelRolling } from "./physics.ts";
import { sampleBikeDesign } from "./samples.ts";

const TURN = 2 * Math.PI;
const base = sampleBikeDesign();
const metre = bikeScale(base);

function wheel(shape: P[], hub = { x: 175, y: 285 }, offset: P = { x: 0, y: 0 }): WheelDesign {
  const closed = [...shape, shape[0]];
  return {
    hub: { x: hub.x + offset.x, y: hub.y + offset.y },
    art: { ...base.rear.art, strokes: [{ c: "#123456", p: closed.flatMap((p) => [hub.x + p.x, hub.y - p.y]) }] }
  };
}

function ellipse(a: number, b: number, count = 192): P[] {
  return Array.from({ length: count }, (_, i) => {
    const angle = i * TURN / count;
    return { x: a * Math.cos(angle), y: b * Math.sin(angle) };
  });
}

function symmetricBike(shape: P[]): BikeDesign {
  return { ...base, rear: wheel(shape, base.rear.hub), front: wheel(shape, base.front.hub) };
}

function geometry(design: WheelDesign) {
  const result = wheelContour(design, metre);
  if (!result.ok) throw new Error(result.reason);
  return result;
}

function heights(track: ReturnType<typeof wheelRolling>, n: number, turns = 1) {
  return Array.from({ length: n }, (_, i) => track.contactAt(i * TURN * turns / n).height);
}

function within(actual: number, expected: number, fraction = 0.01) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.abs(expected) * fraction);
}

describe("rigid bicycle geometry", () => {
  it("keeps a centred circle level over several turns and rolls one circumference per turn", () => {
    const r = 112 * metre;
    const circle = wheelRolling(geometry(wheel(ellipse(112, 112))).hull);
    for (const height of heights(circle, 840, 5)) within(height, r);
    within(circle.distanceAtAngle(5 * TURN) / 5, TURN * r);
    const { state } = sample(symmetricBike(ellipse(112, 112)), 5 * TURN * r);
    within(state.thetaR, 5 * TURN);
    within(state.hR, r);
  });

  it("uses the support height of the ellipse, with extrema b and a and period pi", () => {
    const a = 124, b = 72;
    const track = wheelRolling(geometry(wheel(ellipse(a, b))).hull);
    const data = heights(track, 256);
    within(Math.min(...data), b * metre);
    within(Math.max(...data), a * metre);
    for (let i = 0; i < 128; i++) within(data[i + 128], data[i]);
    expect(track.contactAt(Math.PI / 2).height - track.contactAt(0).height).toBeGreaterThan(0.1);
  });

  it("uses the actual hub on an offset circle, giving one bump of the offset amplitude per turn", () => {
    const offset = 36;
    const track = wheelRolling(geometry(wheel(ellipse(110, 110), base.rear.hub, { x: offset, y: 0 })).hull);
    const data = heights(track, 256);
    within((Math.max(...data) - Math.min(...data)) / 2, offset * metre);
    within(track.contactAt(TURN / 4).height, (110 - offset) * metre);
    within(track.contactAt(3 * TURN / 4).height, (110 + offset) * metre);
    for (let i = 0; i < data.length; i++) within(track.contactAt(TURN + i * TURN / 256).height, data[i]);
  });

  it("finds the irregular hull's true peak and produces motion beyond a first harmonic", () => {
    let seed = 14991;
    const shape = ellipse(110, 110, 29).map(({ x, y }) => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const factor = 0.73 + (seed / 2 ** 32) * 0.47;
      return { x: x * factor, y: y * factor };
    });
    const contour = geometry(wheel(shape));
    const track = wheelRolling(contour.hull);
    const data = heights(track, 4096);
    within(Math.max(...data), contour.maxRadius, 0.00001);
    const halfSums = data.slice(0, 2048).map((h, i) => h + data[i + 2048]);
    expect(Math.max(...halfSums) - Math.min(...halfSums)).toBeGreaterThan(0.01);
  });

  it("measures more bumpiness on a square than an ellipse, and more on an ellipse than a circle", () => {
    const square = [{ x: -85, y: -85 }, { x: 85, y: -85 }, { x: 85, y: 85 }, { x: -85, y: 85 }];
    const circle = sample(symmetricBike(ellipse(110, 110))).metrics;
    const oval = sample(symmetricBike(ellipse(110, 85))).metrics;
    const angular = sample(symmetricBike(square)).metrics;
    expect(circle.heightPeakToPeak).toBeLessThan(oval.heightPeakToPeak);
    expect(oval.heightPeakToPeak).toBeLessThan(angular.heightPeakToPeak);
    expect(circle.heightRms).toBeLessThan(oval.heightRms);
    expect(oval.heightRms).toBeLessThan(angular.heightRms);
  });

  it("pitches toward the smaller front wheel at rest and retains a rigid hub-to-hub length", () => {
    const design = sampleBikeDesign("mixed");
    const sim = createBikeSim(design);
    const state = sim.state;
    expect(state.pitch).toBeLessThan(0);
    expect(state.pitch).toBeCloseTo(Math.asin((state.hF - state.hR) / bikeWheelbase(design)), 12);
    for (let i = 0; i < 200; i++) {
      sim.step(1 / 60);
      expect(Math.hypot(state.frontX - state.x, state.hF - state.hR)).toBeCloseTo(bikeWheelbase(design), 12);
    }
  });

  it("rolls exactly the hull perimeter per turn and inverts distance on each supporting vertex", () => {
    const { hull } = geometry(sampleBikeDesign("irregular").rear);
    const perimeter = hull.reduce((sum, p, i) => {
      const q = hull[(i + 1) % hull.length];
      return sum + Math.hypot(p.x - q.x, p.y - q.y);
    }, 0);
    const track = wheelRolling(hull);
    expect(track.distanceAtAngle(TURN)).toBeCloseTo(perimeter, 10);
    for (let i = 0; i < 240; i++) {
      const angle = (i / 53) * TURN;
      expect(track.angleAtDistance(track.distanceAtAngle(angle))).toBeCloseTo(angle, 9);
    }
  });

  it("has equivalent travel and observed bump height when stepped at 30, 60 and 144 fps", () => {
    const design = sampleBikeDesign("oval");
    const runs = [30, 60, 144].map((fps) => {
      const sim = createBikeSim(design);
      let low = sim.state.hR;
      let high = low;
      for (let i = 0; i < fps * 4; i++) {
        sim.step(1 / fps);
        low = Math.min(low, sim.state.hR);
        high = Math.max(high, sim.state.hR);
      }
      return { x: sim.state.x, range: high - low };
    });
    for (const run of runs.slice(1)) {
      within(run.x, runs[0].x, 0.02);
      within(run.range, runs[0].range, 0.02);
    }
  });

  it("remains finite with tiny, thin and near-edge hub geometries", () => {
    const designs = [
      wheel(ellipse(5, 5)),
      wheel(ellipse(110, 1.5, 128)),
      wheel(ellipse(110, 110), base.rear.hub, { x: 109.999, y: 0 })
    ];
    for (const rear of designs) {
      const sim = createBikeSim({ ...base, rear }, 1);
      for (let i = 0; i < 100; i++) {
        sim.step(1 / 60);
        const { x, v, hR, hF, thetaR, thetaF, frameY, pitch, seat, contactR, contactF } = sim.state;
        expect([x, v, hR, hF, thetaR, thetaF, frameY, pitch, seat.x, seat.y, contactR.x, contactF.x].every(Number.isFinite)).toBe(true);
        expect(hR).toBeGreaterThan(0);
      }
      expect(sample({ ...base, rear }, 1).metrics.heightRms).toBeGreaterThanOrEqual(0);
    }
  });

  it("bridges a dent exactly as the hull bridges it", () => {
    const a = { x: -90, y: -90 }, b = { x: 90, y: -90 };
    const c = { x: 90, y: 90 }, d = { x: -90, y: 90 };
    const plain = wheelRolling(geometry(wheel([a, b, c, d])).hull);
    const dent = wheelRolling(geometry(wheel([a, b, c, { x: 0, y: 25 }, d])).hull);
    expect(dent.perimeter).toBeCloseTo(plain.perimeter, 12);
    expect(heights(dent, 192)).toEqual(heights(plain, 192));
  });
});
