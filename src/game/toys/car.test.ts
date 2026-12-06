import { describe, expect, it } from "vitest";
import { HIT_RECOVERY_SECONDS, MAX_SPEED, newRace, OBSTACLES, RACE_LENGTH, stepRace } from "./car.ts";

const DT = 1 / 60;

/** Steer to the safe lane as each hazard becomes next; deliberately hit one when requested. */
function runRace(hitObstacle = -1) {
  let state = newRace();
  let hits = 0;
  let recoverySeconds = 0;
  let recovering = false;
  while (state.distance < RACE_LENGTH && state.seconds < 30) {
    const obstacle = OBSTACLES[state.nextObstacle];
    const lane = obstacle
      ? (state.nextObstacle === hitObstacle ? obstacle.lane : obstacle.lane === 0 ? 1 : 0)
      : state.lane;
    const next = stepRace(state, DT, true, lane);
    if (next.nextObstacle > state.nextObstacle && next.bump > 0) {
      hits++;
      recovering = true;
    } else if (recovering) {
      recoverySeconds += DT;
      if (next.speed === MAX_SPEED) recovering = false;
    }
    state = next;
  }
  return { state, hits, recoverySeconds };
}

describe("short toy-car race", () => {
  it("an ideal run finishes in 15–20 seconds and beats the rival", () => {
    const { state, hits } = runRace();
    expect(hits).toBe(0);
    expect(state.distance).toBe(RACE_LENGTH);
    expect(state.phase).toBe("won");
    expect(state.seconds).toBeGreaterThanOrEqual(15);
    expect(state.seconds).toBeLessThanOrEqual(20);
  });

  it("one obstacle hit costs time, recovers quickly and remains winnable in 15–20 seconds", () => {
    const ideal = runRace();
    const { state, hits, recoverySeconds } = runRace(2);
    expect(hits).toBe(1);
    expect(recoverySeconds).toBeGreaterThan(0);
    expect(recoverySeconds).toBeLessThanOrEqual(HIT_RECOVERY_SECONDS + DT);
    expect(state.distance).toBe(RACE_LENGTH);
    expect(state.phase).toBe("won");
    expect(state.seconds).toBeGreaterThan(ideal.state.seconds);
    expect(state.seconds).toBeGreaterThanOrEqual(15);
    expect(state.seconds).toBeLessThanOrEqual(20);
  });
});
