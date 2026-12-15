// Inside the machine-wide lock: npm run build && node scripts/spring-shots.mjs <outDir> [preset=arrival|complete|minigame] [months=4,7,10,1] [weathers=sun,rain]
// preset=minigame plays the picnic game instead of shooting views: one round steered with the arrow keys, one
// by touch-dragging the head, then Continue; it writes report-minigame.json and three frames.
// Evidence for the 2026-12-12 spring redesign: seeded saves at a story stage, fixed cameras, draw-call stats.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { createServer, preview } from "vite";

const [out = ".ai/spring-shots", ...args] = process.argv.slice(2);
const options = Object.fromEntries(args.map((arg) => arg.split("=")));
const preset = options.preset ?? "complete";
const months = (options.months ?? "4").split(",").map(Number);
const weathers = (options.weathers ?? "sun").split(",");

const loader = await createServer({ server: { middlewareMode: true }, appType: "custom" });
let fx;
try {
  fx = Object.assign({}, ...await Promise.all([
    "/src/game/debug.ts", "/src/game/save.ts", "/src/seasons/save.ts", "/src/draw/art.ts", "/src/seasons/testArt.ts",
    "/src/seasons/spring/river.ts", "/src/seasons/layout.ts", "/src/recognition/examples.ts"
  ].map((path) => loader.ssrLoadModule(path))));
} finally { await loader.close(); }

const drawing = (strokes) => ({ strokes: strokes.map(([color, points]) => ({ color, points })) });
const save = fx.presetSave("done", { ...fx.defaults().settings, mic: false, music: false, sfx: false, japanese: true });
const expansion = fx.seasonsDefaults(4);
expansion.visited = expansion.firstJourneyDone = true;
expansion.calendarLessonDone = true;
expansion.stories.spring = { stage: preset === "landscape" ? "river" : "arrival", done: false };
if (["complete", "minigame", "picnic", "handover", "finale", "bridgefall", "crossing", "arch", "baskets"].includes(preset)) {
  // A child's meander: down from the hills with two bends, then off to the side.
  const pts = [];
  for (const [x, z] of fx.RIVER_SPINE) pts.push([x, z]);
  const meander = [];
  for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < 12; k++) {
    const t = k / 12, x = pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, z = pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t;
    meander.push({ x: x - Math.sin(z * 0.35) * 1.6 * (z < -3 ? 1 : 0), z });
  }
  // 2026-12-13: a painted (v2) river with one wide reach, and a top-down bridge at the default crossing.
  const fit = fx.fitRiverV2(meander.map((p) => ({ ...p, r: p.z > -15 && p.z < -11 ? 1.7 : 1.2 })));
  if (!fit.ok) throw new Error("fixture river did not fit");
  expansion.geography.river = fit.params;
  const site = new fx.RiverShape(fit.params).bridgeSite();
  expansion.geography.bridge = { v: 2, s: site.s };
  expansion.creations["spring-river"] = fx.artFromDrawing(drawing([["#1f5f9e", meander.map(({ x, z }) => [x * 10 + 300, z * 10 + 300])]]));
  const arch = [], deck = [], rail = [];
  for (let x = 10; x <= 246; x += 6) arch.push([x, 200 - 110 * Math.sin(Math.PI * (x - 10) / 236)]);
  for (let x = 4; x <= 252; x += 8) { deck.push([x, 92 - 30 * Math.sin(Math.PI * (x - 4) / 248)]); rail.push([x, 52 - 30 * Math.sin(Math.PI * (x - 4) / 248)]); }
  const posts = [];
  for (let x = 20; x <= 240; x += 36) { const y = 92 - 30 * Math.sin(Math.PI * (x - 4) / 248); posts.push(["#8a2f22", [[x, y], [x, y - 40]]]); }
  {
    const L = site.span + 1.6, P = 64, at = (a, c) => [Math.round(a * P), Math.round(c * P)];
    const stroke = (c, w, pts) => ({ c, w, p: pts.flatMap(([a, b]) => at(a, b)) });
    const strokes = [stroke("#b5793f", 16, [[0.5, 1.0], [L - 0.5, 0.9], [L - 0.4, 2.5], [0.6, 2.4], [0.5, 1.0]])];
    for (let a = 0.9; a < L - 0.6; a += 0.38) strokes.push(stroke("#7a4a2b", 6, [[a, 1.05], [a + 0.05, 2.35]]));
    strokes.push(stroke("#c0392b", 16, [[0.6, 0.95], [L * 0.5, 0.75], [L - 0.5, 0.95]]), stroke("#c0392b", 16, [[0.6, 2.45], [L * 0.5, 2.65], [L - 0.5, 2.45]]));
    expansion.creations["spring-bridge"] = { w: Math.round(L * P), h: Math.round(3.4 * P), lw: 16, strokes };
  }
  // A typical child's sakura: a closed pink cloud crown filled pale pink, blossom dots, a brown trunk
  // under it with two branches showing (testArt's treeDrawing opens its trunk into the crown, so the
  // trunk fill floods the crown brown: faithful, but not the representative case).
  const crown = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2, r = 70 + 13 * Math.abs(Math.sin(a * 4.5));
    crown.push([128 + Math.cos(a) * r * 1.12, 96 + Math.sin(a) * r * 0.82]);
  }
  const trunk = [[112, 250], [118, 168], [104, 148], [110, 144], [124, 160], [128, 146], [136, 146], [138, 162], [154, 142], [160, 148], [142, 172], [148, 250], [112, 250]];
  const dots = [[84, 80], [118, 60], [160, 72], [190, 104], [70, 118], [104, 104], [146, 112], [176, 136], [96, 140]]
    .map(([x, y]) => ["#d81b60", [[x, y], [x + 4, y + 4], [x - 3, y + 5], [x, y]]]);
  expansion.creations["spring-sakura"] = fx.artFromDrawing({
    ...drawing([["#ec407a", crown], ["#6d4c41", trunk], ...dots]),
    fills: [{ color: "#f8bbd0", x: 128, y: 96 }, { color: "#8d6e63", x: 130, y: 210 }]
  });
  const berry = fx.exampleFor?.("strawberry");
  expansion.creations["spring-strawberry"] = fx.artFromDrawing(berry ?? drawing([["#e53935", [[50, 20], [90, 20], [70, 80], [50, 20]]], ["#43a047", [[55, 18], [70, 8], [85, 18]]]]));
  const apple = fx.exampleFor?.("apple");
  if (apple) expansion.creations["spring-food"] = fx.artFromDrawing(apple);
  const pageArt = (d) => ({ w: 255, h: 255, lw: 9, strokes: d.strokes.map((s) => ({ c: s.color, p: s.points.flat() })) });
  const house = { parts: Object.fromEntries(Object.entries(fx.houseLayers()).map(([k, d]) => [k, pageArt(d)])), params: {} };
  // floors=1,3 (2026-12-14): storeys of lots 0 and 1, to judge tall houses against the grove.
  const floors = (options.floors ?? "1,1").split(",").map(Number);
  expansion.houses[0] = { ...house, floors: floors[0] || 1 };
  expansion.houses[1] = { ...house, floors: floors[1] || floors[0] || 1 };
  expansion.stories.spring = preset === "minigame"
    ? { stage: "minigame", done: false, data: { growth: 1, picked: 1, foodLabel: "apple" } }
    : preset === "picnic"
    ? { stage: "picnic", done: false, data: { growth: 1, picked: 1, irrigated: true, harvestCount: 3, handedOver: true, handoverThanks: true, foodLabel: "apple" } }
    : preset === "handover"
    ? { stage: "strawberries", done: false, data: { growth: 1, irrigated: true } }
    : preset === "finale"
    ? { stage: "minigame", done: false, data: { growth: 1, picked: 1, irrigated: true, harvestCount: 3, handedOver: true, foodLabel: "apple", best: 120, lastScore: 120 } }
    : { stage: "complete", done: true, data: { growth: 1, picked: 0.5, foodLabel: "apple" } };
  for (const id of ["house-lot-1", "house-lot-2"]) expansion.stories[id] = { stage: "complete", done: true };
  for (const [kind, d] of Object.entries({ sun: fx.sunDrawing, rain: fx.rainDrawing })) expansion.weatherDrawings[kind] = fx.artFromDrawing(d());
}
if (preset === "bridgefall") {
  // 2026-12-13 fs7: an untested v3 bridge with a 1.1 m hole in the middle (planks and both rails cut), so the
  // test crossing falls through, floats downstream, recovers and reopens the drawing.
  const site = new fx.RiverShape(expansion.geography.river).bridgeSite();
  expansion.geography.bridge = { v: 3, s: site.s, verified: false };
  const L = site.span + 1.6, P = 64, mid = L / 2, at = (a, c) => [Math.round(a * P), Math.round(c * P)];
  const stroke = (c, w, pts) => ({ c, w, p: pts.flatMap(([a, b]) => at(a, b)) });
  const strokes = [];
  for (let a = 0.9; a < L - 0.6; a += 0.3) if (Math.abs(a - mid) > 0.55) strokes.push(stroke("#7a4a2b", 14, [[a, 1.0], [a, 2.4]]));
  for (const c of [0.95, 2.45]) strokes.push(stroke("#c0392b", 16, [[0.6, c], [mid - 0.55, c]]), stroke("#c0392b", 16, [[mid + 0.55, c], [L - 0.5, c]]));
  expansion.creations["spring-bridge"] = { w: Math.round(L * P), h: Math.round(3.4 * P), lw: 16, strokes };
  expansion.stories.spring = { stage: "bridge", done: false };
  for (const id of ["house-lot-1", "house-lot-2"]) delete expansion.stories[id];
  expansion.houses = expansion.houses.map(() => null);
}
if (preset === "handover" && options.bridge === "v3") {
  // A drawn (v3) bridge the child has already crossed: what every save since 2026-12-14 has at this stage.
  const site = new fx.RiverShape(expansion.geography.river).bridgeSite();
  expansion.geography.bridge = { v: 3, s: site.s, verified: true };
  const L = site.span + 1.6, P = 64, at = (a, c) => [Math.round(a * P), Math.round(c * P)];
  const stroke = (c, w, pts) => ({ c, w, p: pts.flatMap(([a, b]) => at(a, b)) });
  const strokes = [];
  for (let a = 0.9; a < L - 0.6; a += 0.3) strokes.push(stroke("#7a4a2b", 14, [[a, 1.0], [a, 2.4]]));
  for (const c of [0.95, 2.45]) strokes.push(stroke("#c0392b", 16, [[0.6, c], [L - 0.5, c]]));
  expansion.creations["spring-bridge"] = { w: Math.round(L * P), h: Math.round(3.4 * P), lw: 16, strokes };
}
if (preset === "crossing" || preset === "arch") {
  // 2026-12-13 fs8: an untested v3 bridge with no gaps (planks 0.3 m apart, 0.22 m wide), so the test crossing
  // succeeds, Haru crosses, and the residents arrive: the sequence that used to replay its bus.
  const site = new fx.RiverShape(expansion.geography.river).bridgeSite();
  expansion.geography.bridge = { v: 3, s: site.s, verified: false };
  const L = site.span + 1.6, P = 64, at = (a, c) => [Math.round(a * P), Math.round(c * P)];
  const stroke = (c, w, pts) => ({ c, w, p: pts.flatMap(([a, b]) => at(a, b)) });
  const strokes = [];
  for (let a = 0.9; a < L - 0.6; a += 0.3) strokes.push(stroke("#7a4a2b", 14, [[a, 1.0], [a, 2.4]]));
  for (const c of [0.95, 2.45]) strokes.push(stroke("#c0392b", 16, [[0.6, c], [L - 0.5, c]]));
  expansion.creations["spring-bridge"] = { w: Math.round(L * P), h: Math.round(3.4 * P), lw: 16, strokes };
  expansion.stories.spring = { stage: "bridge", done: false };
  for (const id of ["house-lot-1", "house-lot-2"]) delete expansion.stories[id];
  expansion.houses = expansion.houses.map(() => null);
}

