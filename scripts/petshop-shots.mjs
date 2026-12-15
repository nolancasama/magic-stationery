// Pet Shop (2026-12-14): the shop row before and after it opens, the roof cat on the new roof,
// the street door, and the free-walk interior with Mrs. Neko at the counter.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/petshop-shots.mjs"
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const out = ".ai/pg-shots/petshop";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
try {
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));

  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  const row = [[-16.4, 5.2, 13.5], [-16.4, 1.6, 2.7]];
  // 2026-12-15: the Pet Shop stands from the start (grey, locked) — mid-game, before the festival.
  await page.locator("[data-test=debug]").getByRole("button", { name: "Middle done (gym not started)", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().area === "town", null, { timeout: 30000 });
  await page.evaluate(() => { document.querySelector(".dbg").style.display = "none"; window.__ms.game.objective(null); });
  await page.evaluate(({ pos, look }) => {
    const { game } = window.__ms, point = ([x, y, z]) => ({ x, y, z });
    game.setTownMap(true); game.hud.setDiscoveries([]);
    game.engine.focus(point(pos), point(look), true);
  }, { pos: row[0], look: row[1] });
  await page.waitForFunction(() => {
    const { engine } = window.__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.05 && engine.camLook.distanceTo(engine.goalLook) < 0.05;
  });
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(out, "00-row-mid-game.png") });
  const early = await page.evaluate(() => ({ open: window.__ms.state().town?.petShopOpen, labels: [...document.querySelectorAll(".place-label, [data-test=place-label]")].map((e) => e.textContent) }));
  await page.evaluate(() => { window.__ms.game.setTownMap(false); document.querySelector(".dbg").style.display = ""; });
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => {
    document.querySelector(".dbg").hidden = true;
    window.__ms.game.objective(null);
    window.__ms.game.save.settings.mic = false;
  });
  const focus = (pos, look) => page.evaluate(({ pos, look }) => {
    const { game } = window.__ms;
    if (game.area === "town") { game.setTownMap(true); game.hud.setDiscoveries([]); }
    const point = ([x, y, z]) => ({ x, y, z });
    game.engine.focus(point(pos), point(look), true);
  }, { pos, look });
  const shot = async (name) => {
    await page.waitForFunction(() => {
      const { engine } = window.__ms.game;
      return engine.camPos.distanceTo(engine.goalPos) < 0.05 &&
        engine.camLook.distanceTo(engine.goalLook) < 0.05;
    });
    await page.waitForTimeout(250);
    await page.screenshot({ path: join(out, `${name}.png`) });
  };
  const roof = [[-13.6, 5.6, 9.4], [-14.6, 2.9, 2.7]];

  // Closed: festival done, cat not found yet. The same building, still grey and locked (no bakery any more).
  await page.evaluate(() => window.__ms.game.enterTown(null));
  await focus(...row);
  await shot("01-row-closed");
  const closed = await page.evaluate(() => ({ open: window.__ms.state().town.petShopOpen }));

  // Open: the cat is home.
  await page.evaluate(() => {
    const g = window.__ms.game;
    g.save.postgame.cat = { restored: true, art: { w: 120, h: 120, lw: 9, strokes: [
      { c: "#222222", p: [30, 100, 30, 50, 40, 30, 50, 50, 70, 50, 80, 30, 90, 50, 90, 100, 30, 100] },
      { c: "#222222", p: [90, 90, 110, 70, 112, 50] }
    ] } };
    g.enterTown(null);
  });
  await page.waitForTimeout(500);
  await focus(...row);
  await shot("02-row-open");
  await focus(...roof);
  await shot("03-roof-cat");
  const cat = await page.evaluate(() => window.__ms.postgame.cat());
  await focus([-16.4, 2.4, 9.0], [-16.4, 1.4, 4.4]);
  await shot("04-street-door-windows");
  const open = await page.evaluate(() => ({ open: window.__ms.state().town.petShopOpen }));

  // Inside: the welcome line, then free walk.
  await page.evaluate(() => window.__ms.clickPlace("pets"));
  await page.waitForFunction(() => window.__ms.state().area === "pets", null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, "05-welcome.png") });
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  for (let i = 0; i < 20 && await next.isVisible(); i++) { await next.click().catch(() => {}); await page.waitForTimeout(300); }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, "06-interior-free-walk.png") });
  await focus([0, 3.2, 7.5], [-1.2, 0.8, -1.2]);
  await shot("07-interior-plots");

  // Back out, then the Bookstore is unchanged.
  await page.evaluate(() => window.__ms.game.enterTown("pets"));
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, "08-back-in-town.png") });
  console.log(JSON.stringify({ early, closed, open, cat }));
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`Wrote 8 screenshots to ${out}`);
} finally {
  try {
    await browser?.close();
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
