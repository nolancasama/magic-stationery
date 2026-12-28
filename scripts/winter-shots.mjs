// Inside the machine-wide lock: npm run build && node scripts/winter-shots.mjs <outDir> [checkpoint=winter-lodge]
//   [preset=district|lodge|ski|sled|snowman|festival|spring] [only=name,...] [w=1366] [h=768]
// Evidence for the 2026-12-28 winter expansion. Seeds a save from a winter debug checkpoint (createCheckpointSave),
// enters Four Seasons Town and shoots posed views of the district, the lodge interior, the slope runs, the snowman
// activity or the festival evening, with draw calls, triangles and the renderer in report.json.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { createServer, preview } from "vite";

const [out = ".ai/winter-shots", ...args] = process.argv.slice(2);
const options = Object.fromEntries(args.map((arg) => arg.split("=")));
const preset = options.preset ?? "district";
const only = options.only ? new Set(options.only.split(",")) : null;
const checkpointId = options.checkpoint ?? (preset === "festival" ? "winter-festival" : preset === "spring" ? "winter-free" : "winter-lodge");

const loader = await createServer({ server: { middlewareMode: true }, appType: "custom" });
let fx;
try {
  fx = Object.assign({}, ...await Promise.all([
    "/src/game/debug.ts", "/src/game/save.ts", "/src/seasons/save.ts", "/src/seasons/debugCheckpoints.ts"
  ].map((path) => loader.ssrLoadModule(path))));
} finally { await loader.close(); }

const save = fx.presetSave("done", { ...fx.defaults().settings, mic: false, music: false, sfx: false, japanese: true });
const target = fx.CHECKPOINTS.find((entry) => entry.id === checkpointId);
if (!target) throw new Error(`unknown checkpoint ${checkpointId}`);
const expansion = fx.createCheckpointSave(target, fx.seasonsDefaults(target.month));
if (preset === "spring") { expansion.month = 4; expansion.weather = "sun"; }
if (options.snowmen === "1") {
  expansion.snowmen = [
    { v: 1, balls: [0.7, 0.5], x: -40, z: -2, heading: 0.3, eyes: "coal", nose: "carrot", mouth: "smile", hat: "bucket", hatColour: "#c0392b", arms: "sticks", scarf: "autumn" },
    { v: 1, balls: [0.8, 0.6, 0.42], x: -34, z: -1, heading: -0.4, eyes: "buttons", nose: "coal", mouth: "pebbles", hat: "knit", hatColour: "#2e86c1", arms: "mittens", scarf: "#27ae60" }
  ];
}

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
    if (!sessionStorage.getItem("winter-shots-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(save));
      localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
      localStorage.removeItem("ms.debug.seasons");
      sessionStorage.setItem("winter-shots-seeded", "1");
    }
  }, { save, expansion });
  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=seasons-toggle]").click();
  await page.waitForFunction(() => !!window.__ms?.game.seasons);
  await page.locator("[data-test=seasons-go]").click();
  await page.waitForFunction(() => window.__ms?.state().seasons?.stage === "town", null, { timeout: 30000 });
  await page.waitForTimeout(2500);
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
  const posed = async (name, pos, look) => { if (only && !only.has(name)) return; await view(pos, look); await settle(); await page.waitForTimeout(400); await shoot(name); };
  const place = (x, z) => page.evaluate(({ x, z }) => window.__ms.game.player.place(x, z), { x, z });

  const district = {
    resort: [[-38, 13, 12], [-46, 5, -26]],
    mountain: [[-34, 9, 14], [-50, 11, -48]],
    plaza: [[-40, 6, -4], [-45, 1.5, -17]],
    lodge: [[-43, 4.5, 2], [-51.5, 2, -5]],
    lift: [[-36, 7, -12], [-45, 6, -34]],
    sled: [[-47, 6.5, -2], [-56, 1.6, -18]],
    field: [[-37, 7.5, 9.5], [-37, 1, -4]],
    path: [[-20, 6, 4], [-32, 1, -10]],
    follow: [[-40, 7.5, 2], [-40, 1, -8]],
    high: [[-18, 50, 48], [-18, 4, -22]],
    houses: [[-6, 12, 18], [-24, 4, -20]]
  };
  if (preset === "district" || preset === "spring" || preset === "festival") {
    await hideUi();
    await place(-38, -6);
    const prefix = preset === "district" ? "w" : preset;
    if (preset === "festival") await page.evaluate(() => window.__ms.game.seasons.debugWinterEvening?.(1));
    for (const [name, [pos, look]] of Object.entries(district)) await posed(`${prefix}-${name}`, pos, look);
    await view(null);
    console.log(JSON.stringify(await page.evaluate(() => window.__ms.state().seasons?.town?.winter ?? null)));
  }
  if (preset === "lodge") {
    await page.evaluate(() => window.__ms.game.seasons.debugEnterLodge());
    await page.waitForFunction(() => window.__ms.state().seasons?.place === "lodge", null, { timeout: 30000 });
    await page.waitForTimeout(1500);
    await shoot("lodge-follow");
    await hideUi();
    const cams = { wide: [[5, 11, 14], [0, 0.85, 0]], counter: [[3, 2.6, 1.1], [1, 1.25, -3.7]], fire: [[-2, 3, 2], [-6, 1.2, -2]],
      windows: [[0, 2.4, 3.5], [0, 2.2, -5]], low: [[4, 1.6, 4.5], [-1, 1, -2]] };
    for (const [name, [pos, look]] of Object.entries(cams)) await posed(`lodge-${name}`, pos, look);
    await view(null);
  }
  if (preset === "ski" || preset === "sled") {
    await page.evaluate((kind) => window.__ms.game.seasons.debugSlopeRun(kind, "normal"), preset);
    await page.waitForFunction(() => !!window.__ms.state().seasons?.slope, null, { timeout: 30000 });
    for (let i = 0; i < 14; i++) {
      await page.waitForTimeout(i < 4 ? 1500 : 1000);
      const state = await page.evaluate(() => window.__ms.state().seasons?.slope);
      if (state?.phase === "lift" && i === 3) await page.locator("[data-test=slope-skip-lift]").click().catch(() => {});
      if (state?.phase === "running") await page.keyboard.down(i % 4 < 2 ? "ArrowLeft" : "ArrowRight");
      await shoot(`${preset}-${String(i).padStart(2, "0")}-${state?.phase ?? "none"}`);
      await page.keyboard.up("ArrowLeft"); await page.keyboard.up("ArrowRight");
    }
    console.log(JSON.stringify(await page.evaluate(() => window.__ms.state().seasons?.slope)));
  }
  await writeFile(join(out, "report.json"), JSON.stringify({ renderer, checkpoint: checkpointId, shots, errors }, null, 2));
  console.log(`errors: ${errors.length}`, errors.slice(0, 5));
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
