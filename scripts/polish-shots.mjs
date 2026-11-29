// Screenshot pass for the 2026-11-29 polish: gym layout, zoo animal sizes and signs, market
// crates, the town's school banner / bus stop / goal net / window, the objective pill.
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/polish-shots.mjs <outDir>"
// Serves dist/ itself on port 4181 (vite preview, strict port) and stops it at the end.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const [out = ".tmp/polish-shots"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 4181; // this project's registered preview port (run inside the test lock)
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
    // timed-mechanic: camera damping / entrances settle before the evidence is taken.
    await page.waitForTimeout(settle);
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  const focus = (pos, look) => page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);
  const scene = async (id, fill, view) => {
    await page.goto(`${base}?e2e=1&scene=${id}${fill ? "&fill=1" : ""}${view ? `&view=${view}` : ""}`);
    await page.waitForFunction(() => window.__ms?.game?.area !== null, null, { timeout: 30000 });
  };

  // ---- gym
  await scene("gym", false);
  await shot("gym-overview-erased", 2000);
  await scene("gym", true);
  await shot("gym-overview-filled", 3500);
  for (const view of ["hoops", "wall", "bats", "rack", "cart"]) {
    await focus(...(await page.evaluate((k) => { const w = window.__ms.game.room.views[k]; return [w.pos, w.look]; }, view)));
    await shot(`gym-${view}`, 600);
  }
  await focus(v(-1.6, 1.8, 2.6), v(-3.9, 0.5, 0.4));
  await shot("gym-vault-corner", 600);
  await focus(v(-2.4, 2.4, 0.2), v(-2.4, 2.6, -2.8));
  await shot("gym-hoop-support-close", 600);
  await focus(v(0.9, 1.6, -0.4), v(1.8, 0.3, -2.6));
  await shot("gym-bat-bucket-close", 600);

  // ---- zoo (bigger elephants and pandas, signs)
  await scene("zoo", true);
  await shot("zoo-overview", 3500);
  for (const view of ["elephants", "pandas", "monkeys", "penguins"]) {
    await focus(...(await page.evaluate((k) => { const w = window.__ms.game.room.views[k]; return [w.pos, w.look]; }, view)));
    await shot(`zoo-${view}`, 1500);
  }
  const signs = [["ELEPHANTS", -5.6, 4.05], ["MONKEYS", -1.9, -2.25], ["PANDAS", 5.0, -2.25], ["PENGUINS", 6.0, 4.95]];
  for (const [name, x, z] of signs) {
    await focus(v(x + 0.2, 1.1, z + 1.6), v(x, 0.75, z));
    await shot(`zoo-sign-${name.toLowerCase()}`, 500);
  }

  // ---- market (full crates)
  await scene("market", true, "overview");
  await shot("market-overview-filled", 3000);

  // ---- town: festival stage (banner), school front, bus stop, goal net, objective pill
  const art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 5, 5] }] };
  const slots = (keys, n = 3) => Object.fromEntries(keys.map((k) => [k, { tints: Array(n).fill(null) }]));
  const save = {
    v: 1, started: true,
    store: { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: slots(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"]) },
    school: { steps: ["arrive", "desks", "clock", "time", "letters", "bell"], slots: slots(["desks", "chairs"], 4), glyphs: Object.fromEntries(["n12", "n3", "n6", "n9", "ld", "lg", "lm", "lt"].map((k) => [k, art])) },
    zoo: { steps: ["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"], slots: slots(["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"]) },
    market: { steps: ["greet", "apples", "oranges", "vegetables", "fridge", "shopping"], slots: slots(["apples", "oranges", "tomatoes", "carrots", "milk", "eggs"]) },
    gym: { steps: ["coach", "soccer", "basketball", "tennis", "baseball"], slots: slots(["soccerBalls", "basketballs", "hoops", "rackets", "bats"]) },
    settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: false, sfx: false, touchpadPen: false }
  };
  await page.goto(`${base}?e2e=1`);
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
  await page.reload();
  await page.click("[data-test=continue]");
  await page.waitForFunction(() => window.__ms?.state().waiting === "place", null, { timeout: 30000 });
  await shot("town-objective-pill", 1500);
  await page.evaluate(() => window.__ms.game.player.place(5.2, -5.0, Math.PI));
  await shot("town-school-follow", 1500);
  // Straight on to the school front (banner over the SCHOOL sign), then the window and the goal.
  const front = await page.evaluate(() => {
    const g = window.__ms.game;
    g.followingTown = false;
    return true;
  });
  if (front) {
    await page.evaluate(() => { window.__ms.game.townMap = true; });
    await focus(v(5.2, 3.0, -2.5), v(5.2, 3.0, -9.0));
    await shot("town-school-front", 800);
    await focus(v(9.6, 1.6, -6.4), v(8.6, 1.3, -9.0));
    await shot("town-school-window", 600);
    await focus(v(12.4, 1.7, -3.6), v(16.0, 0.7, -5.4));
    await shot("town-goal-net", 600);
    await page.evaluate(() => window.__ms.game.town.setWindowBroken(true));
    await focus(v(9.6, 1.6, -6.4), v(8.6, 1.3, -9.0));
    await shot("town-school-window-broken", 600);
    await page.evaluate(() => window.__ms.game.town.setWindowBroken(false));
    await focus(v(5.0, 2.0, 13.4), v(5.9, 1.7, 10.5));
    await shot("town-bus-stop", 600);
  }
  console.log("errors:", JSON.stringify(errors));
  await browser.close();
} finally {
  server.kill();
  if (process.platform === "win32") spawn("taskkill", ["/pid", String(server.pid), "/t", "/f"], { stdio: "ignore" });
}
