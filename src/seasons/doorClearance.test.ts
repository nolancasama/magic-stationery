import { describe, expect, it } from "vitest";
import { circleInDoorSector, circleInDoorway, circleTouchesDoor, doorAllowsPassage, doorDetour, doorOccupied, segmentTouchesDoor, stepDoor, type DoorClearance } from "./doorClearance.ts";

const left: DoorClearance = { hingeX: 0, hingeZ: 0, width: 1.2, thickness: 0.085, height: 1.7,
  left: 0, right: 1.2, front: 0, closedAngle: 0, openAngle: Math.PI * 0.55, mechanism: "hinge" };
const circle = (x: number, z: number, radius = 0.26) => ({ x, z, radius });

describe("fitted house door clearance", () => {
  it("routes the observed approach around the open leaf and leaves clear approaches alone", () => {
    const door = { ...left, hingeX: -0.5, hingeZ: 1.709, front: 1.709, width: 0.98,
      left: -0.5, right: 0.48, openAngle: 1.73 };
    const start = circle(-0.96, 2.70), end = { x: 0, z: 3.06 };
    const point = doorDetour(door, start, end, 1);
    expect(point).not.toBeNull();
    expect(segmentTouchesDoor(door, start, point!, 1)).toBe(false);
    expect(segmentTouchesDoor(door, { ...point!, radius: start.radius }, end, 1)).toBe(false);
    expect(doorDetour(door, circle(0, 3.2), end, 1)).toBeNull();
    expect(doorDetour(door, start, end, 0)).toBeNull();
  });
  it("holds open through a crossing, pauses an interrupted closing, and closes immediately once clear", () => {
    expect(stepDoor(left, 1, false, 0.1, [circle(0.6, 0.4)])).toEqual({ progress: 1, blocked: true });
    expect(stepDoor(left, 0.7, false, 0.1, [circle(0.6, 0.4)])).toEqual({ progress: 0.7, blocked: true });
    expect(stepDoor(left, 0.7, false, 0.1, []).progress).toBeCloseTo(0.46);
    expect(stepDoor(left, 0, true, 0.1, [circle(0.6, 0.15)])).toEqual({ progress: 0, blocked: true });
    expect(stepDoor(left, 0, true, 0.1, [circle(0.6, 1.58)]).progress).toBeCloseTo(0.24);
  });
  it("includes doorway circles and the swept arc, but excludes waiting spots and interior retreat", () => {
    expect(circleInDoorway(left, circle(0.6, -0.3))).toBe(true);
    expect(circleInDoorSector(left, circle(0.8, 0.8))).toBe(true);
    expect(circleInDoorSector(left, circle(0.8, 1.2))).toBe(true);
    expect(doorOccupied(left, circle(0.6, 1.58))).toBe(false);
    expect(doorOccupied(left, circle(0.6, -0.65))).toBe(false);
    expect(circleInDoorSector(left, circle(-0.8, 0.3))).toBe(false);
  });
  it("tests circle radii at radial boundaries and hinge, including adult scales", () => {
    expect(circleInDoorSector(left, circle(0.8, -0.25, 0.3))).toBe(true);
    expect(circleInDoorSector(left, circle(0.8, -0.25, 0.1))).toBe(false);
    expect(circleInDoorSector(left, circle(-0.1, -0.1))).toBe(true);
  });
  it("checks only the next animation sweep when opening is obstructed", () => {
    expect(circleInDoorSector(left, circle(0.1, 1), 0, 0.1)).toBe(false);
    expect(circleInDoorSector(left, circle(0.1, 1), 1.2, 1.5)).toBe(true);
  });
  it.each([0.19, 0.26, 0.33])("requires physical crossing clearance for radius %s", (radius) => {
    expect(doorAllowsPassage(left, 0, radius)).toBe(false);
    expect(doorAllowsPassage(left, 0.3, radius)).toBe(false);
    expect(doorAllowsPassage(left, 1, radius)).toBe(true);
    expect(circleTouchesDoor(left, circle(0.6, 0, radius), 0)).toBe(true);
    expect(circleTouchesDoor(left, circle(0.6, 0, radius), 1)).toBe(false);
  });
  it("mirrors a right hinge and handles sectors crossing angle wrap", () => {
    const right = { ...left, hingeX: 1.2, closedAngle: Math.PI, openAngle: Math.PI * 0.45 };
    expect(circleInDoorSector(right, circle(0.4, 0.8))).toBe(true);
    expect(doorAllowsPassage(right, 1, 0.3)).toBe(true);
    const wrapped = { ...left, closedAngle: Math.PI * 0.9, openAngle: Math.PI * 1.4 };
    expect(circleInDoorSector(wrapped, circle(-0.8, -0.6))).toBe(true);
  });
  it("keeps sliding/lifting doors blocked until their animation clears, with no swing sector", () => {
    for (const mechanism of ["slide", "lift"] as const) {
      const door = { ...left, mechanism };
      expect(circleInDoorSector(door, circle(0.6, 0.6))).toBe(false);
      expect(doorAllowsPassage(door, 0.5, 0.26)).toBe(false);
      expect(doorAllowsPassage(door, 1, 0.26)).toBe(true);
    }
  });
});
