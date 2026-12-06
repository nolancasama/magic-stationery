// node tests/support/test-lock.mjs -- "npm run build && node scripts/toys25d-shots.mjs [outDir]"
// The 2.5D shelf car and flat stuffed-animal pictures, plus empty/full stepped stand. Output: .ai/r-shots/toys/.
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const out = process.argv[2] ?? ".ai/r-shots/toys";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;

const loop = (points) => points.concat(points.slice(0, 2));
const stroke = (c, p, w) => (w ? { c, p, w } : { c, p });
/** A wedge "rocket" car with a fin: not a box with a cabin. */
const rocketCar = { w: 400, h: 200, lw: 8, strokes: [
  stroke("#1e88e5", loop([20, 150, 60, 90, 150, 70, 210, 20, 240, 70, 380, 120, 390, 150])),
  stroke("#fdd835", [120, 110, 300, 120], 10),
  stroke("#e53935", [170, 95, 190, 95, 200, 110, 180, 120, 170, 95])
] };
/** A plain round car with a big window: the ordinary case. */
const roundCar = { w: 400, h: 200, lw: 8, strokes: [
  stroke("#43a047", loop([30, 160, 40, 110, 120, 100, 160, 40, 280, 40, 320, 100, 380, 110, 380, 160])),
  stroke("#29b6f6", loop([180, 55, 270, 55, 300, 100, 175, 100]))
] };
/** A rabbit with long ears and a round tail. */
const rabbit = { w: 300, h: 300, lw: 8, strokes: [
  stroke("#8e24aa", [150, 120, 205, 135, 225, 185, 210, 245, 150, 265, 90, 245, 75, 185, 95, 135, 150, 120]),
  stroke("#8e24aa", [115, 130, 100, 50, 115, 20, 135, 50, 140, 122]),
  stroke("#8e24aa", [165, 122, 170, 50, 190, 22, 203, 55, 190, 135]),
  stroke("#8e24aa", [220, 230, 255, 220, 268, 240, 250, 258, 218, 250]),
  stroke("#263238", [125, 175, 128, 178]), stroke("#263238", [175, 175, 178, 178]), stroke("#ec407a", [140, 200, 150, 207, 160, 200])
] };
const designs = {
  car: [{ creation: "body", art: rocketCar, color: "#90caf9" }, { creation: "body", art: roundCar, color: "#ffcc80" }],
  plush: ["#f3e5f5", "#fff9c4", "#e1f5fe", "#ffe0b2"].map((color) => ({ creation: "body", art: rabbit, color }))
};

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
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => window.__ms.game.travelTo("toys"));
  // The finished-game preset leaves the Toy Store unplayed: click through Mr. Tomo's greeting first.
  for (let i = 0; i < 60; i++) {
    const s = await page.evaluate(() => ({ area: window.__ms.game.area, waiting: window.__ms.state().waiting }));
    if (s.area === "toys" && s.waiting) break;
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await next.isVisible().catch(() => false)) await next.click({ timeout: 800 }).catch(() => {});
    await page.waitForTimeout(400); // timed: dialogue pacing
  }
  await page.waitForFunction(() => window.__ms.game.area === "toys" && !window.__ms.game.leavingRoom
    && (window.__ms.state().waiting.startsWith("slot:") || window.__ms.state().waiting === "place" || !!document.querySelector(".toy-menu")), null, { timeout: 30_000 })
    .catch(async (error) => {
      const seen = await page.evaluate(() => ({ area: window.__ms.game.area, waiting: window.__ms.state().waiting, dialogue: document.querySelector(".dialogue:not(.hidden)")?.textContent?.slice(0, 120) }));
      throw new Error(`HARNESS_PRECONDITION_FAILED: Toy Store idle display was not reached (${JSON.stringify(seen)}): ${error.message}`);
    });
  const shot = async (name, pos, look) => {
    await page.evaluate(({ pos, look }) => {
      const { game } = window.__ms;
      game.scripting = true;
      const p = ([x, y, z]) => ({ x, y, z });
      game.engine.focus(p(pos), p(look), true);
    }, { pos, look });
    await page.waitForFunction((pos) => {
      const { camera } = window.__ms.game.engine;
      return Math.hypot(camera.position.x - pos[0], camera.position.y - pos[1], camera.position.z - pos[2]) < 0.001;
    }, pos).catch((error) => { throw new Error(`HARNESS_PRECONDITION_FAILED: ${name} camera did not settle: ${error.message}`); });
    await page.screenshot({ path: join(out, `${name}.png`) });
  };
  await page.evaluate(() => {
    const { game } = window.__ms;
    game.save.toys.designs.plush = [];
    game.syncShops();
  });
  await shot("00-plush-stand-empty", [2.75, 1.55, -1.05], [3.75, 0.65, -2.4]);
  const stats = await page.evaluate((designs) => {
    const { game } = window.__ms;
    Object.assign(game.save.toys.designs, designs);
    game.save.toys.shown = { ...game.save.toys.shown, car: 0, plush: 0 };
    game.syncShops();
    return ["car", "plush"].map((kind) => ({
      kind,
      layered: game.toys.displays[kind].models.map((m) => m?.layered ?? null),
      pictures: game.toys.displays[kind].meshes.map((m) => ({ visible: m.visible && m.material.visible, scaleX: m.scale.x, yaw: m.rotation.y }))
    }));
  }, designs);
  console.log(JSON.stringify(stats));
  await shot("01-cars-angled", [3.1, 1.3, 2.3], [2.1, 0.75, 0.9]);
  await shot("02-cars-low-side", [1.0, 0.95, 1.9], [2.2, 0.75, 0.95]);
  await shot("03-plush-angled", [2.75, 1.55, -1.05], [3.75, 1.05, -2.55]);
  await shot("04-plush-side", [4.55, 1.45, -1.35], [3.75, 1.05, -2.55]);
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
} finally {
  await browser?.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}
