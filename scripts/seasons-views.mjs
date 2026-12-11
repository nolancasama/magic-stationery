// Inside the machine-wide lock: npm run build && node scripts/seasons-views.mjs <outDir> [views=park,river] [seasons=spring] [weathers=sun,rain] [preset=empty|built]
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { createServer, preview } from "vite";

// Coordinates are anchored to BUS_STOP, HOUSE_LOTS, VENDOR, FIELDS, RIVER,
// PARK, FESTIVAL_SQUARE and MOUNTAIN_VIEW in src/seasons/layout.ts.
const VIEWS = {
  entrance: { pos: [-5.45, 7, 19], look: [-5.45, 1, 6] },
  residential: { pos: [-10, 10, 9], look: [-10, 1, -6] },
  shopping: { pos: [16.75, 7, 13], look: [16.75, 1, -0.1] },
  agriculture: { pos: [20, 10, 2], look: [16.8, 1, -10] },
  river: { pos: [19, 9, 14], look: [12.2, 0, 5.5] },
  park: { pos: [5.6, 9, 2], look: [5.6, 1, -11.8] },
  festival: { pos: [6.2, 9, 13], look: [6.2, 1, -0.35] },
  mountain: { pos: [3, 12, 35], look: [0, 8, -29] },
  follow: null,
  townView: null
};
const SEASONS = { spring: 4, summer: 7, autumn: 10, winter: 1 };
const WEATHER = { sun: "sun", rain: "rain", snow: "snowflake", wind: "wind" };
const [out = ".ai/seasons-views", ...args] = process.argv.slice(2);
const options = Object.fromEntries(args.map((arg) => {
  const i = arg.indexOf("=");
  if (i < 1) throw new Error(`Invalid filter: ${arg}`);
  return [arg.slice(0, i), arg.slice(i + 1)];
}));
for (const key of Object.keys(options)) if (!["views", "seasons", "weathers", "preset"].includes(key)) throw new Error(`Unknown filter: ${key}`);
const select = (key, all) => {
  const names = options[key] ? options[key].split(",") : Object.keys(all);
  for (const name of names) if (!Object.hasOwn(all, name)) throw new Error(`Unknown ${key}: ${name}`);
  return [...new Set(names)];
};
const views = select("views", VIEWS), seasons = select("seasons", SEASONS), weathers = select("weathers", WEATHER);
const preset = options.preset ?? "built";
if (!["empty", "built"].includes(preset)) throw new Error(`Unknown preset: ${preset}`);

// Load the project's actual TypeScript fixture helpers using its existing Vite dependency.
const loader = await createServer({ server: { middlewareMode: true }, appType: "custom" });
let fixture;
try {
  fixture = Object.assign({}, ...await Promise.all([
    "/src/game/debug.ts", "/src/game/save.ts", "/src/seasons/save.ts",
    "/src/draw/art.ts", "/src/seasons/testArt.ts"
  ].map((path) => loader.ssrLoadModule(path))));
} finally { await loader.close(); }
const save = fixture.presetSave("done", { ...fixture.defaults().settings, mic: false, music: false, sfx: false, japanese: true });
const expansion = fixture.seasonsDefaults(4);
expansion.visited = expansion.firstJourneyDone = true;
if (preset === "built") {
  const pageArt = (drawing) => ({ w: 255, h: 255, lw: 9, strokes: drawing.strokes.map((s) => ({ c: s.color, p: s.points.flat() })) });
  expansion.houses[0] = { parts: Object.fromEntries(Object.entries(fixture.houseLayers()).map(([k, d]) => [k, pageArt(d)])), params: {} };
  expansion.creations["winter-mountain"] = fixture.artFromDrawing(fixture.mountainDrawing());
  expansion.creations["hanami-sakura"] = fixture.artFromDrawing(fixture.treeDrawing("#e91e63"));
  for (const [kind, drawing] of Object.entries({ sun: fixture.sunDrawing, rain: fixture.rainDrawing, snowflake: fixture.snowflakeDrawing, wind: fixture.windDrawing })) expansion.weatherDrawings[kind] = fixture.artFromDrawing(drawing());
}