await mkdir(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
try {
  if (await (await fetch(base)).text() !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1, hasTouch: preset === "minigame" });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", renderer);
  await page.addInitScript(({ save, expansion }) => {
    let seed = 0x12345678;
    Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    if (!sessionStorage.getItem("spring-shots-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(save));
      localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
      localStorage.removeItem("ms.debug.seasons");
      sessionStorage.setItem("spring-shots-seeded", "1");
    }
  }, { save, expansion });
  await page.goto(`${base}?e2e=1&debug=1&go=1&speed=${options.speed ?? 3}`);
  await page.locator("[data-test=seasons-toggle]").click();
  await page.waitForFunction(() => !!window.__ms?.game.seasons);
  await page.locator("[data-test=seasons-go]").click();
  const ready = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout });
  // At arrival the spring story opens its own activity (Haru comes to greet); the world is what is shot.
  await ready((arrival) => window.__ms?.state().seasons?.stage === "town" && (arrival || window.__ms.state().seasons.activity === null), preset === "arrival")
    .catch(async (error) => { console.log("state", JSON.stringify(await page.evaluate(() => { const s = window.__ms?.state().seasons; return { stage: s?.stage, activity: s?.activity, stories: s?.stories }; }))); throw error; });
  await page.waitForTimeout(800);
  // The debug panel is only a harness here: out of the frames, and it must not swallow drawing clicks.
  await page.addStyleTag({ content: `.dbg { display: none !important; }` });
  if (preset === "minigame") { await playMinigame(page, renderer); process.exitCode = 0; }
  else if (preset === "landscape") await playLandscape(page, renderer, errors);
  else if (preset === "finale") await playFinale(page, renderer, errors);
  else if (preset === "picnic") await playPicnic(page, renderer, errors);
  else if (preset === "handover") await playHandover(page, renderer, errors);
  else if (preset === "bridgefall") await playBridgeFall(page, renderer, errors);
  else if (preset === "crossing") await playCrossing(page, renderer, errors);
  else if (preset === "arch") await playArch(page, renderer, errors);
  else if (preset === "baskets") await shootBaskets(page, renderer, errors);
  else await shootViews(page, renderer, errors);
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  try { await browser?.close(); } finally { await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve())); }
}

async function shootViews(page, renderer, errors) {
  const ready = (fn, arg, timeout = 30000) => page.waitForFunction(fn, arg, { timeout });
  await page.addStyleTag({ content: `#ui { visibility: hidden !important; } .dbg { visibility: hidden !important; }` });
  const shots = [];
  const settle = () => ready(() => { const e = window.__ms.game.engine; return e.camPos.distanceTo(e.goalPos) < 0.05 && e.camLook.distanceTo(e.goalLook) < 0.05; });
  for (const month of months) {
    await page.evaluate((m) => window.__ms.game.seasons.debugSetMonth(m), month);
    await ready((m) => window.__ms.state().seasons?.month === m, month);
    for (const weather of weathers) {
      await page.evaluate((kind) => window.__ms.game.seasons.setScriptedWeather(kind), weather);
      await ready((kind) => { const s = window.__ms.state().seasons; return s?.weatherState?.kind === kind && s.weatherState.transition >= 1; }, weather);
      await page.waitForTimeout(500);
      const views = await page.evaluate(() => {
        const v = window.__ms.game.seasons.town.spring.views;
        const pair = (view) => ({ pos: view.pos.toArray(), look: view.look.toArray() });
        return Object.fromEntries(Object.entries(v).map(([k, view]) => [k, pair(view)]));
      });
      const plan = [
        ["busStop", null, [-4.95, 8.65]],
        ["follow-farmer", null, [0.2, -1.2]],
        ["follow-grove", null, [-1.2, -15.5]],
        ["river", views.river], ["bridge", views.bridge], ["grove", views.grove], ["postcard", views.postcard],
        ["farm", views.farm], ["townView", "town"],
        // 2026-12-15 vegetation occupancy: sakura vs. scenery trees from above and at eye level along the banks.
        ["grove-above", { pos: [0, 30, -21], look: [0, 0, -23.5] }],
        ["grove-west-eye", { pos: [-15, 2.2, -16], look: [-2, 1.6, -26] }],
        ["grove-east-eye", { pos: [16, 2.2, -17], look: [2, 1.6, -27] }]
      ];
      for (const [name, pair, player] of plan) {
        await page.evaluate(({ pair, player }) => {
          const { game } = window.__ms;
          game.seasons.debugView(pair && pair !== "town" ? pair.pos : null, pair && pair !== "town" ? pair.look : undefined);
          if (player) { game.player.stop(); game.player.place(player[0], player[1], Math.PI); }
        }, { pair, player });
        if (pair === "town") { await page.evaluate(() => document.querySelector("[data-test=seasons-town-view]").click()); }
        await page.waitForTimeout(150);
        await settle();
        await page.waitForTimeout(250);
        const file = `${preset}-${month}-${weather}-${name}.png`;
        await page.screenshot({ path: join(out, file) });
        if (process.env.PROBE && name === process.env.PROBE.split(":")[0]) {
          // PROBE=view:x,y;x,y names what is under screen points (scene archaeology for stray props).
          const points = process.env.PROBE.split(":")[1].split(";").map((p) => p.split(",").map(Number));
          console.log("probe", name, JSON.stringify(await page.evaluate((points) => {
            // No THREE on window: project object / instance origins and list the nearest to each point.
            const { game } = window.__ms, camera = game.engine.camera;
            const V = camera.position.constructor, M = camera.matrixWorld.constructor;
            const found = [];
            const m = new M(), v = new V();
            const note = (o, world, instance) => {
              v.copy(world).project(camera);
              if (v.z > 1) return;
              found.push({ sx: (v.x + 1) / 2 * innerWidth, sy: (1 - v.y) / 2 * innerHeight, name: o.name || o.type, parent: o.parent?.name || o.parent?.type, instance, world: world.toArray().map((n) => +n.toFixed(2)) });
            };
            const identity = [];
            game.engine.scene.traverseVisible((o) => {
              if (!o.isMesh) return;
              if (o.isInstancedMesh) {
                let n = 0;
                for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); if (m.elements.every((e, k) => e === (k % 5 === 0 ? 1 : 0))) n++; }
                if (n) identity.push(`${o.name}:${n}/${o.count}`);
              }
              if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); note(o, new V().setFromMatrixPosition(m.premultiply(o.matrixWorld)), i); }
              else note(o, new V().setFromMatrixPosition(o.matrixWorld));
            });
            return [identity, ...points.map(([x, y]) => ({ x, y, near: found.map((f) => ({ ...f, d: Math.hypot(f.sx - x, f.sy - y) })).sort((a, b) => a.d - b.d).slice(0, 4) }))];
          }, points)));
        }
        if (process.env.BREAKDOWN === name) {
          // Visible meshes per top-level group (frustum ignored): where the draw calls come from.
          console.log("breakdown", name, JSON.stringify(await page.evaluate(() => {
            const counts = {};
            const scene = window.__ms.game.engine.scene;
            scene.traverseVisible((o) => {
              if (!o.isMesh && !o.isPoints && !o.isLine && !o.isSprite) return;
              let top = o;
              while (top.parent && top.parent !== scene && top.parent.name !== "four-seasons-town") top = top.parent;
              const key = top.name || top.type;
              counts[key] = (counts[key] ?? 0) + 1;
            });
            return Object.entries(counts).sort((a, b) => b[1] - a[1]);
          })));
        }
        const stats = await page.evaluate(() => window.__ms.game.engine.stats());
        shots.push({ file, month, weather, view: name, drawCalls: stats.calls, triangles: stats.triangles });
        if (pair === "town") await page.evaluate(() => document.querySelector("[data-test=seasons-town-view]").click());
      }
    }
  }
  const state = await page.evaluate(() => window.__ms.state().seasons);
  if (errors.length) throw new Error(errors.join("\n"));
  await writeFile(join(out, `report-${preset}.json`), JSON.stringify({ preset, renderer, shots, spring: state.town?.spring, stories: state.stories }, null, 2));
  console.log(`Wrote ${shots.length} shots to ${out}`);
  for (const s of shots) console.log(`${s.file}\t${s.drawCalls} calls\t${s.triangles} tris`);
}

