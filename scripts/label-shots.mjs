// Screenshot pass for the town labels (SCHOOL above all) and the "…" approach bubble.
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/label-shots.mjs <outDir>"
// Serves dist/ itself on port 4181 (vite preview, strict port) and stops it at the end.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const [out = ".tmp/label-shots"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 4181;
const base = `http://127.0.0.1:${port}/`;
const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { shell: true, stdio: "ignore" });
const ready = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("preview did not start");
};

const SPOTS = { spawn: null, street: [-2, 5.4], shops: [-8.1, 5.6], market: [8.4, 5.6], yard: [6.5, -4.5], gate: [5.2, -7.2], door: [5.2, -8.3], gym: [13, -6.6], west: [-2, -8.8] };
const SIZES = [[1366, 768], [1024, 640], [800, 560]];

try {
  await ready();
  const browser = await chromium.launch({ channel: "chromium" });
  const errors = [];
  for (const [w, h] of SIZES) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
    page.on("pageerror", (e) => errors.push(e.message));
    if (w === 1366) console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
      const gl = document.createElement("canvas").getContext("webgl2");
      const ext = gl?.getExtension("WEBGL_debug_renderer_info");
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
    }));
    await page.goto(base + "?e2e=1&debug=1&go=1&speed=1");
    await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
    await page.locator(".dbg-head").click();
    await page.waitForFunction(() => window.__ms?.state().area === "town" && window.__ms.state().waiting === "place", null, { timeout: 30000 });
    // timed-mechanic: arrival camera settles.
    await page.waitForTimeout(1500);
    for (const [name, at] of Object.entries(SPOTS)) {
      if (w !== 1366 && !["spawn", "yard", "gate", "door"].includes(name)) continue;
      if (at) await page.evaluate(([x, z]) => window.__ms.game.player.place(x, z, Math.PI), at);
      // timed-mechanic: follow-camera damping after placing the player.
      await page.waitForTimeout(1400);
      const school = await page.evaluate(() => {
        const el = [...document.querySelectorAll(".place-label")].find((e) => e.textContent.startsWith("Classroom"));
        const r = el.getBoundingClientRect();
        return { visible: getComputedStyle(el).visibility !== "hidden", top: Math.round(r.top), bottom: Math.round(r.bottom), x: Math.round(r.left + r.width / 2) };
      });
      console.log(`${w}x${h} ${name} school label`, JSON.stringify(school));
      await page.screenshot({ path: `${out}/${w}-${name}.png` });
    }
    if (w === 1366) {
      await page.click("[data-test=map]");
      await page.waitForTimeout(1800); // timed-mechanic: map camera transition
      await page.screenshot({ path: `${out}/${w}-map.png` });
      await page.click("[data-test=map]");
      await page.waitForTimeout(1200);
      // The approach bubble: click a stroller from a few metres away.
      await page.evaluate(() => { window.__ms.game.save.settings.mic = false; });
      const who = (await page.evaluate(() => window.__ms.game.afterTalkState.available))[0];
      await page.evaluate((id) => {
        const g = window.__ms.game;
        const c = g.cast[id];
        const [x, z] = g.town.nav.nearestFree(c.position.x + 1.8, c.position.z + 4);
        g.player.place(x, z);
      }, who);
      await page.waitForTimeout(1300);
      const p = await page.evaluate((id) => {
        const g = window.__ms.game;
        return g.engine.toScreen(g.cast[id].position.clone().setY(1.0));
      }, who);
      await page.mouse.click(p.x, p.y);
      await page.waitForTimeout(250);
      console.log("approach", who, JSON.stringify(await page.evaluate(() => window.__ms.game.afterTalkState.phase)));
      await page.screenshot({ path: `${out}/approach-click.png` });
      await page.waitForTimeout(900);
      await page.screenshot({ path: `${out}/approach-walk.png` });
    }
    await page.close();
  }
  console.log(errors.length ? "page errors: " + errors.join(" | ") : "no page errors");
  await browser.close();
} finally {
  server.kill();
  spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { shell: true, stdio: "ignore" });
}
