// Drawn-volume evidence (drawing mode only). Run after a build, inside the machine-wide lock:
// node tests/support/test-lock.mjs -- "npm run build && node scripts/volume-shots.mjs <outDir>"
// Owns a strict preview server (4181; 4281 in a worktree; PREVIEW_PORT overrides).
// Produces evidence only; the controller judges the frames and runs acceptance separately.
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const [output = ".tmp/volume-shots"] = process.argv.slice(2);
const out = path.resolve(output);
fs.mkdirSync(out, { recursive: true });
const worktree = fs.existsSync(".git") && fs.statSync(".git").isFile();
const port = Number(process.env.PREVIEW_PORT ?? (worktree ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const started = Date.now();
const report = { renderer: null, workers: 1, port, drawings: {}, shots: [], errors: [], status: "incomplete" };
const precondition = (condition, detail) => {
  if (!condition) throw new Error(`HARNESS_PRECONDITION_FAILED: ${detail}`);
};

// These are saved strokes/fills, not substitute models. Different colours and small details make
// stretched front art on a side or rear face easy to spot in the four-angle frames.
const ink = "#343e70";
const line = (p, c = ink, w) => ({ p, c, ...(w ? { w } : {}) });
const art = (w, h, strokes, fills = []) => ({ w, h, lw: 4, strokes, fills });
const drawings = {
  pencil: art(42, 210, [line([10, 194, 11, 48, 21, 8, 31, 48, 30, 194, 10, 194], "#cf991d"), line([11, 48, 31, 48]), line([21, 12, 18, 25, 24, 25, 21, 12]), line([19, 65, 18, 176], "#e8b229")], [{ x: 20, y: 90, c: "#ffd355" }]),
  pen: art(42, 210, [line([12, 192, 11, 51, 16, 25, 21, 8, 26, 25, 31, 51, 30, 192, 12, 192], "#2253a3"), line([12, 55, 31, 55], "#17386e"), line([27, 74, 27, 157, 23, 164], "#e4d590"), line([14, 181, 30, 181], "#17386e")], [{ x: 20, y: 100, c: "#5ca5ef" }]),
  crayon: art(52, 165, [line([10, 150, 11, 48, 26, 9, 41, 48, 40, 150, 10, 150], "#bd3151"), line([11, 58, 40, 58], "#772743"), line([11, 132, 40, 132], "#772743"), line([18, 82, 32, 112], "#772743")], [{ x: 24, y: 90, c: "#fb8ba5" }]),
  bat: art(62, 240, [line([24, 226, 23, 210, 25, 205, 24, 160, 16, 112, 10, 49, 12, 19, 20, 9, 42, 10, 50, 20, 52, 49, 46, 111, 37, 160, 36, 205, 40, 211, 39, 226, 24, 226], "#8d552e"), line([25, 169, 36, 169], "#4f3650"), line([25, 179, 36, 179], "#4f3650"), line([25, 189, 36, 189], "#4f3650")], [{ x: 30, y: 80, c: "#e6ae67" }]),
  eraser: art(130, 80, [line([12, 12, 116, 14, 120, 65, 12, 67, 12, 12], "#aa3e6a"), line([48, 13, 49, 66], "#414e9f"), line([61, 34, 101, 34], "#414e9f"), line([62, 46, 88, 46], "#414e9f")], [{ x: 28, y: 38, c: "#f993ad" }, { x: 76, y: 23, c: "#c0d7ff" }]),
  ruler: art(47, 220, [line([8, 8, 38, 9, 39, 211, 9, 210, 8, 8], "#a77c20"), ...Array.from({ length: 18 }, (_, i) => line([10, 21 + i * 10, i % 5 ? 20 : 27, 21 + i * 10], "#604825", 2))], [{ x: 30, y: 100, c: "#f5d67a" }]),
  notebook: art(115, 145, [line([12, 10, 103, 12, 104, 133, 13, 134, 12, 10], "#7e427e"), line([27, 12, 27, 133], "#c26a92"), line([40, 36, 89, 36], "#446bb0"), line([40, 48, 82, 48], "#446bb0"), line([42, 80, 60, 66, 80, 81, 61, 97, 42, 80], "#e3b23e")], [{ x: 30, y: 25, c: "#ffe2f0" }]),
  milk: art(105, 165, [line([12, 52, 51, 10, 93, 51, 92, 152, 13, 153, 12, 52], "#3868a6"), line([13, 52, 92, 52], "#3868a6"), line([51, 10, 51, 38], "#3868a6"), line([24, 76, 24, 96, 33, 83, 42, 96, 42, 76], "#25518a", 3), line([51, 76, 51, 96], "#25518a", 3), line([62, 76, 62, 96, 77, 96], "#25518a", 3), line([26, 117, 76, 117], "#e79545", 7)], [{ x: 30, y: 59, c: "#e7f5ff" }, { x: 50, y: 45, c: "#a1cfed" }]),
  schoolbag: art(135, 150, [line([19, 40, 23, 26, 44, 20, 93, 20, 113, 28, 119, 42, 118, 126, 109, 138, 28, 137, 17, 126, 19, 40], "#a13655"), line([47, 20, 48, 8, 86, 8, 88, 20], "#a13655"), line([20, 58, 117, 58], "#a13655"), line([61, 54, 61, 74, 76, 74, 76, 54], "#e1b735"), line([36, 92, 100, 92, 99, 121, 37, 120, 36, 92], "#ad4877")], [{ x: 33, y: 40, c: "#ef829c" }, { x: 40, y: 80, c: "#ed9db7" }]),
  chair: art(120, 165, [line([29, 12, 91, 13, 91, 80, 29, 81, 29, 12], "#467a9b"), line([20, 91, 101, 91, 102, 107, 19, 107, 20, 91], "#467a9b"), line([29, 80, 26, 151], "#467a9b", 7), line([92, 80, 96, 151], "#467a9b", 7), line([30, 130, 94, 130], "#467a9b", 5)], [{ x: 60, y: 40, c: "#91c0dc" }, { x: 60, y: 98, c: "#91c0dc" }]),
  desk: art(160, 125, [line([12, 17, 148, 17, 148, 38, 12, 38, 12, 17], "#93613e"), line([25, 39, 23, 114], "#647b96", 8), line([134, 39, 138, 114], "#647b96", 8), line([24, 78, 135, 78], "#647b96", 5)], [{ x: 60, y: 27, c: "#e3b77f" }]),
  racket: art(100, 200, [line([50, 10, 73, 17, 88, 37, 89, 69, 76, 94, 58, 106, 42, 106, 23, 93, 11, 68, 12, 39, 27, 17, 50, 10], "#2b8d77", 6), line([42, 105, 43, 180, 57, 180, 58, 105], "#2b8d77", 6), ...[30, 45, 60, 75].map(x => line([x, 29, x, 89], "#b4c9d4", 2)), ...[35, 50, 65, 80].map(y => line([23, y, 77, y], "#b4c9d4", 2)), line([44, 151, 56, 151], "#324564", 4), line([44, 161, 56, 161], "#324564", 4)]),
  hoop: art(150, 135, [line([14, 30, 22, 17, 53, 10, 96, 10, 127, 17, 137, 30, 126, 42, 96, 49, 53, 49, 22, 42, 14, 30], "#d46738", 6), line([21, 39, 42, 118, 108, 118, 129, 39], "#8d9dae", 3), ...[36, 61, 86, 111].map(x => line([x, 47, x + (75 - x) * 0.35, 118], "#8d9dae", 3)), line([30, 72, 120, 72], "#8d9dae", 3), line([36, 96, 114, 96], "#8d9dae", 3)])
};
report.drawings = drawings;
const targets = [
  ["store", "pencilCup", "pencil"], ["store", "pencilCup", "pen"],
  ["store", "crayons", "crayon"], ["store", "erasers", "eraser"],
  ["store", "rulers", "ruler"], ["store", "notebooks", "notebook"],
  ["store", "schoolbags", "schoolbag"], ["school", "desks", "desk"],
  ["school", "chairs", "chair"], ["market", "milk", "milk"],
  ["gym", "bats", "bat"], ["gym", "rackets", "racket"], ["gym", "hoops", "hoop"]
];
const slots = keys => Object.fromEntries(keys.map(key => [key, { tints: Array(8).fill(null) }]));
const save = {
  v: 1, started: true,
  store: { steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"], slots: slots(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"]) },
  school: { steps: ["arrive", "desks", "clock", "time", "letters", "bell"], slots: slots(["desks", "chairs"]), glyphs: {} },
  zoo: { steps: ["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"], slots: slots(["elephants", "monkeys", "bananas", "pandas", "bamboo", "penguins"]) },
  market: { steps: ["greet", "apples", "oranges", "vegetables", "fridge", "shopping"], slots: slots(["apples", "oranges", "tomatoes", "carrots", "milk", "eggs"]) },
  gym: { steps: ["coach", "soccer", "basketball", "tennis", "baseball", "festival"], slots: slots(["soccerBalls", "basketballs", "hoops", "rackets", "bats"]) },
  settings: { mic: false, help: "normal", japanese: true, slowVoice: false, music: false, sfx: false, touchpadPen: false }
};
for (const [room, slot, label] of targets) {
  if (label === "pen") continue;
  save[room].slots[slot].arts = [drawings[label]];
  save[room].slots[slot].src = Array(8).fill(0);
}
// Pen has no native save/display slot. Keep its art in the save's existing Art array;
// the pen frame uses makeItem("pen") beside the pencil cup, without changing save semantics.
save.store.slots.pencilCup.arts.push(drawings.pen);
report.notes = ["Pen has no native slot; its saved art is an extra pencilCup arts entry, staged with the pen label beside that display.", "Four-angle frames are isolated copies made by game.makeItem; display frames show restored saved slot objects.", "Structured categories may intentionally remain flat while reconstructStructured returns null."];

