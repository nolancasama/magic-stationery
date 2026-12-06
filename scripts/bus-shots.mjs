// node tests/support/test-lock.mjs -- "npm run build && node scripts/bus-shots.mjs"
import { chromium, expect } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { presetSave } from "../src/game/debug.ts";
import { defaults } from "../src/game/save.ts";
// Node cannot load townLayout.ts (TypeScript parameter properties in its imports): keep in step with BUS_STOP there.
const BUS_STOP = { x: 3.6, z: 10.95 };

const out = process.argv[2] ?? ".ai/r-shots/bus";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const start = performance.now();
const timeout = 60_000;
const precondition = (message) => `HARNESS_PRECONDITION_FAILED - ${message}`;

const stroke = (color, points, width = 8) => ({ color, points, width });
const windowShape = (x, y, w, h) => stroke("#283593", [[x, y], [x + w, y + 2], [x + w - 2, y + h], [x + 2, y + h + 1], [x, y]], 5);
const short = { strokes: [stroke("#c62828", [[0, 0], [500, 2], [498, 66], [1, 64], [0, 0]])] };
// Only the front step reaches the road. The broad rear overhang has no place for a short support.
const unsupported = { strokes: [stroke("#ad1457", [[0, 0], [535, 10], [530, 166], [124, 168], [120, 300], [0, 300], [0, 0]])] };
const tall = {
  strokes: [
    stroke("#1565c0", [[0, 248], [3, 19], [21, 1], [362, 0], [384, 21], [387, 239], [374, 248], [0, 248]]),
    windowShape(23, 22, 78, 45), windowShape(119, 22, 72, 45), windowShape(208, 22, 72, 45), windowShape(298, 22, 67, 45),
    windowShape(126, 115, 67, 46), windowShape(209, 115, 70, 46), windowShape(298, 115, 67, 46),
    stroke("#ef6c00", [[10, 90], [373, 90]], 9), stroke("#ef6c00", [[10, 211], [375, 211]], 9)
  ],
  fills: [
    ...[52, 153, 240, 328].map((x) => ({ x, y: 44, color: "#b3e5fc" })),
    ...[153, 240, 328].map((x) => ({ x, y: 140, color: "#b3e5fc" }))
  ]
};
const unusual = {
  strokes: [
    stroke("#00897b", [[0, 223], [4, 162], [20, 99], [48, 49], [89, 20], [154, 4], [238, 0], [350, 11], [453, 42], [501, 96], [517, 159], [507, 221], [481, 243], [337, 244], [68, 243], [24, 239], [0, 223]]),
    stroke("#283593", [[46, 117], [63, 81], [111, 56], [117, 114], [46, 117]], 5),
    windowShape(198, 50, 75, 65), windowShape(294, 54, 73, 61), windowShape(387, 67, 76, 50),
    stroke("#ef6c00", [[21, 157], [92, 160], [221, 165], [360, 157], [494, 139]], 9)
  ],
  fills: [
    ...[94, 235, 325, 423].map((x) => ({ x, y: 91, color: "#b3e5fc" })),
    { x: 372, y: 193, color: "#b2dfdb" }
  ]
};

