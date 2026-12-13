import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { NavMap } from "../../../world/nav.ts";
import { seasonsDefaults } from "../../save.ts";
import type { ResidentPhase } from "../../lots.ts";
import { houseStories, leaveHouseForSpring } from "../houses.ts";
import type { StoryContext } from "../types.ts";
import { EMI, REN, SpringLife } from "./life.ts";
import { reachableSpot, routeReaches } from "./world.ts";

function character() {
  const position = new Vector3();
  const place = (x: number, z: number) => { position.set(x, 0, z); };
  return {
    position, radius: 0.26, root: { visible: true }, moving: false, holdPosition: false,
    place, stop: vi.fn(), standUp: vi.fn(), setBase: vi.fn(), emote: vi.fn(), faceTo: vi.fn(),
    faceHeading: vi.fn(), go: vi.fn(async (x: number, z: number) => { place(x, z); return true; }),
    walkTo: vi.fn(async (x: number, z: number) => { place(x, z); })
  };
}

function fixture(stage: string) {
  const save = seasonsDefaults(4);
  const progress = save.stories.spring = { stage, done: false };
  const emi = character(), ren = character(), farmer = character(), player = character();
  const home = { inside: { x: 1, z: 1 }, front: { x: 1, z: 2 }, idle: { x: 2, z: 2 }, rise: 1, door: 1, residentDoor: false };
  const lot = { storyId: EMI, home, phase: "outside" as ResidentPhase, entries: 0, exits: 0 };
  const seat = (x: number, z: number) => ({ x, z, look: { x: 4, z: z + 1 } });
  const riverbank = [seat(3, 3), seat(4, 4)];
  const nav = new NavMap({ minX: -6, maxX: 6, minZ: -6, maxZ: 6 }, []);
  const ctx = {
    g: { player }, season: "spring", weather: "sun", save, progress, busy: false,
    resident: (id: string) => id === EMI ? emi : id === REN ? ren : farmer,
    town: { nav, lots: { slots: [lot, { storyId: REN, phase: "outside" }],
      trackResidents: vi.fn(), waitingSpot: () => home.front,
      beginPassage: () => home.door === 1, endPassage: vi.fn() }, spring: {
      spots: () => ({ riverbank, farmerStart: seat(3, -2), farmField: seat(-3, 2) }),
      setSigns: vi.fn(), setStrawberries: vi.fn(), setIrrigation: vi.fn(), setBasket: vi.fn()
    } }
  } as unknown as StoryContext;
  return { ctx, lot, home, progress, emi, ren, riverbank };
}

describe("compulsory spring residents", () => {
  it("reproduces the indoor Emi state and uses the house door before handing her to the story", async () => {
    const { ctx, lot, home, progress, emi } = fixture("houses");
    const house = houseStories[0];
    house.sync!(ctx);
    for (let frame = 0; frame < 4; frame++) house.update!(ctx, 20);
    expect(lot.phase).toBe("inside");
    expect(emi.root.visible).toBe(false);
    progress.stage = "sakura";
    house.update!(ctx, 20);
    expect(lot.phase).toBe("inside");
    expect(emi.root.visible).toBe(false);

    progress.stage = "gather";
    const exit = leaveHouseForSpring(ctx, 0);
    home.door = 0;
    house.update!(ctx, 1);
    expect(lot.phase).toBe("exiting");
    expect(home.residentDoor).toBe(true);
    house.update!(ctx, 1);
    expect(emi.root.visible).toBe(false);
    home.door = 1;
    house.update!(ctx, 1);
    house.update!(ctx, 1);
    await exit;
    expect(lot).toMatchObject({ phase: "outside", exits: 1 });
    expect(emi.root.visible).toBe(true);
    expect(emi.walkTo).toHaveBeenLastCalledWith(home.front.x, home.front.z);
  });

  it("restores Emi outdoors at the river and pins a reachable compulsory resident after reload", () => {
    const { ctx, emi, ren, riverbank } = fixture("sakura");
    emi.root.visible = false;
    const life = new SpringLife(ctx);
    life.sync(EMI);
    expect(emi.position).toMatchObject({ x: riverbank[0].x, z: riverbank[0].z });
    expect(ren.position).toMatchObject({ x: riverbank[1].x, z: riverbank[1].z });
    expect(life.ready(EMI)).toBe(true);
    expect(life.residentState(EMI)).toEqual({ pinned: true, reachable: true });
    expect(emi.root.visible).toBe(true);
    expect(emi.holdPosition).toBe(true);
    life.sync(null);
    expect(emi.holdPosition).toBe(false);
  });

  it("rejects a navigation fallback across a barrier and finds free ground on the connected side", () => {
    const nav = new NavMap({ minX: -5, maxX: 5, minZ: -3, maxZ: 3 },
      [{ minX: -0.2, maxX: 0.2, minZ: -3, maxZ: 3 }]);
    const player = { x: -2, z: 0 }, target = { x: 0.7, z: 0 };
    expect(routeReaches(nav, player, target, 0.26)).toBe(false);
    const alternate = reachableSpot(nav, target, player, 0.26)!;
    expect(alternate.x).toBeLessThan(-0.46);
    expect(routeReaches(nav, player, alternate, 0.26)).toBe(true);
  });
});
