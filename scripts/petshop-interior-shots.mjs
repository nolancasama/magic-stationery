// Pet Shop interior (2026-12-15 third pass): the storefront on the right wall (window, centred door, window) and the
// four enclosures with their gates closed and open, from every room view plus close oblique views of each gate
// (where z-fighting showed). Also walks the player out through the new door.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/petshop-interior-shots.mjs <outDir>"
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";
import { preview } from "vite";

const out = process.argv[2] ?? ".ai/petshop-interior";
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
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place", null, { timeout: 30000 });
  await page.evaluate(() => {
    document.querySelector(".dbg").hidden = true;
    window.__ms.game.objective(null);
    window.__ms.game.save.settings.mic = false;
  });
  const settle = () => page.waitForFunction(() => {
    const { engine } = window.__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.05 && engine.camLook.distanceTo(engine.goalLook) < 0.05;
  });
  const shot = async (name) => { await settle(); await page.waitForTimeout(250); await page.screenshot({ path: join(out, `${name}.png`) }); };
  const focus = (pos, look) => page.evaluate(({ pos, look }) => {
    const point = ([x, y, z]) => ({ x, y, z });
    window.__ms.game.engine.focus(point(pos), point(look), true);
  }, { pos, look });

  await page.evaluate(() => window.__ms.clickPlace("pets"));
  await page.waitForFunction(() => window.__ms.state().area === "pets", null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  for (let i = 0; i < 20 && await next.isVisible(); i++) { await next.click().catch(() => {}); await page.waitForTimeout(300); }
  await page.waitForTimeout(1500);
  await page.screenshot({ path: join(out, "00-free-walk.png") });

  const layout = await page.evaluate(() => {
    const room = window.__ms.game.room;
    const plain = (v) => [v.x, v.y, v.z];
    return { views: Object.fromEntries(Object.entries(room.views).map(([k, v]) => [k, [plain(v.pos), plain(v.look)]])), door: room.door };
  });
  const gates = (open) => page.evaluate((open) => {
    const room = window.__ms.game.room;
    for (const id of ["dog", "cat", "bird", "snake"]) room.setEnclosureDoor(id, open);
  }, open);
  for (const open of [0, 1]) {
    await gates(open);
    for (const [name, [pos, look]] of Object.entries(layout.views)) {
      await focus(pos, look);
      await shot(`${open ? "open" : "closed"}-view-${name}`);
    }
  }
  // Close, oblique views of each gate and doorway, closed then open: z-fighting reads as striping here.
  const gateViews = {
    dog: [[-1.9, 1.5, 0.6], [-3.3, 0.45, -2.0]],
    bird: [[0.2, 1.9, 0.4], [-1.4, 0.9, -2.0]],
    cat: [[1.6, 2.0, 0.5], [0.1, 1.0, -1.9]],
    snake: [[3.6, 1.4, 0.2], [1.9, 0.65, -2.2]]
  };
  for (const open of [0, 1]) {
    await gates(open);
    for (const [id, [pos, look]] of Object.entries(gateViews)) {
      await focus(pos, look);
      await shot(`${open ? "open" : "closed"}-gate-${id}`);
    }
  }
  await gates(0);
  // The storefront wall from inside, straight on, then the player walks out by the door.
  await focus([-1.2, 2.4, layout.door.z], [4.6, 1.3, layout.door.z]);
  await shot("storefront-straight");
  await focus(...layout.views.overview);
  const exit = await page.evaluate(async () => {
    const { game } = window.__ms;
    const { door } = game.room;
    const ok = await game.player.walkTo(door.x - 0.4, door.z);
    return { ok, at: { x: game.player.position.x, z: game.player.position.z }, door };
  }).catch((e) => ({ error: String(e) }));
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(out, "zz-player-at-door.png") });
  await writeFile(join(out, "report.json"), JSON.stringify({ layout, exit, errors }, null, 2));
  console.log(JSON.stringify({ exit, errors }));
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  try { await browser?.close(); } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
