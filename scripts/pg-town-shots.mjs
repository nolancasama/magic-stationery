// Run with the hardware GPU and the same machine-wide lock as the browser specs.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-town-shots.mjs"
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-town-shots.mjs --discovery"
import { chromium, expect } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const discovery = process.argv.includes("--discovery");
const out = discovery ? ".ai/r-shots/disc" : ".ai/pg-shots/town";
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
    game.hud.setDiscoveries([]);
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

  if (discovery) await captureDiscovery(page, move, focus, shot);
  else await captureTown(page, move, focus, shot);
  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`Wrote ${discovery ? 3 : 9} screenshots to ${out} in ${Math.round((performance.now() - started) / 1000)} s (1 worker)`);
} finally {
  try {
    await browser?.close();
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}

async function captureDiscovery(page, move, focus, shot) {
  const designs = ["#e22a68", "#7244e8", "#ee920e", "#269ad9", "#c72035", "#119966"].map((color, i) => {
    const petals = Array.from({ length: 121 }, (_, n) => {
      const angle = n * Math.PI / 60;
      const radius = 31 + 17 * Math.cos((i + 3) * angle);
      return [Math.round(56 + radius * Math.cos(angle)), Math.round(56 + radius * Math.sin(angle))];
    }).flat();
    const centre = Array.from({ length: 25 }, (_, n) => {
      const angle = n * Math.PI / 12;
      return [Math.round(56 + 9 * Math.cos(angle)), Math.round(56 + 9 * Math.sin(angle))];
    }).flat();
    return { w: 112, h: 112, lw: 7, strokes: [{ c: color, p: petals }, { c: "#d78013", p: centre }] };
  });
  const map = page.locator("[data-test=map]");
  await page.evaluate((art) => {
    const { game } = window.__ms;
    game.save.toys.steps.push("toyIntro");
    game.save.postgame.flowers = { designs: [art], beds: [0, null, null, null, null, null] };
    game.enterTown(null);
    game.objective(null);
  }, designs[0]);
  await map.click();
  await expect(page.locator("[data-test=map-secrets]")).toBeVisible();
  await expect(page.locator("[data-test=map-secret-marker]:visible")).toHaveCount(7);
  await shot("01-town-map-secrets");
  await map.click();

  await page.evaluate((designs) => {
    const { game } = window.__ms;
    game.save.postgame.flowers = { designs, beds: designs.map((_, i) => i) };
    if (!game.persist()) throw new Error("Could not save the evidence fixture");
  }, designs);
  await page.reload();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place" && !window.__ms.game.scripting);
  await page.evaluate(() => {
    document.querySelector(".dbg").hidden = true;
    window.__ms.game.objective(null);
  });
  await page.waitForFunction(() => {
    const beds = window.__ms.postgame.flowers();
    return beds.length === 6 && beds.every((bed) => bed.visible);
  });
  await move(-11.4, 5.4);
  const prompt = page.locator("[data-test=town-spot]").getByRole("button", { name: /Make Flowers/ });
  await prompt.click();
  await page.locator("[data-test=flower-reuse]").click();
  await expect(page.locator('dialog button[data-test^="flower-design-"]')).toHaveCount(6);
  await shot("02-flower-book");
  await page.locator("dialog [data-test=toy-menu-done]").click();
  await page.locator("dialog [data-test=toy-menu-done]").click();
  await page.waitForFunction(() => window.__ms.game.townSpotState.active === null);
  await move(-8.1, 7.25);
  await focus([-4.8, 21.5, 8], [-5.1, 0, -1.1]);
  await shot("03-six-flowerbeds");
}

async function captureTown(page, move, focus, shot) {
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
}
