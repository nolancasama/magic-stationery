// Screenshot pass for the corrective pass (2026-11-29): scissors drawings posed closed / open / as drawn,
// the flat schoolbag (hooks, Taro's back), the player's rewards, the broken window and its onlooker.
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/p3-shots.mjs <outDir>"
// Serves dist/ itself on port 4181 (vite preview, strict port) and stops it at the end.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const [out = ".tmp/p3-shots"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 4181;
const base = `http://127.0.0.1:${port}/`;
const server = spawn("npx", ["vite", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { shell: true, stdio: "ignore" });
const ready = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("preview did not start");
};

// ---- children's scissors drawings (canvas units, y down)
const line = (cx, cy, deg, len, c = "#2f3a75") => {
  const r = (deg * Math.PI) / 180, dx = (Math.sin(r) * len) / 2, dy = (Math.cos(r) * len) / 2;
  return { c, p: [cx - dx, cy - dy, cx + dx, cy + dy] };
};
const loop = (cx, cy, rx, ry = rx, c = "#d33a3a") => ({ c, p: Array.from({ length: 15 }, (_, i) => [cx + Math.cos((i * Math.PI) / 7) * rx, cy + Math.sin((i * Math.PI) / 7) * ry]).flat() });
/** Blades up, finger loops at the bottom ends; `open` degrees between blades; turned `turn` degrees. */
const scissors = (open, turn = 0, loopR = 9, wobble = 0) => {
  const a = line(50, 48, turn + open / 2 + wobble, 84), b = line(50, 48, turn - open / 2, 76);
  return { w: 100, h: 100, lw: 5, strokes: [a, b, loop(a.p[2], a.p[3], loopR, loopR * 0.8), loop(b.p[2], b.p[3], loopR * 1.1, loopR * 0.8)] };
};
const DRAWINGS = {
  "wide-open": scissors(70),
  "almost-closed": scissors(12),
  "diagonal": scissors(40, 40),
  "uneven": scissors(48, -8, 10, 9),
  "big-handles": scissors(44, 0, 17)
};

