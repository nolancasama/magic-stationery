import * as THREE from "three";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../game.ts";
import { artFromDrawing, type Art } from "../../draw/art.ts";
import type { BusFit } from "./busFit.ts";
import { stepTweens } from "../../world/tween.ts";

const doubles = vi.hoisted(() => ({ choices: [] as (string | null)[], failBuild: false, disposed: [] as Art[] }));
vi.mock("../toys/shopMenu.ts", () => ({ shopMenu: async () => doubles.choices.shift() }));
vi.mock("../../world/town/bus.ts", () => ({
  DrawnBus: class {
    root = new THREE.Group();
    legacy = false;
    closed = true;
    constructor(readonly art: Art, _shape: unknown, readonly fit: BusFit, _legacy: boolean, readonly chassis: Art | null = null) {
      if (doubles.failBuild) throw new Error("simulated GPU build failure");
      this.root.name = "drawn-bus";
    }
    pose(x: number, z: number) { this.root.position.set(x - 1.9 - this.fit.door.x, 0, z); }
    doorWorld() { return new THREE.Vector3(this.root.position.x + this.fit.door.x, this.fit.door.bottom, this.root.position.z + 1); }
    dispose() { doubles.disposed.push(this.art); this.root.removeFromParent(); }
  },
  busDrawingOnGuide: vi.fn(), busPreview: vi.fn(), drawBusGuide: vi.fn()
}));

import { busDebug, enterTown, leaveTown, run, townUpdate, travelBusReady } from "./bus.ts";
import { townTraffic } from "./traffic.ts";

const drawing = { strokes: [{ color: "#1565c0", width: 9, points: [[52, 55], [460, 55], [460, 282], [52, 282], [52, 55]] as [number, number][] }] };

function game() {
  const sato = {
    root: new THREE.Group(), position: new THREE.Vector3(), look: {},
    stop: vi.fn(), setBase: vi.fn(), sitAt: vi.fn(), standUp: vi.fn(), faceTo: vi.fn(),
    tuckArms: false,
    place: (x: number, z: number) => { sato.position.set(x, 0, z); },
    walkTo: vi.fn(async (x: number, z: number) => { sato.position.set(x, 0, z); }),
    go: vi.fn(async (x: number, z: number) => { sato.position.set(x, 0, z); return true; })
  };
  const g = {
    save: { postgame: { bus: { art: artFromDrawing(drawing), chassis: null, restored: true, passenger: "away" } } },
    town: { scene: new THREE.Scene() }, cast: { sato },
    player: { position: new THREE.Vector3(0, 0, 10), go: vi.fn(async () => true) },
    seasons: { clearOriginalBusHint: vi.fn(), updateOriginalBus: vi.fn(), replaceOriginalBus: vi.fn() },
    townCharacters: () => [], scripting: true,
    hud: { say: vi.fn() }, persist: vi.fn(() => true), markDrawingSaved: vi.fn(),
    drawFree: vi.fn(async (_spot, config) => {
      expect(config.validate(drawing)).toBeNull();
      return { drawing };
    })
  };
  return g as unknown as Game;
}