/** Opens the picnic game through Emi and plays it with real input; asserts the head follows keys and touch. */
async function playMinigame(page, renderer) {
  const game = page.locator("[data-test=eating-game]");
  const snap = () => game.evaluate((dialog) => dialog.eatingState());
  const phase = (value, timeout = 30000) => page.waitForFunction((v) => document.querySelector("[data-test=eating-game]")?.dataset.phase === v, value, { timeout });
  // Emi carries the spring marker at this stage: tap its star, then advance her lines until the game opens.
  const star = await page.evaluate(() => window.__ms.state().seasons.stories.find((story) => story.id === "spring")?.star);
  if (!star) throw new Error("spring marker star not in view");
  await page.mouse.click(star.x, star.y);
  for (let step = 0; step < 60 && !(await game.isVisible()); step++) {
    const next = page.locator("[data-test=next]:not(.ghost)");
    if (await next.isVisible()) await next.click();
    await page.waitForTimeout(250);
  }
  await phase("playing", 60000);
  const report = { renderer };

  // Round 1: keyboard. First a measured key press, then steer toward the nearest incoming food.
  let before = (await snap()).headY;
  await page.keyboard.down("ArrowDown"); await page.waitForTimeout(400); await page.keyboard.up("ArrowDown");
  let after = (await snap()).headY;
  report.keyboard = { downMoved: after - before };
  before = after;
  await page.keyboard.down("KeyW"); await page.waitForTimeout(400); await page.keyboard.up("KeyW");
  report.keyboard.upMoved = (await snap()).headY - before;
  let held = null, shot = false;
  // 2026-12-13 fs8: pace evidence. A frame at the start, once the pace passes 2, and just after a toy was eaten.
  const pace = { samples: [], mostOnScreen: 0, slowdowns: [] };
  let lastMistakes = 0, fastShot = false, slowShots = 0, lastPace = 1;
  await page.screenshot({ path: join(out, "minigame-start.png") });
  for (let s = await snap(); s.phase === "playing"; s = await snap()) {
    pace.samples.push({ t: +(s.roundSeconds - s.timeLeft).toFixed(2), pace: +s.pace.toFixed(3), target: +s.targetPace.toFixed(3), items: s.items.length, eaten: s.eaten, mistakes: s.mistakes });
    pace.mostOnScreen = Math.max(pace.mostOnScreen, s.items.length);
    if (!fastShot && s.pace > 2) { fastShot = true; await page.screenshot({ path: join(out, "minigame-fast.png") }); }
    if (s.mistakes > lastMistakes) {
      pace.slowdowns.push({ before: lastPace, target: s.targetPace });
      if (slowShots++ < 2) await page.screenshot({ path: join(out, `minigame-mistake-${slowShots}.png`) });
    }
    lastMistakes = s.mistakes;
    lastPace = s.targetPace;
    // Steer to the nearest food; once the game is fast, aim at a toy (twice at most) to show the slow-down.
    const seekToy = fastShot && slowShots < 2 && s.pace > 1.8;
    const food = s.items.filter((item) => item.edible !== seekToy && item.x > s.mouthX - 10 && item.x < s.mouthX + 40)
      .sort((a, b) => b.x - a.x)[0];
    const want = food ? Math.sign(Math.round((food.y - s.headY) / 12)) : 0;
    const key = want > 0 ? "ArrowDown" : want < 0 ? "ArrowUp" : null;
    if (key !== held) { if (held) await page.keyboard.up(held); if (key) await page.keyboard.down(key); held = key; }
    if (!shot && s.timeLeft < s.roundSeconds - 8) { await page.screenshot({ path: join(out, "minigame-keyboard.png") }); shot = true; }
    await page.waitForTimeout(40);
  }
  report.pace = { mostOnScreen: pace.mostOnScreen, top: Math.max(...pace.samples.map((x) => x.pace)), slowdowns: pace.slowdowns,
    timeline: pace.samples.filter((_, i) => i % 10 === 0) };
  if (held) await page.keyboard.up(held);
  await phase("results", 20000);
  report.keyboardRound = (({ score, eaten, mistakes, hearts }) => ({ score, eaten, mistakes, hearts }))(await snap());

  // Round 2: touch. Play again, then drag the head with one finger (CDP touch events become pointer events).
  await page.locator("[data-test=eating-replay]").click();
  await phase("playing", 60000);
  report.replayStart = (({ pace, targetPace, spawned, score }) => ({ pace, targetPace, spawned, score }))(await snap());
  const box = await page.locator("[data-test=eating-game] canvas").boundingBox();
  const geometry = await snap();
  const scale = Math.min(box.width / geometry.width, box.height / geometry.height);
  const toClient = (y) => box.y + (box.height - geometry.height * scale) / 2 + y * scale;
  const x = box.x + box.width * 0.6;
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  await touch("touchStart", toClient(geometry.height * 0.25));
  await page.waitForTimeout(120);
  report.touch = { startY: (await snap()).headY, target: geometry.height * 0.25 };
  await touch("touchMove", toClient(geometry.height * 0.75));
  await page.waitForTimeout(120);
  report.touch.movedY = (await snap()).headY;
  report.touch.moveTarget = geometry.height * 0.75;
  shot = false;
  for (let s = await snap(); s.phase === "playing"; s = await snap()) {
    const food = s.items.filter((item) => item.edible && item.x > s.mouthX - 10).sort((a, b) => a.x - b.x)[0];
    if (food) await touch("touchMove", toClient(food.y));
    if (!shot && s.timeLeft < s.roundSeconds - 8) { await page.screenshot({ path: join(out, "minigame-touch.png") }); shot = true; }
    await page.waitForTimeout(60);
  }
  await touch("touchEnd");
  await phase("results", 20000);
  report.touchRound = (({ score, eaten, mistakes, hearts, best }) => ({ score, eaten, mistakes, hearts, best }))(await snap());
  await page.screenshot({ path: join(out, "minigame-results.png") });
  await page.locator("[data-test=eating-continue]").click();
  await page.waitForFunction(() => window.__ms.state().seasons.stories.find((story) => story.id === "spring")?.stage === "finale", null, { timeout: 30000 });
  report.stageAfter = "finale";
  report.saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1")).stories.spring.data);
  await writeFile(join(out, "report-minigame.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
}

/**
 * preset=landscape (2026-12-13): the river painted on the real land with mouse drags (a meander, one wide
 * stretch, an eraser pass), the preview, the build; then a crossing tapped away from the default, the bridge
 * drawn from above (deck outline, planks, rails in three colours) and built. Frames at every step.
 */
async function playLandscape(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `landscape-${name}.png`) });
  const settle = () => page.waitForFunction(() => { const e = window.__ms.game.engine; return e.camPos.distanceTo(e.goalPos) < 0.05 && e.camLook.distanceTo(e.goalLook) < 0.05; }, null, { timeout: 20000 });
  const screen = (points) => page.evaluate((points) => {
    const { game } = window.__ms, camera = game.engine.camera, V = camera.position.constructor;
    return points.map(([x, z, y = 0]) => { const v = new V(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
  }, points);
  const drag = async (world, steps = 4) => {
    const pts = await screen(world);
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y, { steps });
    await page.mouse.up();
  };
  await page.evaluate(() => { window.__riverResult = window.__ms.game.seasons.town.spring.drawRiver(); });
  await page.locator("[data-test=landscape-river]").waitFor();
  await page.waitForTimeout(400);
  await settle();
  await shot("1-river-empty");
  // Down from the hills with two bends, then east along the spine's last leg.
  const spine = fx.RIVER_SPINE.filter(([x, z]) => z > fx.LAND.minZ - 4 && x < fx.LAND.maxX + 4);
  const meander = [];
  for (let i = 0; i < spine.length - 1; i++) for (let k = 0; k < 6; k++) {
    const t = k / 6, x = spine[i][0] + (spine[i + 1][0] - spine[i][0]) * t, z = spine[i][1] + (spine[i + 1][1] - spine[i][1]) * t;
    meander.push([x - (z < -3 ? Math.sin(z * 0.4) * 1.9 : 0), z + (z >= -3 ? Math.sin(x * 0.5) * 0.6 : 0)]);
  }
  meander.push(spine[spine.length - 1]);
  await drag(meander);
  // A wide pool: the Wide brush over part of the north–south leg.
  await page.locator("[data-test=landscape-brush-wide]").click();
  await drag(meander.filter(([, z]) => z > -16 && z < -11));
  // A stray mark, then erased.
  await page.locator("[data-test=landscape-brush]").click();
  await drag([[-18, -6], [-16, -5]]);
  await page.locator("[data-test=landscape-erase]").click();
  await drag([[-18.5, -6.2], [-15.5, -4.8]]);
  await shot("2-river-painted");
  await page.locator("[data-test=landscape-done]").click();
  await page.waitForTimeout(300);
  await shot("3-river-preview");
  await page.locator("[data-test=landscape-ok]").click();
  // The creation cinematic's two shots (2026-12-15 second pass): the low rush camera stands upstream of the two and
  // holds until the front reaches it; the cut finds the same front about a second short of Haru and the child.
  const river = await page.evaluate(async () => {
    const result = await window.__riverResult;
    const { game } = window.__ms, world = game.seasons.town.spring;
    window.__building = world.buildRiver(result.art, result.params, true);
    const shots = world.riverShots();
    if (shots) { game.seasons.debugView(shots.rush.pos.toArray(), shots.rush.look.toArray()); game.focus(shots.rush, true); }
    return { v: result.params.v, widths: [Math.min(...result.params.widths), Math.max(...result.params.widths)], strokes: result.art.strokes.length,
      shots: shots ? { rushAt: shots.rushAt, at: shots.at } : null };
  });
  console.log("river", JSON.stringify(river));
  const started = Date.now();
  const front = () => page.evaluate(() => {
    const w = window.__ms.game.seasons.town.spring, shots = w.riverShots();
    return { front: w.riverFront, at: shots?.at ?? null, rushAt: shots?.rushAt ?? null };
  });
  const timeline = [];
  for (let k = 0; k < 40; k++) {
    const f = await front();
    timeline.push({ t: (Date.now() - started) / 1000, shot: "rush", front: f.front });
    if (f.front !== null && f.rushAt !== null && f.front >= f.rushAt) break;
    await shot(`4-rush-${String(k).padStart(2, "0")}`);
    await page.waitForTimeout(250);
  }
  const cut = await page.evaluate(() => {
    const { game } = window.__ms, w = game.seasons.town.spring, shots = w.riverShots();
    if (!shots) return null;
    const haru = game.seasons.stories.resident("spring-farmer"), player = game.player;
    for (const [who, spot] of [[haru, shots.haru], [player, shots.player]]) {
      who.stop(); who.root.visible = true; who.place(spot.x, spot.z); who.faceTo(shots.upstream.x, shots.upstream.z);
    }
    haru.emote("point", 1.2);
    game.seasons.debugView(shots.admire.pos.toArray(), shots.admire.look.toArray()); game.focus(shots.admire, true);
    return { front: w.riverFront, at: shots.at, rushAt: shots.rushAt };
  });
  const cutAt = Date.now();
  console.log("admire cut", JSON.stringify(cut), "after", ((cutAt - started) / 1000).toFixed(2), "s");
  let cheered = null;
  for (let k = 0; k < 24; k++) {
    const f = await front();
    timeline.push({ t: (Date.now() - started) / 1000, shot: "admire", front: f.front });
    if (!cheered && (f.front === null || f.front >= f.at - 1)) {
      cheered = (Date.now() - cutAt) / 1000;
      await page.evaluate(() => {
        const { game } = window.__ms, w = game.seasons.town.spring, shots = w.riverShots();
        const haru = game.seasons.stories.resident("spring-farmer");
        haru.faceTo(shots.haru.look.x, shots.haru.look.z); game.player.faceTo(shots.player.look.x, shots.player.look.z);
        haru.emote("cheer", 3); game.player.emote("jump", 3);
      });
    }
    await shot(`4-admire-${String(k).padStart(2, "0")}`);
    await page.waitForTimeout(250);
  }
  console.log("cheer after cut", cheered, "s");
  await writeFile(join(out, "report-river-fill.json"), JSON.stringify({ river, cut, cutAfter: (cutAt - started) / 1000, cheered, timeline }, null, 1));
  await page.evaluate(() => window.__building);
  await page.waitForTimeout(300);
  await shot("4-admire-settled");
  await page.evaluate(() => { const v = window.__ms.game.seasons.town.spring.views.river; window.__ms.game.seasons.debugView(v.pos.toArray(), v.look.toArray()); });
  await page.waitForTimeout(300); await settle(); await page.waitForTimeout(300);
  await shot("4-river-built");
  // The source (2026-12-15): the channel ends at boulders on the valley floor, no trench up the northern hill.
  for (const [name, pos, look] of [["4-source", [4, 4.5, -24], [4, 0.5, -52]], ["4-source-far", [2, 9, -6], [4, 1, -58]]]) {
    await page.evaluate(({ pos, look }) => window.__ms.game.seasons.debugView(pos, look), { pos, look });
    await page.waitForTimeout(300); await settle(); await page.waitForTimeout(300);
    await shot(name);
  }
  await page.evaluate(() => window.__ms.game.seasons.debugView(null));
  // The bridge: choose a crossing further north than the default, then draw over it.
  await page.evaluate(() => { window.__bridgeResult = window.__ms.game.seasons.town.spring.designBridge(); });
  await page.locator("[data-test=landscape-bridge]").waitFor();
  await page.waitForTimeout(500); await settle();
  await shot("5-bridge-choose");
  // A narrow, straight stretch north of the default crossing (the child's own pick, not the default).
  const target = await page.evaluate(() => {
    const shape = window.__ms.game.seasons.town.spring.shape;
    const def = shape.bridgeSite().s;
    const p = shape.points.filter((q) => q.s < def - 3 && q.z > -19 && Math.abs(q.tz) > 0.8 && q.width < 3)
      .sort((a, b) => a.width - b.width)[0] ?? shape.points[0];
    return [p.x, p.z];
  });
  const [tap] = await screen([target]);
  await page.mouse.click(tap[0], tap[1]);
  await page.waitForTimeout(600); await settle();
  await shot("6-bridge-chosen");
  await page.locator("[data-test=landscape-build-here]").click();
  await page.waitForTimeout(600); await settle();
  const site = await page.evaluate(() => {
    const shape = window.__ms.game.seasons.town.spring.shape;
    return shape.siteAt(Number(document.querySelector("[data-test=landscape-canvas]").dataset.s));
  });
  console.log("crossing", JSON.stringify({ s: site.s, water: site.water, tapped: target }));
  // Deck frame (m): along from 0.8 before the community end, across 0…3.4.
  const deckWorld = (along, side) => {
    const a = along - 0.8, c = side - 1.7;
    return [site.community.x - site.across.x * a - site.across.z * c, site.community.z - site.across.z * a + site.across.x * c];
  };
  const len = site.span + 1.6;
  const outline = [[0.5, 1.0], [len - 0.5, 0.9], [len - 0.4, 2.5], [0.6, 2.4], [0.5, 1.0]].map(([a, c]) => deckWorld(a, c));
  await page.locator("[data-test=landscape-ink-1]").click();
  await page.locator("[data-test=landscape-pen-thick]").click();
  await drag(outline, 6);
  await page.locator("[data-test=landscape-ink-0]").click();
  await page.locator("[data-test=landscape-pen-thin]").click();
  for (let a = 0.9; a < len - 0.6; a += 0.38) await drag([deckWorld(a, 1.05), deckWorld(a + 0.05, 2.35)], 2);
  await page.locator("[data-test=landscape-ink-2]").click();
  await page.locator("[data-test=landscape-pen-thick]").click();
  await drag([deckWorld(0.6, 0.95), deckWorld(len * 0.5, 0.75), deckWorld(len - 0.5, 0.95)], 6);
  await drag([deckWorld(0.6, 2.45), deckWorld(len * 0.5, 2.65), deckWorld(len - 0.5, 2.45)], 6);
  await shot("7-bridge-drawn");
  await page.locator("[data-test=landscape-done]").click();
  const bridge = await page.evaluate(async () => {
    const result = await window.__bridgeResult;
    if (!result) return null;
    const world = window.__ms.game.seasons.town.spring;
    await world.buildBridge(result.art, result.params, false);
    return { params: result.params, strokes: result.art.strokes.length, size: [result.art.w, result.art.h] };
  });
  console.log("bridge", JSON.stringify(bridge));
  const views = await page.evaluate(() => {
    const w = window.__ms.game.seasons.town.spring, site = w.bridge.site;
    const v = w.views;
    return { bridge: [v.bridge.pos.toArray(), v.bridge.look.toArray()],
      oblique: [[site.centre.x + 5.5, 4.2, site.centre.z + 6], [site.centre.x, 0.2, site.centre.z]] };
  });
  for (const [name, [pos, look]] of Object.entries(views)) {
    await page.evaluate(({ pos, look }) => window.__ms.game.seasons.debugView(pos, look), { pos, look });
    await page.waitForTimeout(300); await settle(); await page.waitForTimeout(300);
    await shot(`8-bridge-built-${name}`);
  }
  const walk = await page.evaluate(async () => {
    const { game } = window.__ms, w = game.seasons.town.spring, site = w.bridge.site;
    game.seasons.debugView(null);
    game.player.place(site.community.x, site.community.z, 0);
    const route = game.seasons.town.nav.route(site.community.x, site.community.z, site.farm.x - site.across.x * 2, site.farm.z - site.across.z * 2);
    return { route: route.length };
  });
  console.log("walk", JSON.stringify(walk), "renderer", renderer, "errors", errors.length);
}

/**
 * preset=picnic (2026-12-15 §2–3): from the picnic stage, tap Emi's star and film the blanket set-up (a frame every
 * 0.3 s), the seated dialogue, the game (stopped early), the "Picnic Complete!" beat and the start of the finale up
 * to the rain. Reports the people's positions per frame (nobody should stand up after the setup).
 */
async function playPicnic(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `picnic-${name}.png`) });
  const star = await page.evaluate(() => window.__ms.state().seasons.stories.find((story) => story.id === "spring")?.star);
  if (!star) throw new Error("spring marker star not in view");
  await page.mouse.click(star.x, star.y);
  const start = Date.now();
  let frame = 0, last = 0;
  const beats = new Set(), log = [];
  while (Date.now() - start < 120000) {
    const now = Date.now();
    const s = await page.evaluate(() => {
      const st = window.__ms.state().seasons;
      const spring = st.stories.find((x) => x.id === "spring");
      const pos = (c) => c?.root.visible && c.root.parent ? [+c.position.x.toFixed(2), +c.position.y.toFixed(2), +c.position.z.toFixed(2)] : null;
      return { stage: spring?.stage, laid: !!spring?.data?.picnicLaid, weather: st.weather, camera: st.camera,
        ask: !!document.querySelector(".ask:not(.hidden)"),
        next: !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)"),
        line: document.querySelector(".dialogue:not(.hidden) .en")?.textContent ?? null,
        game: document.querySelector("[data-test=eating-game]")?.dataset.phase ?? null,
        complete: !!document.querySelector("[data-test=seasons-picnic-complete]"),
        people: [window.__ms.game.player, ...["house-lot-1", "house-lot-2", "spring-farmer"].map((id) => window.__ms.game.seasons.stories.resident(id))].map(pos) };
    });
    if (now - last > 300) { last = now; await shot(`t${String(frame++).padStart(3, "0")}`); log.push({ t: (now - start) / 1000, ...s }); }
    if (s.complete && !beats.has("complete")) { beats.add("complete"); await page.waitForTimeout(600); await shot("beat-complete"); }
    if (s.ask) { await shot("beat-answer"); await page.evaluate(() => window.__ms.say("Yes, I do.")); await page.waitForTimeout(300); continue; }
    if (s.line && !beats.has(s.line)) { beats.add(s.line); await shot(`beat-line-${beats.size}`); }
    if (s.game === "instructions" || s.game === "playing") {
      if (!beats.has("game")) { beats.add("game"); await shot("beat-game"); }
      // The instructions run by themselves; once playing, Stop ends the game like a child giving up (the story goes on).
      if (s.game === "playing") { await page.waitForTimeout(1500); await page.locator("[data-test=eating-stop]").click(); }
      await page.waitForTimeout(300);
      continue;
    }
    if (s.game === "results") { await shot("beat-results"); await page.locator("[data-test=eating-continue]").click(); continue; }
    if (s.next) { await page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)").click(); continue; }
    if (s.weather === "rain" && beats.has("complete")) { await page.waitForTimeout(800); await shot("beat-rain"); break; }
    await page.waitForTimeout(100);
  }
  await writeFile(join(out, "report-picnic.json"), JSON.stringify({ renderer, errors, log }, null, 1));
  console.log("picnic frames", frame, "beats", [...beats].length, "renderer", renderer, "errors", errors.length, "complete", beats.has("complete"));
}

