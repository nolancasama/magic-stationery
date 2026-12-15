/** Curated town routes and encounter limits for the four released drawing pets. */
import * as L from "../../world/areas/townLayout.ts";
import { roofY } from "../../world/town/roofCat.ts";

export type PetPoint = { x: number; y: number; z: number };

const ground = (x: number, z: number): PetPoint => ({ x, y: L.GROUND_TOP.pavement, z });
const petRoof = (x: number, z: number): PetPoint => ({ x, y: roofY(z, true) + 0.01, z });

/** Ground destinations use the same clearance as townsfolk; gardens are visited beside their beds. */
export const PET_GROUND: Record<"dog" | "snake" | "cat", readonly PetPoint[]> = {
  dog: [
    ground(-18.5, 5.5), ground(-20.3, 5.5), ground(-15.0, 5.5), ground(-12.2, 5.5)
  ],
  snake: [ground(-12.6, -1.4), ground(-14.6, -2.2), ground(-10.7, -3.0), ground(-11.0, -5.0)],
  cat: [ground(-18.7, 5.5), ground(-17.7, 5.5), ground(-15.0, 5.5), ground(-12.2, 5.5), ground(-14.0, 5.5), ground(-12.6, -1.4)]
};

/** Each adjacent pair shares one roof; switching roofs requires a ground trip. */
export const PET_ROOFS: readonly PetPoint[] = [
  // West half of the Pet Shop roof: an east point (-14.2) broke the cat-stalks-bird stage (2026-12-15).
  petRoof(-18.8, 3.45), petRoof(-17.15, 3.45),
  // Bookstore south slope: eave 2.68, rise .9, roof depth d + .38.
  { x: 0.5, y: 2.68 + 0.9 * (1 - 0.9 / ((L.BOOKSTORE.d + 0.38) / 2)) + 0.01, z: 3.6 },
  { x: 2.1, y: 2.68 + 0.9 * (1 - 0.9 / ((L.BOOKSTORE.d + 0.38) / 2)) + 0.01, z: 3.6 }
];

/** Perches are north of the road: a resting bird never sits between the street camera and player. */
export const PET_PERCHES: readonly PetPoint[] = [
  ...L.BENCHES.slice(0, 2).map(([x, z, r]) => ({
    x: x - Math.sin(r) * 0.2, y: 0.89, z: z - Math.cos(r) * 0.2
  })),
  ...L.POLES.filter((x) => x <= 3).map((x) => ({ x, y: 4.62, z: L.POLE_Z })),
  // Round tree's upper crown (centre y 2.35s, radius .65s).
  { x: L.TREES[0][0] + 0.4, y: 3.01, z: L.TREES[0][1] + 0.2 },
  { x: L.TREES[1][0] + 0.44, y: 3.31, z: L.TREES[1][1] + 0.22 },
  { x: L.PET_SHOP.at.x - 1.1, y: L.PET_SHOP.roof.eave + L.PET_SHOP.roof.rise + 0.01, z: L.PET_SHOP.at.z },
  { x: L.BOOKSTORE.at.x, y: 3.59, z: L.BOOKSTORE.at.z }
];
/** A low landing on the pavement lets the cat approach without crossing a building. */
export const PET_LOW_LANDING: PetPoint = ground(-18.5, 5.5);

/** Start just inside the real south wall, then emerge through its centred street door. */
export const PET_EXIT_START: PetPoint = {
  x: L.PET_SHOP.door.x, y: L.GROUND_TOP.pavement, z: L.PET_SHOP.at.z + L.PET_SHOP.d / 2 - 0.16
};
export const PET_EXIT_END: PetPoint = { x: L.PET_SHOP.door.x, y: L.GROUND_TOP.pavement, z: L.PET_SHOP.door.z + 0.25 };

export type PetInteraction = "dogChasesCat" | "catStalksBird" | "snakeSurprisesResident" | "residentPetsDog";

export const PET_INTERACTION_COOLDOWN: Record<PetInteraction, number> = {
  dogChasesCat: 32, catStalksBird: 35, snakeSurprisesResident: 30, residentPetsDog: 28
};
export const PET_INTERACTIONS: readonly PetInteraction[] = ["dogChasesCat", "catStalksBird", "snakeSurprisesResident", "residentPetsDog"];

/** Director candidates have available actors, a nearby audience and a finished cooldown. */
export function chooseEncounter(now: number, last: Record<PetInteraction, number>, available: Record<PetInteraction, boolean>, random = Math.random): PetInteraction | null {
  const eligible = PET_INTERACTIONS.filter((kind) => available[kind] && now - last[kind] >= PET_INTERACTION_COOLDOWN[kind]);
  return eligible.length ? eligible[Math.floor(random() * eligible.length)] : null;
}
const ENCOUNTER_DISTANCE: Record<PetInteraction, number> = {
  dogChasesCat: 2.8, catStalksBird: 2.4, snakeSurprisesResident: 1.2, residentPetsDog: 1.5
};

/** a = dog/cat/snake/resident respectively; b = cat/bird/resident/dog. Times are seconds. */
export function interactionReady(kind: PetInteraction, now: number, last: number, a: PetPoint, b: PetPoint, visible: boolean): boolean {
  if (!visible || now - last < PET_INTERACTION_COOLDOWN[kind]) return false;
  // Encounters happen on foot; a low-perched bird is the sole elevated participant.
  if (a.y > 0.25 || b.y > (kind === "catStalksBird" ? 1.2 : 0.25)) return false;
  const dx = a.x - b.x, dz = a.z - b.z, distance = ENCOUNTER_DISTANCE[kind];
  return dx * dx + dz * dz <= distance * distance;
}
