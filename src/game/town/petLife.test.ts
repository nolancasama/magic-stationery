import { describe, expect, it } from "vitest";
import * as L from "../../world/areas/townLayout.ts";
import { roofY } from "../../world/town/roofCat.ts";
import {
  interactionReady, PET_EXIT_END, PET_EXIT_START, PET_GROUND, PET_INTERACTION_COOLDOWN,
  PET_PERCHES, PET_ROOFS, PET_LOW_LANDING, chooseEncounter, type PetInteraction, type PetPoint
} from "./petLife.ts";

const nav = L.townNav(true);
const floor: PetPoint = { x: -18.5, y: L.GROUND_TOP.pavement, z: 5.5 };
const interactions = Object.keys(PET_INTERACTION_COOLDOWN) as PetInteraction[];

describe("released pets' curated town destinations", () => {
  it("keeps every ground destination walkable and reachable from the shop exit", () => {
    for (const [kind, points] of Object.entries(PET_GROUND)) {
      for (const p of points) {
        const name = `${kind} at ${p.x},${p.z}`;
        expect(nav.collides(p.x, p.z, nav.agentRadius), name).toBe(false);
        const path = nav.route(PET_EXIT_END.x, PET_EXIT_END.z, p.x, p.z);
        expect(path.length, name).toBeGreaterThan(0);
        let x = PET_EXIT_END.x, z = PET_EXIT_END.z;
        for (const [nx, nz] of path) {
          expect(nav.clearLine(x, z, nx, nz), name).toBe(true);
          x = nx; z = nz;
        }
        expect(Math.hypot(x - p.x, z - p.z), name).toBeLessThan(0.01);
      }
    }
  });

  it("covers both halves of the Pet Shop slope and uses actual roof surfaces elsewhere", () => {
    expect(PET_ROOFS).toHaveLength(4);
    for (let i = 0; i < PET_ROOFS.length; i += 2) {
      const a = PET_ROOFS[i], b = PET_ROOFS[i + 1];
      expect(a.y).toBe(b.y);
      expect(a.z).toBe(b.z);
      expect(Math.abs(a.x - b.x)).toBeLessThan(5);
    }
    for (const p of PET_ROOFS) {
      if (p.x < L.PET_SHOP.at.x + L.PET_SHOP.w / 2) {
        expect(p.x).toBeGreaterThan(L.PET_SHOP.at.x - L.PET_SHOP.w / 2);
        expect(p.x).toBeLessThan(L.PET_SHOP.at.x + L.PET_SHOP.w / 2);
        expect(p.z).toBeGreaterThan(L.PET_SHOP.at.z);
        expect(p.z).toBeLessThan(L.PET_SHOP.at.z + L.PET_SHOP.d / 2 + L.PET_SHOP.roof.overhang);
        expect(p.y).toBeCloseTo(roofY(p.z, true) + 0.01);
      } else if (p.x < 5) {
        expect(Math.abs(p.x - L.BOOKSTORE.at.x)).toBeLessThan(L.BOOKSTORE.w / 2);
        expect(p.y).toBeCloseTo(2.68 + 0.9 * (1 - (p.z - L.BOOKSTORE.at.z) / ((L.BOOKSTORE.d + 0.38) / 2)) + 0.01);
      }
      expect(p.y).toBeGreaterThan(2.3);
      expect(p.y).toBeLessThan(3.6);
    }
  });

  it("puts perches on bench backs, pole tops, crowns or ridges, outside the foreground camera strip", () => {
    expect(PET_PERCHES.some((p) => p.y < 1.2)).toBe(true);
    expect(PET_PERCHES.some((p) => p.y > 4)).toBe(true);
    for (const p of PET_PERCHES) {
      expect(p.y).toBeGreaterThanOrEqual(0.8);
      expect(p.z).toBeLessThanOrEqual(L.POLE_Z);
      if (p.z >= L.PAVEMENT.north.minZ) {
        expect(p.y).toBeGreaterThanOrEqual(4.6);
        expect(L.POLES).toContain(p.x);
      }
    }
    for (const x of L.POLES.filter((x) => x <= 3)) expect(PET_PERCHES.some((p) => p.x === x && p.z === L.POLE_Z)).toBe(true);
    const [x, z, r] = L.BENCHES[0];
    expect(PET_PERCHES[0]).toEqual({ x: x - Math.sin(r) * 0.2, y: 0.89, z: z - Math.cos(r) * 0.2 });
  });

  it("keeps every destination in the shop end of town", () => {
    for (const p of [...Object.values(PET_GROUND).flat(), ...PET_ROOFS, ...PET_PERCHES, PET_LOW_LANDING]) {
      expect(p.x).toBeGreaterThanOrEqual(-26);
      expect(p.x).toBeLessThanOrEqual(3);
    }
    expect(nav.collides(PET_LOW_LANDING.x, PET_LOW_LANDING.z, nav.agentRadius)).toBe(false);
  });

  it("steps from inside the south wall through the door to walkable pavement", () => {
    const wallZ = L.PET_SHOP.at.z + L.PET_SHOP.d / 2;
    expect(PET_EXIT_START.x).toBe(L.PET_SHOP.door.x);
    expect(PET_EXIT_START.z).toBeLessThan(wallZ);
    expect(wallZ - PET_EXIT_START.z).toBeLessThan(0.2);
    expect(PET_EXIT_END.x).toBe(PET_EXIT_START.x);
    expect(PET_EXIT_END.z).toBeGreaterThan(L.PET_SHOP.door.z);
    expect(nav.collides(PET_EXIT_END.x, PET_EXIT_END.z, nav.agentRadius)).toBe(false);
  });
});

