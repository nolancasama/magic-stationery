// Evidence capture only. From the project root:
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-bike-shots.mjs --ergonomics"
//   node tests/support/test-lock.mjs -- "node scripts/pg-bike-shots.mjs" (postgame wheel samples)
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { preview } from "vite";
import { checkServerIdentity } from "../tests/support/server-identity.ts";

if (process.env.TEST_LOCK_HELD !== "1" || process.env.CB_SWIFTSHADER === "1") {
  throw new Error("Capture with the project test lock and the hardware renderer.");
}

const started = Date.now();
const ergonomics = process.argv.includes("--ergonomics");
const out = ergonomics ? ".ai/r-shots/bike" : ".ai/pg-shots/bike";
const worktree = existsSync(".git") && statSync(".git").isFile();
const port = Number(process.env.PREVIEW_PORT ?? (worktree ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
if (!ergonomics) execFileSync("npm", ["run", "build"], { stdio: "inherit", shell: process.platform === "win32" });
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
let count = 0;
const errors = [];

try {
  await checkServerIdentity(base);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.on("pageerror", (error) => errors.push(error.message));
  mkdirSync(out, { recursive: true });
  let renderer;

  async function shot(name, query, ...selectors) {
    let state;
    try {
      await page.goto(`${base}?e2e=1&scene=bike&${query}`);
      await page.locator('[data-test="bike-scene"][data-ready="true"]').waitFor({ timeout: 10000 });
      for (const selector of selectors) await page.locator(selector).waitFor({ timeout: 10000 });
      state = await page.evaluate(() => ({ renderer: window.__ms_bike.renderer, pose: window.__ms_bike.state() }));
    } catch (error) {
      throw new Error(`HARNESS_PRECONDITION_FAILED: ${name}: ${errors.join(" | ") || error.message}`, { cause: error });
    }
    if (!renderer) {
      renderer = state.renderer;
      console.log("[WebGL UNMASKED_RENDERER]", renderer);
      console.log("[workers] 1 (serial capture)");
    }
    await page.screenshot({ path: join(out, `${name}.png`) });
    count++;
    return state.pose;
  }

  const designer = (stage) => `[data-test="bike-designer"][data-stage="${stage}"]`;
  const ride = '[data-test="bike-scene"] canvas';
  if (ergonomics) {
    await shot("stage-1-wheel-headers", "designer=1&t=0", designer(1), '[data-test="bike-rear-undo"]', '[data-test="bike-front-undo"]');
    await shot("stage-2-frame-header", "designer=2&t=0", designer(2), '[data-test="bike-frame-undo"]');
    await shot("stage-3-fitting-labels", "designer=3&t=0", designer(3), '[data-test="bike-seat-label"]', '[data-test="bike-bars-label"]');
    await shot("low-seat-and-bars-feedback", "designer=3&fitting=low-fittings&t=0", `${designer(3)}[data-status="incomplete"]`,
      'text="Move the seat higher!"', 'text="Move the handlebars higher!"');
    await shot("rider-normal", "rider=hana&t=1", ride);
    await shot("rider-forward-lean", "rider=hana&fitting=low-bars&t=1", ride);
    // The oval wheels pitch the frame up here, in the middle of the fixed-step ride.
    const bump = await shot("rider-mid-bump", "rider=hana&wheel=oval&t=3.084", ride);
    console.log(`Oval wheel mid-ride pitch: ${(bump.pitch * 180 / Math.PI).toFixed(1)}°`);
  } else {
    for (const stage of [1, 2, 3]) await shot(`designer-${stage}`, `designer=${stage}`, designer(stage));
    await shot("designer-incomplete", "designer=incomplete", `${designer(3)}[data-status="incomplete"]`);
    for (const wheel of ["circle", "oval", "offset", "irregular", "mixed"]) {
      for (const [index, time] of [0, 1.42, 2.14].entries()) {
        const pose = await shot(`${wheel}-${index}`, `wheel=${wheel}&t=${time}`, ride);
        console.log(`${wheel} at ${time}s · hubs ${pose.hR.toFixed(3)}m / ${pose.hF.toFixed(3)}m`);
      }
    }
  }
  if (errors.length) throw new Error(errors.join(" | "));
  console.log(`Saved ${count} frames to ${out} in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
} finally {
  await browser?.close();
  await server.close();
}
