// The redesigned town zoo, both front-right gates, and the kite view (nothing in the way).
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-zoo-shots.mjs"
// Append --gate for the five entrance views in .ai/r-shots/zoo.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";

const gateOnly = process.argv.includes("--gate");
const out = gateOnly ? ".ai/r-shots/zoo" : ".ai/pg-shots/zoo";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const startedAt = Date.now();

async function gateShots(page) {
  const shot = async (name, png) => {
    const path = join(out, `${name}.png`);
    await writeFile(path, Buffer.from(png.split(",", 2)[1], "base64"));
    console.log("[evidence]", path);
  };
  const town = await page.evaluate(() => {
    const g = window.__ms.game;
    const { engine } = g;
    const frame = ({ x, z }, inside) => {
      // Both exteriors use the same approach angle. Keep the gameplay camera free for input.
      const camera = engine.camera.clone();
      camera.clearViewOffset();
      if (inside) camera.position.set(x - 1.65, 3.6, z - 5.6);
      else camera.position.set(x - 2.9, 4.1, z + 7.3);
      camera.lookAt(x, 1.2, z);
      engine.renderer.render(engine.scene, camera);
      return engine.canvas.toDataURL("image/png");
    };
    const frames = {};
    const started = new Set();
    const gate = () => ({ x: g.zoo.door.x, z: g.zoo.gateZ });
    const unwatch = engine.onUpdate(() => {
      if (g.area !== "zoo") return;
      const passage = g.zoo.gatePassage;
      if (!passage || frames[passage]) return;
      const { x, z } = gate();
      const direction = passage === "entering" ? -1 : 1;
      const progress = (g.player.position.z - z) * direction;
      if (progress < -0.1) started.add(passage);
      if (started.has(passage) && progress >= 0 && Math.abs(g.player.position.x - x) < 0.5) {
        // Read the exact crossing frame from the live scene before the walk advances again.
        frames[passage] = frame(gate(), passage === "exiting");
      }
    });
    window.__zooEvidence = { frames, gateView: (inside) => frame(gate(), inside), unwatch };
    const { x, z } = g.town.places.zoo.group.position;
    return frame({ x, z }, false);
  });
  await shot("town-gate", town);

  const crossing = async (passage) => {
    await page.waitForFunction((id) => !!window.__zooEvidence.frames[id], passage).catch((error) => {
      throw new Error(`HARNESS_PRECONDITION_FAILED: did not observe the player ${passage} through the zoo gate`, { cause: error });
    });
    await shot(`player-${passage}`, await page.evaluate((id) => window.__zooEvidence.frames[id], passage));
  };
  if (!await page.evaluate(() => window.__ms.game.travelTo("zoo"))) {
    throw new Error("HARNESS_PRECONDITION_FAILED: the restored town was not ready to enter the zoo");
  }
  await crossing("entering");
  await page.waitForFunction(() => {
    const g = window.__ms.game;
    return g.area === "zoo" && !g.zoo.gatePassage && g.canWalk;
  });
  await shot("playable-outside", await page.evaluate(() => window.__zooEvidence.gateView(false)));
  await shot("playable-inside", await page.evaluate(() => window.__zooEvidence.gateView(true)));

  await page.evaluate(() => document.activeElement?.blur());
  const walk = async (key, ready) => {
    await page.keyboard.down(key);
    try {
      await page.waitForFunction(ready);
    } finally {
      await page.keyboard.up(key);
    }
  };
  await walk("w", () => window.__ms.game.player.position.z < window.__ms.game.zoo.door.z - 2.7);
  await walk("s", () => window.__ms.game.doorShortcutState.exit);
  await page.keyboard.press("Space");
  await crossing("exiting");
  await page.waitForFunction(() => window.__ms.state().area === "town");
  await page.evaluate(() => window.__zooEvidence.unwatch());
}

await mkdir(out, { recursive: true });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
try {
  const html = await (await fetch(base)).text();
  if (html !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${base}?e2e=1&debug=1&go=1${gateOnly ? "&speed=1" : ""}`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  await page.evaluate(() => { document.querySelector(".dbg").hidden = true; window.__ms.game.objective(null); });
  console.log("[WebGL UNMASKED_RENDERER]", await page.evaluate(() => {
    const gl = window.__ms.game.engine.renderer.getContext();
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  }));
  console.log("[workers] 1");
  if (gateOnly) await gateShots(page);
  else await overviewShots(page);
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
  if (gateOnly && errors.length) throw new Error("Page errors during zoo entrance evidence capture");
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
  console.log(`[evidence elapsed] ${((Date.now() - startedAt) / 1000).toFixed(1)}s`);
}

async function overviewShots(page) {
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
  const focus = async (pos, look) => {
    await page.evaluate(([pos, look]) => { const g = window.__ms.game; g.setTownMap(true); g.engine.focus(pos, look, true); }, [pos, look]);
    await page.waitForTimeout(400);
  };
  const stand = async (x, z) => {
    await page.evaluate(([x, z]) => { const g = window.__ms.game; g.setTownMap(false); g.player.stop(); g.player.place(x, z, Math.PI); }, [x, z]);
    await page.waitForTimeout(900);
  };
  await page.evaluate(() => window.__ms.game.setTownMap(true));
  await page.waitForTimeout(600);
  await shot("01-map");
  await focus({ x: -14.3, y: 14, z: 2 }, { x: -14.3, y: 0, z: -12.5 });
  await shot("02-town-zoo-overview");
  await stand(-5.8, -6.6);
  await shot("03-town-gate-follow");
  await stand(-21.4, -1.5);
  await shot("04-from-kite-meadow");
  const kite = { pos: { x: -21.4, y: 1.35, z: 1.9 }, look: { x: -21.4, y: 4.3, z: -4.2 } };
  await focus(kite.pos, kite.look);
  await shot("05-kite-view-sky");
  // Into the playable zoo by the gate, and the gate itself.
  await page.evaluate(() => window.__ms.clickPlace("zoo"));
  await page.waitForFunction(() => window.__ms.state().area === "zoo", null, { timeout: 20000 });
  await page.waitForTimeout(1800);
  await shot("06-zoo-entry");
  await page.evaluate(() => { const g = window.__ms.game; g.focus(g.zoo.views.overview, true); });
  await page.waitForTimeout(500);
  await shot("07-zoo-overview-gate");
}
