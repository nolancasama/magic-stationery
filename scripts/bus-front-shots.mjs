// Bus front regression evidence (2026-12-08): eight body shapes through the real drawing panel,
// preview card, drive-in and stop, with the fitted numbers for each.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/bus-front-shots.mjs .ai/z-shots/bus [names]"
import { chromium, expect } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { presetSave } from "../src/game/debug.ts";
import { defaults } from "../src/game/save.ts";
// Keep in step with BUS_STOP in townLayout.ts (Node cannot load that module).
const BUS_STOP = { x: 3.6, z: 10.95 };

const out = process.argv[2] ?? ".ai/z-shots/bus";
const only = process.argv[3]?.split(",");
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const timeout = 90_000;

const stroke = (color, points, width = 8) => ({ color, points, width });
const box = (x, y, w, h, color = "#283593") => stroke(color, [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]], 5);
const lamp = (x, y, r = 9) => stroke("#f9a825", Array.from({ length: 13 }, (_, i) => [x + r * Math.cos(i / 6 * Math.PI), y + r * Math.sin(i / 6 * Math.PI)]), 7);
// Every bus has a windshield and headlight at its front (left) end, so a missing front is visible.
const details = (front, top, bottom) => [
  box(front + 14, top + 24, 60, 70, "#1565c0"),
  lamp(front + 22, bottom - 34),
  box(front + 200, top + 24, 70, 60), box(front + 300, top + 24, 70, 60),
  stroke("#ef6c00", [[front + 10, bottom - 70], [front + 470, bottom - 70]], 9)
];
const glass = (front, top) => [{ x: front + 44, y: top + 59, color: "#b3e5fc" }];
const body = (color, points) => stroke(color, [...points, points[0]]);

const shapes = {
  rectangle: { strokes: [body("#c62828", [[0, 0], [500, 0], [500, 230], [0, 230]]), ...details(0, 0, 230)], fills: glass(0, 0) },
  rounded: {
    strokes: [body("#1565c0", [[60, 0], [500, 0], [500, 230], [30, 230], [8, 200], [0, 120], [10, 50], [30, 15]]), ...details(10, 10, 230)],
    fills: glass(10, 10)
  },
  wedge: { strokes: [body("#2e7d32", [[0, 210], [140, 20], [500, 0], [500, 230], [0, 230]]), ...details(60, 60, 230).slice(1)], fills: [] },
  bumper: {
    strokes: [body("#6a1b9a", [[40, 0], [520, 0], [520, 230], [0, 230], [0, 190], [40, 190]]), ...details(40, 0, 230)],
    fills: glass(40, 0)
  },
  asymmetric: {
    strokes: [body("#00838f", [[0, 30], [150, 0], [360, 25], [520, 70], [510, 230], [0, 220]]), ...details(0, 20, 220)],
    fills: glass(0, 20)
  },
  sloping: { strokes: [body("#ad1457", [[90, 0], [510, 0], [510, 230], [0, 230], [10, 120]]), ...details(40, 30, 230).slice(1)], fills: [] },
  protrusion: {
    strokes: [body("#ef6c00", [[0, 30], [20, 30], [20, 0], [40, 0], [40, 30], [500, 30], [500, 250], [0, 250]]), ...details(0, 30, 250)],
    fills: glass(0, 30)
  },
  detached: {
    strokes: [body("#283593", [[40, 0], [540, 0], [540, 230], [40, 230]]), ...details(40, 0, 230), lamp(12, 190, 10)],
    fills: glass(40, 0)
  }
};

