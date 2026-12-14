import { describe, expect, it, vi } from "vitest";
import { PetShopArea, petShopLayout } from "../world/areas/petShop.ts";
import { PET_IDS, petsDefaults } from "./pets.ts";
import { postgameDefaults, sanitizePostgame } from "./postgame.ts";
import { buildPetExitRoute, finishPetRelease, PetCards, petReachedDoor } from "./petShopWalk.ts";

const art = { w: 100, h: 80, lw: 6, strokes: [{ c: "#333333", w: 6, p: [10, 10, 50, 40, 90, 20] }] };

describe("Pet Shop floor releases", () => {
  it("takes every pet continuously through its gate, around the floor and to the room door", () => {
    const area = new PetShopArea();
    for (const id of PET_IDS) {
      const { points, nav } = buildPetExitRoute(id, petShopLayout.plots, area.nav, area.door);
      expect(points[0]).toEqual(petShopLayout.plots[id].inside);
      expect(points).toContainEqual(petShopLayout.plots[id].outside);
      expect(points[points.length - 1]).toEqual({ x: area.door.x, z: area.door.z });
      expect(points).toContainEqual({ x: 0, z: 0.15 });
      expect(points).toContainEqual({ x: 1.65, z: -0.65 });
      expect(points).toContainEqual({ x: 2.4, z: 1.65 });
      for (let i = 0; i < points.length; i++) {
        const p = points[i];
        expect(nav.collides(p.x, p.z, nav.agentRadius), `${id} waypoint ${i}`).toBe(false);
        if (i) expect(nav.clearLine(points[i - 1].x, points[i - 1].z, p.x, p.z), `${id} segment ${i}`).toBe(true);
      }
    }
  });

  it("keeps a walking pet unreleased until the doorway and queues its town exit once", () => {
    const pets = petsDefaults();
    pets.dog.art = art;
    const pending = new Set<typeof PET_IDS[number]>();
    const door = { x: 4.25, z: 1.7 };
    for (const position of [{ x: -3.3, z: -2.2 }, { x: -3.3, z: -1 }, { x: 2.4, z: 1.65 }, door]) {
      if (petReachedDoor(position, door)) finishPetRelease(pets, "dog", pending);
      expect(pets.dog.released).toBe(position === door);
    }
    expect([...pending]).toEqual(["dog"]);
    expect(finishPetRelease(pets, "dog", pending)).toBe(false);
    expect(finishPetRelease(pets, "bird", pending)).toBe(false);
    expect([...pending]).toEqual(["dog"]);
  });

  it("also completes a release when the child leaves the room during the walk", () => {
    const pets = petsDefaults();
    pets.snake.art = art;
    const pending = new Set<typeof PET_IDS[number]>();
    expect(finishPetRelease(pets, "snake", pending)).toBe(true);
    expect(pets.snake.released).toBe(true);
    expect(pending.has("snake")).toBe(true);
  });
});

describe("Pet Shop card ownership", () => {
  it("replaces a card once on redraw and clears cards before a later visit", () => {
    const dispose = vi.fn();
    const cards = new PetCards<{ art: typeof art }>(dispose);
    const old = { art };
    const redraw = { art: { ...art, strokes: [{ c: "#aa5500", w: 6, p: [0, 0, 40, 50] }] } };
    cards.set("dog", old);
    cards.set("dog", old);
    expect(dispose).not.toHaveBeenCalled();
    cards.set("dog", redraw);
    expect(cards.get("dog")).toBe(redraw);
    expect(dispose).toHaveBeenCalledExactlyOnceWith(old);
    const ids: string[] = [];
    cards.forEach((_card, id) => ids.push(id));
    expect(ids).toEqual(["dog"]);
    cards.clear();
    expect(cards.get("dog")).toBeUndefined();
    cards.set("dog", redraw);
    const afterVisit: string[] = [];
    cards.forEach((_card, id) => afterVisit.push(id));
    expect(afterVisit).toEqual(["dog"]);
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it("round-trips only the replacement artwork and its unreleased state", () => {
    const save = postgameDefaults();
    save.pets.cat.art = art;
    const replacement = { ...art, strokes: [{ c: "#0066aa", w: 11, p: [12, 14, 58, 67] }] };
    save.pets.cat.art = replacement;
    const back = sanitizePostgame(JSON.parse(JSON.stringify(save)));
    expect(back.pets.cat).toEqual({ art: replacement, released: false });
    expect(back.pets.dog).toEqual({ art: null, released: false });
    expect(back.pets.cat.art?.strokes).toHaveLength(1);
  });
});
