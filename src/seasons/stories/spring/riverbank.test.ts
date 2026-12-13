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
  it.skip("finishes the riverbank walk after a transient block forces offscreen recovery", async () => {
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
    const lawn = plan.blankets[0];
    camera.position.set(lawn.x - 6.5, 5.2, lawn.z + 8.5);
    camera.lookAt(lawn.x + 1.2, 1.1, lawn.z - 1.2); camera.updateMatrixWorld(true);
    vi.stubGlobal("window", { innerWidth: 1366, innerHeight: 768 });
    const save = seasonsDefaults(4); save.stories.spring = { stage: "houses", done: false };
    const ctx = { g: { player, engine: { toScreen(p: Vector3) {
      const v = p.clone().project(camera); return { x: (v.x + 1) * 683, y: (1 - v.y) * 384 };
    } } }, season: "spring", weather: "sun", save, progress: save.stories.spring, busy: true,
      resident: (id: string) => id === EMI ? people[0] : id === REN ? people[1] : farmer,
      town: { nav, lots, scene: root, spring: { spots: () => ({ riverbank: spots }) } }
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
    const gather = (new SpringLife(ctx) as unknown as { gather(): Promise<void> }).gather(); // TEMP: rewritten in the test slice
    let completed = false; void gather.then(() => { completed = true; });
    for (let frame = 0; frame < 60 * 30; frame++) {
      stepTweens(0.05);
      player.update(0.05);
      lots.update(0.05, player.position, "sun", 0);
      for (const person of people) person.update(0.05);
      for (const story of houseStories.slice(0, 2)) story.update!(ctx, 0.05);
      await Promise.resolve();
      if (completed) break;
    }
    expect(completed).toBe(true);
    for (const [index, person] of people.entries()) {
      expect(Math.hypot(person.position.x - spots[index].x, person.position.z - spots[index].z),
        `${index} ${person.walkEnd} ${JSON.stringify(person.position)}`).toBeLessThan(0.45);
    }
    root.clear();
    lots.dispose(); assets.dispose(); vi.unstubAllGlobals();
  });
});
