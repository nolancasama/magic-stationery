// dv3 evidence (2026-12-20): the World Restored bar at three window sizes and three progress
// stages (no overlap with the objective or the HUD buttons), and the Pet Shop exterior locked
// (before the festival) and open (after it).
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/dv3-shots.mjs <outDir>"
// Serves dist/ itself (4181, or 4281 in a worktree; PREVIEW_PORT overrides). Writes PNGs and report.json.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const out = process.argv[2] ?? ".tmp/dv3-shots";
fs.mkdirSync(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (fs.statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { shell: true, stdio: "ignore" });
const ready = async () => {
  for (let i = 0; i < 60; i++) {
    try { if ((await fetch(base)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("preview did not start");
};

const PRESETS = { middle: "Middle done (gym not started)", festival: "Festival ready (gym's last step)", done: "Game finished" };
const SIZES = [[1366, 768], [1024, 640], [800, 560]];
const report = [];

async function load(page, preset) {
  await page.goto(base + "?e2e=1&debug=1&go=1&speed=1");
  await page.locator("[data-test=debug]").getByRole("button", { name: preset, exact: true }).click();
  await page.locator(".dbg-head").click();
  await page.waitForFunction(() => window.__ms?.state().area === "town", null, { timeout: 30000 });
  await page.waitForTimeout(1500); // timed-mechanic: arrival camera settles.
}

try {
  await ready();
  const browser = await chromium.launch({ channel: "chromium" });
  for (const [w, h] of SIZES) {
    for (const [stage, preset] of Object.entries(PRESETS)) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
      if (w === 1366 && stage === "middle") console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
        const gl = document.createElement("canvas").getContext("webgl2");
        const ext = gl?.getExtension("WEBGL_debug_renderer_info");
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
      }));
      await load(page, preset);
      const m = await page.evaluate(() => {
        const rect = (el) => { if (!el || el.hidden || getComputedStyle(el).display === "none") return null; const r = el.getBoundingClientRect(); return r.width && r.height ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } : null; };
        const bar = document.querySelector("[data-test=world-restored]");
        const barR = rect(bar);
        const others = [...document.querySelectorAll(".objective, .hud-buttons button, .hud button, .place-name, .pen-button")]
          .filter((e) => e !== bar && !bar.contains(e)).map((e) => ({ cls: e.className, r: rect(e) })).filter((o) => o.r);
        const hit = (a, b) => a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
        return {
          world: window.__ms.state().worldRestored,
          percentText: bar?.querySelector(".world-restored-percent")?.textContent,
          bar: barR,
          overlaps: barR ? others.filter((o) => hit(barR, o.r)).map((o) => o.cls) : [],
          objective: rect(document.querySelector(".objective"))
        };
      });
      const row = { size: `${w}x${h}`, stage, ...m };
      report.push(row);
      console.log(JSON.stringify(row));
      await page.screenshot({ path: `${out}/bar-${stage}-${w}.png` });
      // A toast (e.g. "Come here!") must sit clear of the objective under the bar.
      const toast = await page.evaluate(() => {
        window.__ms.game.hud.say("Come here!", "ここに おいで！", 4000);
        const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom) }; };
        return { objective: r(".objective"), toast: r(".toast") };
      });
      const toastRow = { size: `${w}x${h}`, stage, toast, clear: toast.toast.t >= toast.objective.b };
      report.push(toastRow);
      console.log(JSON.stringify(toastRow));
      await page.waitForTimeout(350); // timed-mechanic: toast fade-in.
      await page.screenshot({ path: `${out}/toast-${stage}-${w}.png` });

      if (w === 1366 && stage !== "middle") {
        // Pet Shop exterior from 3 m in front of its door, facing it.
        const shop = await page.evaluate(() => {
          const g = window.__ms.game;
          const p = g.town.places.pets;
          const c = p.group.getWorldPosition(p.label.clone());
          let dx = p.door.x - c.x, dz = p.door.z - c.z;
          const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
          g.player.place(p.door.x + dx * 3, p.door.z + dz * 3, Math.atan2(-dx, -dz));
          return { door: p.door, open: g.town.petShopOpen };
        });
        await page.waitForTimeout(1600); // timed-mechanic: follow-camera damping.
        const label = await page.evaluate(() => [...document.querySelectorAll(".place-label")].find((e) => e.textContent.startsWith("Pet Shop"))?.textContent ?? null);
        const row2 = { stage, petShop: { ...shop, label } };
        report.push(row2);
        console.log(JSON.stringify(row2));
        await page.screenshot({ path: `${out}/petshop-${stage}.png` });
      }
      await page.close();
    }
  }
  await browser.close();
  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
} finally {
  server.kill();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
}
