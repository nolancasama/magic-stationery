// Automatic white fill evidence (2026-12-20): black-crayon milk, egg, soccer ball and panda, with a blue egg
// and a black apple as controls, staged through the game's own makeItem (drawing mode: flat or 3D as the
// game builds it). Run after a build, inside the machine-wide lock:
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/white-fill-shots.mjs <outDir>"
// Serves dist/ itself (4181; 4281 in a worktree; PREVIEW_PORT overrides).
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const out = path.resolve(process.argv[2] ?? ".tmp/white-fill");
fs.mkdirSync(out, { recursive: true });
const worktree = fs.existsSync(".git") && fs.statSync(".git").isFile();
const port = Number(process.env.PREVIEW_PORT ?? (worktree ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const BLACK = "#263238"; // the palette's black crayon
const line = (p, c = BLACK) => ({ p, c });
const art = (w, h, strokes, fills = []) => ({ w, h, lw: 5, strokes, fills });
const circle = (cx, cy, r, c = BLACK) => line(Array.from({ length: 33 }, (_, i) => [cx + r * Math.cos(i / 32 * Math.PI * 2), cy + r * Math.sin(i / 32 * Math.PI * 2)]).flat().map(Math.round), c);
const items = {
  milk: art(105, 165, [line([12, 52, 51, 10, 93, 51, 92, 152, 13, 153, 12, 52]), line([13, 52, 92, 52]), line([51, 10, 51, 38]), line([30, 90, 75, 90], "#1e88e5")]),
  egg: art(100, 130, [line(Array.from({ length: 33 }, (_, i) => [50 + 40 * Math.cos(i / 32 * Math.PI * 2), 68 + (Math.sin(i / 32 * Math.PI * 2) < 0 ? 58 : 50) * Math.sin(i / 32 * Math.PI * 2)]).flat().map(Math.round))]),
  soccerBall: art(130, 130, [circle(65, 65, 55), line([65, 45, 84, 59, 77, 81, 53, 81, 46, 59, 65, 45]), line([65, 45, 65, 12]), line([84, 59, 115, 50]), line([77, 81, 96, 110]), line([53, 81, 34, 110]), line([46, 59, 15, 50])],
    [{ x: 65, y: 63, c: BLACK }]),
  panda: art(150, 150, [circle(75, 80, 55), circle(35, 32, 16), circle(115, 32, 16), circle(55, 72, 9), circle(95, 72, 9), line([65, 100, 75, 108, 85, 100])],
    [{ x: 35, y: 32, c: BLACK }, { x: 115, y: 32, c: BLACK }, { x: 55, y: 72, c: BLACK }, { x: 95, y: 72, c: BLACK }]),
  "egg-blue": art(100, 130, [line(Array.from({ length: 33 }, (_, i) => [50 + 40 * Math.cos(i / 32 * Math.PI * 2), 68 + 52 * Math.sin(i / 32 * Math.PI * 2)]).flat().map(Math.round), "#1e88e5")]),
  "apple-black": art(120, 120, [circle(60, 66, 48), line([60, 18, 64, 4])])
};
const word = (k) => k.split("-")[0];

const server = spawn(process.execPath, [path.resolve("node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore" });
const report = { renderer: null, shots: [] };
try {
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* not up yet */ }
    if (i > 60) throw new Error("preview did not start");
    await new Promise((r) => setTimeout(r, 300));
  }
  const browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  await page.goto(`${base}?e2e=1&scene=market`);
  await page.waitForFunction(() => window.__ms?.game?.area === "market" && window.__ms.game.room?.slots, null, { timeout: 30000 });
  report.renderer = await page.evaluate(() => {
    const gl = window.__ms.game.engine.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", report.renderer);
  await page.evaluate(() => window.__ms.game.hud.setVisible(false));
  for (const [key, drawing] of Object.entries(items)) {
    const placed = await page.evaluate(([w, d, k]) => {
      const g = window.__ms.game;
      window.__wf?.root.removeFromParent();
      const m = g.makeItem(w, 0, d, null);
      m.root.name = `white-fill-${k}`;
      m.root.position.set(0, 6, 0);
      if (m.fx?.uSway) m.fx.uSway.value = 0;
      g.room.scene.add(m.root);
      window.__wf = m;
      m.root.updateWorldMatrix(true, true);
      let minY = Infinity, maxY = -Infinity, volume = false;
      m.root.traverseVisible((n) => {
        if (n.userData.drawnVolume) volume = true;
        const pos = n.geometry?.getAttribute("position");
        if (!pos) return;
        const p = m.root.position.clone();
        for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(n.matrixWorld); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
      });
      return { cy: (minY + maxY) / 2, h: maxY - minY, volume };
    }, [word(key), drawing, key]);
    const d = Math.max(0.7, placed.h * 2.4);
    for (const [angle, dx, dy, dz] of [["front", 0, 0, 1], ["elevated", 0.6, 0.7, 0.7]]) {
      await page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [{ x: d * dx, y: placed.cy + d * dy, z: d * dz }, { x: 0, y: placed.cy, z: 0 }]);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
      await page.screenshot({ path: path.join(out, `${key}-${angle}.png`), clip: { x: 383, y: 84, width: 600, height: 600 } });
      report.shots.push({ key, angle, volume: placed.volume });
    }
  }
  await browser.close();
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
} finally {
  server.kill();
}
