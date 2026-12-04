// Visual evidence only. Run from this checkout with the browser test lock:
// PW_WORKERS=1 node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-book-shots.mjs"
import { chromium, selectors } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";

if (!process.env.TEST_LOCK_HELD) throw new Error("Run the storybook capture through tests/support/test-lock.mjs");

const out = process.argv[2] ?? ".ai/pg-shots/book";
const worktree = (await stat(".git")).isFile();
const port = process.env.PREVIEW_PORT ?? (worktree ? 4281 : 4181);
const base = `http://127.0.0.1:${port}/`;
const index = await readFile("dist/index.html", "utf8");
const started = performance.now();
const server = spawn(process.execPath, ["node_modules/vite/bin/vite.js", "preview", "--host", "127.0.0.1", "--port", String(port), "--strictPort"], { stdio: ["ignore", "pipe", "pipe"] });
let browser;

async function serve() {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Timed out starting the storybook preview")), 12000);
    server.once("error", (error) => { clearTimeout(timer); reject(error); });
    server.once("exit", (code) => { clearTimeout(timer); reject(new Error(`Preview exited with code ${code}`)); });
    server.stdout.on("data", (data) => {
      if (data.toString().includes(base)) { clearTimeout(timer); resolve(); }
    });
    server.stderr.on("data", (data) => process.stderr.write(data));
  });
  const response = await fetch(base);
  if (!response.ok || (await response.text()).trim() !== index.trim()) {
    throw new Error(`WRONG_SERVER: port ${port} does not serve this checkout's dist/index.html`);
  }
}

async function precondition(label, wait) {
  try { await wait(); }
  catch (error) { throw new Error(`HARNESS_PRECONDITION_FAILED: ${label}`, { cause: error }); }
}

try {
  await serve();
  await mkdir(out, { recursive: true });
  // Capture serially in one page on the project's default hardware Chromium configuration.
  selectors.setTestIdAttribute("data-test");
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const shot = (name) => page.screenshot({ path: `${out}/${name}.png` });
  const editor = (i, mode) => page.locator(`[data-test=story-page-editor][data-page="${i}"][data-mode=${mode}]`);

  for (let i = 1; i <= 5; i++) {
    await page.goto(`${base}?scene=pageEditor&page=${i}`);
    await precondition(`editor page ${i} ready`, () => editor(i, "edit").waitFor());
    if (i === 1 || i === 3) await shot(`editor-page-${i}`);
    await page.getByTestId("story-page-preview").click();
    await precondition(`preview page ${i} ready`, () => editor(i, "preview").waitFor());
    await shot(`preview-page-${i}`);
  }

  const browseState = (fn) => page.waitForFunction(fn);
  const pose = async (name, query, expected) => {
    await page.goto(`${base}?scene=book&${query}`);
    await precondition(name, () => page.waitForFunction((values) => {
      const state = window.__ms_storyBook?.state();
      return state && Object.entries(values).every(([key, value]) => state[key] === value);
    }, expected));
    await shot(name);
  };
  await pose("closed", "cover=0", { cover: 0 });
  const renderer = await page.getByTestId("story-book-canvas").evaluate((canvas) => {
    const gl = canvas.getContext("webgl2");
    const extension = gl?.getExtension("WEBGL_debug_renderer_info");
    return extension ? gl.getParameter(extension.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", renderer);
  await mkdir(".tmp", { recursive: true });
  await writeFile(".tmp/renderer.txt", renderer);
  await pose("cover-opening", "cover=0.47", { cover: 0.47 });
  await pose("first-story-spread", "spread=1", { spread: 1, turning: null });
  for (const t of [0.25, 0.50, 0.75]) {
    await pose(`sheet-1-turn-${t * 100}`, `turn=1:${t}`, { turning: 0, t });
  }
  await pose("next-spread", "turn=1:1", { spread: 1, turning: null });
  await pose("spread-after-three-turns", "spread=3", { spread: 3, turning: null });

  await page.goto(`${base}?scene=book&spread=2&browse=1`);
  await precondition("browser ready on spread 2", () => browseState(() => {
    const state = window.__ms_storyBook?.state();
    return state?.browser?.active && !state.browser.busy && state.spread === 2;
  }));
  await page.keyboard.press("ArrowLeft");
  await precondition("backward turn underway", () => browseState(() => {
    const state = window.__ms_storyBook?.state();
    return state?.browser?.motion === "prev" && state.t > 0.34 && state.t < 0.6;
  }));
  await shot("browse-backward-turn");
  await precondition("backward turn settled on spread 1", () => browseState(() => {
    const state = window.__ms_storyBook?.state();
    return state?.browser?.active && !state.browser.busy && state.spread === 1;
  }));
  await page.getByTestId("book-close").click();
  await precondition("browser closed the cover", () => browseState(() => {
    const state = window.__ms_storyBook?.state();
    return state?.browser?.active === false && state.cover === 0 && state.spread === 0;
  }));
  await shot("closed-again");
  if (errors.length) throw new Error(`Storybook page errors: ${errors.join(" | ")}`);
  console.log(`Storybook captures saved to ${out} in ${((performance.now() - started) / 1000).toFixed(1)} s (one worker).`);
} finally {
  try { await browser?.close(); }
  finally { server.kill(); }
}
