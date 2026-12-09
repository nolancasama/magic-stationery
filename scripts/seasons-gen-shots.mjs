import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { chromium } from "@playwright/test";
import { build, preview } from "vite";

const started = Date.now();
const output = resolve(process.argv[2] ?? ".ai/fs-gen-shots");
const entry = "src/seasons/gen/preview.html";
const worktree = existsSync(".git") && statSync(".git").isFile();
const port = Number(process.env.PREVIEW_PORT ?? (worktree ? 4281 : 4181));
const temp = await mkdtemp(join(tmpdir(), "seasons-gen-preview-"));
const url = `http://127.0.0.1:${port}/${entry}`;
let server;
let browser;

function precondition(condition, message) {
  assert(condition, `HARNESS_PRECONDITION_FAILED: ${message}`);
}

try {
  // Bundle this entry separately so the game's Vite entry does not include it.
  const config = { configFile: false, base: "./", logLevel: "error", build: { outDir: temp } };
  await build({ ...config, build: { ...config.build, rollupOptions: { input: resolve(entry) } } });
  server = await preview({ ...config, preview: { host: "127.0.0.1", port, strictPort: true } });
  const served = await fetch(url);
  const expectedHtml = await readFile(join(temp, entry), "utf8");
  precondition(served.ok && await served.text() === expectedHtml, `WRONG_SERVER on port ${port}`);

  browser = await chromium.launch({ channel: "chromium", headless: true });
  console.log("[Browser workers] 1");
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.goto(`${url}?capture`);
  try {
    await page.waitForFunction(() => window.seasonsGenPreview?.ready, null, { timeout: 12_000 });
  } catch (error) {
    throw new Error(`HARNESS_PRECONDITION_FAILED: preview did not render${errors.length ? ` (${errors.join(" | ")})` : ""}`, { cause: error });
  }
  const state = await page.evaluate(() => window.seasonsGenPreview);
  console.log("[WebGL UNMASKED_RENDERER]", state.gpu);
  precondition(state.houses.length === 3 && state.houses.every(house => house.fit && house.depth > 0 && house.mechanism),
    `house examples must fit before posing (${JSON.stringify(state.houses)})`);
  precondition(state.ridges.map(ridge => ridge.season).join(",") === "spring,summer,autumn,winter", "four seasonal ridge views are required");
  precondition(state.weather.length === 2 && state.weather.every(field => field.count > 0), "both weather fields must have live particles");

  assert.deepEqual(errors, []);
  assert(state.houses.every(house => house.opened && Math.abs(house.rotation - Math.PI / 6) < 0.001));
  assert.equal(state.houses[0].mechanism, "hinge");
  assert(["slide", "lift"].includes(state.houses[2].mechanism));
  assert.equal(state.houses[2].windows, 2);
  assert(state.houses.every(house => house.calls > 0 && house.calls < 12), "houses must render in fewer than 12 calls each");
  assert(state.ridges.every(ridge => ridge.calls > 0 && ridge.calls < 3), "ridges must render in fewer than 3 calls each");
  assert(state.weather.every(field => field.calls === 1), "each particle field must render in one call");

  const screenshot = join(output, "four-seasons-generators.png");
  await mkdir(output, { recursive: true });
  await page.screenshot({ path: screenshot });
  console.log(`[Draw calls] houses ${state.houses.map(house => house.calls).join("/")}, ridges ${state.ridges.map(ridge => ridge.calls).join("/")}, weather ${state.weather.map(field => field.calls).join("/")}`);
  console.log(`[Artifact] ${screenshot}`);
  console.log(`[Preview] passed in ${((Date.now() - started) / 1000).toFixed(1)}s`);
} finally {
  await browser?.close();
  await server?.close();
  await rm(temp, { recursive: true, force: true });
}
