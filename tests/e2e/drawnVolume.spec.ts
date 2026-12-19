import { expect, test } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { artFromDrawing, type Art } from "../../src/draw/art.ts";
import { exampleFor } from "../../src/recognition/examples.ts";
import type { WordId } from "../../src/recognition/vocab.ts";
import type { Mesh } from "three";
import { presetSave } from "../../src/game/debug.ts";
import { defaults } from "../../src/game/save.ts";
import { goldfishDrawing, swimmingRingDrawing, springFoodDrawing, springStrawberryDrawing } from "../../src/seasons/testArt.ts";
import type { SeasonsTown } from "../../src/seasons/town.ts";

type Harness = { game: Game };
const examples = (["apple","orange","tomato","carrot","egg","banana","bamboo","soccerBall","basketball"] as WordId[])
  .map(word => ({ word, art: artFromDrawing(exampleFor(word)!) }));

test("real saved-art canvas converts supported objects into gameplay-sized meshes, with safe fallbacks", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?e2e=1&scene=market");
  await expect.poll(() => page.evaluate(() => !!(window.__ms as unknown as Harness | undefined)?.game), { timeout: 60_000 }).toBe(true);
  const report = await page.evaluate((items) => {
    const { game } = window.__ms as unknown as Harness;
    const run = (word: WordId, art: Art) => {
      const object = game.makeItem(word, 0, art, null);
      const mesh = object.parts.sprite as Mesh;
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox!;
      return { word, method: mesh.userData.drawnVolume ?? null, depth: b.max.z-b.min.z,
        h: b.max.y-b.min.y, grounded: Math.abs(b.min.y)<0.001, triangles: (mesh.geometry.index?.count ?? mesh.geometry.attributes.position.count)/3 };
    };
    return items.map(({word, art}) => run(word, art));
  }, examples);
  console.log("Reconstructed hint artwork:", report);
  for (const ball of report.filter(r => ["soccerBall","basketball"].includes(r.word))) {
    expect(ball.method).toBe("sphere");
    expect(ball.depth).toBeGreaterThan(0.15);
    expect(ball.grounded).toBe(true);
  }
  expect(report.find(r => r.word === "apple")?.method).toBe("inflate");
  expect(report.every(r => r.method && r.grounded)).toBe(true);
  for (const v of report.filter(r => r.method)) {
    expect(v.depth).toBeGreaterThan(0);
    expect(v.triangles).toBeLessThanOrEqual(4800);
  }
  expect(errors).toEqual([]);
});

test("toy shelf keeps separate car wheels and uses solid top, kendama and plush", async ({ page }) => {
  await page.goto("/?e2e=1&scene=toys");
  await expect.poll(() => page.evaluate(() => !!(window.__ms as unknown as Harness | undefined)?.game), { timeout: 60_000 }).toBe(true);
  const result = await page.evaluate(art => {
    const { game } = window.__ms as unknown as Harness;
    for (const kind of ["car","top","kendama","plush"] as const) game.save.toys.designs[kind] = [{ art, color: "#eb9962" }];
    game.enterRoom("toys", true);
    const names: string[] = [], volumes: string[] = [];
    game.toys.scene.traverse(o => { if (o.name) names.push(o.name); if (o.userData.drawnVolume) volumes.push(o.userData.drawnVolume); });
    return { names, volumes };
  }, artFromDrawing(exampleFor("apple")!));
  for (const n of ["toy-car-body","toy-car-tyres","toy-car-wheel-faces","toy-top-3d","toy-kendama-3d","toy-plush-3d"]) expect(result.names).toContain(n);
  expect(result.volumes).toContain("sphere");
  expect(result.volumes).toContain("inflate");
  expect(result.volumes).toContain("bevel");
});

test("actual seasonal drawings have depth in the swimming ring, food and goldfish tank", async ({ page }) => {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false });
  await page.addInitScript(original => {
    if (sessionStorage.getItem("volume-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(original));
    sessionStorage.setItem("volume-seeded", "1");
  }, save);
  await page.goto("/?e2e=1&debug=1&speed=4");
  type SeasonalHarness = Harness & { jumpToCheckpoint(id: string): void };
  await expect.poll(() => page.evaluate(() => typeof (window.__ms as unknown as SeasonalHarness | undefined)?.jumpToCheckpoint), { timeout: 60_000 }).toBe("function");
  await page.evaluate(() => (window.__ms as unknown as SeasonalHarness).jumpToCheckpoint("summer-free"));
  await page.waitForURL(url => url.searchParams.get("go") === "1", { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => {
    const town = ((window.__ms as unknown as Harness | undefined)?.game.seasons as unknown as { town?: SeasonsTown } | undefined)?.town;
    return !!town && !!town.scene.getObjectByName("seasons-stalls");
  }), { timeout: 60_000 }).toBe(true);
  const report = await page.evaluate(({ ring, fish, food, berry }) => {
    const game = (window.__ms as unknown as Harness).game;
    const { town } = game.seasons as unknown as { town: SeasonsTown };
    town.summer.setRingDisplay(ring);
    town.summer.setGoldfish(fish);
    town.summer.setStalls([{ art: food, label: "apple" }], true);
    town.summer.setGoldfish(fish);
    town.summer.carryFood(game.player, { art: food, label: "apple" });
    const names = ["swim-ring-display","carried-food","seasons-stalls"];
    const volumes = Object.fromEntries(names.map(n => {
      const found: string[] = [];
      (n === "carried-food" ? game.player.root : town.scene).getObjectByName(n)?.traverse(o => { if (o.userData.drawnVolume) found.push(o.userData.drawnVolume); });
      return [n,found];
    }));
    const tank = town.scene.getObjectByName("goldfish-stall");
    let fishSolid = 0;
    tank?.traverse(o => {
      const m = o as Mesh;
      if (m.isMesh && m.renderOrder === 3 && m.geometry.attributes.position.count > 4) fishSolid++;
    });
    // Spring picnic might not be visible in August; its renderer still accepts the same saved artwork.
    town.spring.setPicnic([{ art: berry, label: "strawberry" }, { art: food, label: "apple" }]);
    town.summer.carryFood(game.player, null);
    return { volumes, fishSolid };
  }, { ring: artFromDrawing(swimmingRingDrawing()), fish: artFromDrawing(goldfishDrawing()), food: artFromDrawing(springFoodDrawing()), berry: artFromDrawing(springStrawberryDrawing()) });
  expect(report.volumes["swim-ring-display"]).toContain("inflate");
  expect(report.volumes["carried-food"]).toContain("inflate");
  expect(report.fishSolid).toBe(6);
});
