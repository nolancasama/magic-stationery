import { describe, expect, it } from "vitest";
import {
  DOOR, FESTIVAL_AISLE, FESTIVAL_COACH, FESTIVAL_GUESTS, FESTIVAL_STUDENTS, KATO_SPOT, OBSTACLES, ROOM
} from "../../world/areas/gym.ts";
import { doorInsideX } from "../../world/areas/room.ts";
import { NavMap } from "../../world/nav.ts";
import { orderedRoutesClear, type P } from "../staging.ts";
import { GYM_SPORTS } from "./gym.ts";
import { placeNext } from "./placeOrder.ts";

const next = (steps: readonly string[], slots: readonly string[]) =>
  placeNext(GYM_SPORTS, (step) => steps.includes(step), (slot) => slots.includes(slot));

describe("gym restoration order", () => {
  it("can finish baseball, badminton, basketball, then soccer", () => {
    const steps: string[] = [];
    const slots: string[] = [];
    for (const step of ["baseball", "tennis", "basketball", "soccer"]) {
      const group = GYM_SPORTS.find((sport) => sport.step === step)!;
      expect(next(steps, slots).choose).toContainEqual({ step, slot: group.slots[0] });
      steps.push(step);
      slots.push(...group.slots);
    }
    expect(next(steps, slots)).toEqual({ resume: null, choose: [] });
  });

  it("resumes basketball before offering untouched sports in a mixed save", () => {
    const steps = ["baseball"];
    const slots = ["bats", "basketballs"];
    expect(next(steps, slots)).toEqual({
      resume: "basketball",
      choose: [{ step: "soccer", slot: "soccerBalls" }, { step: "tennis", slot: "rackets" }]
    });
    expect(next(steps, [...slots, "hoops"]).resume).toBe("basketball");
    expect(next([...steps, "basketball"], [...slots, "hoops"]).resume).toBeNull();
  });
});

it("keeps festival marks clear of equipment and earlier arrivals", () => {
  const adultRadius = 0.26 * 1.42;
  const nav = new NavMap(ROOM, OBSTACLES, adultRadius);
  const fromDoor = { x: doorInsideX(DOOR), z: DOOR.z };
  const route = (from: P, to: P) => {
    expect(nav.collides(to.x, to.z, adultRadius)).toBe(false);
    expect(nav.clearLine(from.x, from.z, to.x, to.z, adultRadius)).toBe(true);
    return [from, to];
  };
  const routes = [
    ...FESTIVAL_STUDENTS.map((spot) => route(FESTIVAL_AISLE, spot)),
    route(KATO_SPOT, FESTIVAL_COACH),
    ...FESTIVAL_GUESTS.map((spot) => route(fromDoor, spot))
  ];
  expect(orderedRoutesClear(routes, 2 * adultRadius + 0.1)).toBe(true);
});