await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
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
    if (sessionStorage.getItem("bus-shots-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(saved));
    sessionStorage.setItem("bus-shots-seeded", "1");
  }, save);

  const canvas = page.locator("[data-test=draw-canvas]");
  const bubble = page.locator(".draw-veil:not(.hidden) .pen-bubble");
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const readBus = () => page.evaluate(() => window.__ms.postgame.bus.state());
  const animationSpeed = (speed) => page.evaluate((speed) => window.__ms.setAnimSpeed(speed), speed);
  let shots = 0;
  const shot = async (name) => {
    await page.screenshot({ path: join(out, `${name}.png`), animations: "disabled" });
    shots++;
  };

  async function startTown() {
    await expect(page.locator("[data-test=continue]"), precondition("the saved game can continue")).toBeVisible({ timeout });
    await page.locator("[data-test=continue]").click();
    await expect.poll(() => page.evaluate(() => {
      const { game, state } = window.__ms;
      return state().area === "town" && state().waiting === "place" && !game.scripting;
    }), { timeout, message: precondition("town is ready") }).toBe(true);
  }

  async function stand(x, z) {
    await page.evaluate(([x, z]) => {
      const { game } = window.__ms;
      game.setTownMap(false);
      game.player.stop();
      game.player.place(x, z);
      document.activeElement?.blur();
    }, [x, z]);
  }

  async function openDesigner(replace = false) {
    await stand(BUS_STOP.x, 9.55);
    await expect.poll(() => page.evaluate(() => window.__ms.game.townSpotState.prompt), {
      timeout, message: precondition("the bus stop prompt is available")
    }).toBe("bus");
    await page.keyboard.press("Space");
    if (replace) await page.locator("[data-test=bus-new]").click();
    await expect(canvas, precondition("the bus drawing panel is open")).toBeVisible({ timeout });
  }

  async function submit(drawing) {
    await expect(canvas, precondition("the canvas is available for the next drawing")).toBeVisible({ timeout });
    await page.evaluate((drawing) => {
      const { draw } = window.__ms.game;
      const { width, height } = draw.canvasRect;
      const points = drawing.strokes.flatMap((stroke) => stroke.points);
      const w = Math.max(...points.map(([x]) => x));
      const h = Math.max(...points.map(([, y]) => y));
      const scale = Math.min(width * 0.84 / w, height * 0.66 / h);
      const x0 = (width - w * scale) / 2;
      const y0 = height * 0.79 - h * scale;
      draw.inject({
        strokes: drawing.strokes.map((stroke) => ({
          ...stroke, points: stroke.points.map(([x, y]) => [x0 + x * scale, y0 + y * scale])
        })),
        fills: drawing.fills?.map((fill) => ({ ...fill, x: x0 + fill.x * scale, y: y0 + fill.y * scale }))
      });
    }, drawing);
    await page.locator("[data-test=draw-finish]").click();
  }

  async function feedback(drawing, en, name) {
    await submit(drawing);
    await expect(bubble, precondition(`drawing returned with ${en}`)).toContainText(en, { timeout });
    await shot(name);
  }

  async function completedPreview(drawing, name) {
    await submit(drawing);
    await expect.poll(async () => {
      const state = await readBus();
      return state.designStage === "chassis" && !!state.draft && !!state.paper;
    }, { timeout, message: precondition("the chassis guide has its fitted body and hubs") }).toBe(true);
    await expect(canvas, precondition("the chassis drawing panel is open")).toBeVisible({ timeout });
    await shot(`${name}-chassis-guide`);
    await page.evaluate(() => {
      const { draft, paper } = window.__ms.postgame.bus.state();
      if (!draft || !paper) throw new Error("HARNESS_PRECONDITION_FAILED - the chassis guide is available");
      const { fit, art } = draft;
      const [front, rear] = fit.wheels.x;
      const r = fit.wheels.r;
      const point = (x, y) => [
        paper.x + (x + fit.width / 2) / fit.scale * paper.scale,
        paper.y + (art.h - (y - 0.3) / fit.scale) * paper.scale
      ];
      window.__ms.game.draw.inject({ strokes: [{
        color: "#ef6c00", width: 4, points: [point(front, r), point(front, r - 0.06),
          point(rear, r - 0.06), point(rear, Math.max(r, 0.46))]
      }] });
    });
    await page.locator("[data-test=draw-finish]").click();
    await expect.poll(async () => (await readBus()).preview, {
      timeout, intervals: [30, 60], message: precondition("the fitted bus preview is visible")
    }).toBe(true);
    expect(await readBus()).toMatchObject({ defaultPlatform: false, chassisCheck: { ok: true } });
    await shot(name);
  }

  // Wait for the real passenger to cross the sill, then slow the animation long enough
  // to photograph that part of the exchange. The camera uses the finished bus's pose.
  async function exchangeFrame(purpose, part) {
    await page.waitForFunction(({ purpose, part }) => {
      const { game, postgame, setAnimSpeed } = window.__ms;
      const state = postgame.bus.state();
      const door = state.threshold;
      if (!door || state.purpose !== purpose || state.phase !== "exchange" || state.door !== 1 || state.exchange !== "walking") return false;
      const passenger = game.cast.sato;
      if (passenger.root.parent !== game.town.scene) return false;
      const dz = passenger.position.z - door.z;
      const crossing = Math.abs(passenger.position.x - door.x) < 0.2 && Math.abs(dz) < 0.14;
      if (part === "door" ? dz < 0.42 : !crossing) return false;
      setAnimSpeed(0.035);
      return true;
    }, { purpose, part }, { timeout }).catch((cause) => {
      throw new Error(precondition(`Mr. Sato reaches the ${purpose} ${part} position with the door open`), { cause });
    });
  }

  async function closeView(kind = "exchange") {
    await page.evaluate((kind) => {
      const { game, postgame } = window.__ms;
      const { fit, threshold } = postgame.bus.state();
      const middle = threshold.x - fit.door.x;
      const front = kind === "chassis" ? 1.1 : 0.8;
      const view = {
        pos: { x: middle + front, y: kind === "chassis" ? 0.9 : 2.8, z: threshold.z + 4.7 },
        look: { x: middle, y: kind === "chassis" ? 0.55 : fit.height * 0.46, z: threshold.z - 0.2 }
      };
      game.townView = view;
      game.engine.focus(view.pos, view.look, true);
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, kind);
  }

  async function soon() {
    await stand(2.3, 9.65);
    await page.evaluate(() => window.__ms.postgame.bus.soon());
  }

  await page.goto(`${base}?e2e=1&speed=1`);
  await startTown();
  await openDesigner();
  await feedback(short, "Make your bus taller! People need room to get inside!", "01-short-bus-feedback");
  await feedback(unsupported, "The wheels need to connect to the bus!", "02-unsupported-body-feedback");
  await completedPreview(tall, "03-tall-valid-bus");

  await exchangeFrame("drop", "crossing");
  await closeView();
  await shot("04-mr-sato-exiting");
  await animationSpeed(1);

  await exchangeFrame("drop", "door");
  await closeView();
  await shot("05-door-open");
  await closeView("chassis");
  await shot("06-chassis-and-axles");
  await animationSpeed(3);

  await expect(next, precondition("the first arrival restores the stop and Mr. Sato thanks the player")).toBeVisible({ timeout });
  await next.click();
  await expect.poll(() => page.evaluate(() => window.__ms.game.townSpotState.active), {
    timeout, message: precondition("the restoration conversation has ended")
  }).toBeNull();
  const savedArt = await page.evaluate(() => window.__ms.game.save.postgame.bus.art);
  expect(savedArt, precondition("the tall bus has been saved")).toBeTruthy();
  const savedChassis = await page.evaluate(() => window.__ms.game.save.postgame.bus.chassis);
  expect(savedChassis, precondition("the child's chassis has been saved")).toBeTruthy();

  await animationSpeed(1);
  await soon();
  await exchangeFrame("pick", "crossing");
  await closeView();
  await shot("07-mr-sato-boarding");
  await animationSpeed(3);
  await expect.poll(async () => (await readBus()).phase, { timeout, message: precondition("the return bus has departed") }).toBe("gone");

  await page.reload();
  await startTown();
  await expect.poll(async () => (await readBus()).art, { timeout, message: precondition("the drawn bus is loaded from the save") }).toEqual(savedArt);
  expect((await readBus()).chassis).toEqual(savedChassis);
  expect((await readBus()).defaultPlatform).toBe(false);
  await soon();
  await exchangeFrame("drop", "door");
  await closeView();
  await shot("08-same-bus-after-reload");
  await animationSpeed(3);
  await expect.poll(async () => (await readBus()).phase, { timeout, message: precondition("the reloaded bus has departed") }).toBe("gone");

  await openDesigner(true);
  await completedPreview(unusual, "09-unusual-valid-bus");

  if (errors.length) throw new Error(errors.join("\n"));
  console.log(`Wrote ${shots} screenshots to ${out} in ${Math.round((performance.now() - start) / 1000)} s`);
} finally {
  try {
    await browser?.close();
  } finally {
    await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve()));
  }
}
