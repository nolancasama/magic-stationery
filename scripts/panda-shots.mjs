// Panda garden evidence (2026-12-20): drawn pandas (black-crayon art) and model pandas, from the habitat view and
// a low visitor view, four frames 2.5 s apart while they live. Run after a build, inside the machine-wide lock:
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/panda-shots.mjs <outDir>"
// Serves dist/ itself (4181; 4281 in a worktree; PREVIEW_PORT overrides). Writes PNGs and report.json.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? ".tmp/panda-shots");
fs.mkdirSync(out, { recursive: true });
const worktree = fs.existsSync(".git") && fs.statSync(".git").isFile();
const port = Number(process.env.PREVIEW_PORT ?? (worktree ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const K = "#263238";
const circle = (cx, cy, r) => ({ c: K, p: Array.from({ length: 33 }, (_, i) => [cx + r * Math.cos(i / 32 * Math.PI * 2), cy + r * Math.sin(i / 32 * Math.PI * 2)]).flat().map(Math.round) });
const panda = { w: 150, h: 160, lw: 5, strokes: [circle(75, 60, 42), circle(40, 24, 14), circle(110, 24, 14), circle(75, 125, 32), { c: K, p: [50, 150, 50, 158] }, { c: K, p: [100, 150, 100, 158] }],
  fills: [{ x: 40, y: 24, c: K }, { x: 110, y: 24, c: K }] };
const slots = (keys) => Object.fromEntries(keys.map((key) => [key, { tints: Array(8).fill(null) }]));
const save = {
  v: 1, started: true,
  store: { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: slots(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"]) },
  school: { steps: ["arrive", "desks", "clock", "time", "letters", "bell"], slots: slots(["desks", "chairs"]), glyphs: {} },
  zoo: { steps: ["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"], slots: slots(["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"]) },
  market: { steps: ["greet", "apples", "oranges", "vegetables", "fridge", "shopping"], slots: slots(["apples", "oranges", "tomatoes", "carrots", "milk", "eggs"]) },
  gym: { steps: [], slots: slots(["soccerBalls", "basketballs", "hoops", "rackets", "bats"]) },
  settings: { mic: false, help: "normal", japanese: true, slowVoice: false, music: false, sfx: false, touchpadPen: false }
};
save.zoo.slots.pandas.arts = [panda];
save.zoo.slots.pandas.src = Array(8).fill(0);

const server = spawn(process.execPath, [path.resolve("node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
const report = { renderer: null, frames: [] };
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* not up yet */ }
    if (i > 60) throw new Error("preview did not start");
    await new Promise((r) => setTimeout(r, 300));
  }
  const browser = await chromium.launch({ channel: "chromium" });
  for (const mode of ["drawing", "models"]) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
    await page.addInitScript((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
    await page.goto(`${base}?e2e=1&scene=zoo${mode === "models" ? "&models" : ""}`);
    await page.waitForFunction(() => window.__ms?.game?.area === "zoo" && window.__ms.game.room?.slots?.pandas?.items.some((i) => i.root.visible && i.root.parent), null, { timeout: 30000 });
    if (!report.renderer) {
      report.renderer = await page.evaluate(() => {
        const gl = window.__ms.game.engine.renderer.getContext();
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "not available";
      });
      console.log("[WebGL UNMASKED_RENDERER]", report.renderer);
    }
    await page.evaluate(() => window.__ms.game.hud.setVisible(false));
    const views = { habitat: [[8.0, 4.8, 4.2], [8.0, 0.6, -5.2]], low: [[8.0, 1.6, -0.6], [8.0, 0.9, -5.4]] };
    for (let f = 0; f < 4; f++) {
      for (const [name, [pos, look]] of Object.entries(views)) {
        await page.evaluate(([p, l]) => window.__ms.game.focus({ pos: { x: p[0], y: p[1], z: p[2] }, look: { x: l[0], y: l[1], z: l[2] } }, true), [pos, look]);
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
        const m = await page.evaluate(() => window.__ms.game.room.slots.pandas.items.filter((i) => i.root.visible && i.root.parent).map((i) => {
          i.root.updateWorldMatrix(true, true);
          let minY = Infinity, maxY = -Infinity;
          i.root.traverseVisible((n) => {
            const pos = n.geometry?.getAttribute("position");
            if (!pos || n.userData.shadow || n.material?.transparent && n.geometry.type === "CircleGeometry") return;
            const p = i.root.position.clone();
            for (let k = 0; k < pos.count; k++) { p.fromBufferAttribute(pos, k).applyMatrix4(n.matrixWorld); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
          });
          return { x: +i.root.position.x.toFixed(2), z: +i.root.position.z.toFixed(2), minY: +minY.toFixed(3), h: +(maxY - minY).toFixed(2) };
        }));
        report.frames.push({ mode, frame: f, view: name, pandas: m });
        console.log(mode, f, name, JSON.stringify(m));
        await page.screenshot({ path: path.join(out, `${mode}-${name}-${f}.png`) });
      }
      await page.waitForTimeout(2500); // timed-mechanic: let the pandas walk between frames.
    }
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
} finally {
  server.kill();
}
