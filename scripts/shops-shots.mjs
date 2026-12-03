// Screenshot pass for the toy store and the graphics shop (2026-12-02): the extended street, both
// exteriors (before / after), the meadow, products in town, the map, and both interiors empty and full.
// Usage: node scripts/shops-shots.mjs <baseUrl> <outDir> [only...]
// Toy creation and play shots come from the live flow in npm run e2e -- tests/e2e/toyStore.spec.ts.
import { chromium } from "@playwright/test";
import fs from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export async function captureToyShot(page, name) {
  await page.screenshot({ path: join(process.env.MS_SHOTS ?? ".ai/s2-shots/toys", `${name}.png`) });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await captureShopViews();

async function captureShopViews() {
const [base, out, ...only] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: "chromium", args: process.env.CB_SWIFTSHADER === "1"
  ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : [] });
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
  const gl = document.createElement("canvas").getContext("webgl2");
  const ext = gl?.getExtension("WEBGL_debug_renderer_info");
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
}));
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
const want = (name) => !only.length || only.some((o) => name.includes(o));

// A child-like drawing: a panda face (ink lines, black ears and eyes, a pink cheek).
const circle = (cx, cy, r, n = 18) => Array.from({ length: n + 1 }, (_, i) => [cx + Math.cos((i / n) * 6.283) * r, cy + Math.sin((i / n) * 6.283) * r]).flat().map(Math.round);
const panda = { w: 200, h: 180, lw: 9, strokes: [
  { c: "#2f3a75", p: circle(100, 100, 70) }, { c: "#212121", p: circle(45, 40, 22), w: 16 }, { c: "#212121", p: circle(155, 40, 22), w: 16 },
  { c: "#212121", p: circle(72, 92, 14), w: 14 }, { c: "#212121", p: circle(128, 92, 14), w: 14 }, { c: "#212121", p: [92, 120, 100, 126, 108, 120] },
  { c: "#ef5350", p: [70, 135, 80, 140] }, { c: "#43a047", p: [10, 170, 60, 160, 120, 172, 190, 160] }
], fills: [{ x: 45, y: 40, c: "#212121" }, { x: 155, y: 40, c: "#212121" }] };
const apple = { w: 150, h: 160, lw: 9, strokes: [{ c: "#e53935", p: circle(75, 92, 60) }, { c: "#6d4c41", p: [75, 32, 80, 8] }, { c: "#43a047", p: [80, 20, 110, 6, 120, 22, 88, 26] }], fills: [{ x: 75, y: 92, c: "#e53935" }] };
const art = (i) => [panda, apple][i % 2];

