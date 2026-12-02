// Screenshot pass for the toy store and the graphics shop (2026-12-02): the extended street, both
// exteriors (before / after), the meadow, products in town, the map, and both interiors empty and full.
// Usage: node scripts/shops-shots.mjs <baseUrl> <outDir> [only...]
import { chromium } from "@playwright/test";
import fs from "node:fs";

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
const toyKinds = ["kite", "car", "top", "kendama", "plush"];
const colours = { kite: null, car: "#e53935", top: "#fdd835", kendama: "#1e88e5", plush: null };
const toys = (n) => ({ steps: ["toyIntro", ...toyKinds], designs: Object.fromEntries(toyKinds.map((k, i) => [k, Array.from({ length: n }, (_, j) => ({ art: art(i + j), color: j ? ["#43a047", "#8e24aa", "#fb8c00"][j - 1] : colours[k] }))])), shown: {}, kendama: 3, records: {} });
const products = ["tshirt", "poster", "banner", "balloon", "tote"];
const pcol = { tshirt: "#1e88e5", poster: null, banner: "#fff59d", balloon: "#ff7043", tote: null };
const sign = { name: "MAGIC PRINTS", method: "typed", letters: [], free: null, deco: panda, decoAt: { x: 0.02, y: 0.08, w: 0.16, h: 0.84 }, bg: "#fff59d", fg: "#e91e63", layout: { x: 0.56, y: 0.5, s: 1 } };
const graphics = (n) => ({ steps: ["gfxIntro", "sign", ...products], sign, designs: Object.fromEntries(products.map((k, i) => [k, Array.from({ length: n }, (_, j) => ({ art: art(i + j + 1), color: j ? "#ffffff" : pcol[k] }))])), shown: {}, shirt: 0 });

const SAVES = {
  start: { v: 1, started: true, store },
  full: { v: 1, started: true, store, toys: toys(4), graphics: graphics(4) },
  one: { v: 1, started: true, store, toys: toys(1), graphics: graphics(1) }
};

async function load(save, query = "") {
  await page.goto(base + "?e2e=1");
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
  await page.goto(base + "?e2e=1" + query);
}

const TOWN = {
  west: [-19.5, 5.6], toys: [-22, 5.8], meadow: [-21.4, -1.3], east: [15.5, 5.8], gym: [12, -6.2], board: [3.4, 5.4], store: [-9, 5.6]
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
console.log(errors.length ? "page errors: " + errors.join(" | ") : "no page errors");
await browser.close();
