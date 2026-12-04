// The Bookstore's Reading Time with a finished sample book: children, the open 3D book, the
// reader's hand on the turning page, the closing, the restored shop and the shelf book.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-bookstore-shots.mjs"
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { sampleBookstore } from "../src/game/story/debugArt.ts";

const out = ".ai/pg-shots/bookstore";
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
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
  await page.goto(`${base}?e2e=1&debug=1&go=1`);
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.waitForFunction(() => window.__ms?.state().waiting === "place");
  const sample = sampleBookstore();
  await page.evaluate((bs) => {
    document.querySelector(".dbg").hidden = true;
    const g = window.__ms.game;
    Object.assign(g.save.postgame.bookstore, bs, { finished: true, restored: false });
    g.save.settings.mic = false;
    window.__ms.clickPlace("books");
  }, sample);
  await page.waitForFunction(() => window.__ms.state().area === "books");
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
  const st = () => page.evaluate(() => window.__ms.postgame.book.state());
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const advanceUntil = async (cond, ms = 60000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (await cond()) return;
      if (await next.isVisible()) await next.click().catch(() => {});
      await page.waitForTimeout(120);
    }
    throw new Error("timed out");
  };
  await advanceUntil(() => page.locator("[data-test=book-read]").isVisible());
  await shot("01-grey-interior-shelf-book");
  await page.locator("[data-test=book-read]").click();
  await advanceUntil(async () => (await st()).turn?.cover === 1);
  await page.waitForTimeout(300);
  await shot("02-reader-open-book");
  // Slow motion for the page-turn frames (evidence only).
  await page.evaluate(() => window.__ms.setAnimSpeed(0.15));
  for (const [k, name] of [[0.25, "03-turn-25"], [0.5, "04-turn-50"], [0.75, "05-turn-75"]]) {
    await advanceUntil(async () => { const t = (await st()).turn; return t?.sheet === 0 && t.t !== null && t.t >= k && t.t < 0.97; });
    await shot(name);
  }
  await advanceUntil(async () => { const t = (await st()).turn; return t?.spread === 1 && (t.sheet === null || t.t >= 0.999); });
  await page.evaluate(() => window.__ms.setAnimSpeed(1));
  await page.waitForTimeout(300);
  await shot("06-next-spread");
  await advanceUntil(async () => { const t = (await st()).turn; return t?.spread === 3 && (t.sheet === null || t.t >= 0.999); });
  await page.waitForTimeout(400);
  await shot("07-after-three-turns");
  await page.evaluate(() => { const g = window.__ms.game; g.focus({ pos: { x: 1.9, y: 2.9, z: 3.5 }, look: { x: 2.1, y: 0.7, z: -0.7 } }, true); });
  await page.waitForTimeout(200);
  await shot("08-children-gathered");
  await advanceUntil(async () => { const t = (await st()).turn; return t !== null && t.cover < 1; });
  await shot("09-closing");
  await advanceUntil(async () => !(await st()).reading, 90000);
  await page.waitForTimeout(2500);
  await shot("10-restored-bookstore");
  await page.evaluate(() => { const g = window.__ms.game; g.focus(g.bookstore.views.display, true); });
  await page.waitForTimeout(400);
  await shot("11-shelf-book");
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
}