/**
 * preset=handover [count=1..5] (2026-12-15 stabilization §6): tap Haru, answer the count, watch the harvest and the
 * handover, say "Thank you.", then keep sampling for 25 s after the stage turns "hungry": Emi's star, the objective,
 * her pin and reachability. Writes report-handover.json and a frame every 0.5 s.
 */
async function playHandover(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `handover-${name}.png`) });
  const words = ["One, please.", "Two, please.", "Three, please.", "Four, please.", "Five, please."];
  const count = Number(options.count ?? 3);
  const star = await page.evaluate(() => window.__ms.state().seasons.stories.find((story) => story.id === "spring")?.star);
  if (!star) throw new Error("spring marker star not in view");
  await page.mouse.click(star.x, star.y);
  const start = Date.now();
  let frame = 0, last = 0, hungryAt = null;
  const log = [];
  while (Date.now() - start < 120000) {
    const now = Date.now();
    const s = await page.evaluate(() => {
      const st = window.__ms.state().seasons;
      const spring = st.stories.find((x) => x.id === "spring");
      const emi = st.spring?.residents?.["house-lot-1"];
      return { stage: spring?.stage, marker: spring?.marker, star: !!spring?.star, activity: st.activity,
        canWalk: window.__ms.game.seasons.canWalk, objective: document.querySelector("[data-test=objective]:not(.hidden) .en")?.textContent ?? null,
        ask: !!document.querySelector(".ask:not(.hidden)"),
        next: !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)"),
        line: document.querySelector(".dialogue:not(.hidden) .en")?.textContent ?? null,
        data: st.spring?.data, emi, player: [+window.__ms.game.player.position.x.toFixed(2), +window.__ms.game.player.position.z.toFixed(2)] };
    });
    if (now - last > 500) { last = now; await shot(`t${String(frame++).padStart(3, "0")}`); log.push({ t: (now - start) / 1000, ...s }); }
    if (s.ask) {
      const say = s.data?.harvestCount ? "Thank you." : words[count - 1];
      log.push({ t: (now - start) / 1000, say });
      await page.evaluate((text) => window.__ms.say(text), say); await page.waitForTimeout(400); continue;
    }
    if (s.next) { await page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)").click(); continue; }
    if (s.stage === "hungry" && hungryAt === null) hungryAt = now;
    if (hungryAt !== null && (s.star && s.canWalk && s.objective || now - hungryAt > 25000)) {
      await shot("end"); log.push({ t: (now - start) / 1000, end: true, ...s }); break;
    }
    await page.waitForTimeout(100);
  }
  const final = log[log.length - 1];
  await writeFile(join(out, `report-handover-${count}.json`), JSON.stringify({ renderer, errors, count, log }, null, 1));
  console.log("handover", count, "stage", final?.stage, "star", final?.star, "objective", final?.objective, "canWalk", final?.canWalk,
    "emi", JSON.stringify(final?.emi), "errors", errors.length);
}

