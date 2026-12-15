// Controller-owned visual evidence; run each phase against its corresponding build.
// Before edits/build: node tests/support/test-lock.mjs -- "node scripts/petshop-building-shots.mjs before"
// After build: node tests/support/test-lock.mjs -- "node scripts/petshop-building-shots.mjs after"
// Uses dist as-is; never rebuilds or replaces an existing evidence file.
import { chromium } from "@playwright/test";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { preview } from "vite";

const phase = process.argv[2];
if (!["before", "after"].includes(phase)) throw new Error("Usage: node scripts/petshop-building-shots.mjs before|after");
if (!process.env.TEST_LOCK_HELD) throw new Error("Run through tests/support/test-lock.mjs (see script header)");
const out = ".ai/ps2-b-shots";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const ids = ["dog", "cat", "bird", "snake"];
// Deliberately fixed across phases, independent of the new display/layout definitions.
const exteriorCamera = { pos: [-16.4, 2.8, 12.0], look: [-16.4, 1.45, 4.0] };
const overviewCamera = { pos: [0.2, 6.5, 9.6], look: [0, 1.05, -0.45] };
const started = Date.now();
const report = { phase, workers: 1, viewport: { width: 1366, height: 768 }, exteriorCamera, frames: {}, errors: [] };
let browser, server;

