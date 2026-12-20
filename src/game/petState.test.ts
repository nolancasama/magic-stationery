import { describe, expect, it, vi } from "vitest";
import type { Art } from "../draw/art.ts";
import {
  PET_ACTIONS, PET_IDS, PetSession, cageAction, petInstanceInvariant, petState,
  petsDefaults, replacePetArt, sanitizePets, shouldRecoverPet
} from "./pets.ts";

const drawing = (color = "#000000"): Art => ({ w: 30, h: 30, lw: 2, strokes: [{ c: color, p: [2, 2, 20, 20] }] });

describe("Pet Shop saved and transient state", () => {
  it.each(PET_IDS)("supports repeated draw, release, find, call and return for %s", (id) => {
    const pets = petsDefaults(), session = new PetSession();
    expect(session.state(pets, id)).toBe("EMPTY");
    expect(session.release(pets, id)).toBe(false);
    expect(session.call(pets, id)).toBe(false);
    replacePetArt(pets, id, drawing());
    for (let cycle = 0; cycle < 3; cycle++) {
      expect(session.state(pets, id)).toBe("IN_CAGE");
      expect(cageAction(pets, session.following, id)).toBe(PET_ACTIONS.IN_CAGE);
      expect(session.release(pets, id)).toBe(true);
      expect(session.state(pets, id)).toBe("IN_TOWN");
      expect(session.find(pets, id)).toBe(true);
      expect(session.finding).toBe(id);
      expect(session.call(pets, id)).toBe(true);
      expect(session.finding).toBeNull();
      expect(session.state(pets, id)).toBe("FOLLOWING");
      expect(pets[id].released).toBe(true);
      expect(session.returnPet(pets, id)).toBe(true);
      expect(pets[id].released).toBe(false);
      expect(session.following).toBeNull();
      expect(session.returnPet(pets, id)).toBe(false);
    }
  });

  it("cancellation has no transition and only one pet follows", () => {
    const pets = petsDefaults(), session = new PetSession();
    for (const id of ["dog", "cat"] as const) { replacePetArt(pets, id, drawing()); session.release(pets, id); }
    session.find(pets, "dog");
    // A cancelled ask does not call the successful-command transition.
    expect(session.state(pets, "dog")).toBe("IN_TOWN");
    expect(session.finding).toBe("dog");
    expect(session.call(pets, "dog")).toBe(true);
    expect(session.call(pets, "cat")).toBe(false);
    expect(session.state(pets, "cat")).toBe("IN_TOWN");
    session.endFollowing();
    expect(session.following).toBeNull();
    expect(session.finding).toBeNull();
    expect(session.state(pets, "dog")).toBe("IN_TOWN");
    expect(session.call(pets, "cat")).toBe(true);
  });

  it("reload restores FOLLOWING to ordinary town life and returned pets to their cages", () => {
    const pets = petsDefaults(), session = new PetSession();
    replacePetArt(pets, "dog", drawing()); session.release(pets, "dog"); session.call(pets, "dog");
    const saved = JSON.parse(JSON.stringify(pets));
    expect(Object.keys(saved.dog).sort()).toEqual(["art", "released"]);
    const loaded = sanitizePets(saved), afterReload = new PetSession();
    expect(afterReload.following).toBeNull();
    expect(afterReload.state(loaded, "dog")).toBe("IN_TOWN");
    session.returnPet(pets, "dog");
    expect(afterReload.state(sanitizePets(JSON.parse(JSON.stringify(pets))), "dog")).toBe("IN_CAGE");
  });

  it("redraw replaces the same record in cage, town and following states; cancel preserves art", () => {
    const pets = petsDefaults(), session = new PetSession(), original = pets.dog;
    replacePetArt(pets, "dog", drawing());
    for (const state of ["IN_CAGE", "IN_TOWN", "FOLLOWING"] as const) {
      const replacement = drawing("#ff0000");
      expect(session.state(pets, "dog")).toBe(state);
      expect(replacePetArt(pets, "dog", replacement)).toBe(true);
      expect(pets.dog).toBe(original);
      expect(pets.dog.art).toBe(replacement);
      expect(replacePetArt(pets, "dog", null)).toBe(false);
      expect(pets.dog.art).toBe(replacement);
      expect(session.state(pets, "dog")).toBe(state);
      if (state === "IN_CAGE") session.release(pets, "dog");
      else if (state === "IN_TOWN") session.call(pets, "dog");
    }
  });

  it("uses art and saved release as the authority for every cage action", () => {
    const pets = petsDefaults();
    expect(petState(pets, "dog", "dog")).toBe("EMPTY");
    expect(cageAction(pets, null, "dog")).toEqual({ en: "Draw animal", ja: "どうぶつを かく" });
    for (const action of Object.values(PET_ACTIONS)) expect(action.ja.length).toBeGreaterThan(0);
    expect(cageAction(pets, null, "dog").en).not.toContain("Redraw");
  });

  it("detects duplicates across town, shop and follower owners", () => {
    const assertion = vi.spyOn(console, "assert").mockImplementation(() => {});
    try {
      expect(petInstanceInvariant("dog", 0, 0)).toBe(true);
      expect(petInstanceInvariant("dog", 1, 0)).toBe(true);
      expect(petInstanceInvariant("dog", 0, 1)).toBe(true);
      expect(petInstanceInvariant("dog", 1, 1)).toBe(false);
      expect(petInstanceInvariant("dog", 2, 0)).toBe(false);
      expect(assertion).toHaveBeenCalledWith(false, "Duplicate dog: town=1, shop=1");
    } finally { assertion.mockRestore(); }
  });

  it("recovers only after three stuck seconds or beyond twelve metres", () => {
    expect(shouldRecoverPet(1.3, 0)).toBe(false);
    expect(shouldRecoverPet(12, 2.999)).toBe(false);
    expect(shouldRecoverPet(12.001, 0)).toBe(true);
    expect(shouldRecoverPet(1.3, 3)).toBe(true);
  });
});