const slots = (keys, n = 3) => Object.fromEntries(keys.map((k) => [k, { tints: Array(n).fill(null) }]));
const store = { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: slots(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"]) };
// Toys the child shaped themselves (Design.body): a fish kite, a bus, a busy top face, a striped handle.
const ring = (...p) => [...p, p[0], p[1]];
const bodies = {
  kite: { w: 220, h: 240, lw: 9, strokes: [{ c: "#8e24aa", p: ring(110, 8, 205, 90, 150, 170, 190, 232, 110, 205, 30, 232, 70, 170, 15, 90) }, { c: "#e53935", p: circle(110, 100, 30) }] },
  car: { w: 300, h: 130, lw: 9, strokes: [{ c: "#1e88e5", p: ring(8, 120, 8, 30, 40, 8, 240, 8, 290, 70, 290, 120) }, { c: "#1e88e5", p: ring(40, 60, 40, 28, 100, 28, 100, 60) }, { c: "#e53935", p: circle(170, 70, 26) }] },
  top: { w: 220, h: 220, lw: 9, strokes: [{ c: "#e53935", p: circle(110, 110, 100) }, { c: "#1e88e5", p: circle(110, 110, 50) }, { c: "#43a047", p: [10, 110, 210, 110] }] },
  kendama: { w: 200, h: 170, lw: 9, strokes: [{ c: "#e53935", p: circle(60, 80, 45) }, { c: "#1e88e5", p: [120, 20, 190, 90, 120, 150] }] }
};
const toyKinds = ["kite", "car", "top", "kendama", "plush"];
const colours = { kite: null, car: "#e53935", top: "#fdd835", kendama: "#1e88e5", plush: null };
const toys = (n) => ({ steps: ["toyIntro", ...toyKinds], designs: Object.fromEntries(toyKinds.map((k, i) => [k, Array.from({ length: n }, (_, j) => ({ art: art(i + j), color: j ? ["#43a047", "#8e24aa", "#fb8c00"][j - 1] : colours[k], ...(bodies[k] && j < 2 ? { body: bodies[k] } : {}) }))])), shown: {}, kendama: 3, records: {} });
const products = ["tshirt", "poster", "banner", "balloon", "tote"];
const pcol = { tshirt: "#1e88e5", poster: null, banner: "#fff59d", balloon: "#ff7043", tote: null };
const sign = { name: "MAGIC PRINTS", method: "typed", letters: [], free: null, deco: panda, decoAt: { x: 0.02, y: 0.08, w: 0.16, h: 0.84 }, bg: "#fff59d", fg: "#e91e63", layout: { x: 0.56, y: 0.5, s: 1 } };
const graphics = (n) => ({ steps: ["gfxIntro", "sign", ...products], sign, designs: Object.fromEntries(products.map((k, i) => [k, Array.from({ length: n }, (_, j) => ({ art: art(i + j + 1), color: j ? "#ffffff" : pcol[k] }))])), shown: {}, shirt: 0 });

const gym = { steps: ["festival"], slots: {} }; // The two shops open after the sports festival.
const SAVES = {
  start: { v: 1, started: true, store },
  full: { v: 1, started: true, store, gym, toys: toys(4), graphics: graphics(4) },
  one: { v: 1, started: true, store, gym, toys: toys(1), graphics: graphics(1) }
};

async function load(save, query = "") {
  await page.goto(base + "?e2e=1");
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
  await page.goto(base + "?e2e=1" + query);
}

const TOWN = {
  west: [-19.5, 5.6], toys: [-22, 5.8], meadow: [-21.4, -1.3], east: [15.5, 5.8], gym: [12, -6.2], board: [2.2, 9.0], store: [-9, 5.6]
};
for (const stage of ["start", "full"]) {
  if (only.length && !only.some((o) => o.includes(stage))) continue;
  await load(SAVES[stage]);
  await page.click("[data-test=continue]");
  await page.waitForFunction(() => window.__ms?.state().waiting === "place", null, { timeout: 30000 });
  // timed-mechanic: town arrival colour/camera transition.
  await page.waitForTimeout(1200);
  for (const [name, [x, z]] of Object.entries(TOWN)) {
    if (!want(`${stage}-${name}`) && only.length) continue;
    await page.evaluate(([x, z]) => window.__ms.game.player.place(x, z, Math.PI), [x, z]);
    // timed-mechanic: follow-camera damping after placing the player.
    await page.waitForTimeout(1400);
    await page.screenshot({ path: `${out}/town-${stage}-${name}.png` });
  }
  await page.click("[data-test=map]");
  // timed-mechanic: map-camera transition.
  await page.waitForTimeout(1800);
  await page.screenshot({ path: `${out}/town-${stage}-map.png` });
  console.log(stage, "map draw calls", await page.evaluate(() => window.__ms.game.engine.renderer.info.render.calls));
  await page.click("[data-test=map]");
}

for (const room of ["toys", "graphics"]) {
  for (const [stage, views] of [["start", ["overview"]], ["one", ["overview"]], ["full", null]]) {
    if (!want(`${room}-${stage}`)) continue;
    await load(SAVES[stage], `&scene=${room}`);
    await page.waitForFunction(() => window.__ms?.state().area !== null, null, { timeout: 30000 });
    // timed-mechanic: scene build and first frames.
    await page.waitForTimeout(1500);
    const all = views ?? await page.evaluate(() => Object.keys(window.__ms.game.room.views));
    for (const view of all) {
      await page.evaluate((v) => window.__ms.game.focus(window.__ms.game.room.views[v], true), view);
      // timed-mechanic: let animated displays move.
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${out}/${room}-${stage}-${view}.png` });
    }
    console.log(room, stage, "draw calls", await page.evaluate(() => window.__ms.game.engine.renderer.info.render.calls));
  }
}
// Close-ups of the geometry that used to flicker or overlap, two camera positions each (2026-12-02).
const CLOSE = {
  toys: { pinwheels: [[-2.2, 1.9, 1.2], [-2.2, 1.4, -1]], rug: [[-0.3, 2.2, 2.6], [-0.3, 0, -0.6]] },
  graphics: { printer: [[-0.8, 1.9, 0.2], [-0.8, 1, -2.4]] }
};
for (const [room, shots] of Object.entries(CLOSE)) {
  if (!want(`close-${room}`)) continue;
  await load(SAVES.full, `&scene=${room}`);
  await page.waitForFunction(() => window.__ms?.state().area !== null, null, { timeout: 30000 });
  // timed-mechanic: scene build and first frames.
  await page.waitForTimeout(1500);
  for (const [name, [pos, look]] of Object.entries(shots)) for (const i of [0, 1]) {
    await page.evaluate(([pos, look, i]) => {
      const v = window.__ms.game.room.views.overview;
      window.__ms.game.focus({ pos: v.pos.clone().set(pos[0] + i * 0.5, pos[1] + i * 0.3, pos[2]), look: v.look.clone().set(...look) }, true);
    }, [pos, look, i]);
    // timed-mechanic: let animated displays move.
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/close-${room}-${name}-${i}.png` });
  }
}
console.log(errors.length ? "page errors: " + errors.join(" | ") : "no page errors");
await browser.close();
}