async function unused(path) {
  try { await access(path); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw new Error(`Refusing to replace evidence: ${path}`);
}

await mkdir(out, { recursive: true });
await unused(join(out, `report-${phase}.json`));
const exteriorName = `00-exterior-front-${phase}`;
await unused(join(out, `${exteriorName}.png`));
let baseline;
if (phase === "after") {
  try {
    baseline = JSON.parse(await readFile(join(out, "report-before.json"), "utf8"));
    await access(join(out, "00-exterior-front-before.png"));
    if (baseline.result !== "CAPTURED") throw new Error("before phase did not complete");
    if (JSON.stringify(baseline.exteriorCamera) !== JSON.stringify(exteriorCamera)) throw new Error("baseline camera differs");
  } catch (error) {
    throw new Error(`HARNESS_PRECONDITION_FAILED: capture before phase from the original build first: ${error.message}`);
  }
}

try {
  server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  report.buildHtmlSha256 = createHash("sha256").update(html).digest("hex");
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: report.viewport, deviceScaleFactor: 1 });
  page.on("pageerror", (error) => report.errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") report.errors.push(message.text()); });
  const wait = async (label, condition, arg = null, timeout = 30000) => {
    try { await page.waitForFunction(condition, arg, { timeout }); }
    catch (error) { throw new Error(`HARNESS_PRECONDITION_FAILED: ${label}: ${error.message}`); }
  };
  const focus = async ({ pos, look }) => {
    await page.evaluate(({ pos, look }) => {
      const g = window.__ms.game;
      if (g.area === "town") { g.setTownMap(true); g.hud.setDiscoveries([]); }
      g.engine.setLensShift(0);
      const point = ([x, y, z]) => ({ x, y, z });
      g.engine.focus(point(pos), point(look), true);
    }, { pos, look });
  };
  const shot = async (name) => {
    await unused(join(out, `${name}.png`));
    await wait("camera at requested view", () => {
      const e = window.__ms.game.engine;
      return e.camPos.distanceTo(e.goalPos) < 0.01 && e.camLook.distanceTo(e.goalLook) < 0.01;
    });
    // Cross actual render frames after the camera/door state changed; no readiness delay.
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    report.frames[name] = await page.evaluate(() => {
      const g = window.__ms.game, e = g.engine;
      return { area: g.area, drawCalls: e.renderer.info.render.calls, triangles: e.renderer.info.render.triangles,
        camera: e.camPos.toArray(), look: e.camLook.toArray(), petShop: window.__ms.state().petShop };
    });
    await page.screenshot({ path: join(out, `${name}.png`) });
  };
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const freeInShop = async () => {
    const deadline = Date.now() + 40000;
    while (Date.now() < deadline) {
      if (await page.evaluate(() => { const g = window.__ms.game; return g.area === "pets" && !g.scripting; })) return;
      if (await next.isVisible()) await next.click();
      else {
        // Wake when either dialogue input or the final free-walk state is available.
        await wait("welcome advances to dialogue or free walk", () => {
          const g = window.__ms.game;
          return (g.area === "pets" && !g.scripting) || !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
        }, null, Math.max(1, deadline - Date.now()));
      }
    }
    throw new Error("HARNESS_PRECONDITION_FAILED: welcome did not reach Pet Shop free walk");
  };

  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await wait("debug preset available", () => !!window.__ms?.game && !!document.querySelector("[data-test=debug]"));
  report.renderer = await page.evaluate(() => {
    const gl = window.__ms.game.engine.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", report.renderer);
  if (/swiftshader|llvmpipe|software/i.test(report.renderer) || report.renderer === "not available") {
    throw new Error(`HARNESS_PRECONDITION_FAILED: hardware WebGL renderer required, got ${report.renderer}`);
  }
  if (baseline && baseline.renderer !== report.renderer) {
    throw new Error(`HARNESS_PRECONDITION_FAILED: comparison requires baseline renderer ${baseline.renderer}`);
  }
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await wait("finished preset ready", () => window.__ms?.state?.().waiting === "place");
  await page.evaluate(() => {
    document.querySelector(".dbg").hidden = true;
    const g = window.__ms.game;
    g.objective(null); g.save.settings.mic = false;
    const art = (c, strokes) => ({ w: 120, h: 120, lw: 8, strokes: strokes.map((p) => ({ c, p })) });
    const drawings = {
      dog: art("#8d5a2b", [[20,90,20,55,35,40,85,40,100,55,100,90], [35,40,25,20,40,30], [85,40,95,20,100,38], [30,90,30,110], [90,90,90,110], [100,60,115,45]]),
      cat: art("#f08c2e", [[30,100,30,55,40,35,50,55,70,55,80,35,90,55,90,100,30,100], [90,90,110,70,112,50]]),
      bird: art("#2f7de0", [[20,70,45,45,80,45,100,65,80,85,40,85,20,70], [100,62,115,66,100,70], [50,60,70,40,85,62]]),
      snake: art("#3a9b3a", [[5,80,25,60,45,80,65,60,85,80,105,60,115,62], [105,60,112,56]])
    };
    g.save.postgame.cat = { restored: true, art: drawings.cat };
    for (const id of ["dog", "cat", "bird", "snake"]) g.save.postgame.pets[id] = { art: drawings[id], released: false };
    g.enterTown(null);
  });
  await wait("restored Pet Shop exterior", () => window.__ms.state().area === "town" && window.__ms.state().town?.petShopOpen);
  await focus(exteriorCamera);
  await shot(exteriorName);
  await page.evaluate(() => window.__ms.clickPlace("pets"));
  await freeInShop();
  await wait("four drawn pets in room", () => ["dog", "cat", "bird", "snake"].every((id) => window.__ms.state().petShop?.pets[id].inRoom));
  await focus(overviewCamera);
  await shot(`01-interior-overview-${phase}`);

  if (phase === "after") {
    await focus({ pos: [0, 2.4, -1.5], look: [0, 1.35, 3.0] });
    await shot("02-interior-front-windows");
    const pair = await page.evaluate(() => {
      const spots = window.__ms.game.petShop.enclosureSpots;
      return { x: (spots.cat.face.x + spots.snake.face.x) / 2, z: (spots.cat.face.z + spots.snake.face.z) / 2 };
    });
    await focus({ pos: [pair.x, 2.8, pair.z + 4.8], look: [pair.x, 0.85, pair.z] });
    await shot("03-cat-and-snake");
    for (const id of ids) {
      await page.evaluate((id) => {
        const g = window.__ms.game, spot = g.petShop.enclosureSpots[id];
        g.player.stop();
        g.player.place(spot.stand.x, spot.stand.z, Math.atan2(spot.face.x - spot.stand.x, spot.face.z - spot.stand.z));
      }, id);
      await wait(`${id} Open cage prompt`, (id) => window.__ms.state().petShop.prompt === id, id);
      await page.keyboard.press("Space");
      await wait(`${id} cage fully open`, (id) => window.__ms.state().petShop.pets[id].doorOpen >= 0.999, id);
      const centre = await page.evaluate((id) => {
        const p = window.__ms.game.petShop.enclosureSpots[id].face;
        return { x: p.x, z: p.z };
      }, id);
      await focus({ pos: [centre.x + 0.7, 2.4, centre.z + 4], look: [centre.x, 0.8, centre.z + 0.15] });
      await shot(`04-${id}-cage-open`);
      await wait(`${id} completes walk-out before next release`, (id) => window.__ms.state().petShop.pets[id].released, id, 45000);
    }
    const beforeCalls = baseline.frames["01-interior-overview-before"].drawCalls;
    const afterCalls = report.frames["01-interior-overview-after"].drawCalls;
    report.interiorDrawCallComparison = { before: beforeCalls, after: afterCalls, changePercent: (afterCalls / beforeCalls - 1) * 100 };
  }
  if (report.errors.length) throw new Error(report.errors.join("\n"));
  report.result = "CAPTURED"; // Evidence only; aesthetic/behavioural acceptance belongs to the controller.
} catch (error) {
  report.result = "FAILED";
  report.failure = error.message;
  throw error;
} finally {
  report.elapsedSeconds = (Date.now() - started) / 1000;
  try { await writeFile(join(out, `report-${phase}.json`), JSON.stringify(report, null, 2), { flag: "wx" }); }
  finally {
    try { await browser?.close(); }
    finally {
      if (server) await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
    }
  }
  console.log(JSON.stringify({ phase, result: report.result, workers: 1, elapsedSeconds: report.elapsedSeconds, renderer: report.renderer, interiorDrawCallComparison: report.interiorDrawCallComparison }));
}