/**
 * preset=finale (2026-12-13): from the picnic game's end, the automatic finale: close picnic, pivot, rain, the
 * child's wish and the player's answer, the sun (reused drawing), close-up, the pull-back, the clean panorama,
 * the summer question (Yes), the calendar time-lapse and August. A frame about every 0.8 s plus named beats.
 */
async function playFinale(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `finale-${name}.png`) });
  await page.evaluate(() => window.__ms.game.seasons.debugSetStoryStage("spring", "finale", {
    ...window.__ms.state().seasons.stories.find((s) => s.id === "spring")?.data,
    growth: 1, picked: 1, irrigated: true, harvestCount: 3, handedOver: true, foodLabel: "apple", best: 120, lastScore: 120
  }));
  const start = Date.now();
  let frame = 0, last = 0, beats = new Set();
  const log = [];
  while (Date.now() - start < 150000) {
    const now = Date.now();
    const s = await page.evaluate(() => {
      const st = window.__ms.state().seasons;
      const spring = st.stories.find((x) => x.id === "spring");
      return { stage: spring?.stage, done: spring?.done, weather: st.weather, camera: st.camera, month: st.month,
        scenic: document.body.classList.contains("ms-scenic"),
        beat: spring?.data?.finaleBeat ?? null,
        reuse: !!document.querySelector("[data-test=seasons-weather-reuse]"),
        ask: !!document.querySelector(".ask:not(.hidden)"),
        next: !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)"),
        line: document.querySelector(".dialogue:not(.hidden) .en")?.textContent ?? null,
        offer: !!document.querySelector("[data-test=seasons-summer-offer] [data-test=seasons-summer-yes]:not([disabled])"),
        lapse: document.querySelector("[data-test=seasons-calendar-lapse]")?.dataset.month ?? null,
        // 2026-12-13 fs8: the sky and the residents, for judging the lapse frames.
        sky: (({ dayClock, sunAt, sunPulse, moonVisible, cloudPace, cloudDrift, lit }) => ({ dayClock, sunAt, sunPulse, moonVisible, cloudPace, cloudDrift, lit }))(window.__ms.game.seasons.town.weather.state()),
        people: ["house-lot-1", "house-lot-2", "spring-farmer"].map((id) => {
          const c = window.__ms.game.seasons.stories.resident(id);
          return c.root.visible && c.root.parent ? [+c.position.x.toFixed(1), +c.position.z.toFixed(1)] : null;
        }) };
    });
    const clock = s.sky.dayClock;
    // Lapse: a frame every 0.35 s, and named beats at each sunset, night with the moon, and sunrise.
    if (clock !== null) {
      const f = clock % 1, day = Math.floor(clock);
      const beat = f > 0.74 && f < 0.82 ? "sunset" : (f > 0.92 || f < 0.08) && s.sky.moonVisible ? "moon" : f > 0.19 && f < 0.27 ? "sunrise" : null;
      if (beat && !beats.has(`lapse-${day}-${beat}`)) { beats.add(`lapse-${day}-${beat}`); await shot(`beat-lapse-d${day}-${beat}`); }
    }
    if (now - last > (clock !== null ? 350 : 800)) { last = now; await shot(`t${String(frame++).padStart(3, "0")}`); log.push({ t: (now - start) / 1000, ...s }); }
    if (s.beat && !beats.has(`phase:${s.beat}`)) { beats.add(`phase:${s.beat}`); await shot(`beat-${s.beat}`); }
    if (s.reuse) { await shot("beat-weather-choice"); await page.locator("[data-test=seasons-weather-reuse]").click(); continue; }
    if (s.ask) {
      await shot("beat-answer");
      await page.evaluate(() => window.__ms.say("Let's make it sunny!"));
      await page.waitForTimeout(300);
      continue;
    }
    if (s.line && !beats.has(s.line)) { beats.add(s.line); await shot(`beat-line-${beats.size}`); }
    if (s.next) { await page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)").click(); continue; }
    if (s.offer && !beats.has("offer")) { beats.add("offer"); await page.waitForTimeout(700); await shot("beat-summer-offer"); await page.locator("[data-test=seasons-summer-yes]").click(); continue; }
    if (s.stage === "complete" && s.done && s.month === 8 && s.camera !== "cinematic") { await page.waitForTimeout(800); await shot("beat-august"); break; }
    await page.waitForTimeout(120);
  }
  await writeFile(join(out, "report-finale.json"), JSON.stringify({ renderer, errors, log }, null, 1));
  console.log("finale frames", frame, "beats", [...beats].length, "renderer", renderer, "errors", errors.length);
}

