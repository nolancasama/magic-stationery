import { Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { NavMap } from "../../../world/nav.ts";
import { seasonsDefaults } from "../../save.ts";
import type { ResidentPhase } from "../../lots.ts";
import { houseStories, leaveHouseForSpring } from "../houses.ts";
import type { StoryContext, StoryProgress } from "../types.ts";
import { EMI, GATHER_REACH, REN, SpringLife } from "./life.ts";
import { reachableSpot, routeReaches } from "./world.ts";
import { PICNIC_BLANKET_TOP_Y } from "../../spring/picnic.ts";
import { spring } from "./index.ts";

function character() {
  const position = new Vector3();
  const place = (x: number, z: number) => { position.set(x, 0, z); };
  return {
    position, radius: 0.26, root: { visible: true }, moving: false, holdPosition: false,
    place, stop: vi.fn(), standUp: vi.fn(), setBase: vi.fn(), emote: vi.fn(), faceTo: vi.fn(),
    sitAt: vi.fn((x: number, z: number) => place(x, z)),
    faceHeading: vi.fn(), go: vi.fn(async (x: number, z: number) => { place(x, z); return true; }),
    walkTo: vi.fn(async (x: number, z: number) => { place(x, z); })
  };
}

function fixture(stage: string) {
  const save = seasonsDefaults(4);
  const progress: StoryProgress = save.stories.spring = { stage, done: false };
  const emi = character(), ren = character(), farmer = character(), player = character();
  const home = { inside: { x: 1, z: 1 }, front: { x: 1, z: 2 }, idle: { x: 2, z: 2 }, rise: 1, door: 1, residentDoor: false };
  const lot = { storyId: EMI, home, phase: "outside" as ResidentPhase, entries: 0, exits: 0 };
  const seat = (x: number, z: number) => ({ x, z, look: { x: 4, z: z + 1 } });
  const riverbank = [seat(3, 3), seat(4, 4)];
  const picnic = [seat(-1, 0), seat(1, 0), seat(0, -1), seat(0, 1)];
  const nav = new NavMap({ minX: -6, maxX: 6, minZ: -6, maxZ: 6 }, []);
  const ctx = {
    g: { player }, season: "spring", weather: "sun", save, progress, busy: false,
    resident: (id: string) => id === EMI ? emi : id === REN ? ren : farmer,
    town: { nav, lots: { slots: [lot, { storyId: REN, phase: "outside" }],
      trackResidents: vi.fn(), waitingSpot: () => home.front,
      beginPassage: () => home.door === 1, endPassage: vi.fn() }, spring: {
      spots: () => ({ riverbank, picnic, farmerStart: seat(3, -2), farmField: seat(-3, 2) }),
      views: { postcard: {} }, setPicnic: vi.fn(), setPicnicSetup: vi.fn(),
      setSigns: vi.fn(), setStrawberries: vi.fn(), setIrrigation: vi.fn(), setBasket: vi.fn()
    } }
  } as unknown as StoryContext;
  return { ctx, lot, home, progress, emi, ren, player, picnic, riverbank };
}

describe("compulsory spring residents", () => {
  it("puts the just-saved food on the blanket when hungry advances to picnic", () => {
    const { ctx, progress } = fixture("hungry");
    const life = new SpringLife(ctx);
    life.sync(EMI);
    const art = { w: 100, h: 100, lw: 4, strokes: [] };
    ctx.save.creations["spring-food"] = art;
    progress.stage = "picnic";
    life.sync(EMI);
    expect(ctx.town.spring.setPicnic).toHaveBeenLastCalledWith(expect.arrayContaining([
      expect.objectContaining({ art, label: "sandwich" })
    ]));
  });

  it("walks the player to the reserved place, ground-seats everyone, and restores standing control", async () => {
    const { ctx, player, picnic } = fixture("picnic");
    const life = new SpringLife(ctx);
    const camera = { set: vi.fn(), clean: vi.fn() };
    await life.arriveForPicnic(camera);
    expect(player.go).toHaveBeenCalledExactlyOnceWith(picnic[3].x, picnic[3].z);
    expect(player.sitAt).toHaveBeenCalledWith(picnic[3].x, picnic[3].z,
      picnic[3].look.x, picnic[3].look.z, PICNIC_BLANKET_TOP_Y, "ground");
    for (const [index, person] of life.picnicPeople.entries()) {
      expect(person.position).toMatchObject({ x: picnic[index].x, z: picnic[index].z });
    }
    expect(life.picnicPeople).toContain(player);
    life.releasePlayer();
    expect(player.standUp).toHaveBeenCalled();
    expect(player.setBase).toHaveBeenLastCalledWith("idle");
  });

  it.each(["picnic", "minigame", "finale", "complete"])("reload at %s leaves the player standing until the story takes control", (stage) => {
    const { ctx, player } = fixture(stage);
    const life = new SpringLife(ctx);
    life.sync(null);
    expect(player.standUp).toHaveBeenCalled();
    expect(player.sitAt).not.toHaveBeenCalled();
  });
  it("keeps the lawn empty at picnic until the setup checkpoint, then lays it out and seats the group (§2)", () => {
    const empty = fixture("picnic");
    const before = new SpringLife(empty.ctx);
    before.sync(null);
    expect(empty.ctx.town.spring.setPicnicSetup).toHaveBeenLastCalledWith({ unfold: 0, dishes: 0 });
    expect(before.picnicLaid()).toBe(false);
    expect(empty.emi.sitAt).not.toHaveBeenCalled();

    const laid = fixture("picnic");
    laid.progress.data = { picnicLaid: true };
    const after = new SpringLife(laid.ctx);
    after.sync(null);
    expect(laid.ctx.town.spring.setPicnicSetup).toHaveBeenLastCalledWith(null);
    expect(after.picnicLaid()).toBe(true);
    expect(laid.emi.sitAt).toHaveBeenCalledWith(laid.picnic[0].x, laid.picnic[0].z,
      laid.picnic[0].look.x, laid.picnic[0].look.z, PICNIC_BLANKET_TOP_Y, "ground");

    const later = fixture("minigame");
    new SpringLife(later.ctx).sync(null);
    expect(later.ctx.town.spring.setPicnicSetup).toHaveBeenLastCalledWith(null);
  });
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
    // Ren keeps to house life until the picnic set-up (2026-12-15 sixth pass): not placed at the river.
    expect(ren.position).not.toMatchObject({ x: riverbank[1].x, z: riverbank[1].z });
    expect(life.ready(EMI)).toBe(true);
    expect(life.residentState(EMI)).toMatchObject({ pinned: true, reachable: true });
    expect(emi.root.visible).toBe(true);
    expect(emi.holdPosition).toBe(true);
    life.sync(null);
    expect(emi.holdPosition).toBe(false);
  });

  it("gates the sakura marker on Emi alone: visible, outdoors and within GATHER_REACH; Ren may be anywhere", () => {
    const { ctx, emi, ren, riverbank } = fixture("sakura");
    spring.sync!(ctx);
    const life = new SpringLife(ctx);
    ren.root.visible = false;
    ctx.town.lots.slots[1].phase = "inside";
    expect(life.castReady([EMI])).toBe(true);
    expect(spring.marker!(ctx)).toBe(EMI);
    emi.place(riverbank[0].x + GATHER_REACH - 0.05, riverbank[0].z);
    expect(life.castReady([EMI])).toBe(true);
    emi.place(riverbank[0].x + GATHER_REACH + 0.05, riverbank[0].z);
    expect(life.castReady([EMI])).toBe(false);
    expect(spring.marker!(ctx)).toBeNull();
    emi.place(riverbank[0].x, riverbank[0].z);
    emi.root.visible = false;
    expect(life.castReady([EMI])).toBe(false);
    emi.root.visible = true;
    ctx.town.lots.slots[0].phase = "inside";
    expect(life.castReady([EMI])).toBe(false);
    ctx.town.lots.slots[0].phase = "outside";
    expect(spring.marker!(ctx)).toBe(EMI);
  });

  it("places only missing cast at their seats at the cut", () => {
    const { ctx, emi, ren, riverbank } = fixture("sakura");
    const life = new SpringLife(ctx);
    life.sync(EMI);
    emi.place(riverbank[0].x + 0.2, riverbank[0].z);
    ren.root.visible = false;
    life.placeMissingCast([EMI, REN]);
    expect(emi.position.x).toBeCloseTo(riverbank[0].x + 0.2);
    expect(ren.position).toMatchObject({ x: riverbank[1].x, z: riverbank[1].z });
    expect(life.castReady([EMI, REN])).toBe(true);
  });

  it("retries Emi's short walk on the timed update and never sends Ren", async () => {
    const { ctx, progress, emi, ren } = fixture("houses");
    const life = new SpringLife(ctx);
    life.sync(null);
    emi.go.mockImplementationOnce(async () => false);
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    await life.gather();
    expect(ren.go).not.toHaveBeenCalled();
    expect(life.residentState(EMI).gather?.state).toBe("retrying");
    expect(warning).toHaveBeenCalledWith("spring:gather-short", expect.objectContaining({ id: EMI, step: "seat" }));
    progress.stage = "sakura";
    life.sync(EMI);
    life.update(1.5);
    for (let i = 0; i < 8; i++) await Promise.resolve();
    expect(life.castReady([EMI])).toBe(true);
    expect(life.residentState(EMI).gather?.state).toBe("arrived");
    warning.mockRestore();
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
