import * as THREE from "three";
import type { DrawnBike } from "../../objects/drawnBike.ts";
import { Character, type Look } from "../../world/characters.ts";
import { vividMat } from "../../world/materials.ts";
import { Parts } from "../../world/parts.ts";
import { wheelContour } from "./contour.ts";
import { bikeScale, tyreRadius } from "./layout.ts";
import { BIKE_RIDER, riderLean, torsoPoses, type TorsoPose } from "./riderFit.ts";

const RIG = BIKE_RIDER;
const UP = new THREE.Vector3(0, 1, 0);

interface LimbPose {
  start: THREE.Vector3;
  joint: THREE.Vector3;
  end: THREE.Vector3;
}

function limbPose(): LimbPose {
  return { start: new THREE.Vector3(), joint: new THREE.Vector3(), end: new THREE.Vector3() };
}

/** Solve the triangle between the shoulder/hip and the hand/ankle. The pole
 * selects the natural bend. Out-of-range targets stop at the end of reach. */
export function solveLimb(pose: LimbPose, target: THREE.Vector3, pole: THREE.Vector3, upper: number, lower: number) {
  const { start, joint, end } = pose;
  end.subVectors(target, start);
  const distance = end.length();
  if (distance > 1e-8) end.multiplyScalar(1 / distance);
  else end.set(1, 0, 0);
  const reach = Math.max(Math.abs(upper - lower) + 1e-6, Math.min(distance, upper + lower));
  const along = (reach * reach + upper * upper - lower * lower) / (2 * reach);
  const bend = Math.sqrt(Math.max(0, upper * upper - along * along));
  joint.copy(pole).addScaledVector(end, -pole.dot(end));
  if (joint.lengthSq() < 1e-8) {
    if (Math.abs(end.y) < 0.9) joint.set(0, 1, 0);
    else joint.set(0, 0, 1);
    joint.addScaledVector(end, -joint.dot(end));
  }
  joint.normalize().multiplyScalar(bend).addScaledVector(end, along).add(start);
  end.multiplyScalar(reach).add(start);
}

/** Work in the bike frame so a pitch or town turn moves the whole pose with
 * its saddle and grips. Only the crank and preferred lean change per frame. */
export function createRiderPose(seat: THREE.Vector3, bars: THREE.Vector3, crank: THREE.Vector3, poses: readonly TorsoPose[]) {
  const arms = [limbPose(), limbPose()] as const;
  const legs = [limbPose(), limbPose()] as const;
  const target = new THREE.Vector3(), pole = new THREE.Vector3();
  return {
    arms, legs,
    update(pitch: number, crankAngle: number) {
      const torso = riderLean(poses, bars.x - seat.x, bars.y - seat.y, pitch);
      const pedalX = RIG.crankArm * Math.cos(crankAngle), pedalY = RIG.crankArm * Math.sin(crankAngle);
      for (let i = 0; i < 2; i++) {
        const side = i === 0 ? 1 : -1;
        const arm = arms[i], leg = legs[i];
        arm.start.set(seat.x + torso.shoulderX, seat.y + torso.shoulderY, side * RIG.shoulderHalf);
        target.set(bars.x, bars.y, side * RIG.gripHalf);
        pole.set(-0.2, -1, side * 0.28);
        solveLimb(arm, target, pole, RIG.upperArm, RIG.forearm);
        leg.start.set(seat.x, seat.y, side * RIG.hipHalf);
        target.set(crank.x + side * pedalX, crank.y + side * pedalY + RIG.ankleRise, side * RIG.pedalHalf);
        pole.set(1, 0, side * 0.24);
        solveLimb(leg, target, pole, RIG.thigh, RIG.shin);
      }
      return torso.angle;
    }
  };
}

/** Keep the stock head and body, with rider-only bent limbs. */
export function seatRider(bike: DrawnBike, look: Look) {
  const character = new Character(look);
  const pivot = new THREE.Group();
  const limbs = new THREE.Group();
  bike.seatAnchor.add(pivot);
  bike.frame.add(limbs);
  pivot.add(character.model);
  const model = character.model;
  model.scale.setScalar(RIG.modelScale);
  model.rotation.y = Math.PI / 2;
  model.position.y = -RIG.hipHeight * RIG.modelScale;
  character.head.rotation.y = -0.18;
  character.armL.visible = character.armR.visible = character.legL.visible = character.legR.visible = false;

  const design = bike.design;
  const scale = bikeScale(design);
  const front = wheelContour(design.front, scale);
  const width = design.front.art.strokes.reduce((w, stroke) => Math.max(w, stroke.w ?? w), design.front.art.lw);
  const poses = torsoPoses(design, design.seat, scale, tyreRadius(front, width, scale));
  const rig = createRiderPose(bike.seatAnchor.position, bike.barsAnchor.position, bike.crankAnchor.position, poses);
  const axis = new THREE.Vector3();

  function mesh(parts: Parts) {
    const part = parts.mesh(vividMat);
    limbs.add(part);
    return part;
  }
  function segment(length: number, radius: number, color: THREE.ColorRepresentation) {
    return mesh(new Parts().capsule(radius, length, color));
  }
  const legColor = look.skirt || look.shorts ? look.skin : look.legs;
  const meshes = rig.arms.map(() => ({
    upperArm: segment(RIG.upperArm, 0.059, look.shirt),
    forearm: segment(RIG.forearm, 0.044, look.skin),
    hand: mesh(new Parts().sphere(0.052, look.skin)),
    thigh: segment(RIG.thigh, 0.065, legColor),
    shin: segment(RIG.shin, 0.05, legColor),
    shoe: mesh(new Parts().rbox(0.17, 0.074, 0.12, 0.032, look.shoes, { p: [0.022, 0, 0] }))
  }));
  function align(part: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3) {
    part.position.addVectors(a, b).multiplyScalar(0.5);
    part.quaternion.setFromUnitVectors(UP, axis.subVectors(b, a).normalize());
  }
  const geometries = new Set<THREE.BufferGeometry>();
  for (const group of [model, limbs]) {
    group.traverse((node) => { if (node instanceof THREE.Mesh) geometries.add(node.geometry); });
  }
  function pose() {
    const pitch = bike.frame.rotation.z;
    const lean = rig.update(pitch, bike.crankAnchor.rotation.z);
    pivot.rotation.z = -lean;
    // Counter-rotate around the centre of the head so Hana looks along the road.
    const tilt = pitch - lean;
    character.head.rotation.x = tilt;
    character.head.position.y = 0.74 + 0.27 * (1 - Math.cos(tilt));
    character.head.position.z = -0.27 * Math.sin(tilt);
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i], arm = rig.arms[i], leg = rig.legs[i];
      align(m.upperArm, arm.start, arm.joint);
      align(m.forearm, arm.joint, arm.end);
      m.hand.position.copy(arm.end);
      align(m.thigh, leg.start, leg.joint);
      align(m.shin, leg.joint, leg.end);
      m.shoe.position.copy(leg.end);
    }
  }

  pose();
  return {
    pose, character,
    dispose() {
      pivot.removeFromParent();
      limbs.removeFromParent();
      for (const geometry of geometries) geometry.dispose();
    }
  };
}