describe("pet encounter chooser", () => {
  it("selects only free actors whose cooldown has elapsed", () => {
    const last = Object.fromEntries(interactions.map((kind) => [kind, 0])) as Record<PetInteraction, number>;
    const available = Object.fromEntries(interactions.map((kind) => [kind, false])) as Record<PetInteraction, boolean>;
    available.dogChasesCat = true;
    expect(chooseEncounter(20, last, available, () => 0)).toBeNull();
    expect(chooseEncounter(40, last, available, () => 0)).toBe("dogChasesCat");
    available.dogChasesCat = false;
    available.catStalksBird = true;
    expect(chooseEncounter(40, last, available, () => 0)).toBe("catStalksBird");
  });
  it("requires visibility, proximity and each encounter's full cooldown", () => {
    for (const kind of interactions) {
      const cooldown = PET_INTERACTION_COOLDOWN[kind];
      expect(cooldown).toBeGreaterThanOrEqual(25);
      expect(interactionReady(kind, cooldown - 0.01, 0, floor, floor, true)).toBe(false);
      expect(interactionReady(kind, cooldown, 0, floor, floor, true)).toBe(true);
      expect(interactionReady(kind, cooldown, 0, floor, floor, false)).toBe(false);
      expect(interactionReady(kind, 100, 0, floor, { ...floor, x: floor.x + 4 }, true)).toBe(false);
    }
  });

  it("allows the snake's 1.2 m surprise but excludes a passerby farther away", () => {
    expect(interactionReady("snakeSurprisesResident", 100, 0, floor, { ...floor, z: floor.z + 1.19 }, true)).toBe(true);
    expect(interactionReady("snakeSurprisesResident", 100, 0, floor, { ...floor, z: floor.z + 1.21 }, true)).toBe(false);
  });

  it("never starts a ground chase against a rooftop cat or stalks a high bird", () => {
    expect(interactionReady("dogChasesCat", 100, 0, floor, { ...floor, y: 2.8 }, true)).toBe(false);
    expect(interactionReady("catStalksBird", 100, 0, floor, { ...floor, y: 0.89 }, true)).toBe(true);
    expect(interactionReady("catStalksBird", 100, 0, floor, { ...floor, y: 3.5 }, true)).toBe(false);
    expect(interactionReady("catStalksBird", 100, 0, { ...floor, y: 3 }, floor, true)).toBe(false);
  });
});
