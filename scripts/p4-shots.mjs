// Evidence for the six visual corrections (2026-11-29).
// Run only inside the machine-wide test lock:
// node tests/support/test-lock.mjs -- "npm run build && node scripts/p4-shots.mjs <outDir>"
// Append --outfits-only for a framing-only headwear pass in a fresh output directory.
// Owns its preview server and browser; uses the worktree preview port by default.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import { actionShots } from "./p4-action-shots.mjs";

const [out = ".tmp/p4-shots", mode] = process.argv.slice(2);
const outfitsOnly = mode === "--outfits-only";
const startedAt = Date.now();
fs.mkdirSync(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (fs.statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
// Own the actual server process, avoiding Windows shell grandchildren that
// taskkill cannot reliably enumerate in the managed sandbox.
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: "ignore", windowsHide: true });
let browser;
const ready = async () => {
  const until = Date.now() + 30000;
  while (Date.now() < until) {
    if (server.exitCode !== null) throw new Error(`preview exited: ${server.exitCode}`);
    try {
      const response = await fetch(base, { signal: AbortSignal.timeout(1000) });
      if (response.ok) {
        const normalise = (s) => s.replace(/\r\n?/g, "\n").trimEnd();
        if (normalise(await response.text()) !== normalise(fs.readFileSync("dist/index.html", "utf8"))) throw new Error("WRONG_SERVER: preview differs from this build");
        return;
      }
    } catch (error) {
      if (String(error).includes("WRONG_SERVER")) throw error;
    }
    // Poll HTTP readiness; this never guesses when a game animation has finished.
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("preview did not start");
};

const art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 5, 5] }] };
const slots = (keys, n = 3) => Object.fromEntries(keys.map((k) => [k, { tints: Array(n).fill(null) }]));
const ALL = ["pencilHat", "starBadge", "animalEars", "shopApron", "sportsHeadband"];
const save = (worn) => ({
  v: 1, started: true,
  store: { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: slots(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"]) },
  school: { steps: ["arrive", "desks", "clock", "time", "letters", "bell"], slots: slots(["desks", "chairs"], 4), glyphs: Object.fromEntries(["n12", "n3", "n6", "n9", "ld", "lg", "lm", "lt"].map((k) => [k, art])) },
  zoo: { steps: ["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"], slots: slots(["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"]) },
  market: { steps: ["greet", "apples", "oranges", "vegetables", "fridge", "shopping"], slots: slots(["apples", "oranges", "tomatoes", "carrots", "milk", "eggs"]) },
  gym: { steps: ["coach", "soccer", "basketball", "tennis", "baseball"], slots: slots(["soccerBalls", "basketballs", "hoops", "rackets", "bats"]) },
  settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: false, sfx: false, touchpadPen: false },
  rewards: { earned: ALL, worn }
});

try {
  await ready();
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", renderer);
  console.log("[workers] 1");
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const shot = async (name) => {
    // timed-mechanic: allow the snapped camera's damping and one rendered frame to settle.
    await page.waitForTimeout(180);
    const path = `${out}/${name}.png`;
    await page.screenshot({ path });
    console.log("[evidence]", path);
  };
  const focus = (pos, look) => page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);
  const v = (x, y, z) => ({ x, y, z });

  // All rooms share the same doorway coordinates; view every frame from inside.
  for (const room of outfitsOnly ? [] : ["store", "school", "market", "gym"]) {
    await page.goto(`${base}?e2e=1&scene=${room}&fill=1`);
    await page.waitForFunction((id) => {
      const g = window.__ms?.game;
      return g?.place === id && Object.values(g.room.slots).every((s) => s.items.length && s.items.every(Boolean));
    }, room, { timeout: 30000 });
    await page.evaluate(() => window.__ms.game.room.setDoor(0));
    for (const [name, pos, look] of [
      ["front", v(1.7, 1.7, 1.7), v(4.6, 1.3, 1.7)],
      ["oblique", v(2.7, 1.65, 3.0), v(4.6, 1.25, 1.6)],
      ["left-jamb-close", v(3.65, 1.5, 0.65), v(4.58, 1.4, 0.98)]
    ]) {
      await focus(pos, look);
      await shot(`door-${room}-${name}`);
    }
    if (room === "gym") {
      const p = await page.evaluate(() => {
        const m = window.__ms.game.room.slots.hoops.items[0];
        return { x: m.root.position.x, y: m.root.position.y, z: m.root.position.z };
      });
      await focus(v(p.x, p.y + 0.4, p.z + 1.6), v(p.x, p.y + 0.25, p.z));
      await shot("hoop-restored-open-net-close");
    }
  }

  for (const [name, worn] of [["pencil-hat", ["pencilHat"]], ["animal-ears", ["animalEars"]], ["sports-headband", ["sportsHeadband"]]]) {
    await page.goto(`${base}?e2e=1`);
    await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save(worn));
    await page.reload();
    await page.click("[data-test=continue]");
    await page.waitForFunction(() => window.__ms?.state().waiting === "place", null, { timeout: 30000 });
    const p = await page.evaluate(() => {
      const g = window.__ms.game;
      g.followingTown = false;
      g.townMap = true;
      g.player.stop();
      g.player.place(g.player.position.x, g.player.position.z, 0);
      return { x: g.player.position.x, z: g.player.position.z };
    });
    const views = [["front", v(p.x, 1.35, p.z + 2.8)], ["side", v(p.x + 2.8, 1.35, p.z)]];
    if (name === "pencil-hat") views.push(["back", v(p.x, 1.35, p.z - 2.8)]);
    for (const [angle, pos] of views) {
      await focus(pos, v(p.x, 0.95, p.z));
      await shot(`outfit-${name}-${angle}`);
    }
    if (name === "pencil-hat") {
      await focus(v(p.x, 1.6, p.z + 3.2), v(p.x, 1.1, p.z));
      await page.evaluate(({ x, z }) => { void window.__ms.game.player.go(x + 0.7, z); }, p);
      await page.waitForFunction(() => window.__ms.game.player.moving);
      await shot("outfit-pencil-hat-walk");
      await page.evaluate(({ x, z }) => {
        const c = window.__ms.game.player;
        c.drive.set(0, 0);
        c.stop();
        c.place(x, z, 0);
        window.__ms.game.townMap = true;
        window.__ms.game.followingTown = false;
        c.faceHeading(Math.PI / 2);
      }, p);
      await page.waitForFunction(() => window.__ms.game.player.heading > 0.5 && window.__ms.game.player.heading < 1.5);
      await shot("outfit-pencil-hat-turn");
      for (const pose of ["jump", "cheer"]) {
        await page.evaluate((pose) => window.__ms.game.player.emote(pose, 0), pose);
        await page.waitForFunction((pose) => window.__ms.game.player.pose === pose, pose);
        await shot(`outfit-pencil-hat-${pose}`);
      }
    }
  }

  if (!outfitsOnly) await actionShots(page, base, out);
  console.log("[page errors]", JSON.stringify(errors));
  if (errors.length) throw new Error(`Page errors during evidence: ${errors.join("; ")}`);
  const manifest = {
    renderer,
    workerCount: 1,
    elapsedSeconds: (Date.now() - startedAt) / 1000,
    paths: fs.readdirSync(out).filter((name) => name.endsWith(".png")).sort().map((name) => `${out}/${name}`)
  };
  fs.writeFileSync(`${out}/manifest.json`, JSON.stringify(manifest, null, 2));
  console.log("[manifest]", `${out}/manifest.json`);
} finally {
  await browser?.close();
  if (server.exitCode === null) {
    const exited = new Promise((resolve) => server.once("exit", resolve));
    server.kill();
    await exited;
  }
  console.log("[cleanup] preview stopped");
}