const art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 5, 5] }] };
const slots = (keys, n = 3) => Object.fromEntries(keys.map((k) => [k, { tints: Array(n).fill(null) }]));
const save = (rewards) => ({
  v: 1, started: true,
  store: { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: slots(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"]) },
  school: { steps: ["arrive", "desks", "clock", "time", "letters", "bell"], slots: slots(["desks", "chairs"], 4), glyphs: Object.fromEntries(["n12", "n3", "n6", "n9", "ld", "lg", "lm", "lt"].map((k) => [k, art])) },
  zoo: { steps: ["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"], slots: slots(["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"]) },
  market: { steps: ["greet", "apples", "oranges", "vegetables", "fridge", "shopping"], slots: slots(["apples", "oranges", "tomatoes", "carrots", "milk", "eggs"]) },
  gym: { steps: ["coach", "soccer", "basketball", "tennis", "baseball"], slots: slots(["soccerBalls", "basketballs", "hoops", "rackets", "bats"]) },
  settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: false, sfx: false, touchpadPen: false },
  rewards
});
const ALL = ["pencilHat", "starBadge", "animalEars", "shopApron", "sportsHeadband"];

try {
  await ready();
  const browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = async (name, settle = 900) => {
    // timed-mechanic: camera damping settles before the evidence is taken.
    await page.waitForTimeout(settle);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  const focus = (pos, look) => page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);

  // ---- scissors: five drawings in a row, each posed closed / open / as drawn (drawing mode, then models)
  for (const mode of ["", "&models=1"]) {
    await page.goto(`${base}?e2e=1&scene=store&fill=1${mode}`);
    await page.waitForFunction(() => window.__ms?.game?.area !== null, null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    const ranges = await page.evaluate((drawings) => {
      const g = window.__ms.game;
      const row = [];
      Object.values(drawings).forEach((a, i) => {
        const m = g.makeItem("scissors", 0, a, null);
        m.root.position.set(-1.6 + i * 0.8, 0.9, 0.9);
        m.root.scale.setScalar(1.6);
        g.room.scene.add(m.root);
        row.push(m);
      });
      window.__row = row;
      return row.map((m) => m.root.userData.snipRange);
    }, DRAWINGS);
    console.log(mode || "drawing", "snip ranges (deg):", JSON.stringify(ranges.map((r) => r && [r.closed, r.open].map((v) => Math.round((v * 180) / Math.PI)))));
    for (const pose of ["drawn", "closed", "open"]) {
      await page.evaluate((p) => {
        for (const m of window.__row) {
          const r = m.root.userData.snipRange;
          const a = p === "drawn" ? 0 : p === "closed" ? r.closed : r.open;
          m.parts.armA.rotation.z = a;
          m.parts.armB.rotation.z = -a;
        }
      }, pose);
      await focus({ x: 0, y: 1.25, z: 3.2 }, { x: 0, y: 1.2, z: 0.9 });
      await shot(`scissors-${mode ? "models" : "drawn"}-${pose}`, 500);
    }
  }

  // ---- the flat schoolbag on the hooks (drawing mode)
  await page.goto(`${base}?e2e=1&scene=store&fill=1`);
  await page.waitForFunction(() => window.__ms?.game?.area !== null, null, { timeout: 30000 });
  await page.waitForTimeout(2500);
  const bag = await page.evaluate(() => {
    const m = window.__ms.game.room.slots.schoolbags.items.find((i) => i);
    const p = new m.root.position.constructor();
    m.root.getWorldPosition(p);
    return [p.x, p.y, p.z];
  });
  await focus({ x: bag[0], y: bag[1] + 0.3, z: bag[2] + 1.8 }, { x: bag[0], y: bag[1] + 0.2, z: bag[2] });
  await shot("schoolbag-hooks", 600);

  // ---- town: outfits on the player, Taro's flat bag, the window and its onlooker
  for (const [name, worn] of [["hat-star-apron", ["pencilHat", "starBadge", "shopApron"]], ["ears", ["animalEars"]], ["headband-star", ["sportsHeadband", "starBadge"]]]) {
    await page.goto(`${base}?e2e=1`);
    await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save({ earned: ALL, worn }));
    await page.reload();
    await page.click("[data-test=continue]");
    await page.waitForFunction(() => window.__ms?.state().waiting === "place", null, { timeout: 30000 });
    await page.evaluate(() => { window.__ms.game.followingTown = false; window.__ms.game.townMap = true; });
    const me = await page.evaluate(() => { const p = window.__ms.game.player.position; window.__ms.game.player.faceHeading?.(0); return [p.x, p.z]; });
    await focus({ x: me[0], y: 1.25, z: me[1] + 1.9 }, { x: me[0], y: 0.85, z: me[1] });
    await shot(`outfit-${name}-front`, 900);
    await focus({ x: me[0] + 1.8, y: 1.3, z: me[1] + 0.2 }, { x: me[0], y: 0.85, z: me[1] });
    await shot(`outfit-${name}-side`, 600);
    if (name === "hat-star-apron") {
      const taro = await page.evaluate(() => { const t = window.__ms.game.cast.taro; t.faceHeading?.(0); return [t.position.x, t.position.z]; });
      await focus({ x: taro[0], y: 1.3, z: taro[1] - 2.0 }, { x: taro[0], y: 0.8, z: taro[1] });
      await shot("taro-flat-bag-back", 900);
      console.log("window:", JSON.stringify(await page.evaluate(() => [window.__ms.game.town.windowBroken, window.__ms.game.town.windowOnlookerVisible])));
      await focus({ x: 9.6, y: 1.6, z: -5.4 }, { x: 8.6, y: 1.3, z: -9.0 });
      await shot("town-window-onlooker", 1200);
    }
  }
  console.log("errors:", JSON.stringify(errors));
  await browser.close();
} finally {
  server.kill();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
}
