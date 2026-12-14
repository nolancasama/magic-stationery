import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../game.ts";
import type { Character } from "../../world/characters.ts";
import { defaults } from "../save.ts";
import { PET_IDS, pendingExits } from "../pets.ts";
import type { PetId } from "../pets.ts";
import { PET_SHOP, townNav } from "../../world/areas/townLayout.ts";

const cards = vi.hoisted(() => ({ created: [] as { id: PetId; art: Art; root: THREE.Group }[], disposed: [] as Art[] }));
vi.mock("../../world/town/petCard.ts", () => ({
  PetCard: class {
    readonly root = new THREE.Group();
    readonly card = new THREE.Mesh();
    constructor(readonly id: PetId, readonly art: Art) {
      this.root.name = `pet-${id}-root`;
      this.root.add(this.card);
      cards.created.push(this);
    }
    update() {}
    react() {}
    dispose() { cards.disposed.push(this.art); this.root.removeFromParent(); }
  }
}));
vi.mock("../../audio/audio.ts", () => ({ audio: { animal: vi.fn(), flap: vi.fn() } }));

import { enterTown, leaveTown, townUpdate, petsState, petsForce } from "./pets.ts";

function art(color = "#123456"): Art {
  return { w: 100, h: 80, lw: 4, strokes: [{ c: color, p: [0, 0, 40, 60, 100, 0] }] };
}

function game() {
  const save = defaults();
  save.gym.steps.push("festival");
  save.postgame.cat.restored = true;
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  camera.position.set(PET_SHOP.door.x, 6, 14);
  camera.lookAt(PET_SHOP.door.x, 0, PET_SHOP.door.z);
  camera.updateMatrixWorld();
  return {
    save, town: { scene: new THREE.Scene(), nav: townNav(true, true) },
    seasons: null, player: { position: new THREE.Vector3(0, 0, 12) },
    engine: { camera }, petYield: new Set(), townPetResidents: () => {}, seasonsBusReady: false
  } as unknown as Game;
}

function release(g: Game, id: PetId) {
  g.save.postgame.pets[id] = { art: art(), released: true };
}

function advance(g: Game, seconds: number) {
  for (let i = 0; i < Math.ceil(seconds * 10); i++) townUpdate(g, 0.1);
}

function resident(x: number, z: number) {
  return {
    position: new THREE.Vector3(x, 0.07, z), stop: vi.fn(), faceTo: vi.fn(), emote: vi.fn(),
    go: vi.fn(async () => true)
  } as unknown as Character;
}

