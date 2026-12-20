// School front evidence (2026-12-20): the Classroom label centred on the entrance and the tower
// clock showing the classroom's time, from several player spots and window sizes.
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/school-front-shots.mjs <outDir> [preset=Game finished]"
// Serves dist/ itself (4181, or PREVIEW_PORT). Writes PNGs and report.json.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const args = process.argv.slice(2);
const out = args.find((a) => !a.includes("=")) ?? ".tmp/school-front";
const preset = (args.find((a) => a.startsWith("preset=")) ?? "preset=Game finished").slice(7);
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

const SPOTS = { yard: [6.5, -4.5], left: [1.5, -5.5], right: [10.5, -5.2], gate: [5.2, -7.2], far: [5.2, -1.5], door: [5.2, -8.3] };
const SIZES = [[1366, 768], [1024, 640], [800, 560]];
const report = [];
try {
  await ready();
  const browser = await chromium.launch({ channel: "chromium" });
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    if (w === 1366) console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
    }));
    await page.goto(base + "?e2e=1&debug=1&go=1&speed=1");
    await page.locator("[data-test=debug]").getByRole("button", { name: preset, exact: true }).click();
    await page.locator(".dbg-head").click();
    await page.waitForFunction(() => window.__ms?.state().area === "town", null, { timeout: 30000 });
    await page.waitForTimeout(1500); // timed-mechanic: arrival camera settles.
    for (const [name, at] of Object.entries(SPOTS)) {
      await page.evaluate(([x, z]) => window.__ms.game.player.place(x, z, Math.PI), at);
      await page.waitForTimeout(1400); // timed-mechanic: follow-camera damping.
      const m = await page.evaluate(() => {
        const g = window.__ms.game;
        const el = [...document.querySelectorAll(".place-label")].find((e) => e.textContent.startsWith("Classroom"));
        const r = el.getBoundingClientRect();
        const door = g.town.places.school.door;
        const V = g.town.places.school.label.constructor;
        const doorScreen = g.engine.toScreen(new V(door.x, 1.0, -9.0));
        const clockC = g.engine.toScreen(new V(door.x, 5.55, -9.74));
        const clockTop = g.engine.toScreen(new V(door.x, 6.05, -9.74));
        const clockR = Math.abs(clockC.y - clockTop.y);
        const lbl = { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        const overlapClock = lbl.right > clockC.x - clockR && lbl.left < clockC.x + clockR && lbl.bottom > clockC.y - clockR && lbl.top < clockC.y + clockR;
        return {
          visible: getComputedStyle(el).visibility !== "hidden",
          labelX: Math.round(r.left + r.width / 2), doorX: Math.round(doorScreen.x),
          dx: Math.round(r.left + r.width / 2 - doorScreen.x),
          label: { top: Math.round(r.top), bottom: Math.round(r.bottom), w: Math.round(r.width) },
          clock: { x: Math.round(clockC.x), y: Math.round(clockC.y), r: Math.round(clockR) },
          overlapClock,
          hands: g.town.schoolClockState
        };
      });
      const row = { size: `${w}x${h}`, spot: name, ...m };
      report.push(row);
      console.log(JSON.stringify(row));
      await page.screenshot({ path: `${out}/${w}-${name}.png` });
    }
    await page.close();
  }
  await browser.close();
  fs.writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 2));
} finally {
  server.kill();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
}