/**
 * preset=bridgefall (2026-12-13 fs7): the story starts the crossing test on its own; the player is sent to the far
 * bank, steps into the hole, falls, floats downstream, comes back beside the bridge, hears Haru, and the bridge
 * drawing reopens with every stroke and the fall marker. A frame every 0.5 s, plus named beats.
 */
async function playBridgeFall(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `bridgefall-${name}.png`) });
  await page.waitForFunction(() => window.__ms.game.seasons?.town?.spring?.bridgeTest?.phase === "testing", null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await shot("0-test-start");
  await page.evaluate(() => {
    const { game } = window.__ms, ends = game.seasons.town.spring.spots().bridge;
    const dx = ends.farm.x - ends.community.x, dz = ends.farm.z - ends.community.z, d = Math.hypot(dx, dz);
    void game.player.go(ends.farm.x + dx / d * 0.8, ends.farm.z + dz / d * 0.8);
  });
  const phases = [];
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500);
    const phase = await page.evaluate(() => window.__ms.game.seasons.town.spring.bridgeTest.phase);
    phases.push(phase);
    await shot(`t${String(i).padStart(3, "0")}-${phase}`);
    if (await page.locator("[data-test=landscape-canvas]").isVisible().catch(() => false)) break;
    // Haru's feedback lines advance like any dialogue.
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await next.isVisible().catch(() => false)) {
      const line = await page.locator(".dialogue:not(.hidden) .en").textContent().catch(() => "");
      console.log("line", line);
      await next.click().catch(() => {});
    }
  }
  await page.locator("[data-test=landscape-canvas]").waitFor({ timeout: 30000 });
  await page.waitForTimeout(800);
  await shot("9-repair");
  const report = await page.evaluate(() => ({ test: { ...window.__ms.game.seasons.town.spring.bridgeTest },
    saved: JSON.parse(localStorage.getItem("ms.seasons.v1")).geography.bridge }));
  console.log("bridgefall", JSON.stringify({ phases: [...new Set(phases)], ...report }), "renderer", renderer, "errors", errors.length);
}

/**
 * preset=crossing (2026-12-13 fs8): a gapless v3 bridge. The player test-crosses, Haru crosses, the bus brings Emi
 * and Ren once. While the arrival plays, the script fires the duplicate triggers that used to replay it (the
 * story's own run for Haru, and taps on Haru) every 0.4 s; the bus must still come exactly once. Then a reload:
 * the residents wait by their plots and no bus comes. Frames every 0.6 s and at named beats.
 */
