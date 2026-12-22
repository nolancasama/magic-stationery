// World Restored in the place card (2026-12-22): the progress row inside the upper-left
// place card at three window sizes and three progress stages; the objective back at top centre
// (also with teacher settings open); the Magic Pen badge and a toast clear of both.
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/hud-world-shots.mjs <outDir>"
// Serves dist/ itself (4181, or 4281 in a worktree; PREVIEW_PORT overrides). Writes PNGs and report.json.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const out = process.argv[2] ?? ".tmp/hud-world-shots";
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

const measure = () => {
  const rect = (el) => {
    if (!el || el.hidden || getComputedStyle(el).display === "none" || getComputedStyle(el).opacity === "0") return null;
    const r = el.getBoundingClientRect();
    return r.width && r.height ? { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) } : null;
  };
  const hit = (a, b) => !!(a && b && a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t);
  const place = rect(document.querySelector(".hud-place"));
  const world = rect(document.querySelector("[data-test=world-restored]"));
  const objective = rect(document.querySelector(".objective"));
  const pen = rect(document.querySelector(".pen-badge"));
  const buttons = rect(document.querySelector(".hud-buttons"));
  return {
    world: window.__ms.state().worldRestored,
    percentText: document.querySelector("[data-test=world-restored] .world-restored-percent")?.textContent,
    place, worldRow: world, objective, pen,
    worldInPlace: !!(world && place && world.t >= place.t && world.b <= place.b && world.l >= place.l && world.r <= place.r),
    objectiveTop: objective?.t ?? null,
    overlaps: { placeObjective: hit(place, objective), placePen: hit(place, pen), placeButtons: hit(place, buttons) },
    oldTopCentreBar: document.querySelectorAll("#ui > .world-restored").length
  };
};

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
      const row = { size: `${w}x${h}`, stage, ...(await page.evaluate(measure)) };
      report.push(row); console.log(JSON.stringify(row));
      await page.screenshot({ path: `${out}/hud-${stage}-${w}.png` });
      // The Magic Pen badge (shown in levels) must sit below the taller place card.
      await page.evaluate(() => window.__ms.game.hud.showPen(true));
      const pen = { size: `${w}x${h}`, stage, check: "pen", ...(await page.evaluate(measure)) };
      report.push(pen); console.log(JSON.stringify({ size: pen.size, stage, pen: pen.pen, placePen: pen.overlaps.placePen }));
      await page.screenshot({ path: `${out}/hud-pen-${stage}-${w}.png` });
      await page.evaluate(() => window.__ms.game.hud.showPen(false));
      // A toast stays below the objective.
      const toast = await page.evaluate(() => {
        window.__ms.game.hud.say("Come here!", "ここに おいで！", 4000);
        const r = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return { t: Math.round(b.top), b: Math.round(b.bottom) }; };
        return { objective: r(".objective"), toast: r(".toast") };
      });
      const toastRow = { size: `${w}x${h}`, stage, toast, clear: toast.toast.t >= toast.objective.b };
      report.push(toastRow); console.log(JSON.stringify(toastRow));
      if (w === 1366) {
        // Teacher settings open (a modal): objective position unchanged, nothing jumps.
        await page.locator("[data-test=settings]").click();
        await page.waitForTimeout(400); // timed-mechanic: dialog transition.
        const modal = { size: `${w}x${h}`, stage, check: "modal", ...(await page.evaluate(measure)) };
        report.push(modal); console.log(JSON.stringify({ size: modal.size, stage, modal: true, objectiveTop: modal.objectiveTop, place: modal.place }));
        await page.screenshot({ path: `${out}/hud-modal-${stage}-${w}.png` });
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