await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
const report = {};
try {
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(timeout);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  console.log("[Playwright workers] 1");
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false });
  await page.addInitScript((saved) => {
    if (sessionStorage.getItem("bus-front-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(saved));
    sessionStorage.setItem("bus-front-seeded", "1");
  }, save);

  const canvas = page.locator("[data-test=draw-canvas]");
  const readBus = () => page.evaluate(() => window.__ms.postgame.bus.state());
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`), animations: "disabled" });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  async function stand(x, z) {
    await page.evaluate(([x, z]) => {
      const { game } = window.__ms;
      game.setTownMap(false);
      game.player.stop();
      game.player.place(x, z);
      document.activeElement?.blur();
    }, [x, z]);
  }

  await page.goto(`${base}?e2e=1&speed=1`);
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const { game, state } = window.__ms;
    return state().area === "town" && state().waiting === "place" && !game.scripting;
  }), { timeout }).toBe(true);

  let first = true;
  for (const [name, drawing] of Object.entries(shapes)) {
    if (only && !only.includes(name)) continue;
    // 1. The drawing on the paper.
    await expect.poll(async () => (await readBus()).phase, { timeout }).toBe("gone");
    await expect.poll(() => page.evaluate(() => !window.__ms.game.scripting && !window.__ms.game.townSpotState.active), { timeout }).toBe(true);
    await stand(BUS_STOP.x, 9.55);
    await expect.poll(() => page.evaluate(() => window.__ms.game.townSpotState.prompt), { timeout }).toBe("bus");
    await page.keyboard.press("Space");
    if (!first) await page.locator("[data-test=bus-new]").click();
    await expect(canvas).toBeVisible({ timeout });
    await page.evaluate((drawing) => {
      const { draw } = window.__ms.game;
      const { width, height } = draw.canvasRect;
      const points = drawing.strokes.flatMap((s) => s.points);
      const minX = Math.min(...points.map(([x]) => x)), minY = Math.min(...points.map(([, y]) => y));
      const w = Math.max(...points.map(([x]) => x)) - minX, h = Math.max(...points.map(([, y]) => y)) - minY;
      const scale = Math.min(width * 0.8 / w, height * 0.5 / h);
      const x0 = (width - w * scale) / 2 - minX * scale, y0 = height * 0.76 - h * scale - minY * scale;
      draw.inject({
        strokes: drawing.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [x0 + x * scale, y0 + y * scale]) })),
        fills: drawing.fills?.map((f) => ({ ...f, x: x0 + f.x * scale, y: y0 + f.y * scale }))
      });
    }, drawing);
    await shot(`${name}-1-drawing`);
    await page.locator("[data-test=draw-finish]").click();
    // 2-4. Saved art, silhouette and the preview card.
    const previewCard = page.locator("[data-test=bus-preview]");
    const refused = page.locator(".draw-veil:not(.hidden) .pen-bubble");
    if (!await previewCard.waitFor({ timeout: 10_000 }).then(() => true, () => false)) {
      report[name] = { refused: await refused.innerText() };
      await shot(`${name}-2-refused`);
      await page.locator("[data-test=draw-cancel], [data-test=draw-close]").first().click().catch(() => {});
      console.log(name, report[name]);
      continue;
    }
    await shot(`${name}-2-preview`);
    await page.locator("[data-test=bus-drive]").click();
    // 5-6. Arriving, then stopped with the door open, from the game's own camera.
    await expect.poll(async () => { const s = await readBus(); return s.phase === "arriving" && s.x < 14; }, { timeout, intervals: [50] }).toBe(true);
    await shot(`${name}-3-arriving`);
    await expect.poll(async () => (await readBus()).phase, { timeout, intervals: [50] }).toBe("doorOpening");
    await page.evaluate(() => window.__ms.setAnimSpeed(0.02));
    await frames();
    await shot(`${name}-4-stopped-game-camera`);
    const data = await page.evaluate(() => {
      const { game, postgame } = window.__ms;
      const s = postgame.bus.state();
      const root = s.threshold.x - s.fit.door.x;
      // Bounds of the body mesh and how much of it is on screen.
      const busRoot = game.town.scene.getObjectByName("drawn-bus");
      const mesh = busRoot.getObjectByName("bus-body");
      mesh.geometry.computeBoundingBox();
      const bb = mesh.geometry.boundingBox;
      const camera = game.engine.camera;
      const ends = [bb.min.x, bb.max.x].map((x) => {
        const p = mesh.localToWorld(new mesh.position.constructor(x, (bb.min.y + bb.max.y) / 2, bb.max.z)).project(camera);
        return Math.round((p.x + 1) / 2 * innerWidth);
      });
      return { fit: s.fit, root, bodyMinX: bb.min.x, bodyMaxX: bb.max.x, screenFrontX: ends[0], screenBackX: ends[1],
        triangles: mesh.geometry.index ? mesh.geometry.index.count / 3 : mesh.geometry.getAttribute("position").count / 3 };
    });
    const { fit } = data;
    report[name] = {
      pillar: +(fit.door.x - fit.door.w / 2 - data.bodyMinX).toFixed(3), door: fit.door, wheels: fit.wheels.x,
      body: [data.bodyMinX, data.bodyMaxX], screen: [data.screenFrontX, data.screenBackX], triangles: data.triangles
    };
    console.log(name, JSON.stringify(report[name]));
    for (const [view, pos, look] of [
      ["side", (m, f) => ({ x: m, y: 1.6, z: 15.6 }), (m, f) => ({ x: m, y: f.height * 0.5, z: 9 })],
      ["front", (m, f) => ({ x: m - f.width / 2 - 2.6, y: 1.7, z: 13.2 }), (m, f) => ({ x: m - f.width / 2 + 0.6, y: f.height * 0.45, z: 9.3 })]
    ]) {
      await page.evaluate(([p, l]) => {
        const { game } = window.__ms;
        game.townView = { pos: p, look: l };
        game.engine.focus(p, l, true);
      }, [pos(data.root, fit), look(data.root, fit)]);
      await frames();
      await shot(`${name}-5-${view}`);
    }
    await page.evaluate(() => window.__ms.setAnimSpeed(4));
    if (first) {
      const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
      await expect(next).toBeVisible({ timeout });
      await next.click();
      first = false;
    }
    await expect.poll(async () => (await readBus()).phase, { timeout }).toBe("gone");
    await page.evaluate(() => window.__ms.setAnimSpeed(1));
  }
  await writeFile(join(out, "report.json"), JSON.stringify(report, null, 2));
  if (errors.length) throw new Error(errors.join("\n"));
} finally {
  try { await browser?.close(); } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