async function playCrossing(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `crossing-${name}.png`) });
  const instrument = () => page.evaluate(() => {
    const seasons = window.__ms.game.seasons;
    if (seasons.__unloads !== undefined) return;
    seasons.__unloads = 0;
    const real = seasons.unloadSpringResidents.bind(seasons);
    seasons.unloadSpringResidents = (...args) => { seasons.__unloads++; return real(...args); };
  });
  const look = () => page.evaluate(() => {
    const seasons = window.__ms.game.seasons, st = seasons.state();
    const spring = st.stories.find((x) => x.id === "spring");
    const people = ["house-lot-1", "house-lot-2"].map((id) => {
      const c = seasons.stories.resident(id);
      return { id, visible: c.root.visible && !!c.root.parent, x: +c.position.x.toFixed(2), z: +c.position.z.toFixed(2) };
    });
    const lots = seasons.town.lots.slots.slice(0, 2).map((lot) => ({ x: lot.approach.x, z: lot.approach.z }));
    return { stage: spring?.stage, data: spring?.data ?? null, activity: st.activity, camera: st.camera, unloads: seasons.__unloads,
      phase: seasons.town.spring.bridgeTest?.phase, people, lots, signs: !!seasons.town.scene.getObjectByName("seasons-sale-sign") || null,
      next: !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)"),
      bus: seasons.town.scene.getObjectsByProperty("name", "drawn-bus").some((b) => b.visible && b.parent),
      player: { x: +window.__ms.game.player.position.x.toFixed(2), z: +window.__ms.game.player.position.z.toFixed(2) },
      line: document.querySelector(".dialogue:not(.hidden) .en")?.textContent ?? null };
  });
  await instrument();
  // 2026-12-15 second pass: every frame, is a visible resident inside the arrival bus's body (x/z box of the
  // "bus-body" mesh)? And which residents are moving while the bus still stands at the stop?
  await page.evaluate(() => {
    const seasons = window.__ms.game.seasons, clip = window.__busClip = { frames: 0, inside: 0, maxDepth: 0, busFrames: 0, events: [] };
    const people = ["house-lot-1", "house-lot-2"].map((id) => seasons.stories.resident(id));
    let corner = null;
    // Stepping out through the door starts inside the body; only a return into it, once out, is a clip.
    const out = people.map(() => false);
    const tick = () => {
      requestAnimationFrame(tick);
      const bus = (seasons.town?.scene.getObjectsByProperty("name", "drawn-bus") ?? []).find((b) => b.visible && b.parent);
      const body = bus ? bus.getObjectByName("bus-body") : null;
      if (!body) return;
      clip.busFrames++;
      corner ??= new body.position.constructor();
      const g = body.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      const b = g.boundingBox;
      body.updateWorldMatrix(true, false);
      let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) {
        corner.set(x, y, z).applyMatrix4(body.matrixWorld);
        minX = Math.min(minX, corner.x); maxX = Math.max(maxX, corner.x); minZ = Math.min(minZ, corner.z); maxZ = Math.max(maxZ, corner.z);
      }
      clip.frames++;
      for (const [i, person] of people.entries()) {
        if (!person.root.visible) continue;
        const { x, z } = person.position, r = person.radius;
        const depth = Math.min(x + r - minX, maxX - (x - r), z + r - minZ, maxZ - (z - r));
        if (depth <= 0) out[i] = true;
        if (out[i] && depth > 0.02) { clip.inside++; clip.maxDepth = Math.max(clip.maxDepth, depth); if (clip.events.length < 20) clip.events.push({ x: +x.toFixed(2), z: +z.toFixed(2), box: [minX, maxX, minZ, maxZ].map((v) => +v.toFixed(2)) }); }
      }
    };
    tick();
  });
  await page.waitForFunction(() => window.__ms.game.seasons?.town?.spring?.bridgeTest?.phase === "testing", null, { timeout: 30000 });
  await page.waitForTimeout(600);
  await shot("0-test-start");
  await page.evaluate(() => {
    const { game } = window.__ms, ends = game.seasons.town.spring.spots().bridge;
    const dx = ends.farm.x - ends.community.x, dz = ends.farm.z - ends.community.z, d = Math.hypot(dx, dz);
    void game.player.go(ends.farm.x + dx / d * 0.8, ends.farm.z + dz / d * 0.8);
  });
  const log = [], beats = new Set();
  let frame = 0, last = 0, duplicates = 0;
  const start = Date.now();
  while (Date.now() - start < 120000) {
    const s = await look();
    const now = Date.now();
    if (now - last > (s.stage === "arrivals" ? 350 : 600)) { last = now; await shot(`t${String(frame++).padStart(3, "0")}-${s.stage}`); log.push({ t: (now - start) / 1000, ...s }); }
    if (s.unloads >= 1 && !beats.has("bus")) { beats.add("bus"); await shot("1-bus"); }
    if (s.line && !beats.has(s.line)) { beats.add(s.line); await shot(`2-line-${beats.size}`); }
    if (s.stage === "arrivals") {
      // The duplicate triggers: the engine's run for Haru (dups=all only; a programmatic call), and a real tap on
      // Haru, the reported path (2026-12-13: a tap during the unlocked walk to the plots replayed the bus).
      duplicates++;
      if (options.dups !== "tap") await page.evaluate(() => { void window.__ms.game.seasons.stories.run("spring-farmer", "spring"); });
      const at = await page.evaluate(() => {
        const c = window.__ms.game.seasons.stories.resident("spring-farmer").position;
        return window.__ms.game.engine.toScreen(c.clone().setY(1.1));
      });
      if (at && at.x > 0 && at.y > 0 && at.x < 1366 && at.y < 768) await page.mouse.click(at.x, at.y);
    }
    if (s.next) { await page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)").click().catch(() => {}); continue; }
    if (s.stage === "houses" && s.activity === null && s.camera !== "cinematic") break;
    await page.waitForTimeout(400);
  }
  // Keep poking for a few seconds after the arrival: nothing may restart it.
  for (let i = 0; i < 8; i++) {
    if (options.dups !== "tap") await page.evaluate(() => { void window.__ms.game.seasons.stories.run("spring-farmer", "spring"); });
    await page.waitForTimeout(400);
  }
  await page.waitForTimeout(1500);
  const after = await look();
  await shot("3-plots");
  // Judgements from the log: each admiration line once, in order; the stage moves on only after the last line;
  // the input lock never drops while the stage is "arrivals".
  const lines = log.map((e) => e.line).filter((line, i, all) => line && line !== all[i - 1]);
  const lastLine = Math.max(-1, ...log.map((e, i) => e.line ? i : -1));
  const firstHouses = log.findIndex((e) => e.stage === "houses");
  const checks = {
    oneBus: after.unloads === 1,
    // Haru's "You did it!" (the verified crossing, before the bus) comes first when the sampling catches it.
    linesOnce: JSON.stringify(lines.filter((line) => line !== "You did it!")) === JSON.stringify(["It's beautiful!", "I like this river.", "I want to live here!"])
      && lines.filter((line) => line === "You did it!").length <= 1 && (lines[0] === "You did it!" || !lines.includes("You did it!")),
    housesAfterLines: firstHouses > lastLine,
    lockedThroughout: log.every((e) => e.stage !== "arrivals" || e.camera === "cinematic")
  };
  // 2026-12-15 second pass: nobody inside the bus body in any rendered frame; the bus gone before the riverside
  // lines; the child not moved during the arrival (largest jump between samples).
  const clip = await page.evaluate(() => window.__busClip);
  const admiring = ["It's beautiful!", "I like this river.", "I want to live here!"];
  const during = log.filter((e) => e.stage === "arrivals");
  const playerJump = during.slice(1).reduce((most, e, i) => Math.max(most, Math.hypot(e.player.x - during[i].player.x, e.player.z - during[i].player.z)), 0);
  Object.assign(checks, {
    noBusClip: clip.frames > 0 && clip.inside === 0,
    busGoneAtRiver: log.every((e) => !admiring.includes(e.line) || !e.bus),
    playerKept: playerJump < 0.3
  });
  const report = { renderer, duplicates, checks, clip, playerJump, lines, after, log };
  // Reload: progress is kept (the seed runs once per tab), and the town is entered again.
  await page.reload();
  await page.waitForFunction(() => !!window.__ms?.game.seasons, null, { timeout: 30000 });
  await page.locator("[data-test=seasons-go]").click();
  await page.waitForFunction(() => window.__ms?.state().seasons?.stage === "town" && window.__ms.state().seasons.activity === null, null, { timeout: 60000 });
  await instrument();
  await page.waitForTimeout(4000);
  const reloaded = await look();
  await shot("4-after-reload");
  report.reloaded = reloaded;
  await writeFile(join(out, "report-crossing.json"), JSON.stringify(report, null, 1));
  const near = (s) => s.people.every((p, i) => p.visible && Math.hypot(p.x - s.lots[i].x, p.z - s.lots[i].z) < 3);
  console.log("crossing", JSON.stringify({ checks, lines, unloads: after.unloads, stage: after.stage, nearPlots: near(after),
    duplicates, reloaded: { stage: reloaded.stage, unloads: reloaded.unloads, nearPlots: near(reloaded), people: reloaded.people } }),
  "renderer", renderer, "errors", errors.length);
}

