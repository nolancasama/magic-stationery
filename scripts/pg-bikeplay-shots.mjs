// The bicycle in town: test ride (side view), restored parked bike, Hana's town ride.
// node tests/support/test-lock.mjs -- "npm run build && node scripts/pg-bikeplay-shots.mjs" (Node strips the .ts import types)
import { chromium } from "@playwright/test";
import { mkdir, readFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { preview } from "vite";
import { sampleBikeDesign } from "../src/game/bike/samples.ts";

const out = ".ai/pg-shots/bikeplay";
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
  await page.evaluate(() => { document.querySelector(".dbg").hidden = true; window.__ms.game.objective(null); });
  const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
  const stand = async (x, z) => {
    await page.evaluate(([x, z]) => { const g = window.__ms.game; g.setTownMap(false); g.player.stop(); g.player.place(x, z, Math.PI); document.activeElement?.blur(); }, [x, z]);
    await page.waitForTimeout(500);
  };

  await stand(-4.0, 5.6);
  await shot("01-grey-bike-before");
  for (const [kind, label] of [["oval", "02-test-ride-oval"], ["offset", "03-test-ride-offset"], ["circle", "04-test-ride-round"]]) {
    await page.evaluate((d) => { window.__ms.game.save.postgame.bike.design = d; }, sampleBikeDesign(kind));
    await stand(-4.0, 5.6);
    await page.waitForFunction(() => window.__ms.game.townSpotState.prompt === "bike");
    await page.keyboard.press("Space");
    if (await page.locator("[data-test=bike-change]").isVisible({ timeout: 3000 }).catch(() => false)) await page.locator("[data-test=bike-change]").click();
    for (let n = 0; n < 2; n++) { await page.locator("[data-test=bike-next]").click(); }
    await page.locator("[data-test=bike-test-ride]").click();
    await page.waitForFunction(() => window.__ms.postgame.bike.state().riding === "test", null, { timeout: 30000 });
    await page.waitForFunction(() => window.__ms.postgame.bike.state().x > 4, null, { timeout: 30000 });
    await shot(label);
    await page.waitForTimeout(250);
    await shot(`${label}-b`);
    await page.waitForFunction(() => window.__ms.postgame.bike.state().riding === null, null, { timeout: 30000 });
    // Finish (restores the first time).
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    for (let i = 0; i < 40 && !(await page.locator("[data-test=bike-finish]").isVisible()); i++) {
      if (await next.isVisible()) await next.click().catch(() => {});
      await page.waitForTimeout(250);
    }
    await page.locator("[data-test=bike-finish]").click();
    for (let i = 0; i < 40 && await page.evaluate(() => !!window.__ms.game.townSpotState.active); i++) {
      if (await next.isVisible()) await next.click().catch(() => {});
      await page.waitForTimeout(250);
    }
  }
  await stand(-4.0, 5.8);
  await shot("05-restored-bike-parked");
  await page.evaluate(() => window.__ms.postgame.bike.rideSoon());
  await page.waitForFunction(() => window.__ms.postgame.bike.state().riding === "town", null, { timeout: 20000 });
  await page.waitForFunction(() => window.__ms.postgame.bike.state().x > 8, null, { timeout: 40000 });
  await stand(2.0, 5.6);
  await shot("06-hana-riding-north-lane");
  await page.waitForFunction(() => window.__ms.postgame.bike.state().x > 28, null, { timeout: 60000 });
  await stand(3.0, 9.6);
  await shot("07-hana-riding-south-lane");
  await page.waitForFunction(() => window.__ms.postgame.bike.state().riding === null, null, { timeout: 60000 });
  await stand(-4.0, 5.8);
  await shot("08-bike-back-in-spot");
  console.log(errors.length ? `page errors: ${errors.join(" | ")}` : "no page errors");
} finally {
  await browser?.close();
  await new Promise((r) => server.httpServer.close(r));
}