await mkdir(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const started = performance.now();
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
try {
  if (await (await fetch(base)).text() !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", renderer);
  await page.addInitScript(({ save, expansion }) => {
    // Seed randomness before any scene or particle is constructed, including across reloads.
    let seed = 0x12345678;
    Math.random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    if (!sessionStorage.getItem("seasons-views-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(save));
      localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
      localStorage.removeItem("ms.debug.seasons");
      sessionStorage.setItem("seasons-views-seeded", "1");
    }
  }, { save, expansion });
  await page.goto(`${base}?e2e=1&debug=1&go=1&speed=3`);
  await page.locator("[data-test=seasons-toggle]").click();
  await page.waitForFunction(() => !!window.__ms?.game.seasons);
  await page.locator("[data-test=seasons-go]").click();
  const ready = async (fn, arg) => {
    try { await page.waitForFunction(fn, arg, { timeout: 30000 }); }
    catch (error) { throw new Error(`HARNESS_PRECONDITION_FAILED: ${error.message}`); }
  };
  await ready(() => window.__ms?.state().seasons?.stage === "town" && window.__ms.state().seasons.activity === null);
  if (preset === "built") await page.evaluate(() => {
    const s = window.__ms.game.seasons;
    s.debugSetStoryStage("winter-ski", "complete");
    s.debugSetStoryStage("hanami", "rain");
  });
  const hasTime = await page.evaluate(() => typeof window.__ms.game.seasons.debugSetTimeOfDay === "function");
  // Time of day (2026-12-11): an extra row per season, sunny weather, at the entrance, the follow camera and Town View.
  const TIMES = ["morning", "goldenHour", "night"], TIME_VIEWS = ["entrance", "follow", "townView"];
  const notes = hasTime ? [`Time-of-day rows: ${TIMES.join(", ")} at ${TIME_VIEWS.join(", ")} (sun).`] : ["Time-of-day setter unavailable; time matrix skipped."];
  const shots = [];
  await page.addStyleTag({ content: `#ui { visibility: hidden !important; } #ui.show-town-view [data-test=seasons-town-view] { visibility: visible !important; } .dbg { visibility: hidden !important; }` });
  for (const season of seasons) {
    await page.evaluate((month) => window.__ms.game.seasons.debugSetMonth(month), SEASONS[season]);
    await ready((month) => { const s = window.__ms.state().seasons; return s?.month === month && s.activity === null && !s.panorama; }, SEASONS[season]);
    for (const weather of weathers) {
      if (weather === "snow" && season !== "winter") continue;
      await page.evaluate((kind) => window.__ms.game.seasons.setScriptedWeather(kind), WEATHER[weather]);
      await ready((kind) => { const s = window.__ms.state().seasons; return s?.weather === kind && s.weatherState?.kind === kind && s.weatherState.transition >= 1; }, WEATHER[weather]);
      for (const view of views) {
        await page.evaluate(({ view, pair }) => {
          const { game } = window.__ms;
          game.seasons.debugView(pair?.pos ?? null, pair?.look);
          if (view === "follow") { game.player.stop(); game.player.place(-4.95, 8.65, -Math.PI / 2); }
          document.querySelector("#ui").classList.toggle("show-town-view", view === "townView");
        }, { view, pair: VIEWS[view] });
        if (view === "townView") {
          await page.locator("[data-test=seasons-town-view]").click();
          await ready(() => window.__ms.state().seasons?.camera === "townView");
        }
        await ready(() => { const e = window.__ms.game.engine; return e.camPos.distanceTo(e.goalPos) < 0.05 && e.camLook.distanceTo(e.goalLook) < 0.05; });
        const file = `${view}-${season}-${weather}.png`;
        await page.screenshot({ path: join(out, file) });
        const stats = await page.evaluate(() => window.__ms.game.engine.stats());
        shots.push({ file, view, season, weather, time: null, drawCalls: stats.calls, triangles: stats.triangles, renderer });
        if (view === "townView") await page.locator("[data-test=seasons-town-view]").click();
      }
    }
    if (!hasTime || !weathers.includes("sun")) continue;
    await page.evaluate((kind) => window.__ms.game.seasons.setScriptedWeather(kind), WEATHER.sun);
    await ready((kind) => { const s = window.__ms.state().seasons; return s?.weatherState?.kind === kind && s.weatherState.transition >= 1; }, WEATHER.sun);
    for (const time of TIMES) {
      await page.evaluate((time) => window.__ms.game.seasons.debugSetTimeOfDay(time), time);
      await page.waitForTimeout(400); // the lighting preset eases in over a few frames
      for (const view of views.filter((v) => TIME_VIEWS.includes(v))) {
        await page.evaluate(({ view, pair }) => {
          const { game } = window.__ms;
          game.seasons.debugView(pair?.pos ?? null, pair?.look);
          if (view === "follow") { game.player.stop(); game.player.place(-4.95, 8.65, -Math.PI / 2); }
          document.querySelector("#ui").classList.toggle("show-town-view", view === "townView");
        }, { view, pair: VIEWS[view] });
        if (view === "townView") {
          await page.locator("[data-test=seasons-town-view]").click();
          await ready(() => window.__ms.state().seasons?.camera === "townView");
        }
        await ready(() => { const e = window.__ms.game.engine; return e.camPos.distanceTo(e.goalPos) < 0.05 && e.camLook.distanceTo(e.goalLook) < 0.05; });
        const file = `${view}-${season}-sun-${time}.png`;
        await page.screenshot({ path: join(out, file) });
        const stats = await page.evaluate(() => window.__ms.game.engine.stats());
        shots.push({ file, view, season, weather: "sun", time, drawCalls: stats.calls, triangles: stats.triangles, renderer });
        if (view === "townView") await page.locator("[data-test=seasons-town-view]").click();
      }
    }
    await page.evaluate(() => window.__ms.game.seasons.debugSetTimeOfDay("day"));
  }
  if (errors.length) throw new Error(errors.join("\n"));
  await writeFile(join(out, "report.json"), JSON.stringify({ preset, renderer, notes, shots }, null, 2));
  const sheet = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });
  async function makeSheet(name, entries) {
    if (!entries.length) return;
    const items = await Promise.all(entries.map(async (shot) => ({ label: shot.file.replace(/\.png$/, ""), src: `data:image/png;base64,${(await readFile(join(out, shot.file))).toString("base64")}` })));
    await sheet.setContent(`<style>body{margin:0;background:#222;color:white;font:16px sans-serif}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:8px}img{width:100%;display:block}.label{padding:5px;overflow-wrap:anywhere}</style><div class="grid"></div>`);
    await sheet.evaluate((items) => { const grid = document.querySelector(".grid"); for (const item of items) { const cell = document.createElement("div"); const img = document.createElement("img"); img.src = item.src; const label = document.createElement("div"); label.className = "label"; label.textContent = item.label; cell.append(img, label); grid.append(cell); } }, items);
    await sheet.locator(".grid").screenshot({ path: join(out, name) });
  }
  for (const season of seasons) await makeSheet(`sheet-${season}.png`, shots.filter((s) => s.season === season));
  const weatherView = views.find((v) => v !== "townView") ?? views[0];
  await makeSheet("sheet-weather.png", shots.filter((s) => s.view === weatherView));
  console.log(`Wrote ${shots.length} shots to ${out} in ${Math.round((performance.now() - started) / 1000)} s (1 worker)`);
} finally {
  try { await browser?.close(); } finally { await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve())); }
}
