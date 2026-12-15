// Inside the machine-wide lock: npm run build && node scripts/checkpoint-check.mjs <outDir> [only=id1,id2]
// 2026-12-15 stabilization §1 acceptance: seeds a "real" save, jumps to every debug checkpoint through the real hook
// (sandbox backup + reload), records what the town lands on (stage, activity, star, objective, open drawing/question,
// canWalk, residents) and one frame, then restores and checks the original save came back byte-for-byte.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { createServer, preview } from "vite";

const [out = ".ai/checkpoints", ...args] = process.argv.slice(2);
const options = Object.fromEntries(args.map((arg) => arg.split("=")));
const only = options.only ? new Set(options.only.split(",")) : null;

const loader = await createServer({ server: { middlewareMode: true }, appType: "custom" });
let fx;
try {
  fx = Object.assign({}, ...await Promise.all(["/src/game/debug.ts", "/src/game/save.ts", "/src/seasons/save.ts"].map((p) => loader.ssrLoadModule(p))));
} finally { await loader.close(); }
const save = fx.presetSave("done", { ...fx.defaults().settings, mic: false, music: false, sfx: false, japanese: true });
const expansion = fx.seasonsDefaults(4);
expansion.visited = expansion.firstJourneyDone = true;
expansion.stories.spring = { stage: "river", done: false };

await mkdir(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
const results = [];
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
  await page.goto(`${base}?debug=1`);
  await page.evaluate(({ save, expansion }) => {
    localStorage.clear();
    localStorage.setItem("ms.save.v1", JSON.stringify(save));
    localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
  }, { save, expansion });
  const original = await page.evaluate(() => ({ save: localStorage.getItem("ms.save.v1"), seasons: localStorage.getItem("ms.seasons.v1") }));
  await page.goto(`${base}?e2e=1&debug=1&speed=3`);
  await page.waitForFunction(() => !!window.__ms?.listCheckpoints);
  const list = await page.evaluate(() => window.__ms.listCheckpoints());
  for (const { id, label, stage } of list) {
    if (only && !only.has(id)) continue;
    const before = errors.length;
    await page.evaluate((id) => window.__ms.jumpToCheckpoint(id), id);
    await page.waitForURL(/go=1/);
    let s = null;
    try {
      await page.waitForFunction(() => window.__ms?.state().seasons?.stage === "town", null, { timeout: 45000 });
      // Something to do must appear: an automatic activity, a star, an open drawing or question, or an objective.
      await page.waitForFunction(() => {
        const st = window.__ms.state().seasons;
        const star = st.stories.some((x) => x.star);
        return st.activity || star || window.__ms.game.draw.isOpen || document.querySelector(".ask:not(.hidden)")
          || document.querySelector("[data-test=objective]:not(.hidden)");
      }, null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(1500); // timed-mechanic: let an automatic cinematic or drawing open before the frame
      s = await page.evaluate(() => {
        const st = window.__ms.state().seasons, g = window.__ms.game;
        return { stage: st.stories.find((x) => x.id === st.season)?.stage, season: st.season, month: st.month, activity: st.activity,
          marker: st.stories.find((x) => x.star)?.marker ?? null, objective: document.querySelector("[data-test=objective]:not(.hidden) .en")?.textContent ?? null,
          drawing: g.draw.isOpen, asking: !!document.querySelector(".ask:not(.hidden)"),
          line: document.querySelector(".dialogue:not(.hidden) .en")?.textContent ?? null, canWalk: g.seasons.canWalk,
          sandbox: localStorage.getItem("ms.debug.sandbox") };
      });
    } catch (error) { s = { error: String(error).slice(0, 200) }; }
    await page.screenshot({ path: join(out, `${String(results.length).padStart(2, "0")}-${id}.png`) });
    const ok = !s.error && s.stage === stage && errors.length === before && (s.activity || s.marker || s.drawing || s.asking || s.objective || s.line);
    results.push({ id, label, expected: stage, ok: !!ok, pageErrors: errors.slice(before), ...s });
    console.log(ok ? "OK  " : "FAIL", id.padEnd(28), JSON.stringify(s));
  }
  // Restore through the panel button (the real control) and compare with the original bytes.
  await page.locator("[data-test=debug-checkpoint-restore]").click();
  await page.waitForLoadState("load");
  const restored = await page.evaluate(() => ({ save: localStorage.getItem("ms.save.v1"), seasons: localStorage.getItem("ms.seasons.v1"),
    sandbox: localStorage.getItem("ms.debug.sandbox"), backups: Object.keys(localStorage).filter((k) => k.startsWith("ms.debug.backup")) }));
  const restoreOk = restored.save === original.save && restored.seasons === original.seasons && !restored.sandbox && !restored.backups.length;
  console.log("restore", restoreOk ? "OK (byte-for-byte)" : "FAIL", JSON.stringify({ sandbox: restored.sandbox, backups: restored.backups }));
  await writeFile(join(out, "report-checkpoints.json"), JSON.stringify({ renderer, restoreOk, results }, null, 1));
  console.log("checkpoints", results.filter((r) => r.ok).length, "/", results.length, "ok; restore", restoreOk);
} finally {
  try { await browser?.close(); } finally { await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve())); }
}
