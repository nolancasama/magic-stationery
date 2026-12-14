// Pet Shop slices B and C (2026-12-14): enclosures empty and alive, the Open cage prompt, a pet
// walking out and leaving by the room door, re-entry, the pet stepping out of the street door,
// all four pets in town and the four forced interactions.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/petshop-life-shots.mjs"
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const out = ".ai/pg-shots/petshop-life";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
const report = {};
try {
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  report.renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", report.renderer);

  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  // Four different child-like drawings, and the cat found so the shop is open.
  await page.evaluate(() => {
    document.querySelector(".dbg").hidden = true;
    const g = window.__ms.game;
    g.objective(null);
    g.save.settings.mic = false;
    const art = (c, strokes) => ({ w: 120, h: 120, lw: 8, strokes: strokes.map((p) => ({ c, p })) });
    window.__petArt = {
      dog: art("#8d5a2b", [[20, 90, 20, 55, 35, 40, 85, 40, 100, 55, 100, 90], [35, 40, 25, 20, 40, 30], [85, 40, 95, 20, 100, 38], [30, 90, 30, 110], [90, 90, 90, 110], [100, 60, 115, 45]]),
      cat: art("#f08c2e", [[30, 100, 30, 55, 40, 35, 50, 55, 70, 55, 80, 35, 90, 55, 90, 100, 30, 100], [90, 90, 110, 70, 112, 50]]),
      bird: art("#2f7de0", [[20, 70, 45, 45, 80, 45, 100, 65, 80, 85, 40, 85, 20, 70], [100, 62, 115, 66, 100, 70], [50, 60, 70, 40, 85, 62]]),
      snake: art("#3a9b3a", [[5, 80, 25, 60, 45, 80, 65, 60, 85, 80, 105, 60, 115, 62], [105, 60, 112, 56]])
    };
    g.save.postgame.cat = { restored: true, art: window.__petArt.cat };
    g.enterTown(null);
  });
  const focus = (pos, look) => page.evaluate(({ pos, look }) => {
    const { game } = window.__ms;
    if (game.area === "town") { game.setTownMap(true); game.hud.setDiscoveries([]); }
    const point = ([x, y, z]) => ({ x, y, z });
    game.engine.focus(point(pos), point(look), true);
  }, { pos, look });
  const settle = () => page.waitForFunction(() => {
    const { engine } = window.__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.05 && engine.camLook.distanceTo(engine.goalLook) < 0.05;
  });
  const shot = async (name, wait = true) => {
    if (wait) await settle();
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(out, `${name}.png`) });
  };
  const shop = () => page.evaluate(() => window.__ms.state().petShop);

  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const advanceUntil = async (cond, ms = 40000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await page.evaluate(cond)) return;
      if (await next.isVisible().catch(() => false)) await next.click().catch(() => {});
      await page.waitForTimeout(150);
    }
    throw new Error(`timed out: ${cond}`);
  };
  const freeInShop = () => { const g = window.__ms.game; return g.area === "pets" && !g.scripting; };

  // 1. All four drawn (as if just recognised): the room builds them from the save.
  await page.evaluate(() => {
    const g = window.__ms.game;
    for (const id of ["dog", "cat", "bird", "snake"]) g.save.postgame.pets[id] = { art: window.__petArt[id], released: false };
  });
  await page.evaluate(() => window.__ms.clickPlace("pets"));
  await advanceUntil(freeInShop);
  await page.waitForTimeout(800);
  await shot("03-four-pets-in-enclosures");
  for (const id of ["dog", "cat", "bird", "snake"]) {
    await page.evaluate((id) => window.__ms.game.focus(window.__ms.game.petShop.views[id]), id);
    await shot(`04-${id}-close`);
  }
  await page.evaluate(() => window.__ms.game.focus(window.__ms.game.petShop.views.overview));
  report.alive = await shop();

  // 3. The Open cage prompt beside the dog pen, then Space.
  await page.evaluate(() => { const { player } = window.__ms.game; player.stop(); player.place(-3.3, -0.85, Math.PI); });
  await page.waitForFunction(() => window.__ms.state().petShop.prompt === "dog", null, { timeout: 10000 });
  await shot("05-open-cage-prompt");
  report.promptText = await page.locator("body").innerText().then((t) => t.includes("Open cage") && t.includes("ケージをあける"));
  await page.keyboard.press("Space");
  const walk = [];
  for (const [ms, name] of [[700, "06-door-opening"], [2500, "07-walking-out"], [3500, "08-exploring"], [4000, "09-near-door"]]) {
    await page.waitForTimeout(ms);
    await page.screenshot({ path: join(out, `${name}.png`) });
    walk.push(await shop());
  }
  await page.waitForFunction(() => window.__ms.state().petShop.pets.dog.released, null, { timeout: 30000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(out, "10-dog-gone-pen-open.png") });
  report.walk = walk;
  // Release the bird too, and leave mid-walk: the release still completes.
  await page.evaluate(() => { const { player } = window.__ms.game; player.stop(); player.place(-1.4, -1.0, Math.PI); });
  await page.waitForFunction(() => window.__ms.state().petShop.prompt === "bird", null, { timeout: 10000 });
  await page.keyboard.press("Space");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, "11-bird-flying-out.png") });
  await page.locator("[data-test=town]").click();
  await advanceUntil(() => { const g = window.__ms.game; return g.area === "town" && g.waitingFor === "place" && !g.scripting; });
  report.afterLeave = await page.evaluate(() => window.__ms.game.save.postgame.pets.bird.released);

  // 4. Town: the dog and bird step out of the street door.
  await focus([-16.4, 4.6, 12.5], [-16.4, 1.0, 4.0]);
  await page.waitForTimeout(400);
  await shot("12-stepping-out-start", false);
  await page.waitForTimeout(1800);
  await shot("13-stepping-out", false);
  report.stepOut = await page.evaluate(() => window.__ms.postgame.pets());

  // 5. All four in town.
  await page.evaluate(() => {
    const g = window.__ms.game;
    for (const id of ["dog", "cat", "bird", "snake"]) g.save.postgame.pets[id].released = true;
    g.enterTown(null);
  });
  await page.waitForTimeout(6000);
  await focus([-14, 9, 16], [-14, 0.5, 2]);
  await shot("14-town-overview");
  const life = [];
  for (let i = 0; i < 3; i++) {
    await page.waitForTimeout(5000);
    await page.screenshot({ path: join(out, `15-life-${i}.png`) });
    life.push(await page.evaluate(() => window.__ms.postgame.pets()));
  }
  report.life = life;
  report.forced = {};
  for (const kind of ["dogChasesCat", "catStalksBird", "snakeSurprisesResident", "residentPetsDog"]) {
    report.forced[kind] = await page.evaluate((k) => window.__ms.postgame.petsForce(k), kind);
    for (const [ms, i] of [[1200, 0], [2500, 1]]) {
      await page.waitForTimeout(ms);
      await page.screenshot({ path: join(out, `16-${kind}-${i}.png`) });
    }
    report.forced[`${kind}State`] = await page.evaluate(() => window.__ms.postgame.pets());
  }
  report.drawCalls = await page.evaluate(() => window.__ms.game.engine.renderer.info.render.calls);

  // 6. Last: an undrawn dog, so Neko asks which animal (enclosure empty, door shut).
  await page.evaluate(() => { const g = window.__ms.game; g.save.postgame.pets.dog = { art: null, released: false }; });
  await page.evaluate(() => window.__ms.clickPlace("pets"));
  await advanceUntil(() => window.__ms.game.asker.open);
  await page.waitForTimeout(800);
  await shot("01-what-animal", false);
  await focus([0.2, 6.5, 9.6], [0, 1.05, -0.45]);
  await shot("02-empty-dog-pen-and-released");
  report.errors = errors;
  await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ forced: Object.fromEntries(Object.entries(report.forced).filter(([k]) => !k.endsWith("State"))), afterLeave: report.afterLeave, promptText: report.promptText, errors }));
  console.log(`Wrote screenshots to ${out}`);
} finally {
  try {
    await browser?.close();
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
