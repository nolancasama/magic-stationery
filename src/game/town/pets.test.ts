import * as THREE from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Art } from "../../draw/art.ts";
import type { Game } from "../game.ts";
import type { Character } from "../../world/characters.ts";
import { defaults } from "../save.ts";
import { PET_IDS, pendingExits } from "../pets.ts";
import type { PetId } from "../pets.ts";
import { PET_SHOP, townNav } from "../../world/areas/townLayout.ts";
import { NavMap } from "../../world/nav.ts";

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
vi.mock("./sparkles.ts", () => ({ starTexture: () => new THREE.Texture() }));

import { callable, enterTown, leaveTown, petCount, takePet, townUpdate, petsState, petsForce } from "./pets.ts";

function art(color = "#123456"): Art {
  return { w: 100, h: 80, lw: 4, strokes: [{ c: color, p: [0, 0, 40, 60, 100, 0] }] };
}

function game() {
  const save = defaults();
  save.gym.steps.push("festival");
  const camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 100);
  camera.position.set(PET_SHOP.door.x, 6, 14);
  camera.lookAt(PET_SHOP.door.x, 0, PET_SHOP.door.z);
  camera.updateMatrixWorld();
  return {
    save, town: { scene: new THREE.Scene(), nav: townNav(true) },
    seasons: null, player: { position: new THREE.Vector3(0, 0, 12) },
    engine: { camera }, petYield: new Set(), bikeYield: new Set(), townPetResidents: () => {}, seasonsBusReady: false,
    ui: { appendChild: vi.fn() },
    petFollow: { following: null, finding: null, assertInstances: vi.fn(), state: () => ({ following: null, finding: null }) }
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

  it("requires released state and saved artwork", () => {
    release(g, "dog");
    g.save.postgame.pets.cat = { art: art(), released: false };
    g.save.postgame.pets.bird = { art: null, released: true };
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

  it.each(["cat", "bird"] as const)("brings a found %s down and keeps it available until called", (id) => {
    release(g, id);
    g.player.position.set(PET_SHOP.door.x, 0.07, PET_SHOP.door.z + 0.9);
    enterTown(g);
    expect(petsState().pets[0].y).toBeGreaterThan(0.5);
    expect(callable(g, id)).toBe(false);
    Object.assign(g.petFollow, { finding: id });
    for (let i = 0; i < 150 && !callable(g, id); i++) townUpdate(g, 0.1);
    expect(callable(g, id)).toBe(true);
    const landed = cards.created[0].root.position.clone();
    expect(landed.y).toBeLessThan(0.3);
    expect(g.town.nav.collides(landed.x, landed.z, 0.12)).toBe(false);
    expect(g.town.scene.getObjectByName("pet-finder-star")?.visible).toBe(true);
    advance(g, 12);
    expect(callable(g, id)).toBe(true);
    expect(cards.created[0].root.position.distanceTo(landed)).toBeLessThan(0.01);
    expect(petCount(id)).toBe(1);
    expect(cards.created).toHaveLength(1);
  });

  it("transfers the same pet root and excludes a follower from later town reconciliation", () => {
    for (const id of PET_IDS) release(g, id);
    enterTown(g);
    const original = cards.created.find((pet) => pet.id === "dog")!;
    const actor = takePet(g, "dog");
    expect(actor?.root).toBe(original.root);
    expect(petCount("dog")).toBe(0);
    expect(takePet(g, "dog")).toBeNull();
    expect(cards.disposed).not.toContain(original.art);
    const followerScene = new THREE.Scene();
    followerScene.add(actor!.root);
    Object.assign(g.petFollow, { following: "dog" });
    enterTown(g);
    expect(petsState().pets.map((pet) => pet.id)).toEqual(["cat", "bird", "snake"]);
    expect(petCount("dog")).toBe(0);
    expect(cards.created).toHaveLength(4);
    expect(original.root.parent).toBe(followerScene);
    leaveTown(g);
    expect(original.root.parent).toBe(followerScene);
    expect(cards.disposed).not.toContain(original.art);
  });

  it("offers calling only at ground level within a clear reachable distance", () => {
    release(g, "dog");
    enterTown(g);
    Object.assign(g.town, { nav: new NavMap(
      { minX: -10, maxX: 10, minZ: -10, maxZ: 10 },
      [{ minX: -0.1, maxX: 0.1, minZ: -2, maxZ: 2 }]
    ) });
    const at = cards.created[0].root.position;
    at.set(-1, 0.07, 0);
    g.player.position.set(-1, 0.07, 1);
    expect(callable(g, "dog")).toBe(true);
    at.y = 3;
    expect(callable(g, "dog")).toBe(false);
    at.y = 0.07;
    g.player.position.set(1, 0.07, 0);
    expect(at.distanceTo(g.player.position)).toBeLessThan(2.2);
    expect(callable(g, "dog")).toBe(false);
    g.player.position.set(-1, 0.07, 3);
    expect(g.town.nav.clearLine(at.x, at.z, g.player.position.x, g.player.position.z, 0.12)).toBe(true);
    expect(callable(g, "dog")).toBe(false);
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

  it.each(["dogChasesCat", "catStalksBird", "snakeSurprisesResident", "residentPetsDog"] as const)("stages %s from normal starting positions", (kind) => {
    for (const id of PET_IDS) release(g, id);
    const who = resident(kind === "snakeSurprisesResident" ? -12 : -18, kind === "snakeSurprisesResident" ? -1.4 : 5.5);
    Object.assign(g, { seasonsBusReady: true, townPetResidents(out: Character[]) { out.length = 0; out.push(who); } });
    enterTown(g);
    const previousCount = petsState().interactions.filter((entry) => entry.kind === kind).length;
    expect(petsForce(kind)).toBe(true);
    expect(petsState().staging?.kind).toBe(kind);
    const positions = cards.created.map((p) => p.root.position.clone());
    for (let i = 0; i < 140 && petsState().staging; i++) {
      townUpdate(g, 0.1);
      cards.created.forEach((p, n) => {
        expect(p.root.position.distanceTo(positions[n])).toBeLessThan(0.7);
        positions[n].copy(p.root.position);
      });
    }
    expect(petsState().interactions.filter((entry) => entry.kind === kind)).toHaveLength(previousCount + 1);
    expect(petsState().staging).toBeNull();
    leaveTown(g);
    expect(g.petYield.has(who)).toBe(false);
  });

  it("aborts a stalled resident staging after twelve seconds and releases the stroller", () => {
    release(g, "snake");
    const who = resident(-25, 5.5);
    Object.assign(g, { seasonsBusReady: true, townPetResidents(out: Character[]) { out.length = 0; out.push(who); } });
    enterTown(g);
    expect(petsForce("snakeSurprisesResident")).toBe(true);
    expect(g.petYield.has(who)).toBe(true);
    advance(g, 12.2);
    expect(petsState().staging).toBeNull();
    expect(g.petYield.has(who)).toBe(false);
    expect(who.stop).toHaveBeenCalled();
  });

  it("rejects only requests lacking required pets or a free resident", () => {
    release(g, "dog"); enterTown(g);
    Object.assign(g, { seasonsBusReady: true });
    expect(petsForce("dogChasesCat")).toBe(false);
    expect(petsForce("residentPetsDog")).toBe(false);
  });

  it("starts and completes a natural encounter when the player is near", () => {
    release(g, "dog"); release(g, "cat");
    Object.assign(g, { seasonsBusReady: true });
    g.player.position.set(-18, 0, 7);
    enterTown(g);
    const before = petsState().interactions.filter((entry) => entry.kind === "dogChasesCat").length;
    for (let i = 0; i < 1800 && petsState().interactions.filter((entry) => entry.kind === "dogChasesCat").length === before; i++) {
      townUpdate(g, 0.1);
    }
    expect(petsState().interactions.filter((entry) => entry.kind === "dogChasesCat"), JSON.stringify(petsState())).toHaveLength(before + 1);
  });
});