describe("town pet lifecycle", () => {
  let g: Game;
  beforeEach(() => {
    g = game();
    pendingExits.clear();
    cards.created.length = 0;
    cards.disposed.length = 0;
  });
  afterEach(() => {
    leaveTown(g);
    pendingExits.clear();
  });

  it("requires the open Pet Shop, released state and saved artwork", () => {
    release(g, "dog");
    g.save.postgame.pets.cat = { art: art(), released: false };
    g.save.postgame.pets.bird = { art: null, released: true };
    g.save.postgame.cat.restored = false;
    enterTown(g);
    expect(petsState().pets).toHaveLength(0);
    expect(cards.created).toHaveLength(0);
    g.save.postgame.cat.restored = true;
    enterTown(g);
    expect(petsState().pets.map((p) => p.id)).toEqual(["dog"]);
    expect(cards.created).toHaveLength(1);
  });

  it("keeps one card per pet across repeated entry and disposes on departure", () => {
    for (const id of PET_IDS) release(g, id);
    enterTown(g);
    const oldRoots = cards.created.map((c) => c.root);
    enterTown(g);
    expect(petsState().pets).toHaveLength(4);
    expect(cards.created).toHaveLength(4);
    expect(g.town.scene.children).toHaveLength(4);
    leaveTown(g);
    expect(petsState().pets).toHaveLength(0);
    expect(cards.disposed).toHaveLength(4);
    expect(oldRoots.every((root) => root.parent === null)).toBe(true);
    enterTown(g);
    expect(cards.created).toHaveLength(8);
    expect(g.town.scene.children).toHaveLength(4);
    expect(new Set(petsState().pets.map((p) => p.id)).size).toBe(4);
  });

  it("rebuilds changed artwork in place without a second pet", () => {
    release(g, "dog");
    enterTown(g);
    const old = cards.created[0];
    old.root.position.x -= 0.25;
    old.root.position.z += 0.2;
    const before = petsState().pets[0];
    const replacement = art("#654321");
    g.save.postgame.pets.dog.art = replacement;
    enterTown(g);
    const after = petsState().pets[0];
    expect(cards.created).toHaveLength(2);
    expect(cards.created[1].art).toBe(replacement);
    expect(cards.disposed).toContain(old.art);
    expect(old.root.parent).toBeNull();
    expect(g.town.scene.children).toHaveLength(1);
    expect({ x: after.x, y: after.y, z: after.z }).toEqual({ x: before.x, y: before.y, z: before.z });
  });

  it.each(PET_IDS)("keeps %s pending until its continuous door exit reaches the pavement", (id) => {
    release(g, id);
    pendingExits.add(id);
    enterTown(g);
    const start = petsState().pets[0];
    expect(start.x).toBeCloseTo(PET_SHOP.door.x);
    expect(start.z).toBeLessThan(PET_SHOP.door.z);
    expect(pendingExits.has(id)).toBe(true);
    townUpdate(g, 0.1);
    const first = petsState().pets[0];
    expect(first.z).toBeGreaterThan(start.z);
    expect(first.z - start.z).toBeLessThan(0.3);
    expect(pendingExits.has(id)).toBe(true);
    for (let i = 0; i < 200 && pendingExits.has(id); i++) townUpdate(g, 0.1);
    expect(pendingExits.has(id)).toBe(false);
    expect(petsState().pets[0].z).toBeGreaterThan(PET_SHOP.door.z);
  });

  it("keeps an interrupted exit pending until a later town visit completes it", () => {
    release(g, "snake");
    pendingExits.add("snake");
    enterTown(g);
    advance(g, 0.4);
    leaveTown(g);
    expect(pendingExits.has("snake")).toBe(true);
    expect(petsState().pets).toHaveLength(0);
    enterTown(g);
    expect(petsState().pets[0].mode).toBe("exit");
    advance(g, 3);
    expect(pendingExits.has("snake")).toBe(false);
    expect(petsState().pets).toHaveLength(1);
  });

  it("creates no cards in Four Seasons and disposes main-town cards on that transition", () => {
    release(g, "dog");
    enterTown(g);
    Object.assign(g, { seasons: { active: true } });
    enterTown(g);
    expect(petsState().pets).toHaveLength(0);
    expect(g.town.scene.children).toHaveLength(0);
    expect(cards.disposed).toHaveLength(1);
    enterTown(g);
    expect(cards.created).toHaveLength(1);
  });

  it("moves the cat continuously through repeated roof and ground routines", () => {
    release(g, "cat");
    enterTown(g);
    let previous = cards.created[0].root.position.clone();
    let travelled = 0;
    let visitedPark = false;
    for (let i = 0; i < 1200; i++) {
      townUpdate(g, 0.1);
      const at = cards.created[0].root.position;
      const step = at.distanceTo(previous);
      expect(Number.isFinite(step)).toBe(true);
      expect(step).toBeLessThan(0.65);
      travelled += step;
      if (at.z < 0 && at.y < 0.3) visitedPark = true;
      previous.copy(at);
    }
    expect(travelled).toBeGreaterThan(3);
    expect(visitedPark).toBe(true);
    expect(petsState().pets).toHaveLength(1);
  });

  it("forcing a pet interaction still requires visible, nearby actors and respects its cooldown", () => {
    release(g, "dog"); release(g, "cat");
    enterTown(g);
    advance(g, 40);
    // Wait for the cat to finish any natural jump before arranging a ground encounter.
    for (let i = 0; i < 200; i++) {
      const mode = petsState().pets.find((p) => p.id === "cat")!.mode;
      if (mode === "rest" || mode === "wander" || mode === "roof") break;
      townUpdate(g, 0.1);
    }
    expect(["rest", "wander", "roof"]).toContain(petsState().pets.find((p) => p.id === "cat")!.mode);
    const dog = cards.created.find((p) => p.id === "dog")!;
    const cat = cards.created.find((p) => p.id === "cat")!;
    dog.root.position.set(-18.5, 0.07, 5.5);
    cat.root.position.set(0, 0.07, 5.5);
    Object.assign(g, { seasonsBusReady: true });
    expect(petsForce("dogChasesCat")).toBe(false);
    cat.root.position.set(-17.5, 0.07, 5.5);
    g.engine.camera.lookAt(PET_SHOP.door.x, 6, 30);
    g.engine.camera.updateMatrixWorld();
    expect(petsForce("dogChasesCat")).toBe(false);
    g.engine.camera.lookAt(PET_SHOP.door.x, 0, PET_SHOP.door.z);
    g.engine.camera.updateMatrixWorld();
    expect(petsForce("dogChasesCat")).toBe(true);
    expect(petsState().pets.find((p) => p.id === "dog")!.mode).toBe("chase");
    expect(petsForce("dogChasesCat")).toBe(false);
    expect(petsState().interactions.at(-1)?.kind).toBe("dogChasesCat");
  });

  it.each(["residentPetsDog", "snakeSurprisesResident"] as const)("releases the resident pause after %s and on departure", (kind) => {
    const id = kind === "residentPetsDog" ? "dog" : "snake";
    release(g, id);
    enterTown(g);
    advance(g, 40);
    const actor = cards.created.find((p) => p.id === id)!;
    actor.root.position.set(-18.5, 0.07, 5.5);
    const who = resident(-18, 5.5);
    Object.assign(g, {
      seasonsBusReady: true,
      townPetResidents(out: Character[]) { out.length = 0; out.push(who); }
    });
    expect(petsForce(kind)).toBe(true);
    expect(g.petYield.has(who)).toBe(true);
    expect(who.emote).toHaveBeenCalledWith(kind === "residentPetsDog" ? "bow" : "surprised", 2);
    if (kind === "snakeSurprisesResident") expect(who.go).toHaveBeenCalledOnce();
    advance(g, 3.1);
    expect(g.petYield.has(who)).toBe(false);
    Object.assign(g, { seasonsBusReady: false });
    advance(g, 40);
    actor.root.position.set(-18.5, 0.07, 5.5);
    Object.assign(g, { seasonsBusReady: true });
    expect(petsForce(kind)).toBe(true);
    expect(g.petYield.has(who)).toBe(true);
    leaveTown(g);
    expect(g.petYield.has(who)).toBe(false);
  });
});
