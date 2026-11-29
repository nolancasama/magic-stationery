import { describe, expect, it } from "vitest";
import { CLASS_CHAIRS, CLASS_PLAYER, CLASS_ROUTES, classroomNav } from "../../world/areas/classroom.ts";
import { inStage, orderedRoutesClear } from "../staging.ts";
import { schoolNext } from "./school.ts";

describe("classroom restoration order", () => {
  it("can finish letters, clock and desks in that order, leaving the bell last", () => {
    const steps = new Set<string>();
    const slots = new Set<string>();
    const next = () => schoolNext((id) => steps.has(id), (id) => slots.has(id));
    for (const [step, slot] of [["letters", "ld"], ["clock", "n12"], ["desks", "desks"]] as const) {
      expect(next().choose).toContainEqual({ step, slot });
      slots.add(slot);
      expect(next().resume).toBe(step);
      steps.add(step);
      if (step === "clock") {
        expect(next().resume).toBe("clock");
        steps.add("time");
      }
    }
    expect(next()).toEqual({ resume: null, choose: [] });
  });

  it("finishes partial glyphs and old clock questions before offering fresh activities", () => {
    const partial = schoolNext((step) => step === "desks", (slot) => slot === "lg");
    expect(partial).toEqual({ resume: "letters", choose: [{ step: "clock", slot: "n12" }] });
    const pendingTime = schoolNext((step) => step === "clock" || step === "letters", () => false);
    expect(pendingTime).toEqual({ resume: "clock", choose: [{ step: "desks", slot: "desks" }] });
  });
});

it("keeps the classroom approach and seating routes clear in arrival order", () => {
  const nav = classroomNav();
  const clearance = 0.52 + 0.12;
  expect(orderedRoutesClear(CLASS_ROUTES, clearance)).toBe(true);
  for (const [i, route] of CLASS_ROUTES.entries()) {
    expect(inStage(CLASS_PLAYER, route, clearance)).toBe(false);
    const chairRoute = [route.at(-1)!, CLASS_CHAIRS[i]];
    for (const path of [route, chairRoute]) {
      for (let j = 1; j < path.length; j++) {
        expect(nav.clearLine(path[j - 1].x, path[j - 1].z, path[j].x, path[j].z, nav.agentRadius)).toBe(true);
      }
    }
    for (const [other, studentRoute] of CLASS_ROUTES.entries()) {
      if (other === i) continue;
      expect(inStage(studentRoute.at(-1)!, chairRoute, clearance)).toBe(false);
      expect(inStage(CLASS_CHAIRS[other], chairRoute, clearance)).toBe(false);
    }
  }
});
