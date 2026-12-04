// Rendered audit of the 2026-12-04 fix pass: test-ride camera, eraser, growing flowers, shelves, the drawn bus, both zoo gates.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/fixpass-shots.mjs <dir> [bike,flowers,shelves,bus,zoo]"
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { sampleBikeDesign } from "../src/game/bike/samples.ts";
import { sampleBookstore } from "../src/game/story/debugArt.ts";

const out = process.argv[2] ?? ".ai/fix-shots";
const only = process.argv[3]?.split(",");
const want = (k) => !only || only.includes(k);
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });

const ring = (cx, cy, rx, ry = rx, n = 24) => Array.from({ length: n + 1 }, (_, i) => [Math.round(cx + rx * Math.cos(i / n * 6.283)), Math.round(cy + ry * Math.sin(i / n * 6.283))]).flat();
const FLOWER = { w: 140, h: 140, lw: 9, strokes: [
  ...[0, 1, 2, 3, 4].map((k) => ({ c: "#ec407a", p: ring(70 + 38 * Math.cos(k * 1.2566), 70 + 38 * Math.sin(k * 1.2566), 24, 24, 12) })), { c: "#fbc02d", p: ring(70, 70, 18, 18, 12) }
], fills: [{ x: 70, y: 70, c: "#fff176" }] };
const BUSES = {
  // A cat bus: ears, round nose, tail; windows; stripes.
  cat: { w: 520, h: 250, lw: 9, strokes: [
    { c: "#ef6c00", p: [30, 225, 12, 170, 20, 110, 45, 78, 50, 20, 92, 62, 150, 58, 190, 12, 205, 66, 420, 60, 470, 80, 480, 130, 510, 60, 514, 150, 486, 190, 480, 228, 30, 225] },
    { c: "#212121", p: ring(60, 120, 9) }, { c: "#212121", p: [18, 160, 50, 168] }, { c: "#1565c0", p: [230, 85, 300, 85, 300, 140, 230, 140, 230, 85] },
    { c: "#1565c0", p: [330, 85, 400, 85, 400, 140, 330, 140, 330, 85] }, { c: "#6d4c41", p: [420, 66, 430, 110] }, { c: "#6d4c41", p: [446, 70, 452, 110] }
  ], fills: [{ x: 260, y: 110, c: "#b3e5fc" }, { x: 360, y: 110, c: "#b3e5fc" }, { x: 210, y: 190, c: "#ffcc80" }] },
  // A tall, short double-decker with a wobbly outline.
  tall: { w: 300, h: 280, lw: 9, strokes: [
    { c: "#c62828", p: [20, 265, 14, 140, 22, 18, 150, 10, 284, 20, 290, 150, 282, 268, 20, 265] }, { c: "#283593", p: [40, 40, 120, 40, 120, 90, 40, 90, 40, 40] },
    { c: "#283593", p: [160, 40, 250, 40, 250, 90, 160, 90, 160, 40] }, { c: "#283593", p: [150, 140, 250, 140, 250, 190, 150, 190, 150, 140] }
  ] },
  // An unclosed sketch: no body of its own.
  open: { w: 480, h: 200, lw: 9, strokes: [{ c: "#2e7d32", p: [10, 190, 20, 40, 180, 12, 300, 14] }, { c: "#2e7d32", p: [360, 20, 470, 60, 468, 130] }, { c: "#6a1b9a", p: [100, 100, 220, 120, 340, 95] }] }
};

