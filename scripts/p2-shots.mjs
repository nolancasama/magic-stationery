// Screenshot pass for polish pass 2 (2026-11-29): gym hoop / rackets, the freestanding goal, the broken
// window with its onlooker, store bags and scissors (posed open / closed), Taro wearing his bag, and the
// player wearing the after-talk rewards.
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/p2-shots.mjs <outDir>"
// Serves dist/ itself on port 4181 (vite preview, strict port) and stops it at the end.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const [out = ".tmp/p2-shots"] = process.argv.slice(2);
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

const v = (x, y, z) => ({ x, y, z });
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
  ...(rewards ? { rewards } : {})
});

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
  const shot = async (name, settle = 1200) => {
    // timed-mechanic: camera damping settles before the evidence is taken.
    await page.waitForTimeout(settle);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  const focus = (pos, look) => page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);
  const view = async (k) => focus(...(await page.evaluate((key) => { const w = window.__ms.game.room.views[key]; return [w.pos, w.look]; }, k)));
  const scene = async (id, query = "&fill=1") => {
    await page.goto(`${base}?e2e=1&scene=${id}${query}`);
    await page.waitForFunction(() => window.__ms?.game?.area !== null, null, { timeout: 30000 });
  };

  // ---- gym: hoop backboard, racket wall
  await scene("gym");
  await shot("gym-overview", 3500);
  for (const k of ["hoops", "wall"]) {
    await view(k);
    await shot(`gym-${k}`, 700);
  }
  await focus(v(-2.4, 2.4, 0.2), v(-2.4, 2.6, -2.8));
  await shot("gym-hoop-close", 700);

  // ---- store: every view; then the scissors and a bag posed
  for (const mode of ["", "&models=1"]) {
    const tag = mode ? "models" : "drawn";
    await scene("store", "&fill=1" + mode);
    await shot(`store-${tag}-overview`, 3500);
    const keys = await page.evaluate(() => Object.keys(window.__ms.game.room.views));
    console.log("store views:", keys.join(","));
    for (const k of keys.filter((key) => /bag|scissor|wall|shelf/i.test(key))) {
      await view(k);
      await shot(`store-${tag}-${k}`, 700);
    }
    const scissor = await page.evaluate(() => {
      const s = window.__ms.game.room.slots.scissors;
      const m = s?.items.find((i) => i);
      if (!m) return null;
      const p = new m.root.position.constructor();
      m.root.getWorldPosition(p);
      return [p.x, p.y, p.z, Object.keys(m.parts).join(",")];
    });
    console.log(`${tag} scissors:`, JSON.stringify(scissor));
    if (scissor) {
      const [x, y, z] = scissor;
      for (const [name, a] of [["open", 0.22], ["mid", 0.11], ["closed", 0], ["rest", null]]) {
        await page.evaluate((angle) => {
          for (const m of window.__ms.game.room.slots.scissors.items) {
            if (!m) continue;
            const arms = [m.parts.armA ?? m.parts.left, m.parts.armB ?? m.parts.right].filter(Boolean);
            if (angle === null) arms.forEach((p) => (p.rotation.z = 0));
            else arms.forEach((p, i) => (p.rotation.z = i ? -angle : angle));
          }
        }, a);
        await focus(v(x, y + 0.15, z + 0.9), v(x, y + 0.15, z));
        await shot(`store-${tag}-scissors-${name}-front`, 400);
        await focus(v(x + 0.6, y + 0.3, z + 0.7), v(x, y + 0.15, z));
        await shot(`store-${tag}-scissors-${name}-3q`, 400);
      }
    }
    const bag = await page.evaluate(() => {
      const s = window.__ms.game.room.slots.schoolbags;
      const m = s?.items.find((i) => i);
      if (!m) return null;
      const p = new m.root.position.constructor();
      m.root.getWorldPosition(p);
      return [p.x, p.y, p.z];
    });
    if (bag) {
      const [x, y, z] = bag;
      await focus(v(x, y + 0.2, z + 1.4), v(x, y, z));
      await shot(`store-${tag}-bags-front`, 500);
      await focus(v(x + 1.0, y + 0.4, z + 0.9), v(x, y, z));
      await shot(`store-${tag}-bags-3q`, 500);
      await focus(v(x + 1.3, y + 0.1, z + 0.15), v(x, y, z));
      await shot(`store-${tag}-bags-side`, 500);
      await page.evaluate(() => {
        const m = window.__ms.game.room.slots.schoolbags.items.find((i) => i);
        if (m?.parts.flap) m.parts.flap.rotation.x = -Math.PI * 140 / 180;
      });
      await focus(v(x + 0.5, y + 0.9, z + 0.9), v(x, y, z));
      await shot(`store-${tag}-bag-flap-open`, 500);
    }
  }

  // ---- town: broken window + onlooker, goal, Taro's bag, the player's rewards
  await page.goto(`${base}?e2e=1`);
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)),
    save({ earned: ["pencilBadge", "yellowHat", "pandaEars", "apron", "sportsHeadband"], worn: ["yellowHat", "apron", "pencilBadge"] }));
  await page.reload();
  await page.click("[data-test=continue]");
  await page.waitForFunction(() => window.__ms?.state().waiting === "place", null, { timeout: 30000 });
  console.log("window:", JSON.stringify(await page.evaluate(() => [window.__ms.game.town.windowBroken, window.__ms.game.town.windowOnlookerVisible])));
  await page.evaluate(() => { window.__ms.game.followingTown = false; window.__ms.game.townMap = true; });
  await focus(v(9.6, 1.6, -5.4), v(8.6, 1.3, -9.0));
  await shot("town-window-onlooker", 1500);
  await focus(v(12.4, 1.7, -3.6), v(16.0, 0.7, -5.4));
  await shot("town-goal", 700);
  await focus(v(17.5, 0.9, -3.0), v(16.0, 0.5, -5.4));
  await shot("town-goal-low", 700);
  const taro = await page.evaluate(() => {
    const t = window.__ms.game.cast.taro;
    t.stop?.();
    const p = t.position;
    return [p.x, p.z, t.root.parent ? t.back.children.length : -1];
  });
  console.log("taro back children:", taro[2]);
  await page.evaluate(() => { const t = window.__ms.game.cast.taro; t.faceHeading?.(0); });
  await focus(v(taro[0], 1.3, taro[1] - 2.0), v(taro[0], 0.8, taro[1]));
  await shot("town-taro-back", 900);
  await focus(v(taro[0] + 1.6, 1.2, taro[1] - 1.2), v(taro[0], 0.8, taro[1]));
  await shot("town-taro-3q", 600);
  const me = await page.evaluate(() => { const p = window.__ms.game.player.position; return [p.x, p.z]; });
  await page.evaluate(() => window.__ms.game.player.faceHeading?.(0));
  await focus(v(me[0], 1.3, me[1] + 2.0), v(me[0], 0.8, me[1]));
  await shot("town-player-rewards", 900);
  console.log("errors:", JSON.stringify(errors));
  await browser.close();
} finally {
  server.kill();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
}
