import { describe, expect, it } from "vitest";
import { newRace, RACE_LENGTH, RIVAL_SPEED, stepRace } from "./car.ts";
import { newTop, stepTop, topTiming } from "./top.ts";
import { kendamaString, kendamaTiming, newKendama, stepKendama, STRING_LENGTH, swingPoint } from "./kendama.ts";
import { newPlush, plushMotion, plushPose, stepPlush } from "./plush.ts";

const dt = 1 / 60;

describe("toy car", () => {
  it("changes lanes smoothly and a cone slows only the car in its lane", () => {
    let upper = newRace();
    let lower = newRace();
    while (upper.nextObstacle === 0) {
      upper = stepRace(upper, dt, true, 0);
      lower = stepRace(lower, dt, true, 1);
    }
    expect(upper.lanePosition).toBeLessThan(0.01);
    expect(upper.bump).toBeGreaterThan(0);
    expect(lower.bump).toBe(0);
    expect(upper.speed).toBeLessThan(lower.speed);
    const released = stepRace(lower, dt, false);
    expect(released.speed).toBeLessThan(lower.speed);
  });

  it("can finish in 30–60 seconds and also completes after the rival", () => {
    let race = newRace();
    while (race.seconds < 60 && race.distance < RACE_LENGTH) race = stepRace(race, dt, true, 0);
    expect(race.distance).toBe(RACE_LENGTH);
    expect(race.seconds).toBeGreaterThanOrEqual(30);
    expect(race.seconds).toBeLessThan(60);
    let slow = stepRace(newRace(), dt, true);
    while (slow.seconds < 60 && slow.distance < RACE_LENGTH) slow = stepRace(slow, dt, slow.seconds >= 20);
    expect(slow.phase).toBe("finished");
    expect(slow.seconds * RIVAL_SPEED).toBeGreaterThan(RACE_LENGTH);
  });
});

describe("spinning top", () => {
  it("decays and falls without well-timed input", () => {
    let top = stepTop(newTop(), dt, true);
    expect(top.speed).toBe(1);
    top = stepTop(top, 1, false);
    expect(top.speed).toBeLessThan(1);
    expect(topTiming(top.seconds)).toBe(false);
    while (top.seconds < 7 && top.phase === "spinning") top = stepTop(top, dt, false);
    expect(top.phase).toBe("fallen");
    expect(top.speed).toBe(0);
  });

  it("rewards the timing window and does not stack presses during cooldown", () => {
    const ready = stepTop(newTop(), dt, true);
    const early = stepTop(ready, 1, true);
    expect(early.speed - stepTop(ready, 1, false).speed).toBeCloseTo(0.025);
    const beat = stepTop(ready, 1.6, false);
    expect(topTiming(beat.seconds)).toBe(true);
    const boost = stepTop(beat, dt, true);
    expect(boost.speed).toBeGreaterThan(beat.speed + 0.2);
    expect(stepTop(boost, dt, true).speed).toBe(stepTop(boost, dt, false).speed);
    let top = beat;
    while (top.seconds < 10 && top.phase === "spinning") top = stepTop(top, dt, topTiming(top.seconds) && top.cooldown === 0);
    expect(top.phase).toBe("finished");
    expect(top.seconds).toBe(10);
  });
});

describe("kendama", () => {
  it("lifts along the cup side before descending and mirrors for the small cup", () => {
    const launch = swingPoint(1, 0);
    const apex = swingPoint(1, 1.03);
    const landing = swingPoint(1, 1.62);
    expect(apex.y).toBeLessThan(0);
    expect(apex.y).toBeLessThan(landing.y);
    expect(launch.y).toBeGreaterThan(0);
    for (let t = 0; t < 1.62; t += dt) {
      expect(swingPoint(1, t).x).toBeGreaterThan(70);
      expect(swingPoint(2, t).x).toBeLessThan(-70);
    }
  });

  it("narrows the catch window for each challenge and settles a catch precisely once", () => {
    expect(kendamaTiming(1, 1.19)).toBe(true);
    expect(kendamaTiming(2, 1.19)).toBe(false);
    expect(kendamaTiming(2, 1.23)).toBe(true);
    expect(kendamaTiming(3, 1.23)).toBe(false);
    for (const challenge of [1, 2, 3] as const) {
      let ken = stepKendama(newKendama(), dt, true, challenge);
      while (ken.elapsed < 1.33) ken = stepKendama(ken, dt, false, challenge);
      expect(kendamaTiming(challenge, ken.elapsed)).toBe(true);
      ken = stepKendama(ken, dt, true, challenge);
      expect(ken.phase).toBe("settling");
      ken = stepKendama(ken, 0.2, false, challenge);
      expect(ken.phase).toBe("caught");
      expect(stepKendama(ken, dt, true, challenge)).toBe(ken);
    }
  });

  it("allows immediate retry after a mistimed swing", () => {
    let ken = stepKendama(newKendama(), dt, true, 1);
    ken = stepKendama(ken, dt, true, 1);
    ken = stepKendama(ken, 1.62, false, 1);
    expect(ken.phase).toBe("missed");
    expect(stepKendama(ken, dt, true, 1).phase).toBe("flying");
  });

  it("keeps slack below the chord and caps the total string length when taut", () => {
    const tie = { x: 0, y: 0 };
    const slack = kendamaString(tie, { x: 120, y: 60 });
    expect(slack.control?.y).toBeGreaterThan(30);
    const control = slack.control!;
    const upperBound = Math.hypot(control.x, control.y) + Math.hypot(slack.end.x - control.x, slack.end.y - control.y);
    expect(upperBound).toBeLessThanOrEqual(STRING_LENGTH);
    const taut = kendamaString(tie, { x: 300, y: 45 });
    expect(taut.control).toBeNull();
    expect(Math.hypot(taut.end.x, taut.end.y)).toBeCloseTo(STRING_LENGTH);
  });
});

describe("stuffed animal", () => {
  it("turns the four commands into visibly different motions", () => {
    const demo = stepPlush(newPlush(), 0.5);
    expect(plushMotion(demo.command!).animation).toBe("hop");
    expect(plushPose(demo).lift).toBeGreaterThan(80);
    const waiting = stepPlush(demo, 1);
    expect(waiting.completed).toBe(0);
    expect(plushPose(stepPlush(waiting, 5)).sleeping).toBe(true);
    const walk = stepPlush(stepPlush(waiting, dt, "walk"), 0.5);
    expect(plushMotion("walk").animation).toBe("waddle");
    expect(plushPose(walk).x).toBeGreaterThan(waiting.x);
    const turn = stepPlush(stepPlush(waiting, dt, "turn"), 0.4);
    expect(plushMotion("turn").animation).toBe("flip");
    expect(plushPose(turn).sx).toBeLessThan(0);
    const stop = stepPlush(stepPlush(waiting, dt, "stop"), 0.3);
    expect(plushMotion("stop").animation).toBe("settle");
    expect(plushPose(stop).sy).toBeLessThan(1);
  });

  it("completes after three commands, excluding the demo jump", () => {
    let plush = stepPlush(newPlush(), 2);
    for (const command of ["walk", "turn", "stop"] as const) {
      plush = stepPlush(plush, dt, command);
      plush = stepPlush(plush, 2);
    }
    expect(plush.completed).toBe(3);
    expect(plush.phase).toBe("finished");
  });
});
