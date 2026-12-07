// 2026-12-07 visual regression views of earlier fixes (zoo entrance/signs, slide and grass, ground tiers,
// Toy Store window and plush stand) at 1366x768, posed cameras, two frames apart to catch flicker.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/regress-shots.mjs .ai/y-shots/regress"
import { chromium, expect } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { presetSave } from "../src/game/debug.ts";
import { defaults } from "../src/game/save.ts";

const out = process.argv[2] ?? ".ai/y-shots/regress";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;

// [name, camera position, look-at] in town metres (townLayout.ts: zoo gate x -5.8 z -9.2, slide -12/-4.4, toys -22.9/2.6).
const VIEWS = [
  ["zoo-gate-close", [-4.6, 2.2, -5.4], [-5.8, 1.6, -9.2]],
  ["zoo-gate-low-angle", [-8.5, 0.8, -6.2], [-5.8, 1.8, -9.2]],
  ["slide-close", [-9.6, 2.0, -1.6], [-12.0, 0.6, -4.4]],
  ["slide-grazing", [-6.5, 0.9, -3.8], [-12.0, 0.2, -4.4]],
  ["grass-pavement-edge", [-3.0, 1.2, 1.8], [-8.0, 0.0, 0.4]],
  ["toys-window", [-21.0, 1.8, 8.2], [-22.9, 1.4, 4.3]],
  ["toys-window-oblique", [-17.8, 1.6, 6.8], [-22.9, 1.3, 4.3]],
  ["map-overhead", [-6.0, 44.0, 6.0], [-6.0, 0.0, -2.0]]
];

await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
try {
  if (await (await fetch(base)).text() !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(60_000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false });
  await page.addInitScript((s) => { localStorage.setItem("ms.save.v1", JSON.stringify(s)); }, save);
  await page.goto(`${base}?e2e=1&speed=3`);
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const { game, state } = window.__ms;
    return state().area === "town" && state().waiting === "place" && !game.scripting;
  }), { timeout: 60_000 }).toBe(true);
  await page.evaluate(() => { const p = window.__ms.game.player; p.stop(); p.place(2, 6); });

  for (const [name, pos, look] of VIEWS) {
    await page.evaluate(([pos, look]) => {
      const g = window.__ms.game;
      g.setTownMap(false);
      const v = (a) => g.engine.camera.position.clone().set(a[0], a[1], a[2]);
      g.townView = { pos: v(pos), look: v(look) };
      g.engine.focus(v(pos), v(look), true);
    }, [pos, look]);
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(out, `${name}-a.png`) });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    await page.screenshot({ path: join(out, `${name}-b.png`) });
  }

  // Inside the Toy Store: the stepped plush stand.
  await page.goto(`${base}?e2e=1&scene=toys&fill=1`);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: join(out, "toys-inside-a.png") });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: join(out, "toys-inside-b.png") });
  console.log(`errors: ${JSON.stringify(errors)}`);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
