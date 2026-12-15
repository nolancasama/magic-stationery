// Postgame town activities (flowers, cat, bus): rendered evidence with the real follow camera.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-acts-shots.mjs"
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const out = ".ai/pg-shots/acts";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });

// Child-like sample art (clearly sample data): a black cat, a pink flower, a blue bus side.
const ring = (cx, cy, r, n = 18) => Array.from({ length: n + 1 }, (_, i) => [Math.round(cx + r * Math.cos(i / n * 6.283)), Math.round(cy + r * Math.sin(i / n * 6.283))]).flat();
const CAT = { w: 180, h: 200, lw: 9, strokes: [
  { c: "#212121", p: ring(90, 70, 45) }, { c: "#212121", p: [55, 40, 50, 0, 80, 28] }, { c: "#212121", p: [100, 28, 130, 0, 125, 40] },
  { c: "#212121", p: ring(90, 150, 50) }, { c: "#212121", p: [140, 160, 172, 120, 165, 95] },
  { c: "#fdd835", p: ring(72, 65, 6, 8) }, { c: "#fdd835", p: ring(108, 65, 6, 8) }, { c: "#e91e63", p: [84, 88, 90, 94, 96, 88] }
], fills: [{ x: 90, y: 150, c: "#212121" }, { x: 90, y: 100, c: "#212121" }] };
const FLOWER = { w: 140, h: 140, lw: 9, strokes: [
  ...[0, 1, 2, 3, 4].map((k) => ({ c: "#ec407a", p: ring(70 + 38 * Math.cos(k * 1.2566), 70 + 38 * Math.sin(k * 1.2566), 24, 12) })),
  { c: "#fbc02d", p: ring(70, 70, 18, 12) }
], fills: [{ x: 70, y: 70, c: "#fff176" }] };
const BUS = { w: 420, h: 170, lw: 9, strokes: [
  { c: "#1e88e5", p: [10, 20, 410, 20, 410, 160, 10, 160, 10, 20] },
  { c: "#43a047", p: [40, 120, 110, 60, 180, 120] }, { c: "#fdd835", p: ring(300, 80, 34) },
  { c: "#e53935", p: [220, 140, 260, 100, 300, 140, 340, 100, 380, 140] }
], fills: [{ x: 300, y: 80, c: "#fff59d" }] };

let browser;
try {
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => { document.querySelector(".dbg").hidden = true; window.__ms.game.objective(null); });

  /** Put the save in a state and rebuild the town from it. */
  const setState = (fn, arg) => page.evaluate(([src, arg]) => {
    const g = window.__ms.game;
    new Function("pg", "arg", src)(g.save.postgame, arg);
    g.enterRoom("books", true);
    g.enterTown("books");
  }, [fn.toString().replace(/^[^{]*{|}$/g, ""), arg]);
  const stand = async (x, z) => {
    await page.evaluate(([x, z]) => { const g = window.__ms.game; g.setTownMap(false); g.player.stop(); g.player.place(x, z, Math.PI); }, [x, z]);
    await page.waitForTimeout(400);
    await page.waitForFunction(() => { const { engine } = window.__ms.game; return engine.camPos.distanceTo(engine.goalPos) < 0.05; });
  };
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });

  // The Pet Shop building grey (2026-12-15: it replaces the bakery and the cat house from the start), then the cat
  // on its roof from three follow positions.
  await stand(-14.6, 5.8);
  await shot("01-cat-house-grey");
  await setState(function () { pg.pets.cat = { art: arg, released: true }; }, CAT);
  for (const [n, x] of [["02-cat-roof-left", -16.5], ["03-cat-roof-centre", -14.6], ["04-cat-roof-right", -12.2]]) {
    await stand(x, 5.8);
    await shot(n);
  }
  await page.evaluate(() => { const g = window.__ms.game; g.setTownMap(true); g.engine.focus({ x: -14.2, y: 4.6, z: 9.8 }, { x: -14.2, y: 2.4, z: 3.0 }, true); });
  await page.waitForTimeout(500);
  await shot("05-cat-roof-close");
  console.log("cat", JSON.stringify(await page.evaluate(() => window.__ms.postgame.pets())));

  // One coloured bed with the child's flowers beside a grey bed.
  await setState(function () { pg.flowers.designs = [arg]; pg.flowers.beds[0] = 0; }, FLOWER);
  await page.evaluate(() => window.__ms.game.town.setSpotRestored("bed0", true));
  await page.evaluate(() => { const g = window.__ms.game; g.setTownMap(true); g.engine.focus({ x: -10.6, y: 2.6, z: 8.2 }, { x: -11.0, y: 0.5, z: 4.4 }, true); });
  await page.waitForTimeout(600);
  await shot("06-bed-coloured-flowers");
  await page.waitForTimeout(700);
  await shot("07-bed-flowers-sway");
  await stand(4.2, 5.3);
  await shot("08-grey-bed-unfinished");

  // Grey bus stop, then a designed bus arriving from the right and dropping Mr. Sato.
  await stand(3.0, 9.6);
  await shot("09-bus-stop-grey");
  await setState(function () { pg.bus.art = arg; pg.bus.restored = true; pg.bus.passenger = "away"; }, BUS);
  await page.evaluate(() => window.__ms.game.town.setSpotRestored("busStop", true));
  await stand(1.6, 9.7);
  await page.evaluate(() => window.__ms.postgame.bus.soon());
  await page.waitForFunction(() => { const s = window.__ms.postgame.bus.state(); return s.phase === "arriving" && s.x < 15; }, null, { timeout: 30000 });
  await shot("10-bus-arriving-from-right");
  await page.waitForFunction(() => window.__ms.postgame.bus.state().exchange === "walking", null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await shot("11-bus-door-open-passenger-exits");
  await page.waitForFunction(() => window.__ms.postgame.bus.state().exchange === "done", null, { timeout: 30000 });
  await page.waitForTimeout(400);
  await shot("12-passenger-seated-bus-leaving");
  await page.waitForFunction(() => window.__ms.postgame.bus.state().phase === "gone", null, { timeout: 30000 });
  await page.evaluate(() => window.__ms.postgame.bus.soon());
  await page.waitForFunction(() => window.__ms.postgame.bus.state().exchange === "walking", null, { timeout: 40000 });
  await page.waitForTimeout(500);
  await shot("13-passenger-boarding");
  await page.waitForFunction(() => window.__ms.postgame.bus.state().phase === "gone", null, { timeout: 40000 });
  await shot("14-bus-stop-restored");
  await page.evaluate(() => { const g = window.__ms.game; g.setTownMap(true); g.engine.focus({ x: 14, y: 3.2, z: 16 }, { x: 8, y: 1.2, z: 8 }, true); });
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
}
