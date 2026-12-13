import { CanvasTexture, Group, Mesh } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Game } from "../../game/game.ts";
import { Character } from "../../world/characters.ts";
import { stepTweens } from "../../world/tween.ts";
import { buildHouse } from "../gen/house.ts";
import { HouseLots } from "../lots.ts";
import { seasonsDefaults, type HouseDesign } from "../save.ts";
import { SceneAssets } from "../scenery.ts";
import { houseLayers } from "../testArt.ts";
import { houseStories, leaveHouseForSpring, MOVE_IN_LIMIT } from "./houses.ts";
import type { StoryContext } from "./types.ts";

vi.mock("../../world/materials.ts", async (original) => ({
  ...await original<typeof import("../../world/materials.ts")>(), blobShadow: () => new Mesh()
}));
vi.mock("../../draw/artTexture.ts", () => ({ artTexture: () => new CanvasTexture() }));
afterEach(() => vi.unstubAllGlobals());

function fixture() {
  const canvas = { fillRect() {}, fillText() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
    fillStyle: "", textAlign: "", textBaseline: "", font: "" };
  vi.stubGlobal("document", { createElement: () => ({ width: 0, height: 0, getContext: () => canvas }) });
  const scene = new Group(), assets = new SceneAssets();
  const player = new Character(houseStories[0].residents[0].look);
  const resident = new Character(houseStories[0].residents[0].look);
  scene.add(player.root, resident.root); player.place(30, 30);
  const lots = new HouseLots({ player } as Game, scene, assets);
  const scale = 469 * 0.7 / 255, ox = (680 - 469 * 0.7) / 2, oy = 469 * 0.15;
  const parts = Object.fromEntries(Object.entries(houseLayers()).map(([key, drawing]) => [key,
    { w: 680, h: 469, lw: 9, strokes: drawing.strokes.map(({ color, points }) =>
      ({ c: color, p: points.flatMap(([x, y]) => [ox + x * scale, oy + y * scale]) })) }
  ])) as HouseDesign["parts"];
  const save = seasonsDefaults(4); save.stories.spring = { stage: "houses", done: false };
  const model = buildHouse({ walls: parts.walls!, roof: parts.roof!, door: parts.door!, windows: parts.windows!, floors: 1 });
  const ctx = { g: { player }, season: "spring", weather: "sun", save, progress: save.stories.spring,
    busy: true, resident: () => resident, say: async () => {}, ask: async () => "letsBuildAHouse",
    complete: vi.fn(), town: { scene, lots, weather: { snowCoverage: 0 },
      syncDrawings: (_save: unknown, preview: { index: number; model: typeof model }) => {
        lots.sync(save.houses, preview); houseStories[0].sync!(ctx);
      } } } as unknown as StoryContext;
  vi.spyOn(lots.designer, "run").mockResolvedValue({ parts, floors: 1, model } as never);
  houseStories[0].sync!(ctx);
  return { ctx, lots, resident, model, parts, save, dispose: () => { lots.dispose(); assets.dispose(); } };
}

async function advance(seconds: number) {
  for (let i = 0; i < Math.ceil(seconds / 0.1); i++) { stepTweens(0.1); await Promise.resolve(); }
}

describe("bounded house crossings", () => {
  it("releases a blocked move-in and its doorway when the limit expires", async () => {
    const f = fixture();
    const run = houseStories[0].run(f.ctx, houseStories[0].id);
    for (let i = 0; i < 20 && !f.lots.slots[0].home; i++) await Promise.resolve();
    const lot = f.lots.slots[0];
    expect(lot.home).not.toBeNull();
    lot.phase = "at-door"; lot.home!.passage = f.resident;
    let done = false; void run.then(() => { done = true; });
    await advance(MOVE_IN_LIMIT + 1);
    expect(done).toBe(true);
    expect(["outside", "inside"]).toContain(lot.phase);
    expect(lot.home!.passage).toBeNull();
    f.dispose();
  });

  it("releases an exit that never completes", async () => {
    const f = fixture();
    f.save.houses[0] = { parts: f.parts, floors: 1, params: {} };
    f.lots.sync(f.save.houses); houseStories[0].sync!(f.ctx);
    const lot = f.lots.slots[0]; lot.phase = "inside"; f.resident.root.visible = false;
    lot.home!.passage = f.resident;
    let done = false; void leaveHouseForSpring(f.ctx, 0, 2).then(() => { done = true; });
    await advance(2.1);
    expect(done).toBe(true);
    expect(lot.phase).toBe("outside");
    expect(f.resident.root.visible).toBe(true);
    expect(lot.home!.passage).toBeNull();
    f.model.dispose(); f.dispose();
  });
});
