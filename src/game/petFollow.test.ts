import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Art } from "../draw/art.ts";
import { petShopLayout } from "../world/areas/petShop.ts";
import { NavMap } from "../world/nav.ts";
import { PetCard } from "../world/town/petCard.ts";
import type { Game } from "./game.ts";
import { PetFollow } from "./petFollow.ts";
import { PET_IDS, petsDefaults, type PetId } from "./pets.ts";

const town = vi.hoisted(() => ({
  callable: vi.fn(), holdForCall: vi.fn(), takePet: vi.fn(),
  petCount: vi.fn(), petBlocked: vi.fn(), callPrompt: vi.fn()
}));
vi.mock("./town/pets.ts", () => town);
vi.mock("./save.ts", () => ({ petActivitiesOpen: () => true }));
vi.mock("../world/town/petCard.ts", () => ({
  PetCard: class {
    readonly root = new THREE.Group();
    readonly react = vi.fn();
    readonly update = vi.fn();
    readonly dispose = vi.fn(() => this.root.removeFromParent());
    constructor(readonly id: string, readonly art: Art) {}
  }
}));

function harness(answer: "comeHere" | null = "comeHere", id: PetId = "dog") {
  const pets = petsDefaults();
  pets[id] = { art: { w: 20, h: 20, lw: 2, strokes: [{ c: "#000000", p: [2, 2, 18, 18] }] }, released: true };
  const actor = new PetCard(id, pets[id].art!);
  actor.root.position.set(1.3, 0.07, 0);
  const playerRoot = new THREE.Group();
  const player = { root: playerRoot, position: playerRoot.position, stop: vi.fn(), drive: new THREE.Vector2() };
  const roomScene = new THREE.Scene(), townScene = new THREE.Scene();
  townScene.add(playerRoot, actor.root);
  const roomNav = new NavMap(petShopLayout.bounds, petShopLayout.obstacles);
  const fake = {
    area: "town" as "town" | "pets" | "store" | null,
    save: { postgame: { pets } }, seasons: null, seasonsBusReady: true, scripting: false,
    player, keys: new Set<string>(), ask: vi.fn().mockResolvedValue(answer),
    hud: { say: vi.fn() },
    engine: { camera: new THREE.PerspectiveCamera(), camPos: new THREE.Vector3(0, 8, 12), setLensShift: vi.fn() },
    petShop: {
      scene: roomScene, nav: roomNav, door: { x: 4.25, z: 0.6, outsideX: 5.6 },
      setDoor: vi.fn(), setEnclosureDoor: vi.fn()
    },
    town: {
      scene: townScene, nav: new NavMap({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 }, []),
      places: { pets: { door: { x: 5, z: 0 } }, store: { door: { x: 2, z: 4 } } }
    },
    townCharacters: () => [player], petShopActivity: { hasPet: () => false, petBlocked: () => false },
    persist: vi.fn(() => true), updateRoomHud: vi.fn(), petFollow: null as PetFollow | null
  };
  const g = fake as unknown as Game, follow = new PetFollow(g);
  fake.petFollow = follow;
  town.takePet.mockReturnValue(actor);
  return { g, fake, follow, actor, player, pets, roomScene, townScene };
}

beforeEach(() => {
  vi.clearAllMocks();
  town.callable.mockReturnValue(true);
  town.petCount.mockReturnValue(0);
  town.petBlocked.mockReturnValue(false);
  town.callPrompt.mockReturnValue(null);
});

