import { describe, expect, it } from "vitest";
import { makeCourse, Run } from "./simulation.ts";

const dt = 1 / 60;
const profile = [[0, 0], [0.25, 1], [1, 0]];

describe("winter slope", () => {
  it("repeats a course and follows the drawn crest", () => {
    const a = makeCourse("ski", "normal", profile);
    const b = makeCourse("ski", "normal", profile);
    expect(a.gates).toEqual(b.gates);
    expect(a.obstacles).toEqual(b.obstacles);
    expect(a.bumps).toEqual(b.bumps);
    for (let z = 0; z <= a.length; z++) {
      expect(a.height(z)).toBe(b.height(z));
      expect(a.center(z)).toBe(b.center(z));
      if (z <= 90) expect(a.height(z)).toBeLessThan(a.height(90) * z / 90 + 0.15);
    }
    const reversed = makeCourse("ski", "normal", [[0, 0], [0.75, 1], [1, 0]]);
    expect(a.grade(90)).toBeGreaterThan(reversed.grade(90));
    expect(a.grade(270)).toBeLessThan(reversed.grade(270));
  });

  it.each(["easy", "normal", "hard"] as const)("keeps %s gates inside the fences and free of rocks", level => {
    const c = makeCourse("ski", level, profile);
    expect(c.gates.length).toBe({ easy: 6, normal: 9, hard: 12 }[level]);
    for (const gate of c.gates) {
      expect(Math.abs(gate.x) + gate.halfWidth).toBeLessThan(c.halfWidth);
      for (const rock of c.obstacles) {
        const dx = Math.max(0, Math.abs(rock.x - gate.x) - gate.halfWidth);
        expect(Math.hypot(dx, rock.z - gate.z)).toBeGreaterThan(rock.radius);
      }
    }
  });

  it("carves smoothly and nudges back from a fence", () => {
    const run = new Run(makeCourse("ski", "easy"), 0);
    run.step(dt, 1);
    expect(run.player.heading).toBeLessThan(0);
    expect(run.player.heading).toBeGreaterThan(-0.2);
    for (let i = 0; i < 90; i++) run.step(dt, 1);
    expect(run.player.lateral).toBeLessThan(-0.5);
    run.player.lateral = -run.course.halfWidth + 0.42;
    const speed = run.player.speed;
    run.step(dt, 1);
    expect(run.player.heading).toBeGreaterThan(0);
    expect(run.player.speed).toBeLessThan(speed);
    expect(run.player.speed).toBeGreaterThan(0);
  });

  it("recovers from a head-on hit and restarts from rest", () => {
    const run = new Run(makeCourse("ski", "normal"), 1);
    for (let i = 0; i < 1200 && !run.player.fallen; i++) run.step(dt, 0);
    expect(run.player.fallen).toBeGreaterThan(0);
    expect(run.player.speed).toBe(0);
    const z = run.player.z;
    for (let i = 0; i < 96; i++) run.step(dt, 0);
    expect(run.player.fallen).toBe(0);
    expect(run.player.z).toBeGreaterThan(z);
    expect(run.player.falls).toBe(1);
  });

  it.each(["easy", "normal", "hard", "sled"] as const)("finishes %s with no input, including the companions", mode => {
    const course = mode === "sled" ? makeCourse("sled", "hard") : makeCourse("ski", mode);
    const run = new Run(course, 2);
    let hop = 0;
    for (let i = 0; i < 90 / dt && run.companions.some(r => r.z < course.length); i++) {
      run.step(dt, 0);
      hop = Math.max(hop, run.player.air);
    }
    expect(run.finished).toBe(true);
    expect(run.time).toBeLessThan(90);
    expect(run.companions.every(r => r.z === course.length)).toBe(true);
    expect(hop).toBeGreaterThan(0.1);
    if (mode === "sled") {
      expect(run.player.falls).toBe(0);
      expect(run.place).toBe(1);
      expect(run.companions).toHaveLength(2);
    }
  });
});