async function advance(g: Game, seconds: number) {
  for (let t = 0; t < seconds; t += 0.25) {
    stepTweens(0.25);
    townUpdate(g, 0.25);
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe("bus redesign lifecycle", () => {
  beforeEach(() => {
    doubles.choices = ["new", "drive"];
    doubles.failBuild = false;
    doubles.disposed = [];
    townTraffic.release("bus"); townTraffic.release("bike");
  });

  it("replaces the parked travel bus that previously kept redesign pending for 120 seconds", async () => {
    const g = game();
    enterTown(g);
    await advance(g, 20);
    expect(busDebug.state()).toMatchObject({ purpose: "travel", phase: "exchange", visible: true });
    const old = g.town.scene.getObjectByName("drawn-bus")!;
    const oldArt = g.save.postgame.bus.art;
    const door = busDebug.state().threshold!;
    let finished = false;
    const task = run(g, 0).then(() => { finished = true; });
    expect(travelBusReady()).toBe(false);
    await advance(g, 2);
    await task;
    expect(finished).toBe(true);
    expect(busDebug.state()).toMatchObject({ purpose: "travel", phase: "exchange", visible: true, designStage: null });
    expect(busDebug.state().threshold).toEqual(door);
    expect(travelBusReady()).toBe(true);
    expect(g.town.scene.children.filter((o) => o.name === "drawn-bus")).toHaveLength(1);
    expect(old.parent).toBeNull();
    expect(doubles.disposed).toContain(oldArt);
    const reference = vi.mocked(g.seasons!.replaceOriginalBus).mock.calls.at(-1)!;
    expect(reference[0]!.root).toBe(old);
    expect(reference[1].root).toBe(g.town.scene.getObjectByName("drawn-bus"));
    expect(reference[1].art).toBe(g.save.postgame.bus.art);
    expect(g.persist).toHaveBeenCalledTimes(1);
    // A second redesign uses the latest model, with no stale cycle or interaction lock.
    doubles.choices = ["change", "drive"];
    const second = run(g, 0);
    await advance(g, 2);
    await second;
    expect(g.town.scene.children.filter((o) => o.name === "drawn-bus")).toHaveLength(1);
    expect(g.save.postgame.bus.art).toBe(vi.mocked(g.seasons!.replaceOriginalBus).mock.calls.at(-1)![1].art);
    expect(travelBusReady()).toBe(true);
    leaveTown(g);
  });

  it.each(["menu", "drawing"])("cancelling at the %s keeps the old bus and saved art", async (stage) => {
    const g = game();
    enterTown(g);
    await advance(g, 20);
    const old = g.town.scene.getObjectByName("drawn-bus");
    const saved = structuredClone(g.save.postgame.bus);
    if (stage === "menu") doubles.choices = [null];
    else vi.mocked(g.drawFree).mockResolvedValueOnce(null);
    await run(g, 0);
    expect(g.save.postgame.bus).toEqual(saved);
    expect(g.town.scene.getObjectByName("drawn-bus")).toBe(old);
    expect(g.persist).not.toHaveBeenCalled();
    expect(travelBusReady()).toBe(true);
    leaveTown(g);
  });

  it("keeps the working bus and releases redesign on a failed build, then permits retry", async () => {
    const g = game();
    enterTown(g);
    await advance(g, 20);
    const old = g.town.scene.getObjectByName("drawn-bus");
    const saved = structuredClone(g.save.postgame.bus);
    doubles.failBuild = true;
    await run(g, 0);
    expect(g.save.postgame.bus).toEqual(saved);
    expect(g.town.scene.getObjectByName("drawn-bus")).toBe(old);
    expect(g.persist).not.toHaveBeenCalled();
    expect(g.hud.say).toHaveBeenCalledWith(expect.stringContaining("try again"), expect.any(String));
    expect(travelBusReady()).toBe(true);
    doubles.failBuild = false;
    doubles.choices = ["new", "drive"];
    const retry = run(g, 0);
    await advance(g, 2);
    await retry;
    expect(g.town.scene.getObjectByName("drawn-bus")).not.toBe(old);
    expect(travelBusReady()).toBe(true);
    leaveTown(g);
  });

  it("defers a moving bus and bounds a blocked wait without disposing it or changing the save", async () => {
    const g = game();
    enterTown(g);
    await advance(g, 6);
    expect(busDebug.state().phase).toBe("arriving");
    const old = g.town.scene.getObjectByName("drawn-bus");
    const saved = structuredClone(g.save.postgame.bus);
    const task = run(g, 0);
    // Simulate a bus whose movement is blocked. Replacement must not depend on it ever leaving.
    for (let t = 0; t < 30; t += 0.25) {
      stepTweens(0.25);
      await Promise.resolve(); await Promise.resolve();
    }
    await task;
    expect(g.town.scene.getObjectByName("drawn-bus")).toBe(old);
    expect(old!.parent).toBe(g.town.scene);
    expect(g.save.postgame.bus).toEqual(saved);
    expect(g.persist).not.toHaveBeenCalled();
    expect(g.hud.say).toHaveBeenCalledWith(expect.stringContaining("bus is busy"), expect.any(String));
    await advance(g, 15);
    expect(travelBusReady()).toBe(true);
    leaveTown(g);
  });

  it("keeps the ordinary original-town redesign visit and passenger boarding working", async () => {
    const g = game();
    g.seasons = null;
    g.save.postgame.bus.passenger = "bench";
    enterTown(g);
    const task = run(g, 0);
    await advance(g, 40);
    await task;
    expect(busDebug.state()).toMatchObject({ phase: "gone", visible: false, crossing: false });
    expect(g.save.postgame.bus.passenger).toBe("away");
    expect(g.town.scene.children.filter((o) => o.name === "drawn-bus")).toHaveLength(1);
    expect(g.cast.sato.root.parent).toBeNull();
    expect(g.hud.say).not.toHaveBeenCalled();
    leaveTown(g);
  });

  it("does not grow a parked replacement body into a person standing behind its tail", async () => {
    const g = game();
    g.save.postgame.bus.art = artFromDrawing({ strokes: [{ ...drawing.strokes[0],
      points: [[52, 55], [320, 55], [320, 282], [52, 282], [52, 55]]
    }] });
    enterTown(g);
    await advance(g, 20);
    const old = g.town.scene.getObjectByName("drawn-bus")!;
    const person = { root: new THREE.Group(), position: old.position.clone(), radius: 0.3 };
    person.position.x += busDebug.state().fit!.width / 2 + 0.35;
    person.root.visible = true;
    g.town.scene.add(person.root);
    g.townCharacters = () => [person] as unknown as ReturnType<Game["townCharacters"]>;
    const task = run(g, 0);
    await advance(g, 30);
    await task;
    expect(g.town.scene.getObjectByName("drawn-bus")).toBe(old);
    expect(g.persist).not.toHaveBeenCalled();
    expect(travelBusReady()).toBe(true);
    leaveTown(g);
  });
});
