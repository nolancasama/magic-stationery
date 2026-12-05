import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { BikeDesign, P } from "../postgame.ts";
import { wheelContour } from "./contour.ts";
import { bikeCrank, bikeHeading, bikeScale, tyreRadius } from "./layout.ts";
import { BIKE_FIXED_STEP, createBikeSim } from "./physics.ts";
import { createRiderPose } from "./rider.ts";
import { BIKE_RIDER as rig, torsoPoses } from "./riderFit.ts";
import { sampleBikeDesign, sampleBikeFitting } from "./samples.ts";

function rider(design: BikeDesign) {
  const scale = bikeScale(design);
  const frontRadius = tyreRadius(wheelContour(design.front, scale), design.front.art.lw, scale);
  const toMetres = ({ x, y }: P) => new Vector3(x * scale, -y * scale, 0);
  const seat = toMetres(design.seat), grip = toMetres(design.bars);
  const crank = toMetres(bikeCrank(design.rear.hub, design.front.hub));
  const torsos = torsoPoses(design, design.seat, scale, frontRadius);
  return { pose: createRiderPose(seat, grip, crank, torsos), grip, crank, torsos };
}

function lengths(pose: ReturnType<typeof createRiderPose>) {
  for (const arm of pose.arms) {
    expect(arm.start.distanceTo(arm.joint)).toBeCloseTo(rig.upperArm, 8);
    expect(arm.joint.distanceTo(arm.end)).toBeCloseTo(rig.forearm, 8);
  }
  for (const leg of pose.legs) {
    expect(leg.start.distanceTo(leg.joint)).toBeCloseTo(rig.thigh, 8);
    expect(leg.joint.distanceTo(leg.end)).toBeCloseTo(rig.shin, 8);
  }
}

function contacts(model: ReturnType<typeof rider>, crankAngle: number) {
  const { pose, grip, crank } = model;
  for (let i = 0; i < 2; i++) {
    const side = 1 - i * 2;
    expect(pose.arms[i].end.distanceTo(new Vector3(grip.x, grip.y, side * rig.gripHalf))).toBeLessThan(1e-8);
    const ankle = new Vector3(crank.x + side * rig.crankArm * Math.cos(crankAngle),
      crank.y + side * rig.crankArm * Math.sin(crankAngle) + rig.ankleRise, side * rig.pedalHalf);
    expect(pose.legs[i].end.distanceTo(ankle)).toBeLessThan(1e-8);
  }
}

describe("seated bicycle pose", () => {
  it("leans toward low grips, sits taller for high grips, and clears the frame", () => {
    const models = [sampleBikeFitting("high-bars"), sampleBikeDesign(), sampleBikeFitting("low-bars")].map(rider);
    const leans = models.map((model) => {
      const lean = model.pose.update(0, 0);
      expect(model.torsos.find((pose) => pose.angle === lean)!.clearance).toBeGreaterThan(0);
      expect(lean).toBeLessThanOrEqual(rig.maxLean);
      lengths(model.pose);
      contacts(model, 0);
      return lean;
    });
    expect(leans[0]).toBeLessThan(leans[1]);
    expect(leans[1]).toBeLessThan(leans[2]);
  });

  it("reaches as far as the fixed arms allow on an imported bike with distant grips", () => {
    const design = sampleBikeDesign();
    design.bars.x += 240;
    const { pose, grip } = rider(design);
    expect(pose.update(0, 0)).toBeLessThanOrEqual(rig.maxLean);
    lengths(pose);
    const arm = pose.arms[0];
    expect(arm.start.distanceTo(arm.end)).toBeCloseTo(rig.upperArm + rig.forearm, 8);
    expect(arm.end.x).toBeLessThan(grip.x);
  });

  it("keeps limbs fixed and contacts attached throughout a bumpy ride", () => {
    const design = sampleBikeDesign("oval");
    const sim = createBikeSim(design);
    const model = rider(design);
    const startPitch = sim.state.pitch;
    let pitchChange = 0;
    for (let i = 0; i < 750 && !sim.state.done; i++) {
      sim.step(BIKE_FIXED_STEP);
      const pitch = sim.state.pitch - bikeHeading(design);
      pitchChange = Math.max(pitchChange, Math.abs(sim.state.pitch - startPitch));
      const angle = -(sim.state.x % 2.5) * 2 * Math.PI / 2.5;
      model.pose.update(pitch, angle);
      if (i % 5 === 0) {
        lengths(model.pose);
        contacts(model, angle);
      }
    }
    expect(pitchChange).toBeGreaterThan(0.07);
  });
});
