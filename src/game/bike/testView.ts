/**
 * The test ride's camera (2026-12-04). The ride runs east in the north lane between the house
 * at x -8.8 and the bus-stop noticeboard, and the camera travels with it over the far pavement,
 * in front of the far houses' eaves, so nothing ever stands between it and the bike.
 */
import { NORTH_LANE_Z } from "../town/traffic.ts";

export const TEST_RIDE = { startX: -11, z: NORTH_LANE_Z };
/** South of the pavement route, north of the far houses' eaves (z 10.55 and beyond). */
export const TEST_CAMERA_Z = 10.35;
/** Engine camera: 38° vertical, 1366 x 768. */
const TAN_V = Math.tan((38 / 2) * Math.PI / 180);
const ASPECT = 1366 / 768;

/** A side-on view holding a bike and rider `height` x `length` metres, bike centred on `x`. */
export function testRideView(x: number, height: number, length: number) {
  const lookY = height * 0.5;
  const dz = TEST_CAMERA_Z - TEST_RIDE.z;
  const distance = Math.max(4, (height * 0.68) / TAN_V, (length * 0.72) / (TAN_V * ASPECT));
  // The street limits how far back it can go, so a bigger bike is seen from a little higher up.
  const up = Math.sqrt(Math.max(0.2, distance ** 2 - dz ** 2));
  return { pos: { x, y: lookY + up, z: TEST_CAMERA_Z }, look: { x, y: lookY, z: TEST_RIDE.z } };
}
