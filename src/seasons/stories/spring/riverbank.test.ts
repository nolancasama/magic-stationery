import { Group, Mesh, PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { Character } from "../../../world/characters.ts";
import { stepTweens } from "../../../world/tween.ts";
import { NavMap } from "../../../world/nav.ts";
import { BOUNDS } from "../../layout.ts";
import { farmObstacles } from "../../spring/farm.ts";
import { grovePlan } from "../../spring/grove.ts";
import { RiverShape, defaultRiverParams } from "../../spring/river.ts";
import { routeReaches } from "./world.ts";
import { houseStories } from "../houses.ts";
import { HouseLots } from "../../lots.ts";
import { SceneAssets } from "../../scenery.ts";
import { houseLayers } from "../../testArt.ts";
import type { HouseDesign } from "../../save.ts";
import type { Game } from "../../../game/game.ts";
import type { StoryContext } from "../types.ts";
import { seasonsDefaults } from "../../save.ts";
import { EMI, REN, SpringLife } from "./life.ts";
import { gatherAtRiver } from "./index.ts";

vi.mock("../../../world/materials.ts", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../../world/materials.ts")>(),
  blobShadow: () => new Mesh()
}));

describe("legacy spring riverbank", () => {
  it("routes to both resident seats", () => {
    const shape = new RiverShape(defaultRiverParams()), site = shape.bridgeSite();
    const nav = new NavMap(BOUNDS, farmObstacles(), 0.28, [], {
      capsules: shape.capsules(), openings: [{ ax: site.community.x, az: site.community.z,
        bx: site.farm.x, bz: site.farm.z, r: 0.55 }]
    });
    const plan = grovePlan(shape);
    for (const target of plan.riverbank.slice(0, 2)) {
      expect(routeReaches(nav, { x: -14.7, z: -0.78 }, target, 0.26)).toBe(true);
    }
  });
  it("recovers a pinned resident and bounds the gathering after blocked movement", async () => {
    const shape = new RiverShape(defaultRiverParams()), site = shape.bridgeSite();
    const context = { fillRect() {}, fillText() {}, fillStyle: "", textAlign: "", textBaseline: "", font: "" };
    vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => context }) });
    const root = new Group(), land = new Group(); root.add(land);
    const player = new Character(houseStories[0].residents[0].look);
    player.place(-14.738886, 0.923728); root.add(player.root);
    const assets = new SceneAssets();
    const lots = new HouseLots({ player } as Game, land, assets);
    vi.unstubAllGlobals();
    // The acceptance drawing is fitted inside the real 680 x 469 paper with a 70% drawing inset.
    const scale = 469 * 0.7 / 255, ox = (680 - 469 * 0.7) / 2, oy = 469 * 0.15;
    const parts = Object.fromEntries(Object.entries(houseLayers()).map(([key, drawing]) => [key,
      { w: 680, h: 469, lw: 9, strokes: drawing.strokes.map(({ color, points }) =>
        ({ c: color, p: points.flatMap(([x, y]) => [ox + x * scale, oy + y * scale]) })) }
    ])) as HouseDesign["parts"];
    lots.sync([{ parts, floors: 1, params: {} }, { parts, floors: 1, params: {} }, null, null]);
    lots.setSignsVisible(true);
    const nav = new NavMap(BOUNDS, [...farmObstacles(), ...lots.obstacles()], 0.28, [], {
      capsules: [...shape.capsules(), ...lots.wallCapsules()], openings: [{ ax: site.community.x, az: site.community.z,
        bx: site.farm.x, bz: site.farm.z, r: 0.55 }]
    });
    const people = houseStories.slice(0, 2).map((story, index) => {
      const person = new Character(story.residents[0].look);
      person.place(index ? -14.738886 : -8.26, index ? -0.77627 : -3.49);
      person.speed = 2.2;
      person.collide = (x, z, radius) => nav.collides(x, z, radius);
      person.router = (ax, az, bx, bz) => nav.route(ax, az, bx, bz);
      root.add(person.root);
      return person;
    });
    const plan = grovePlan(shape), spots = plan.riverbank;
    const farmer = new Character(houseStories[0].residents[0].look);
    farmer.place(14.45, -9.55); root.add(farmer.root);
    const camera = new PerspectiveCamera(38, 1366 / 768, 0.1, 200);
    // The grove camera as it stood over the old first blanket (z ≈ −19.8; one blanket since 2026-12-15 §12): in this
    // shot the blocked walker's first stop is off screen, which is the recovery path this test exercises.
    const lawn = { x: plan.blankets[0].x, z: plan.blankets[0].z - 1.15 };
    camera.position.set(lawn.x - 6.5, 5.2, lawn.z + 8.5);
    camera.lookAt(lawn.x + 1.2, 1.1, lawn.z - 1.2); camera.updateMatrixWorld(true);
    vi.stubGlobal("window", { innerWidth: 1366, innerHeight: 768 });
    const save = seasonsDefaults(4); save.stories.spring = { stage: "houses", done: false };
    let locked = false;
    const ctx = { g: { player, dialogue: { hide() {} }, engine: { toScreen(p: Vector3) {
      const v = p.clone().project(camera); return { x: (v.x + 1) * 683, y: (1 - v.y) * 384 };
    } } }, season: "spring", weather: "sun", save, progress: save.stories.spring, busy: false,
      setStage(stage: string) { save.stories.spring.stage = stage; },
      async scene(fn: (camera: { set(): void }) => Promise<void>) {
        locked = true;
        try { await fn({ set() {} }); } finally { locked = false; }
      },
      resident: (id: string) => id === EMI ? people[0] : id === REN ? people[1] : farmer,
      town: { nav, lots, scene: root, spring: {
        spots: () => ({ riverbank: spots, farmField: { x: 14.45, z: -9.55, look: { x: 0, z: 0 } } }),
        setSigns() {}, setPicnic() {}, setStrawberries() {}, setIrrigation() {}, setBasket() {}
      } }
    } as unknown as StoryContext;
    for (const [index, story] of houseStories.slice(0, 2).entries()) {
      story.sync!(ctx);
      const lot = lots.slots[index]; lot.phase = "inside";
      people[index].place(lot.home!.inside.x, lot.home!.inside.z);
      people[index].root.visible = false;
    }
    save.stories.spring.stage = "gather";
    // A doorway/person can interrupt the two initial walks. Recovery must still finish the approach,
    // rather than treating its first offscreen point (4.2 m south in this camera) as the destination.
    vi.spyOn(people[1], "go").mockResolvedValueOnce(false).mockResolvedValueOnce(false);
    const life = new SpringLife(ctx);
    life.sync(REN);
    for (let frame = 0; frame < 60 * 30; frame++) {
      stepTweens(0.05);
      life.update(0.05);
      player.update(0.05);
      lots.update(0.05, player.position, "sun", 0);
      for (const person of people) person.update(0.05);
      for (const story of houseStories.slice(0, 2)) story.update!(ctx, 0.05);
      await Promise.resolve();
      if (life.ready(REN)) break;
    }
    expect(life.ready(REN)).toBe(true);
    expect(Math.hypot(people[1].position.x - spots[1].x, people[1].position.z - spots[1].z)).toBeLessThan(0.45);

    // Freeze the first exit and the second walk; both time limits must release the scene.
    lots.slots[0].phase = "inside";
    people[0].root.visible = false;
    let releaseWalk: ((value: boolean) => void) | undefined;
    const originalStop = people[1].stop.bind(people[1]);
    vi.spyOn(people[1], "stop").mockImplementation(() => { originalStop(); releaseWalk?.(false); });
    vi.spyOn(people[1], "go").mockRestore();
    vi.spyOn(people[1], "go").mockImplementation(() => new Promise<boolean>((resolve) => { releaseWalk = resolve; }));
    // 2026-12-15 §6: no cut and no input lock; the story moves on at once and the two walk to the river by
    // themselves. Emi's star waits for the walk, which is bounded even when a walk never finishes.
    let completed = false;
    void gatherAtRiver(ctx, life).then(() => { completed = true; });
    await Promise.resolve(); await Promise.resolve();
    expect(completed).toBe(true);
    expect(locked).toBe(false);
    expect(save.stories.spring.stage).toBe("sakura");
    life.sync(EMI);
    expect(life.ready(EMI)).toBe(false);
    let gathered = false;
    void life.gather().then(() => { gathered = true; });
    for (let frame = 0; frame < 1200 && !gathered; frame++) {
      stepTweens(0.05);
      await Promise.resolve();
    }
    expect(gathered).toBe(true);
    expect(people.every((person) => person.root.visible)).toBe(true);
    life.dispose();
    root.clear();
    lots.dispose(); assets.dispose(); vi.unstubAllGlobals();
  });
});
