import type { SeasonsSave } from "../../save.ts";
import type { SpringWorld, XZ, Seat } from "../../spring/api.ts";
import type { Character } from "../../../world/characters.ts";
import type { NavMap } from "../../../world/nav.ts";
import { animate } from "../../../world/tween.ts";
import { foodSources } from "../../food.ts";
import type { EatingItem } from "../../minigame/api.ts";
import type { Storage } from "../../../game/save.ts";

export async function restoreSpringWorld(world: SpringWorld, save: SeasonsSave) {
  const river = save.creations["spring-river"];
  const bridge = save.creations["spring-bridge"];
  const sakura = save.creations["spring-sakura"];
  if (river && save.geography.river && !world.riverBuilt) await world.buildRiver(river, save.geography.river, false);
  if (bridge && world.riverBuilt && !world.bridgeBuilt) await world.buildBridge(bridge, save.geography.bridge ?? null, false);
  if (sakura && !world.groveBuilt) await world.plantGrove(sakura, false);
}

export function moveTo(person: Character, spot: Seat) {
  person.stop();
  person.standUp();
  person.place(spot.x, spot.z, Math.atan2(spot.look.x - spot.x, spot.look.z - spot.z));
}

export async function walkTo(person: Character, spot: XZ): Promise<boolean> {
  person.standUp();
  const held = person.holdPosition;
  person.holdPosition = true;
  person.speed = 2.2;
  const timeout = animate(26, (t) => { if (t === 1) person.stop(); });
  try {
    if (!await person.go(spot.x, spot.z)) return false;
    if ("look" in spot) {
      const { look } = spot as Seat;
      person.faceTo(look.x, look.z);
    }
    return Math.hypot(person.position.x - spot.x, person.position.z - spot.z) < 0.45;
  } finally {
    timeout.cancel();
    person.holdPosition = held;
  }
}

/** NavMap may return a direct segment when A* finds no route. Validate the actual segments. */
export function routeReaches(nav: NavMap, from: XZ, to: XZ, radius: number): boolean {
  if (nav.collides(to.x, to.z, radius)) return false;
  let { x, z } = from;
  const route = nav.route(x, z, to.x, to.z);
  for (const [nextX, nextZ] of route) {
    if (!nav.clearLine(x, z, nextX, nextZ, radius)) return false;
    x = nextX;
    z = nextZ;
  }
  return Math.hypot(x - to.x, z - to.z) < 0.12;
}

/** Search outwards from a story target for free ground in the player's connected area. */
export function reachableSpot(nav: NavMap, target: XZ, player: XZ, radius: number, walker?: XZ,
  accepts: (spot: XZ) => boolean = () => true): XZ | null {
  const reaches = (spot: XZ) => accepts(spot) && routeReaches(nav, player, spot, radius)
    && (!walker || routeReaches(nav, walker, spot, radius));
  if (reaches(target)) return target;
  for (let ring = 1; ring <= 12; ring++) {
    const distance = ring * 0.35;
    for (let step = 0; step < 8; step++) {
      const angle = step * Math.PI / 4;
      const spot = { x: target.x + Math.cos(angle) * distance, z: target.z + Math.sin(angle) * distance };
      if (reaches(spot)) return spot;
    }
  }
  return null;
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
