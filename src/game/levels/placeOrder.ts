import type { View } from "../../world/areas/room.ts";
import { animate } from "../../world/tween.ts";
import type { Game } from "../game.ts";

export interface PlaceGroup<Step extends string, Slot extends string> {
  step: Step;
  slots: readonly Slot[];
}

export interface PlaceChoice<Step extends string, Slot extends string> {
  step: Step;
  slot: Slot;
}

/** Finish interrupted activities first. Untouched activities can start in any order. */
export function placeNext<Step extends string, Slot extends string>(
  groups: readonly PlaceGroup<Step, Slot>[],
  stepDone: (step: Step) => boolean,
  slotDone: (slot: Slot) => boolean
) {
  const open = groups.filter(({ step }) => !stepDone(step));
  const resume = open.find(({ slots }) => slots.some(slotDone))?.step ?? null;
  const choose: PlaceChoice<Step, Slot>[] = [];
  for (const { step, slots } of open) {
    if (step === resume) continue;
    const slot = slots.find((id) => !slotDone(id));
    if (slot !== undefined) choose.push({ step, slot });
  }
  return { resume, choose };
}

/** Highlight each available activity in turn. waitSlot starts the walk on selection. */
export async function choosePlace<Step extends string>(
  g: Game,
  choose: readonly PlaceChoice<Step, string>[],
  options: { view: View; prompt: [string, string]; single: (step: Step) => [string, string] }
): Promise<Step> {
  const [en, ja] = choose.length > 1 ? options.prompt : options.single(choose[0].step);
  const markers = choose.map(({ slot }) => (g.room.slots[slot] ?? g.room.spots[slot]).marker);
  g.objective(en, ja, markers[0]);
  let index = 0;
  let elapsed = 0;
  const cycle = animate(Infinity, (_k, dt) => {
    elapsed += dt;
    if (elapsed < 1.3 || markers.length < 2 || !g.waitingFor.startsWith("slot:")) return;
    elapsed = 0;
    index = (index + 1) % markers.length;
    g.setMarker(markers[index]);
  });
  try {
    const id = await g.waitSlot(choose.map(({ slot }) => slot), options.view);
    return choose.find(({ slot }) => slot === id)!.step;
  } finally {
    cycle.cancel();
    g.objective(null);
  }
}