/**
 * preset=baskets (2026-12-13 fs8): both farm baskets with picked strawberries, Haru's carried basket and the picnic
 * basket, each from above, the side, low down and the ordinary camera. Also two sky frames 6 s apart (cloud drift).
 */
async function shootBaskets(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `baskets-${name}.png`) });
  const view = (pos, lookAt) => page.evaluate(([p, l]) => window.__ms.game.seasons.debugView(p, l), [pos, lookAt]);
  const farm = fx.FARM;
  const baskets = [{ x: farm.maxX - 1.15, z: -13.25 }, { x: farm.maxX - 1.15, z: -11.75 }];
  for (const [i, b] of baskets.entries()) {
    await view([b.x + 0.15, 1.5, b.z + 0.45], [b.x, 0.05, b.z]); await page.waitForTimeout(1500); await shot(`farm${i}-above`);
    await view([b.x + 1.1, 0.45, b.z + 1.1], [b.x, 0.12, b.z]); await page.waitForTimeout(1500); await shot(`farm${i}-side`);
    await view([b.x + 0.9, 0.03, b.z + 0.8], [b.x, 0.16, b.z]); await page.waitForTimeout(1500); await shot(`farm${i}-low`);
  }
  const basketAt = () => page.evaluate(() => {
    const basket = window.__ms.game.seasons.town.scene.getObjectByName("seasons-strawberry-basket");
    if (!basket?.visible || !basket.parent) return null;
    const p = basket.getWorldPosition(basket.position.clone().set(0, 0, 0));
    return { x: p.x, y: p.y, z: p.z };
  });
  // The picnic basket on the blanket (the story's own placement once strawberries were harvested).
  await page.evaluate(() => window.__ms.game.seasons.debugSetStoryStage("spring", "complete", { growth: 1, picked: 1, harvestCount: 4, foodLabel: "apple" }));
  await page.waitForTimeout(1500);
  const picnic = await basketAt();
  if (picnic) {
    await view([picnic.x + 0.5, picnic.y + 0.8, picnic.z + 0.5], [picnic.x, picnic.y, picnic.z]); await page.waitForTimeout(1500); await shot("picnic-above");
    await view([picnic.x + 0.8, picnic.y + 0.12, picnic.z + 0.5], [picnic.x, picnic.y + 0.06, picnic.z]); await page.waitForTimeout(1500); await shot("picnic-side");
  }
  // The basket carried in a hand: the story's handed-over state puts it in the player's hand.
  await page.evaluate(() => window.__ms.game.seasons.debugSetStoryStage("spring", "houses", { growth: 1, picked: 1, harvestCount: 4, handedOver: true, foodLabel: "apple" }));
  await page.waitForTimeout(1500);
  const held = await page.evaluate(() => {
    const p = window.__ms.game.player;
    return { x: p.position.x, z: p.position.z, basket: window.__ms.game.seasons.stories.state?.()?.spring?.basket ?? null };
  });
  const hand = await basketAt();
  if (hand) {
    await view([hand.x + 0.6, hand.y + 0.8, hand.z + 0.6], [hand.x, hand.y, hand.z]); await page.waitForTimeout(1500); await shot("carried-above");
    await view([hand.x + 0.8, hand.y + 0.05, hand.z + 0.5], [hand.x, hand.y + 0.05, hand.z]); await page.waitForTimeout(1500); await shot("carried-side");
    // From below: as low as the ground allows, looking up at the base.
    await view([hand.x + 0.5, 0.06, hand.z + 0.45], [hand.x, hand.y, hand.z]); await page.waitForTimeout(1500); await shot("carried-below");
  }
  await view(null); await page.waitForTimeout(1600); await shot("ordinary-camera");
  // Sky: the same fixed camera, 6 s apart.
  await view([0, 6, 30], [0, 14, -60]); await page.waitForTimeout(1500);
  const before = await page.evaluate(() => window.__ms.game.seasons.town.weather.state());
  await shot("sky-0s");
  await page.waitForTimeout(6000);
  const after = await page.evaluate(() => window.__ms.game.seasons.town.weather.state());
  await shot("sky-6s");
  await view(null);
  console.log("baskets", JSON.stringify({ picnic, held, hand, cloudDrift: [before.cloudDrift, after.cloudDrift], cloudPace: after.cloudPace,
    sunPulse: [before.sunPulse, after.sunPulse] }), "renderer", renderer, "errors", errors.length);
}

/**
 * preset=arch (2026-12-15, the arched footbridge): the crossing preset's gapless v3 bridge. Side-on and three-quarter
 * stills, the player's test crossing filmed side-on every 0.25 s with the root height against the deck height
 * (`report-arch.json`: max |player y − heightAt|), then Haru's crossing through the story's own camera.
 */
async function playArch(page, renderer, errors) {
  const shot = (name) => page.screenshot({ path: join(out, `arch-${name}.png`) });
  const view = (pos, lookAt) => page.evaluate(([p, l]) => window.__ms.game.seasons.debugView(p, l), [pos, lookAt]);
  await page.waitForFunction(() => window.__ms.game.seasons?.town?.spring?.bridgeTest?.phase === "testing", null, { timeout: 30000 });
  const geo = await page.evaluate(() => {
    const ends = window.__ms.game.seasons.town.spring.spots().bridge;
    return { a: ends.community, b: ends.farm };
  });
  const mid = { x: (geo.a.x + geo.b.x) / 2, z: (geo.a.z + geo.b.z) / 2 };
  const len = Math.hypot(geo.b.x - geo.a.x, geo.b.z - geo.a.z), ux = (geo.b.x - geo.a.x) / len, uz = (geo.b.z - geo.a.z) / len;
  // Perpendicular to the crossing, on the downstream side and the upstream side.
  const side = (d, y) => [mid.x - uz * d, y, mid.z + ux * d];
  await view(side(7.5, 0.9), [mid.x, 0.6, mid.z]); await page.waitForTimeout(1500); await shot("0-side");
  await view(side(-7.5, 0.9), [mid.x, 0.6, mid.z]); await page.waitForTimeout(1500); await shot("0-side-far");
  await view([mid.x - uz * 5 - ux * 5, 2.6, mid.z + ux * 5 - uz * 5], [mid.x, 0.5, mid.z]); await page.waitForTimeout(1500); await shot("0-three-quarter");
  await view(side(5.5, 1.0), [mid.x, 0.7, mid.z]); await page.waitForTimeout(800);
  await page.evaluate(() => {
    const { game } = window.__ms, ends = game.seasons.town.spring.spots().bridge;
    const dx = ends.farm.x - ends.community.x, dz = ends.farm.z - ends.community.z, d = Math.hypot(dx, dz);
    void game.player.go(ends.farm.x + dx / d * 0.8, ends.farm.z + dz / d * 0.8);
  });
  const samples = [];
  for (let i = 0; i < 40; i++) {
    const s = await page.evaluate(() => {
      const { game } = window.__ms, p = game.player;
      return { x: p.position.x, z: p.position.z, y: p.root.position.y, deck: game.seasons.town.spring.heightAt(p.position.x, p.position.z),
        phase: game.seasons.town.spring.bridgeTest?.phase ?? null };
    });
    samples.push(s);
    await shot(`1-player-${String(i).padStart(2, "0")}`);
    if (s.phase !== "testing" && i > 4) break;
    await page.waitForTimeout(250);
  }
  await view(null);
  // Haru's crossing follows on its own once the test is verified (the story's camera).
  const haru = [];
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => {
      const { game } = window.__ms, st = game.seasons.state(), c = game.seasons.stories.resident("spring-farmer");
      return { camera: st.camera, x: c.position.x, z: c.position.z, y: c.root.position.y,
        deck: game.seasons.town.spring.heightAt(c.position.x, c.position.z),
        next: !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)") };
    });
    haru.push(s);
    if (i % 2 === 0) await shot(`2-haru-${String(i).padStart(2, "0")}`);
    if (s.next) await page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)").click().catch(() => {});
    await page.waitForTimeout(300);
  }
  const off = (list) => Math.max(0, ...list.filter((s) => s.deck > 0.2).map((s) => Math.abs(s.y - s.deck)));
  const report = { renderer, errors, playerMaxOff: off(samples), playerPeak: Math.max(...samples.map((s) => s.y)),
    haruMaxOff: off(haru), haruPeak: Math.max(...haru.map((s) => s.y)), samples, haru };
  await writeFile(join(out, "report-arch.json"), JSON.stringify(report, null, 1));
  console.log("arch", JSON.stringify({ playerMaxOff: report.playerMaxOff, playerPeak: report.playerPeak, haruMaxOff: report.haruMaxOff, haruPeak: report.haruPeak, errors: errors.length }));
}
