/**
 * Which zoo habitats can be restored next (2026-11-29: any order). After the welcome the child
 * picks any unfinished habitat; inside a habitat the animal comes before its food; the
 * favourite-animal talk waits for all four. Pure, so old saves (any mix of done steps and
 * slots) resume correctly.
 */
import type { ZooSlotId } from "../../world/areas/zooLayout.ts";

export type HabitatStep = "elephants" | "monkeys" | "pandas" | "penguins";
export const HABITAT_STEPS: HabitatStep[] = ["elephants", "monkeys", "pandas", "penguins"];

/** The slots a habitat's step fills, in the order they are drawn. */
export const HABITAT_SLOTS: Record<HabitatStep, ZooSlotId[]> = {
  elephants: ["elephants"],
  monkeys: ["monkeys", "bananas"],
  pandas: ["pandas", "bamboo"],
  penguins: ["penguins"]
};

export interface ZooNext {
  /** A habitat already begun (a slot drawn, its talk still to come): finish it first. */
  resume: HabitatStep | null;
  /** Unstarted habitats the child may pick, with the slot a click on it fills. */
  choose: { step: HabitatStep; slot: ZooSlotId }[];
}

export function zooNext(stepDone: (s: HabitatStep) => boolean, slotDone: (s: ZooSlotId) => boolean): ZooNext {
  const open = HABITAT_STEPS.filter((s) => !stepDone(s));
  const resume = open.find((s) => HABITAT_SLOTS[s].some(slotDone)) ?? null;
  const choose = open
    .filter((s) => s !== resume)
    .map((step) => ({ step, slot: HABITAT_SLOTS[step].find((id) => !slotDone(id)) as ZooSlotId }));
  return { resume, choose };
}