let browser;
let server;
try {
  precondition(fs.existsSync("dist/index.html"), "build dist/index.html before this script");
  // Launch Vite's node entry directly, so cleanup owns the server process without a shell tree.
  server = spawn(process.execPath, [path.resolve("node_modules/vite/bin/vite.js"), "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: ["ignore", "pipe", "pipe"] });
  let serverError;
  let serverOutput = "";
  server.stdout.on("data", chunk => { serverOutput += chunk.toString(); });
  server.stderr.on("data", chunk => { serverOutput += chunk.toString(); });
  server.on("error", error => { serverError = error; });
  const deadline = Date.now() + 30_000;
  let served;
  while (Date.now() < deadline) {
    precondition(!serverError && server.exitCode === null, `own preview server failed on ${port}: ${serverError ?? server.exitCode}`);
    try {
      // Do not mistake a pre-existing server for the process this script owns.
      // Vite colours the port number: strip ANSI escapes before matching.
      if (!serverOutput.replace(/\x1b\[[0-9;]*m/g, "").includes(`:${port}/`)) throw new Error("own preview not listening yet");
      const response = await fetch(base, { signal: AbortSignal.timeout(1000), cache: "no-store" });
      if (response.ok) { served = await response.text(); break; }
    } catch { /* readiness polling, not a gameplay delay */ }
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  precondition(served, `preview did not become ready on ${port}`);
  const normalise = text => text.replace(/\r\n?/g, "\n").split("\n").map(s => s.trimEnd()).join("\n").trimEnd();
  precondition(normalise(served) === normalise(fs.readFileSync("dist/index.html", "utf8")), `WRONG_SERVER on ${port}: served HTML differs from this checkout's dist/index.html`);

  browser = await chromium.launch({ channel: "chromium", args: process.env.CB_SWIFTSHADER === "1" ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] : [] });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.on("pageerror", error => report.errors.push(error.message));
  await page.addInitScript(seeded => { localStorage.setItem("ms.save.v1", JSON.stringify(seeded)); }, save);
  const waitFor = async (fn, arg, description) => {
    try { await page.waitForFunction(fn, arg, { timeout: 30_000 }); }
    catch { throw new Error(`HARNESS_PRECONDITION_FAILED: ${description}`); }
  };
  const scene = async room => {
    await page.goto(`${base}?e2e=1&scene=${room}`);
    await waitFor(id => window.__ms?.game?.area === id && window.__ms.game.room?.slots, room, `${room} scene loaded`);
    precondition(await page.evaluate(() => window.__ms.game.drawingMode), "drawing mode must be enabled");
    await page.evaluate(() => {
      const g = window.__ms.game;
      g.hud.setVisible(false);
      window.__volumeShots = {
        target: null,
        measure(root) {
          root.updateWorldMatrix(true, true);
          const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
          let triangles = 0, meshes = 0;
          const methods = new Set();
          root.traverseVisible(node => {
            const pos = node.geometry?.getAttribute("position");
            if (!pos) return;
            meshes++;
            triangles += (node.geometry.index?.count ?? pos.count) / 3;
            if (node.userData.drawnVolume) methods.add(node.userData.drawnVolume);
            const point = root.position.clone();
            for (let i = 0; i < pos.count; i++) {
              point.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
              [point.x, point.y, point.z].forEach((n, axis) => { min[axis] = Math.min(min[axis], n); max[axis] = Math.max(max[axis], n); });
            }
          });
          return { min, max, center: min.map((n, i) => (n + max[i]) / 2), size: min.map((n, i) => max[i] - n), triangles, meshes, reconstruction: [...methods] };
        }
      };
    });
    const renderer = await page.evaluate(() => {
      const gl = window.__ms.game.engine.renderer.getContext();
      const ext = gl.getExtension("WEBGL_debug_renderer_info");
      return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : "not available";
    });
    if (!report.renderer) {
      report.renderer = renderer;
      console.log("[WebGL UNMASKED_RENDERER]", renderer);
      console.log("[Playwright workers] 1");
      if (process.env.CB_SWIFTSHADER !== "1" && /swiftshader/i.test(renderer)) console.warn("WARNING: hardware profile received SwiftShader; no FPS benchmark is collected.");
    }
    precondition(renderer === report.renderer, "renderer changed between scene loads");
  };
  const focus = async (pos, look) => {
    await page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);
    await waitFor(() => {
      const e = window.__ms.game.engine;
      return e.camera.position.distanceTo(e.goalPos) < 0.002 && e.camLook.distanceTo(e.goalLook) < 0.002;
    }, null, "camera reached the requested evidence view");
    // Wait for actual rendered frames after the snapped camera update, rather than a readiness sleep.
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  };
  const shot = async (name, details = {}) => {
    const stats = await page.evaluate(() => {
      const { calls, triangles, dpr } = window.__ms.game.stats();
      return { calls, triangles, dpr };
    });
    await page.screenshot({ path: path.join(out, `${name}.png`) });
    report.shots.push({ file: `${name}.png`, ...details, render: stats });
  };
  const v = (x, y, z) => ({ x, y, z });
  let currentRoom;
  for (const [room, slot, label] of targets) {
    if (currentRoom !== room) { await scene(room); currentRoom = room; }
    await waitFor(key => window.__ms.game.room.slots[key]?.items.some(item => item.root.visible && item.root.parent), slot, `${label} restored display exists`);
    const display = await page.evaluate(([key, word]) => {
      const g = window.__ms.game, s = g.room.slots[key];
      let item = s.items.find(m => m.root.visible && m.root.parent);
      if (word === "pen") {
        const saved = g.save.store.slots.pencilCup.arts[1];
        item = g.makeItem("pen", 0, saved, null);
        item.root.position.copy(s.anchors[0].p);
        item.root.position.x += 0.2;
        g.room.scene.add(item.root);
      }
      window.__volumeShots.target = item;
      return { view: s.view, object: window.__volumeShots.measure(item.parts.sprite ?? item.root) };
    }, [slot, label]);
    await focus(display.view.pos, display.view.look);
    await shot(`${label}-display`, { label, room, slot, pose: "display", object: display.object });

    // A clear space above the diorama keeps walls/shelves from hiding the side and rear evidence.
    const staged = await page.evaluate(([word, drawing]) => {
      const g = window.__ms.game;
      const m = g.makeItem(word, 0, drawing, null);
      m.root.name = `volume-evidence-${word}`;
      m.root.position.set(0, 6, 0);
      m.fx.uSway.value = 0;
      g.room.scene.add(m.root);
      window.__volumeShots.staged = m;
      return window.__volumeShots.measure(m.parts.sprite ?? m.root);
    }, [label, drawings[label]]);
    precondition(staged.size.every(n => Number.isFinite(n) && n >= 0) && staged.size[1] > 0, `${label} has measurable geometry`);
    const [x, y, z] = staged.center;
    const distance = Math.max(0.55, ...staged.size.map(n => n * 2.2));
    for (const [angle, dx, dy, dz] of [["front", 0, 0, 1], ["side", 1, 0, 0], ["rear", 0, 0, -1], ["elevated", 0.65, 0.85, 0.65]]) {
      await focus(v(x + distance * dx, y + distance * dy, z + distance * dz), v(x, y, z));
      await shot(`${label}-${angle}`, { label, room, pose: angle, object: staged });
    }
    await page.evaluate(() => window.__volumeShots.staged.root.removeFromParent());

    // Use the same public grip/carry path as gameplay for portable objects; furniture and the
    // fixed basketball hoop have no held pose in the game and keep their display-only evidence.
    if (!["desk", "chair", "hoop"].includes(label)) {
      await page.evaluate(([word, drawing]) => {
        const g = window.__ms.game, c = g.player;
        c.stop(); c.place(0, 0, 0); c.root.position.y = 6;
        c.emptyHand(); c.carry(null);
        const m = g.makeItem(word, 0, drawing, null);
        if (word === "milk") c.carry(m.root, m.height * 0.8);
        else g.holdItem(c, word, m);
      }, [label, drawings[label]]);
      await focus(v(1.35, 7.05, 2.05), v(0, 6.85, 0));
      await shot(`${label}-held`, { label, room, pose: label === "milk" ? "carried" : "held" });
      await page.evaluate(() => {
        const g = window.__ms.game;
        g.player.emptyHand(); g.player.carry(null);
        g.player.place(g.room.door.x - 0.6, g.room.door.z, -Math.PI / 2);
      });
    }
  }

  // Exercise Taro's existing attachment from the seeded bag save, without installing a new bag.
  await scene("store");
  const taro = await page.evaluate(() => {
    const g = window.__ms.game, c = g.cast.taro;
    g.room.scene.add(c.root);
    c.stop(); c.place(0, 0, 0); c.root.position.y = 6;
    const bag = c.back.getObjectByName("taro-schoolbag");
    return bag ? window.__volumeShots.measure(bag) : null;
  });
  precondition(taro, "Taro's saved schoolbag attached through syncTaroBag");
  await focus(v(0.8, 7.0, -1.8), v(0, 6.85, 0));
  await shot("schoolbag-taro-back", { label: "schoolbag", room: "store", pose: "Taro back", object: taro });
  precondition(report.errors.length === 0, `browser page errors: ${report.errors.join("; ")}`);
  report.status = "evidence captured; controller review pending";
} catch (error) {
  report.failure = String(error);
  console.error(String(error));
  process.exitCode = 1;
} finally {
  report.elapsedSeconds = Math.round((Date.now() - started) / 100) / 10;
  fs.writeFileSync(path.join(out, "volume-report.json"), JSON.stringify(report, null, 2));
  await browser?.close();
  if (server?.pid && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise(resolve => server.once("exit", resolve));
    server.kill();
    await stopped;
  }
}