let browser;
try {
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2"), ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  await page.goto(`${base}?e2e=1&debug=1&go=1&speed=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => { document.querySelector(".dbg").hidden = true; window.__ms.game.objective(null); window.__ms.game.save.settings.mic = false; });
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const until = async (cond, ms = 90000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await cond()) return;
      if (await next.isVisible()) await next.click({ timeout: 500 }).catch(() => {});
      await page.waitForTimeout(120);
    }
    throw new Error(`timed out: ${cond}`);
  };
  const stand = async (x, z) => {
    await page.evaluate(([x, z]) => { const g = window.__ms.game; g.setTownMap(false); g.player.stop(); g.player.place(x, z, Math.PI); document.activeElement?.blur(); }, [x, z]);
    await page.waitForTimeout(900);
  };
  const look = async (pos, at) => {
    await page.evaluate(([pos, look]) => { const g = window.__ms.game; g.setTownMap(true); g.engine.focus(pos, look, true); }, [pos, at]);
    await page.waitForTimeout(300);
  };
  const rebuild = (src, arg) => page.evaluate(([src, arg]) => {
    const g = window.__ms.game;
    new Function("pg", "arg", src)(g.save.postgame, arg);
    g.enterRoom("books", true);
    g.enterTown("books");
  }, [src, arg]);

  if (want("flowers")) {
    await page.evaluate((f) => { window.__ms.game.save.postgame.flowers.designs = [f]; }, FLOWER);
    await stand(-11.0, 5.3);
    await page.waitForFunction(() => window.__ms.game.townSpotState.prompt?.startsWith("flowers"));
    await shot("flowers-0-before");
    await page.keyboard.press("Space");
    await page.locator("[data-test=flower-reuse]").click();
    await page.waitForTimeout(1500);
    await shot("flowers-1-growing");
    await page.waitForTimeout(1500);
    await shot("flowers-2-grown-no-reload");
    const grown = await page.evaluate(() => window.__ms.postgame.flowers());
    await page.waitForFunction(() => !window.__ms.game.townSpotState.active);
    await stand(-11.0, 5.3);
    await shot("flowers-3-follow-camera");
    await rebuild("", null);
    await stand(-11.0, 5.3);
    await shot("flowers-4-after-leaving-and-returning");
    console.log("flowers", JSON.stringify(grown), JSON.stringify(await page.evaluate(() => window.__ms.postgame.flowers())));
  }

  if (want("bike")) {
    const big = sampleBikeDesign("oval");
    const small = sampleBikeDesign("circle");
    const shrink = (art, cx, cy, k) => ({ ...art, strokes: art.strokes.map((s) => ({ ...s, p: s.p.map((v, i) => i % 2 ? cy + (v - cy) * k : cx + (v - cx) * k) })) });
    for (const w of ["rear", "front"]) { const c = small[w].hub; small[w].art = shrink(small[w].art, c.x, c.y, 0.45); }
    const designs = { oval: big, small, irregular: sampleBikeDesign("irregular"), offset: sampleBikeDesign("offset") };
    const sight = () => page.evaluate(() => window.__ms.postgame.bike.testSight(window.__ms.game));
    let first = true;
    for (const [name, design] of Object.entries(designs)) {
      await page.evaluate((d) => { window.__ms.game.save.postgame.bike.design = d; }, design);
      await stand(-4.0, 5.6);
      await page.waitForFunction(() => window.__ms.game.townSpotState.prompt === "bike");
      await page.keyboard.press("Space");
      await until(async () => {
        const change = page.locator("[data-test=bike-change]");
        if (await change.isVisible()) await change.click();
        return page.locator("[data-test=bike-designer]").isVisible();
      });
      if (first) {
        first = false;
        await shot("bike-0-designer-pen");
        await page.locator("[data-test=bike-tool-eraser]").click();
        const b = await page.locator("[data-test=bike-canvas]").boundingBox();
        const at = (x, y) => [b.x + x * b.width / 800, b.y + y * b.height / 420];
        await page.mouse.move(...at(150, 200));
        await page.mouse.down();
        await page.mouse.move(...at(215, 205), { steps: 8 });
        await page.waitForTimeout(100);
        await shot("bike-0-eraser-in-use");
        await page.mouse.up();
        await page.locator("[data-test=bike-rear-undo]").click();
        await page.locator("[data-test=bike-next]").click();
        await shot("bike-0-eraser-frame");
        await page.locator("[data-test=bike-back]").click();
      }
      for (let n = 0; n < 2; n++) await page.locator("[data-test=bike-next]").click();
      await page.locator("[data-test=bike-test-ride]").click();
      await page.waitForFunction(() => window.__ms.postgame.bike.testSight(window.__ms.game));
      await page.waitForTimeout(1600);
      await shot(`bike-${name}-1-before`);
      console.log(name, "before", JSON.stringify(await sight()));
      for (const x of [0.5, 5, 9]) {
        await page.waitForFunction((x) => { const s = window.__ms.postgame.bike.state(); return s.riding === "test" && s.x > x; }, x, { timeout: 30000, polling: 30 });
        await shot(`bike-${name}-2-at-${x}`);
        console.log(name, x, JSON.stringify(await sight()));
      }
      await page.waitForFunction(() => window.__ms.postgame.bike.state().riding === null && !document.querySelector(".dialogue").classList.contains("hidden"), null, { timeout: 30000 });
      await page.waitForTimeout(700);
      await shot(`bike-${name}-3-feedback`);
      console.log(name, "feedback", JSON.stringify(await sight()));
      await until(() => page.locator("[data-test=bike-finish]").isVisible());
      await shot(`bike-${name}-4-what-next`);
      await page.locator("[data-test=bike-finish]").click();
      await until(() => page.evaluate(() => !window.__ms.game.townSpotState.active));
    }
    await stand(-4.0, 5.6);
    await shot("bike-9-back-in-town");
  }

  if (want("bus")) {
    for (const [name, art] of Object.entries(BUSES)) {
      await rebuild("pg.bus.art = arg; pg.bus.restored = true; pg.bus.passenger = 'away';", art);
      await page.evaluate(() => window.__ms.game.town.setSpotRestored("busStop", true));
      await stand(1.6, 9.7);
      await page.evaluate(() => window.__ms.postgame.bus.soon());
      await page.waitForFunction(() => { const s = window.__ms.postgame.bus.state(); return s.phase === "arriving" && s.x < 12; }, null, { timeout: 30000 });
      await shot(`bus-${name}-1-arriving`);
      await page.waitForFunction(() => window.__ms.postgame.bus.state().exchange === "walking", null, { timeout: 30000 });
      await page.waitForTimeout(500);
      await shot(`bus-${name}-2-door-open`);
      await look({ x: 4.6, y: 3.4, z: 17 }, { x: 6.2, y: 1.2, z: 8.4 });
      await shot(`bus-${name}-3-close`);
      await look({ x: -1.5, y: 5, z: 13.5 }, { x: 6.2, y: 1.2, z: 8 });
      await shot(`bus-${name}-4-from-front-left`);
      await page.evaluate(() => { const g = window.__ms.game; g.setTownMap(false); g.setTownMap(true); });
      await page.waitForTimeout(1200);
      await shot(`bus-${name}-5-map`);
      await page.evaluate(() => window.__ms.game.setTownMap(false));
      await page.waitForFunction(() => window.__ms.postgame.bus.state().phase === "leaving", null, { timeout: 30000 });
      await page.waitForTimeout(900);
      await shot(`bus-${name}-6-leaving`);
      console.log("bus", name, JSON.stringify(await page.evaluate(() => { const { fit, closed } = window.__ms.postgame.bus.state(); return { fit, closed }; })));
      if (name === "cat") {
        await page.waitForFunction(() => window.__ms.postgame.bus.state().phase === "gone", null, { timeout: 40000 });
        await page.evaluate(() => window.__ms.postgame.bus.soon());
        await page.waitForFunction(() => window.__ms.postgame.bus.state().exchange === "walking", null, { timeout: 40000 });
        await page.waitForTimeout(1200);
        await shot("bus-cat-7-boarding");
      }
    }
    await rebuild("pg.bus.passenger = 'bench'; pg.bus.restored = true;", null);
    await stand(3.6, 9.55);
    await page.waitForFunction(() => window.__ms.game.townSpotState.prompt === "bus");
    await page.keyboard.press("Space");
    await page.locator("[data-test=bus-new]").click();
    await page.waitForFunction(() => window.__ms.game.draw.isOpen);
    await page.waitForTimeout(700);
    await shot("bus-0-paper");
    await page.locator("[data-test=draw-close]").click();
    await until(() => page.evaluate(() => !window.__ms.game.townSpotState.active));
  }

  if (want("zoo")) {
    await page.evaluate(() => window.__ms.game.setTownMap(true));
    await page.waitForTimeout(1500);
    await shot("zoo-1-map");
    await look({ x: -14.3, y: 14, z: 2 }, { x: -14.3, y: 0, z: -12.5 });
    await shot("zoo-2-town-overview");
    await stand(-11.5, -6.4);
    await shot("zoo-3-follow-forecourt");
    await stand(-5.8, -5.6);
    await shot("zoo-4-approaching-gate");
    await stand(-5.8, -7.9);
    await shot("zoo-5-at-gate");
    await stand(-2.4, -9.0);
    await shot("zoo-5-from-lane");
    await look({ x: -5.2, y: 3.4, z: -2.6 }, { x: -6.6, y: 0.8, z: -10 });
    await shot("zoo-5-gate-close");
    await page.evaluate(() => { window.__ms.game.setTownMap(false); window.__ms.clickPlace("zoo"); });
    await page.waitForFunction(() => window.__ms.state().area === "zoo", null, { timeout: 30000 });
    await page.waitForTimeout(500);
    await shot("zoo-6-entry-overview");
    await page.waitForTimeout(3000);
    // Real keys, so the follow camera is the one a child gets.
    const hold = async (key, ms, name) => {
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.down(key);
      await page.waitForTimeout(ms);
      await page.keyboard.up(key);
      await page.waitForTimeout(900);
      await shot(name);
      console.log(name, JSON.stringify(await page.evaluate(() => { const p = window.__ms.game.player.position; return [p.x, p.z].map((v) => +v.toFixed(2)); })));
    };
    await hold("KeyW", 350, "zoo-7-just-inside");
    await hold("KeyW", 500, "zoo-7-promenade");
    await hold("KeyA", 900, "zoo-7-promenade-west");
    await hold("KeyD", 950, "zoo-7-promenade-back");
    await hold("KeyS", 1500, "zoo-8-before-exit");
    await page.evaluate(() => { const g = window.__ms.game; void g.npcEnter("ken", 6.5, 6.4); });
    for (const [i, t] of [900, 900, 1200].entries()) { await page.waitForTimeout(t); await shot(`zoo-9-visitor-enters-${i}`); }
    await page.waitForTimeout(3000);
    for (const v of ["penguins", "pandas", "plaza"]) {
      await page.evaluate((v) => { const g = window.__ms.game; g.focus(g.zoo.views[v], true); }, v);
      await page.waitForTimeout(250);
      await shot(`zoo-view-${v}`);
    }
    await page.evaluate(() => window.__ms.game.enterTown("zoo"));
  }

  if (want("shelves")) {
    for (const done of [false, true]) {
      await page.evaluate(([bs, done]) => {
        const g = window.__ms.game;
        Object.assign(g.save.postgame.bookstore, bs, { finished: done, restored: done });
        if (g.area !== "town") g.enterTown(null);
        g.enterRoom("books", true);
        g.bookstore.setRestored(done);
      }, [sampleBookstore(), done]);
      const k = done ? "restored" : "grey";
      for (const [name, pos, at] of [
        ["all", { x: 0, y: 2.2, z: 3.6 }, { x: -0.2, y: 1.1, z: -2.7 }], ["left", { x: -4.0, y: 1.9, z: -0.4 }, { x: -2.9, y: 0.9, z: -2.7 }],
        ["middle", { x: 0.6, y: 2.3, z: -0.3 }, { x: -0.9, y: 1.3, z: -2.7 }], ["right", { x: 3.0, y: 2.3, z: -0.3 }, { x: 1.5, y: 1.3, z: -2.7 }], ["display", { x: 2.9, y: 2.0, z: -0.6 }, { x: 3.5, y: 1.3, z: -2.6 }]
      ]) {
        await page.evaluate(([pos, look]) => window.__ms.game.focus({ pos, look }, true), [pos, at]);
        await page.waitForTimeout(250);
        await shot(`shelves-${k}-${name}`);
      }
    }
  }
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
}
