// Inside the machine-wide lock: npm run build && node scripts/autumn-shots.mjs <outDir> [preset=valley|trail|story] [only=name,...]
// Evidence for the 2026-12-28 autumn expansion: a summer-complete October town (lake, river, houses), the mountain
// trail from the lake's north shore, then Waterfall Valley from many angles, dry and with the fixture waterfall,
// plus restoration beats (posed flow values). Frames, draw calls, triangles and the renderer go to <outDir>.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { createServer, preview } from "vite";

const [out = ".ai/autumn-shots", ...args] = process.argv.slice(2);
const options = Object.fromEntries(args.map((arg) => arg.split("=")));
const preset = options.preset ?? "valley";
const only = options.only ? new Set(options.only.split(",")) : null;

const loader = await createServer({ server: { middlewareMode: true }, appType: "custom" });
let fx;
try {
  fx = Object.assign({}, ...await Promise.all([
    "/src/game/debug.ts", "/src/game/save.ts", "/src/seasons/save.ts", "/src/seasons/testArt.ts", "/src/seasons/autumn/waterfall.ts"
  ].map((path) => loader.ssrLoadModule(path))));
} finally { await loader.close(); }

const save = fx.presetSave("done", { ...fx.defaults().settings, mic: false, music: false, sfx: false, japanese: true });
const expansion = fx.seasonsDefaults(10);
const data = fx.seedSummerStage(expansion, "complete");
expansion.stories.summer = { stage: "complete", done: true, data };
expansion.visited = expansion.firstJourneyDone = expansion.calendarLessonDone = expansion.calendarUnlocked = true;
expansion.month = 10;
expansion.weather = "sun";
if (options.stage) expansion.stories.autumn = { stage: options.stage, done: options.stage === "complete", data: {} };

await mkdir(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
const shots = [];
try {
  if (await (await fetch(base)).text() !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: Number(options.w ?? 1366), height: Number(options.h ?? 768) }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", renderer);
  await page.addInitScript(({ save, expansion }) => {
    if (!sessionStorage.getItem("autumn-shots-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(save));
      localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
      localStorage.removeItem("ms.debug.seasons");
      sessionStorage.setItem("autumn-shots-seeded", "1");
    }
  }, { save, expansion });
  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=seasons-toggle]").click();
  await page.waitForFunction(() => !!window.__ms?.game.seasons);
  await page.locator("[data-test=seasons-go]").click();
  await page.waitForFunction(() => window.__ms?.state().seasons?.stage === "town", null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const shoot = async (name) => {
    if (only && !only.has(name)) return;
    await page.waitForTimeout(150);
    const file = `${name}.png`;
    await page.screenshot({ path: join(out, file) });
    const stats = await page.evaluate(() => window.__ms.game.engine.stats());
    shots.push({ file, drawCalls: stats.calls, triangles: stats.triangles });
    console.log(`${file}\t${stats.calls} calls\t${stats.triangles} tris`);
  };
  const view = (pos, look) => page.evaluate(({ pos, look }) => window.__ms.game.seasons.debugView(pos, look), { pos, look });
  const settle = () => page.waitForFunction(() => { const e = window.__ms.game.engine; return e.camPos.distanceTo(e.goalPos) < 0.05 && e.camLook.distanceTo(e.goalLook) < 0.05; }, null, { timeout: 15000 }).catch(() => {});
  const hideUi = () => page.addStyleTag({ content: `#ui > *:not(.ls-root) { visibility: hidden !important; } .dbg { visibility: hidden !important; }` });
  const posed = async (name, pos, look) => { await view(pos, look); await settle(); await page.waitForTimeout(300); await shoot(name); };

  if (preset === "trail" || preset === "valley") {
    await hideUi();
    // The trail from the town: the lake's north shore, the trail mouth between the hills, from above.
    await posed("trail-shore", [32, 7.5, -12], [32.2, 1.2, -30]);
    await posed("trail-follow", [32.2, 13.6, -15.8], [32.2, 0.8, -29]);
    await posed("trail-high", [26, 30, 6], [32, 0, -30]);
    await page.evaluate(() => window.__ms.game.seasons.debugSetWaterfall(true));
    await posed("trail-creek", [36.5, 5, -18], [33.5, 0.5, -34]);
    await page.evaluate(() => window.__ms.game.seasons.debugSetWaterfall(false));
    await view(null);
  }
  if (preset === "valley") {
    await page.evaluate(() => window.__ms.game.seasons.debugEnterValley());
    await page.waitForFunction(() => window.__ms.state().seasons?.place === "valley", null, { timeout: 30000 });
    await page.waitForTimeout(1200);
    await shoot("valley-follow-entrance");
    const cams = {
      arrival: [[4.6, 6.4, 47.5], [-0.6, 2.2, 22]],
      panorama: [[3, 26, 52], [0, 4, -16]],
      maple: [[-11.6, 9.6, 4.2], [1, 5.2, -22]],
      cliff: [[0, 8.6, -4.6], [0, 8.1, -27.4]],
      basinLow: [[-6.4, 4.4, -12.8], [0.6, 8.6, -27]],
      downstream: [[9.4, 7.4, -6.2], [3.4, 1.2, 26]],
      gathering: [[8.6, 5.4, -9.6], [-1.6, 3.2, -19.4]],
      pavilion: [[2, 5, 24], [9, 1.5, 14]],
      bridge: [[-3, 4, 15], [3, 0.5, 9]],
      top: [[0, 70, 8], [0, 0, 4]]
    };
    for (const [name, [pos, look]] of Object.entries(cams)) await posed(`valley-dry-${name}`, pos, look);
    await page.evaluate(() => window.__ms.game.seasons.debugSetWaterfall(true));
    for (const [name, [pos, look]] of Object.entries(cams)) await posed(`valley-wet-${name}`, pos, look);
    // Restoration beats (posed): water starting, the full fall, the basin filling, the stream running.
    await page.evaluate(() => window.__ms.game.seasons.debugSetWaterfall(true, false));
    const beats = [[0.25, 0.3, 0, 0], [0.7, 0.55, 0, 0], [1, 0.8, 0.35, 0], [1, 1, 1, 0.3], [1, 1, 1, 1]];
    for (const [i, [fall, strength, basin, stream]] of beats.entries()) {
      await page.evaluate((f) => window.__ms.game.seasons.debugSetFlow(f), { fall, strength, basin, stream });
      await posed(`valley-beat-${i}`, ...(i < 3 ? cams.basinLow : cams.maple));
    }
    await page.evaluate(() => window.__ms.game.seasons.debugSetFlow({ fall: 1, strength: 1, basin: 1, stream: 1 }));
    await view(null);
    // Walk the child up the trail with clicks/keys to see the follow camera and the walking height.
    for (const [i, [x, z]] of [[-2.4, 20], [-1.2, 8], [-4.6, -6.5], [-8.1, -3.4], [-2.4, -16.2], [7.6, -12]].entries()) {
      await page.evaluate(({ x, z }) => window.__ms.game.player.go(x, z), { x, z });
      await page.waitForFunction(({ x, z }) => { const p = window.__ms.game.player.position; return Math.hypot(p.x - x, p.z - z) < 0.6; }, { x, z }, { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(1200);
      await shoot(`valley-walk-${i}`);
    }
    console.log(JSON.stringify(await page.evaluate(() => window.__ms.state().seasons.valley)));
  }
  await writeFile(join(out, "report.json"), JSON.stringify({ renderer, shots, errors }, null, 2));
  console.log(`errors: ${errors.length}`, errors.slice(0, 5));
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
