// The redesigned town zoo, both front-right gates, and the kite view (nothing in the way).
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-zoo-shots.mjs"
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const out = ".ai/pg-shots/zoo";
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
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => { document.querySelector(".dbg").hidden = true; window.__ms.game.objective(null); });
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
  const focus = async (pos, look) => {
    await page.evaluate(([pos, look]) => { const g = window.__ms.game; g.setTownMap(true); g.engine.focus(pos, look, true); }, [pos, look]);
    await page.waitForTimeout(400);
  };
  const stand = async (x, z) => {
    await page.evaluate(([x, z]) => { const g = window.__ms.game; g.setTownMap(false); g.player.stop(); g.player.place(x, z, Math.PI); }, [x, z]);
    await page.waitForTimeout(900);
  };
  await page.evaluate(() => window.__ms.game.setTownMap(true));
  await page.waitForTimeout(600);
  await shot("01-map");
  await focus({ x: -14.3, y: 14, z: 2 }, { x: -14.3, y: 0, z: -12.5 });
  await shot("02-town-zoo-overview");
  await stand(-5.8, -6.6);
  await shot("03-town-gate-follow");
  await stand(-21.4, -1.5);
  await shot("04-from-kite-meadow");
  const kite = { pos: { x: -21.4, y: 1.35, z: 1.9 }, look: { x: -21.4, y: 4.3, z: -4.2 } };
  await focus(kite.pos, kite.look);
  await shot("05-kite-view-sky");
  // Into the playable zoo by the gate, and the gate itself.
  await page.evaluate(() => window.__ms.clickPlace("zoo"));
  await page.waitForFunction(() => window.__ms.state().area === "zoo", null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  await shot("06-zoo-entry");
  await page.evaluate(() => { const g = window.__ms.game; g.focus(g.zoo.views.overview, true); });
  await page.waitForTimeout(500);
  await shot("07-zoo-overview-gate");
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
}
