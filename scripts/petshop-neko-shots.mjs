// Controller-owned evidence, using the building-shots preview/identity/GPU setup.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/petshop-neko-shots.mjs <outDir>"
// Captures the current build; refuses to replace evidence. No behavioural acceptance.
import { chromium } from "@playwright/test";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { preview } from "vite";

if (!process.env.TEST_LOCK_HELD) throw new Error("Run through tests/support/test-lock.mjs (see script header)");
const out = process.argv[2] ?? ".ai/petshop-neko-shots";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const ids = ["dog", "cat", "bird", "snake"];
const camera = { pos: [0.2, 6.5, 9.6], look: [0, 1.05, -0.45] };
const started = Date.now();
const report = { workers: 1, viewport: { width: 1366, height: 768 }, camera, levels: {}, frames: {}, errors: [] };
let browser, server;
async function unused(path) {
  try { await access(path); }
  catch (error) { if (error.code === "ENOENT") return; throw error; }
  throw new Error(`Refusing to replace evidence: ${path}`);
}
await mkdir(out, { recursive: true });
await unused(join(out, "report.json"));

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
  const focus = () => page.evaluate(({ pos, look }) => {
    const g = window.__ms.game;
    g.engine.setLensShift(0);
    const point = ([x, y, z]) => ({ x, y, z });
    g.engine.focus(point(pos), point(look), true);
  }, camera);
  const shot = async (name) => {
    await unused(join(out, `${name}.png`));
    await focus();
    await wait("fixed camera settled", () => {
      const e = window.__ms.game.engine;
      return e.camPos.distanceTo(e.goalPos) < 0.01 && e.camLook.distanceTo(e.goalLook) < 0.01;
    });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    report.frames[name] = await page.evaluate(() => {
      const g = window.__ms.game, e = g.engine;
      return { petShop: window.__ms.state().petShop, dialogue: window.__ms.state().dialogue,
        neko: { x: g.cast.neko.position.x, z: g.cast.neko.position.z, inside: g.cast.neko.root.parent === g.petShop.scene },
        drawCalls: e.renderer.info.render.calls, triangles: e.renderer.info.render.triangles,
        camera: e.camPos.toArray(), look: e.camLook.toArray() };
    });
    await page.screenshot({ path: join(out, `${name}.png`) });
  };
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const freeInShop = async () => {
    const deadline = Date.now() + 40000;
    while (Date.now() < deadline) {
      if (await page.evaluate(() => window.__ms.game.area === "pets" && !window.__ms.game.scripting)) return;
      if (await next.isVisible()) await next.click();
      else await wait("dialogue input or free walk", () => {
        const g = window.__ms.game;
        return (g.area === "pets" && !g.scripting) || !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
      }, null, Math.max(1, deadline - Date.now()));
    }
    throw new Error("HARNESS_PRECONDITION_FAILED: Pet Shop welcome did not finish");
  };

  await page.goto(`${base}?e2e=1&debug=1&go=1&speed=1`);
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
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await wait("finished preset ready", () => window.__ms?.state().waiting === "place");
  const seed = await page.evaluate(() => {
    const save = window.__ms.game.save;
    save.started = true; save.settings.mic = false;
    const art = (c, strokes) => ({ w: 120, h: 120, lw: 8, strokes: strokes.map((p) => ({ c, p })) });
    const drawings = {
      dog: art("#8d5a2b", [[20,90,20,55,35,40,85,40,100,55,100,90], [35,40,25,20,40,30], [85,40,95,20,100,38], [30,90,30,110], [90,90,90,110], [100,60,115,45]]),
      cat: art("#f08c2e", [[30,100,30,55,40,35,50,55,70,55,80,35,90,55,90,100,30,100], [90,90,110,70,112,50]]),
      bird: art("#2f7de0", [[20,70,45,45,80,45,100,65,80,85,40,85,20,70], [100,62,115,66,100,70], [50,60,70,40,85,62]]),
      snake: art("#3a9b3a", [[5,80,25,60,45,80,65,60,85,80,105,60,115,62], [105,60,112,56]])
    };
    for (const id of ["dog", "cat", "bird", "snake"]) save.postgame.pets[id] = { art: drawings[id], released: false };
    return JSON.parse(JSON.stringify(save));
  });
  const enter = async (save) => {
    await page.evaluate((save) => localStorage.setItem("ms.save.v1", JSON.stringify(save)), save);
    await page.goto(`${base}?e2e=1&speed=1`);
    await page.locator("[data-test=continue]").click();
    await wait("town ready", () => window.__ms.state().waiting === "place" && !window.__ms.game.scripting);
    if (!await page.evaluate(() => window.__ms.clickPlace("pets"))) throw new Error("HARNESS_PRECONDITION_FAILED: Pet Shop entry refused");
    await wait("inside Pet Shop", () => window.__ms.state().area === "pets");
  };
  const beforeFestival = structuredClone(seed);
  beforeFestival.gym.steps = beforeFestival.gym.steps.filter((id) => id !== "festival");
  await enter(beforeFestival);
  await wait("pre-festival welcome", () => window.__ms.state().dialogue?.includes("Welcome to the Pet Shop!"));
  await shot("00-before-festival-welcome");
  await next.click();
  await wait("pre-festival return-later greeting", () => window.__ms.state().dialogue?.includes("Come back later!"));
  await shot("01-before-festival-come-back-later");

  for (const level of [0, 1, 2, 4]) {
    const save = structuredClone(seed);
    ids.forEach((id, i) => { save.postgame.pets[id].released = i < level; });
    await enter(save);
    await freeInShop();
    await wait(`saved panic level ${level}`, (level) => window.__ms.state().petShop.neko.level === level, level);
    await focus();
    const samples = report.levels[level] = [];
    const start = Date.now();
    await shot(`level-${level}-00s`);
    for (let segment = 1; segment <= 4; segment++) {
      // timed-mechanic: observe five real seconds of the randomized panic/cooldown cycle.
      const chunk = await page.evaluate(() => new Promise((resolve) => {
        const start = performance.now(), samples = [];
        let nextSample = 0;
        const sample = (now) => {
          const elapsed = now - start;
          if (elapsed >= nextSample) {
            const g = window.__ms.game;
            samples.push({ seconds: elapsed / 1000, ...window.__ms.state().petShop.neko,
              x: g.cast.neko.position.x, z: g.cast.neko.position.z,
              target: g.petShopActivity.neko.walkTarget,
              moving: g.cast.neko.moving, walkEnd: g.cast.neko.walkEnd,
              modal: !!window.__ms.state().dialogue || g.asker.open || g.draw.isOpen });
            nextSample += 250;
          }
          if (elapsed >= 5000) resolve(samples);
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      }));
      const offset = (segment - 1) * 5;
      samples.push(...chunk.map((sample) => ({ ...sample, seconds: sample.seconds + offset })));
      await shot(`level-${level}-${String(segment * 5).padStart(2, "0")}s`);
    }
    let distanceMoved = 0;
    const reached = new Set();
    for (let i = 0; i < samples.length; i++) {
      const sample = samples[i], previous = samples[i - 1];
      if (previous) distanceMoved += Math.hypot(sample.x - previous.x, sample.z - previous.z);
      if (sample.target && Math.hypot(sample.x - sample.target.x, sample.z - sample.target.z) <= 0.25) {
        reached.add(`${sample.target.x.toFixed(2)},${sample.target.z.toFixed(2)}`);
      }
    }
    report.levels[level] = { elapsedSeconds: (Date.now() - start) / 1000, distanceMoved,
      distinctWalkTargetsReached: reached.size, samples };
  }
  for (const level of [2, 4]) {
    if (report.levels[level].distanceMoved < 1.5) report.errors.push(`Level ${level} moved less than 1.5 m in 20 s`);
  }
  if (report.errors.length) throw new Error(report.errors.join("\n"));
  report.result = "CAPTURED";
} catch (error) {
  report.result = "FAILED"; report.failure = error.message;
  throw error;
} finally {
  report.elapsedSeconds = (Date.now() - started) / 1000;
  try { await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2), { flag: "wx" }); }
  finally {
    try { await browser?.close(); }
    finally { if (server) await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve())); }
  }
  console.log(JSON.stringify({ result: report.result, workers: 1, elapsedSeconds: report.elapsedSeconds, renderer: report.renderer }));
}
