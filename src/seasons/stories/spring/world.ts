import type { SeasonsSave } from "../../save.ts";
import type { SpringWorld, XZ, Seat } from "../../spring/api.ts";
import type { Character } from "../../../world/characters.ts";
import { foodSources } from "../../food.ts";
import type { EatingItem } from "../../minigame/api.ts";
import type { Storage } from "../../../game/save.ts";

export async function restoreSpringWorld(world: SpringWorld, save: SeasonsSave) {
  const river = save.creations["spring-river"];
  const bridge = save.creations["spring-bridge"];
  const sakura = save.creations["spring-sakura"];
  if (river && save.geography.river && !world.riverBuilt) await world.buildRiver(river, save.geography.river, false);
  if (bridge && save.geography.bridge && world.riverBuilt && !world.bridgeBuilt) await world.buildBridge(bridge, save.geography.bridge, false);
  if (sakura && !world.groveBuilt) await world.plantGrove(sakura, false);
}

export function moveTo(person: Character, spot: Seat) {
  person.stop();
  person.standUp();
  person.place(spot.x, spot.z, Math.atan2(spot.look.x - spot.x, spot.look.z - spot.z));
}

export async function walkTo(person: Character, spot: XZ): Promise<boolean> {
  person.standUp();
  person.holdPosition = true;
  person.speed = 2.2;
  try {
    if (!await person.go(spot.x, spot.z)) return false;
    if ("look" in spot) {
      const { look } = spot as Seat;
      person.faceTo(look.x, look.z);
    }
    return Math.hypot(person.position.x - spot.x, person.position.z - spot.z) < 0.45;
  } finally {
    person.holdPosition = false;
  }
}

export function sit(person: Character, spot: Seat, height = 0) {
  person.sitAt(spot.x, spot.z, spot.look.x, spot.look.z, height);
}

export function foodForSpring(save: SeasonsSave, storage: Storage | undefined) {
  const sources = foodSources(save, storage);
  const strawberry = save.creations["spring-strawberry"] ?? null;
  const food = save.creations["spring-food"] ?? null;
  const foodLabel = save.stories.spring?.data?.foodLabel;
  const label = typeof foodLabel === "string" ? foodLabel : "sandwich";
  const made: EatingItem[] = [
    { art: strawberry, label: "strawberry", kind: "strawberry", edible: true },
    { art: food, label, kind: label, edible: true }
  ];
  const imports = sources.food.filter((item) => {
    if (item.art) return item.art !== strawberry && item.art !== food;
    return !made.some((dish) => dish.label === item.label);
  });
  return {
    picnic: [...made, ...imports.slice(0, 4)].map(({ art, label }) => ({ art, label })),
    game: [...made, ...imports, ...sources.things]
  };
}

export function fraction(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}
