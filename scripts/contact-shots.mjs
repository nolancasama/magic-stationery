// Hoop/backboard and soccer-ball/ground contact evidence (2026-12-19). Drawing mode only.
// Run after a build, inside the machine-wide lock:
// node tests/support/test-lock.mjs -- "npm run build && node scripts/contact-shots.mjs <outDir>"
// Owns a strict preview server (4182; PREVIEW_PORT overrides). Writes frames and report.json.
// Hoops: two hoop drawings of different widths on the gym's displays, front/side/angled/close frames,
// with every non-bracket vertex measured against the backboard's front face (z -2.595).
// Balls: four soccer-ball drawings (small, large, wide, wobbly) placed as the soccer cutaway places
// them (gym.ts takeBall, scale 0.8, on the schoolyard and the goal mat), lowest vertex vs the ground.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [output = ".tmp/contact-shots"] = process.argv.slice(2);
const out = path.resolve(output);
fs.mkdirSync(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? 4182);
const base = `http://127.0.0.1:${port}/`;
const report = { renderer: null, hoops: [], balls: [], shots: [], errors: [] };

const line = (p, c, w) => ({ p, c, ...(w ? { w } : {}) });
const art = (w, h, strokes, fills = []) => ({ w, h, lw: 4, strokes, fills });
const ring = (cx, cy, rx, ry, n = 28, wobble = 0) => Array.from({ length: n + 1 }, (_, i) => {
  const a = (i % n) / n * Math.PI * 2, k = 1 + wobble * Math.sin(a * 3 + 0.7);
  return [cx + Math.cos(a) * rx * k, cy + Math.sin(a) * ry * k];
}).flat();
const hoopArt = (w) => {
  const cx = w / 2, rx = w / 2 - 12;
  const strands = [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => line([cx - rx + 8 + t * (2 * rx - 16), 47, cx - rx * 0.5 + t * rx, 118], "#8d9dae", 3));
  return art(w, 135, [line(ring(cx, 30, rx, 18), "#d46738", 6), line([cx - rx + 6, 39, cx - rx * 0.5, 118, cx + rx * 0.5, 118, cx + rx - 6, 39], "#8d9dae", 3), ...strands,
    line([cx - rx + 14, 72, cx + rx - 14, 72], "#8d9dae", 3), line([cx - rx * 0.7, 96, cx + rx * 0.7, 96], "#8d9dae", 3)]);
};
const ballArt = (w, h, wobble = 0) => {
  const cx = w / 2, cy = h / 2, rx = w / 2 - 8, ry = h / 2 - 8;
  const patch = (x, y, r) => line(ring(x, y, r, r, 5), "#263238", 3);
  return art(w, h, [line(ring(cx, cy, rx, ry, 36, wobble), "#343e70", 5), patch(cx, cy, rx * 0.22), patch(cx - rx * 0.6, cy - ry * 0.45, rx * 0.15), patch(cx + rx * 0.6, cy - ry * 0.45, rx * 0.15), patch(cx, cy + ry * 0.68, rx * 0.15)],
    [{ x: cx + rx * 0.45, y: cy + ry * 0.1, c: "#fafafa" }]);
};
const hoops = { narrow: hoopArt(120), wide: hoopArt(170) };
const balls = { small: ballArt(80, 80), large: ballArt(200, 200), wide: ballArt(200, 150), wobbly: ballArt(150, 160, 0.06) };

const slots = (keys) => Object.fromEntries(keys.map((key) => [key, { tints: Array(8).fill(null) }]));
const save = {
  v: 1, started: true,
  gym: { steps: ["coach", "soccer", "basketball", "tennis", "baseball", "festival"], slots: slots(["soccerBalls", "basketballs", "hoops", "rackets", "bats"]) },
  settings: { mic: false, help: "normal", japanese: true, slowVoice: false, music: false, sfx: false, touchpadPen: false }
};
save.gym.slots.hoops.arts = [hoops.narrow, hoops.wide];
save.gym.slots.hoops.src = [0, 1, 0, 1, 0, 1, 0, 1];

