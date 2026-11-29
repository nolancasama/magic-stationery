// Screenshot pass for the book entrance (cover opens, pages fan, close), both modes.
// Poses every book copy at chosen times of the sequence (same maths as src/objects/bookOpen.ts).
// Usage (inside the test lock, after a build):
//   node tests/support/test-lock.mjs -- "npm run build && node scripts/book-shots.mjs <outDir>"
import { chromium } from "@playwright/test";
import { spawn } from "node:child_process";
import fs from "node:fs";

const [out = ".tmp/book-shots"] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const port = 4181;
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
  const shot = async (name, settle = 400) => {
    await page.waitForTimeout(settle); // timed-mechanic: camera damping settles
    await page.screenshot({ path: `${out}/${name}.png` });
  };
  const focus = (pos, look) => page.evaluate(([p, l]) => window.__ms.game.focus({ pos: p, look: l }, true), [pos, look]);
  for (const mode of ["", "&models=1"]) {
    const tag = mode ? "models" : "drawn";
    await page.goto(`${base}?e2e=1&scene=store&fill=1${mode}`);
    await page.waitForFunction(() => window.__ms?.game?.area !== null, null, { timeout: 30000 });
    await page.waitForTimeout(3000);
    const book = await page.evaluate(() => {
      const s = window.__ms.game.room.slots.books;
      const m = s?.items.find((i) => i);
      if (!m) return null;
      const p = new m.root.position.constructor();
      m.root.getWorldPosition(p);
      return [p.x, p.y, p.z, Object.keys(m.parts).join(","), s.items.filter(Boolean).length];
    });
    console.log(`${tag} book:`, JSON.stringify(book));
    if (!book) continue;
    const [x, y, z] = book;
    const views = {
      front: [v(x, y + 0.25, z + 1.1), v(x, y + 0.2, z)],
      "3q": [v(x + 0.75, y + 0.4, z + 0.85), v(x, y + 0.2, z)],
      side: [v(x - 1.1, y + 0.3, z + 0.15), v(x, y + 0.2, z)]
    };
    for (const t of [null, 0.3, 0.5, 0.75, 0.95, 1.4, 1.85, 2.4]) {
      await page.evaluate((time) => {
        const rad = (d) => d * Math.PI / 180;
        const io = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);
        const c01 = (k) => Math.max(0, Math.min(1, k));
        for (const m of window.__ms.game.room.slots.books.items) {
          if (!m) continue;
          const tt = time ?? 0;
          const cover = tt <= 0 || tt >= 2.05 ? 0 : tt < 0.45 ? rad(115) * io(tt / 0.45) : rad(115) * (1 - io(c01((tt - 1.6) / 0.45)));
          m.parts.front.rotation.y = -cover;
          m.inner.position.y = 0.1 * cover / rad(115);
          const open = tt > 0 && tt < 2.05;
          if (m.parts.bookShell) m.parts.bookShell.visible = open;
          for (let i = 0; i < 4; i++) {
            const local = tt - (0.45 + i * 0.12);
            const f = local <= 0 || local >= 0.76 ? 0 : local < 0.22 ? io(local / 0.22) : 1 - io(c01((local - 0.4) / 0.36));
            const pg = m.parts["page" + i];
            pg.rotation.y = -rad(100 - i * 15) * f;
            pg.visible = f !== 0 || (!!m.parts.bookShell && open);
          }
        }
      }, t);
      const name = t === null ? "rest" : `t${Math.round(t * 100)}`;
      for (const [vn, [pos, look]] of Object.entries(views)) {
        if (t !== null && t !== 0.75 && vn !== "3q") continue;
        await focus(pos, look);
        await shot(`${tag}-${name}-${vn}`);
      }
      if (t === 0.75) {
        // The normal store camera mid-fan.
        await page.evaluate(() => window.__ms.game.focus(window.__ms.game.room.views.overview, true));
        await shot(`${tag}-store-overview-t75`, 1200);
      }
    }
  }
  console.log(errors.length ? "page errors: " + errors.join(" | ") : "no page errors");
  await browser.close();
} finally {
  server.kill();
  spawn("taskkill", ["/pid", String(server.pid), "/T", "/F"], { shell: true, stdio: "ignore" });
}