describe("called pet integration", () => {
  it.each(PET_IDS)("%s walks around a child stopped at its enclosure and saves the return once", async (id) => {
    const { fake, follow, actor, player, pets, roomScene } = harness("comeHere", id);
    await follow.call(id);
    expect(fake.ask).toHaveBeenCalledWith(expect.objectContaining({ kind: "command", options: ["comeHere"] }));
    expect(town.takePet).toHaveBeenCalledTimes(1);
    expect(follow.following).toBe(id);
    expect(actor.react).toHaveBeenCalledOnce();

    fake.area = "pets";
    roomScene.add(player.root);
    player.position.set(petShopLayout.plots[id].outside.x, 0, petShopLayout.plots[id].outside.z);
    follow.enterRoom("pets");
    expect(actor.root.parent).toBe(roomScene);
    expect(fake.petShop.setDoor).toHaveBeenCalledWith(1);
    let closest = Infinity;
    const frame = () => {
      follow.update(1 / 60);
      if (follow.position) closest = Math.min(closest, Math.hypot(follow.position.x - player.position.x, follow.position.z - player.position.z));
    };
    for (let i = 0; i < 600; i++) frame();
    expect(follow.inShop(id)).toBe(true);
    expect(follow.position!.distanceTo(player.position)).toBeLessThan(2);
    expect(fake.persist).not.toHaveBeenCalled();
    const returning = follow.returnToCage(id);
    expect(follow.state().returning, JSON.stringify(follow.state())).toBe(true);
    expect(fake.petShop.setEnclosureDoor).toHaveBeenCalledWith(id, 1);
    expect(pets[id].released).toBe(true);
    for (let i = 0; i < 900 && follow.state().returning; i++) frame();
    expect(follow.state().returning).toBe(false);
    expect(await returning).toBe(true);
    expect(closest).toBeGreaterThanOrEqual(0.84);
    expect(follow.following).toBeNull();
    expect(follow.position).toBeNull();
    expect(pets[id].released).toBe(false);
    expect(fake.persist).toHaveBeenCalledOnce();
    expect(fake.updateRoomHud).toHaveBeenCalledOnce();
    expect(actor.dispose).toHaveBeenCalledOnce();
    expect(actor.root.parent).toBeNull();
  });

  it("redraw replaces one following actor, retaining its transform and disposing the old root", async () => {
    const { fake, follow, actor, pets, townScene, player } = harness();
    await follow.call("dog");
    actor.root.position.set(2.2, 0.07, -1.4);
    actor.root.rotation.set(0.1, 0.7, -0.1);
    actor.root.scale.set(0.9, 1.1, 1.2);
    const position = actor.root.position.clone(), quaternion = actor.root.quaternion.clone(), scale = actor.root.scale.clone();
    pets.dog.art = { w: 24, h: 18, lw: 3, strokes: [{ c: "#ff8800", p: [2, 2, 20, 16] }] };
    follow.redraw("dog");
    expect(actor.dispose).toHaveBeenCalledOnce();
    expect(actor.root.parent).toBeNull();
    const roots = townScene.children.filter((root) => root !== player.root);
    expect(roots).toHaveLength(1);
    expect(roots[0]).not.toBe(actor.root);
    expect(roots[0].position.equals(position)).toBe(true);
    expect(roots[0].quaternion.equals(quaternion)).toBe(true);
    expect(roots[0].scale.equals(scale)).toBe(true);
    expect(follow.position).toBe(roots[0].position);
    expect(follow.following).toBe("dog");
    expect(pets.dog.released).toBe(true);
    expect(fake.persist).not.toHaveBeenCalled();
    follow.redraw("dog");
    expect(townScene.children.filter((root) => root !== player.root)).toEqual(roots);
    expect(actor.dispose).toHaveBeenCalledOnce();
    follow.end();
    expect(townScene.children).toEqual([player.root]);
  });

  it("recovers beyond twelve metres at a free point outside the player and an obstacle", async () => {
    const { fake, follow, actor, player, pets } = harness();
    await follow.call("dog");
    fake.town.nav = new NavMap(fake.town.nav.bounds, [{ minX: -3.2, maxX: -2.2, minZ: -0.5, maxZ: 0.5 }]);
    player.position.set(-4, 0, 0);
    actor.root.position.set(9, 0.07, 0);
    expect(Math.hypot(actor.root.position.x - player.position.x, actor.root.position.z - player.position.z)).toBeGreaterThan(12);
    follow.update(1 / 60);
    const at = follow.position!;
    const distance = Math.hypot(at.x - player.position.x, at.z - player.position.z);
    expect(distance).toBeGreaterThanOrEqual(0.85);
    expect(distance).toBeLessThanOrEqual(2.05);
    expect(fake.town.nav.collides(at.x, at.z, 0.18)).toBe(false);
    expect(fake.town.nav.clearLine(player.position.x, player.position.z, at.x, at.z, 0.18)).toBe(true);
    expect(follow.following).toBe("dog");
    expect(pets.dog.released).toBe(true);
    expect(fake.persist).not.toHaveBeenCalled();
  });

  it("a cancelled command leaves the normal town pet and save unchanged", async () => {
    const { fake, follow, actor, pets, townScene } = harness(null);
    await follow.call("dog");
    expect(follow.following).toBeNull();
    expect(actor.root.parent).toBe(townScene);
    expect(town.takePet).not.toHaveBeenCalled();
    expect(town.holdForCall.mock.calls).toEqual([["dog", true], ["dog", false]]);
    expect(pets.dog.released).toBe(true);
    expect(fake.persist).not.toHaveBeenCalled();
    expect(fake.scripting).toBe(false);
  });

  it("waits outside another building, resumes on exit, and ends without changing release", async () => {
    const { fake, follow, actor, player, pets, roomScene, townScene } = harness();
    await follow.call("dog");
    fake.area = "store";
    roomScene.add(player.root);
    follow.enterRoom("store");
    const waiting = actor.root.position.clone();
    expect(follow.state().waitingOutside).toBe("store");
    expect(actor.root.parent).toBe(townScene);
    for (let i = 0; i < 180; i++) follow.update(1 / 60);
    expect(actor.root.position.equals(waiting)).toBe(true);
    fake.area = "town";
    townScene.add(player.root);
    player.position.set(0, 0, 0);
    follow.enterTown("store");
    expect(follow.state().waitingOutside).toBeNull();
    for (let i = 0; i < 120; i++) follow.update(1 / 60);
    expect(actor.root.position.distanceTo(waiting)).toBeGreaterThan(0.5);
    follow.end();
    expect(follow.following).toBeNull();
    expect(actor.root.parent).toBeNull();
    expect(pets.dog.released).toBe(true);
    expect(fake.persist).not.toHaveBeenCalled();
  });
});
