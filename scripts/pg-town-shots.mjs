// Run with the hardware GPU and the same machine-wide lock as the browser specs.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-town-shots.mjs"
import { chromium, expect } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const out = ".ai/pg-shots/town";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const started = performance.now();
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
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));

  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => {
    document.querySelector(".dbg").hidden = true;
    window.__ms.game.objective(null);
  });
  const move = (x, z) => page.evaluate(([x, z]) => {
    const { player } = window.__ms.game;
    player.stop();
    player.place(x, z, Math.PI);
  }, [x, z]);
  const focus = (pos, look) => page.evaluate(({ pos, look }) => {
    const { game } = window.__ms;
    game.setTownMap(true);
    const point = ([x, y, z]) => ({ x, y, z });
    game.engine.focus(point(pos), point(look), true);
  }, { pos, look });
  const shot = async (name) => {
    await page.waitForFunction(() => {
      const { engine } = window.__ms.game;
      return engine.camPos.distanceTo(engine.goalPos) < 0.05 &&
        engine.camLook.distanceTo(engine.goalLook) < 0.05;
    });
    await page.screenshot({ path: join(out, `${name}.png`) });
  };

  await move(-14.5, 7);
  await shot("01-cat-house");

  await page.evaluate(() => window.__ms.game.town.setSpotRestored("bed2", true));
  await focus([-11.3, 6.8, 0.85], [-11.2, 0.2, -4.85]);
  await shot("02-beds-colour-and-grey");

  await focus([2.5, 3.8, 15.7], [2.45, 0.8, 10.65]);
  await shot("03-bus-stop-and-noticeboard");

  await focus([-0.95, 4.75, 11.15], [-0.95, 0.65, 4.65]);
  await shot("04-bicycles-grey-and-colour");

  await focus([1.3, 4.2, 9.25], [1.3, 1.65, 2.85]);
  await shot("05-bookstore-exterior-grey");
  await page.evaluate(() => window.__ms.game.town.setSpotRestored("bookstore", true));
  await shot("06-bookstore-exterior-colour");
  await page.evaluate(() => {
    const { game } = window.__ms;
    game.town.setSpotRestored("bookstore", false);
    game.setTownMap(false);
  });

  await move(3.6, 9.6);
  await expect(page.locator("[data-test=town-spot]")).toContainText("Make a Bus!");
  await shot("07-make-a-bus");

  await page.evaluate(() => window.__ms.game.enterRoom("books", true));
  await shot("08-bookstore-interior-grey");
  await page.evaluate(() => window.__ms.game.bookstore.setRestored(true));
  await shot("09-bookstore-interior-colour");
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`Wrote 9 screenshots to ${out} in ${Math.round((performance.now() - started) / 1000)} s`);
} finally {
  try {
    await browser?.close();
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