let browser, server;
try {
  if (!fs.existsSync("dist/index.html")) throw new Error("build dist/index.html first");
  server = spawn(process.execPath, [path.resolve("node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  server.stdout.on("data", (c) => { log += c; });
  server.stderr.on("data", (c) => { log += c; });
  const deadline = Date.now() + 30_000;
  for (;;) {
    if (Date.now() > deadline || server.exitCode !== null) throw new Error("preview did not start: " + log);
    try { if (log.replace(/\x1b\[[0-9;]*m/g, "").includes(`:${port}/`) && (await fetch(base)).ok) break; } catch { /* polling */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ channel: "chromium", args: process.env.CB_SWIFTSHADER === "1" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] : [] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.on("pageerror", (e) => report.errors.push(e.message));
  await page.addInitScript((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
  const load = async (scene) => {
    await page.goto(`${base}?e2e=1&scene=${scene}`);
    await page.waitForFunction((id) => window.__ms?.game?.area === id, scene, { timeout: 30_000 });
    await page.evaluate(() => window.__ms.game.hud.setVisible(false));
  };
  const focus = async (pos, look) => {
    await page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);
    await page.waitForFunction(() => { const e = window.__ms.game.engine; return e.camera.position.distanceTo(e.goalPos) < 0.002 && e.camLook.distanceTo(e.goalLook) < 0.002; });
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  };
  const shot = async (name) => { await page.screenshot({ path: path.join(out, `${name}.png`) }); report.shots.push(`${name}.png`); };

  // ---- hoops
  await load("gym");
  report.renderer = await page.evaluate(() => {
    const gl = window.__ms.game.engine.renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "n/a";
  });
  console.log("[WebGL UNMASKED_RENDERER]", report.renderer);
  await page.waitForFunction(() => window.__ms.game.room.slots.hoops?.items.filter((m) => m.root.visible && m.root.parent).length >= 2, null, { timeout: 30_000 });
  report.hoops = await page.evaluate(() => {
    const g = window.__ms.game, BOARD = -2.595;
    return g.room.slots.hoops.items.filter((m) => m.root.visible && m.root.parent).map((m) => {
      m.root.updateWorldMatrix(true, true);
      const p = g.engine.camera.position.clone();
      let hoopBack = Infinity, bracketBack = Infinity, bracketFront = -Infinity, rimFront = -Infinity;
      m.root.traverse((o) => {
        const pos = o.geometry?.getAttribute("position");
        if (!pos || !o.visible) return;
        for (let i = 0; i < pos.count; i++) {
          const z = p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).z;
          if (o.name === "hoop-bracket") { bracketBack = Math.min(bracketBack, z); bracketFront = Math.max(bracketFront, z); }
          else { hoopBack = Math.min(hoopBack, z); rimFront = Math.max(rimFront, z); }
        }
      });
      return { x: m.root.position.x, method: m.parts.sprite?.userData.drawnVolume ?? "flat", boardFront: BOARD,
        hoopClearance: hoopBack - BOARD, bracketOnBoard: bracketBack - BOARD, bracketTip: bracketFront, rimBack: hoopBack, rimFront };
    });
  });
  const hx = -2.4;
  await focus({ x: 0, y: 2.3, z: 3.4 }, { x: 0, y: 2.3, z: -2.6 }); await shot("hoop-front-wide");
  await focus({ x: hx, y: 2.55, z: 0.2 }, { x: hx, y: 2.45, z: -2.4 }); await shot("hoop-front-close");
  await focus({ x: hx + 2.2, y: 2.6, z: -2.15 }, { x: hx, y: 2.45, z: -2.35 }); await shot("hoop-side");
  await focus({ x: hx + 1.3, y: 3.3, z: -0.6 }, { x: hx, y: 2.45, z: -2.35 }); await shot("hoop-angled-above");
  await focus({ x: hx - 1.1, y: 1.9, z: -0.9 }, { x: hx, y: 2.5, z: -2.4 }); await shot("hoop-angled-below");

  // ---- soccer balls in the schoolyard, placed like the soccer cutaway's takeBall()
  // The soccer cutaway shows the town scene from the gym; do the same.
  await page.evaluate(() => { const g = window.__ms.game; g.engine.setScene(g.town.scene); });
  const placements = { small: [12.6, -5.75, "yard"], large: [13.4, -5.6, "yard"], wide: [14.2, -5.2, "yard"], wobbly: [15.6, -5.3, "goal mat"] };
  report.balls = await page.evaluate(({ balls, placements }) => {
    const g = window.__ms.game, scene = g.town.scene, top = { yard: 0.04, "goal mat": 0.076 };
    window.__contactBalls = [];
    return Object.entries(balls).map(([name, art]) => {
      const m = g.makeItem("soccerBall", 0, art, null);
      const h = m.art ? m.h : m.height;
      const holder = m.root.parent ? m.root.parent : new m.root.constructor();
      m.root.position.set(0, -h / 2, 0);
      holder.add(m.root);
      holder.scale.setScalar(0.8);
      const [x, z, ground] = placements[name];
      const rad = (h / 2) * 0.8;
      holder.position.set(x, top[ground] + rad, z);
      holder.rotation.z = 1.1; // rolled: a sphere's lowest point must not change
      scene.add(holder);
      window.__contactBalls.push(holder);
      holder.updateWorldMatrix(true, true);
      const p = g.engine.camera.position.clone();
      let low = Infinity, minX = Infinity, maxX = -Infinity;
      holder.traverse((o) => {
        const pos = o.geometry?.getAttribute("position");
        if (!pos || !o.visible) return;
        for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); low = Math.min(low, p.y); minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); }
      });
      return { name, method: m.parts.sprite?.userData.drawnVolume ?? "flat", ground, groundTop: top[ground], diameter: maxX - minX, rad, gap: low - top[ground] };
    });
  }, { balls, placements });
  await focus({ x: 13.6, y: 0.45, z: -3.9 }, { x: 14.0, y: 0.12, z: -5.5 }); await shot("balls-ground-level");
  await focus({ x: 11.2, y: 1.6, z: -3.2 }, { x: 14.2, y: 0.15, z: -5.5 }); await shot("balls-angled");
  await focus({ x: 16.6, y: 0.35, z: -4.3 }, { x: 15.6, y: 0.12, z: -5.3 }); await shot("ball-on-goal-mat");
  report.status = report.errors.length ? "errors" : "ok";
} catch (error) {
  report.status = "failed";
  report.errors.push(String(error?.stack ?? error));
} finally {
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
  await browser?.close();
  server?.kill();
  console.log(JSON.stringify({ status: report.status, hoops: report.hoops, balls: report.balls, errors: report.errors }, null, 1));
}
