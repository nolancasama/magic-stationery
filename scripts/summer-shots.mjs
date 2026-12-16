// Inside the machine-wide lock: npm run build && node scripts/summer-shots.mjs <outDir> [preset=scenery|landscape|finale]
// Evidence for the 2026-12-13 summer visuals: a spring-complete town in August, then the summer world driven directly
// (lake creation, recreation, stalls, lanterns, evening, yukata, fireworks, finale cameras). preset=landscape paints
// a lake in landscape mode with real pointer drags. Frames, draw calls and the renderer go to <outDir>.
import { chromium } from "@playwright/test";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { statSync } from "node:fs";
import { join } from "node:path";
import { createServer, preview } from "vite";

const [out = ".ai/summer-shots", ...args] = process.argv.slice(2);
const options = Object.fromEntries(args.map((arg) => arg.split("=")));
const preset = options.preset ?? "scenery";

const loader = await createServer({ server: { middlewareMode: true }, appType: "custom" });
let fx;
try {
  fx = Object.assign({}, ...await Promise.all([
    "/src/game/debug.ts", "/src/game/save.ts", "/src/seasons/save.ts", "/src/draw/art.ts", "/src/seasons/testArt.ts",
    "/src/seasons/spring/river.ts", "/src/seasons/layout.ts", "/src/recognition/examples.ts", "/src/seasons/summer/lake.ts"
  ].map((path) => loader.ssrLoadModule(path))));
} finally { await loader.close(); }

const drawing = (strokes) => ({ strokes: strokes.map(([color, points]) => ({ color, points })) });
const save = fx.presetSave("done", { ...fx.defaults().settings, mic: false, music: false, sfx: false, japanese: true });
const expansion = fx.seasonsDefaults(8);
expansion.visited = expansion.firstJourneyDone = true;
expansion.calendarLessonDone = true;
expansion.calendarUnlocked = true;
const meander = [];
for (let i = 0; i < fx.RIVER_SPINE.length - 1; i++) for (let k = 0; k < 12; k++) {
  const [ax, az] = fx.RIVER_SPINE[i], [bx, bz] = fx.RIVER_SPINE[i + 1], t = k / 12;
  const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
  meander.push({ x: x - Math.sin(z * 0.35) * 1.6 * (z < -3 ? 1 : 0), z });
}
const fit = fx.fitRiverV2(meander.map((p) => ({ ...p, r: p.z > -15 && p.z < -11 ? 1.7 : 1.2 })));
expansion.geography.river = fit.params;
const site = new fx.RiverShape(fit.params).bridgeSite();
expansion.geography.bridge = { v: 2, s: site.s };
expansion.creations["spring-river"] = fx.artFromDrawing(drawing([["#1f5f9e", meander.map(({ x, z }) => [x * 10 + 300, z * 10 + 300])]]));
{
  const L = site.span + 1.6, P = 64, at = (a, c) => [Math.round(a * P), Math.round(c * P)];
  const stroke = (c, w, pts) => ({ c, w, p: pts.flatMap(([a, b]) => at(a, b)) });
  const strokes = [stroke("#b5793f", 16, [[0.5, 1.0], [L - 0.5, 0.9], [L - 0.4, 2.5], [0.6, 2.4], [0.5, 1.0]])];
  for (let a = 0.9; a < L - 0.6; a += 0.38) strokes.push(stroke("#7a4a2b", 6, [[a, 1.05], [a + 0.05, 2.35]]));
  strokes.push(stroke("#c0392b", 16, [[0.6, 0.95], [L * 0.5, 0.75], [L - 0.5, 0.95]]), stroke("#c0392b", 16, [[0.6, 2.45], [L * 0.5, 2.65], [L - 0.5, 2.45]]));
  expansion.creations["spring-bridge"] = { w: Math.round(L * P), h: Math.round(3.4 * P), lw: 16, strokes };
}
const crown = [];
for (let i = 0; i <= 72; i++) { const a = (i / 72) * Math.PI * 2, r = 70 + 13 * Math.abs(Math.sin(a * 4.5)); crown.push([128 + Math.cos(a) * r * 1.12, 96 + Math.sin(a) * r * 0.82]); }
expansion.creations["spring-sakura"] = fx.artFromDrawing({ ...drawing([["#ec407a", crown], ["#6d4c41", [[112, 250], [118, 168], [138, 162], [148, 250], [112, 250]]]]),
  fills: [{ color: "#f8bbd0", x: 128, y: 96 }, { color: "#8d6e63", x: 130, y: 210 }] });
const apple = fx.exampleFor?.("apple"), berry = fx.exampleFor?.("strawberry"), pizza = fx.exampleFor?.("pizza") ?? fx.exampleFor?.("donut");
if (apple) expansion.creations["spring-food"] = fx.artFromDrawing(apple);
if (berry) expansion.creations["spring-strawberry"] = fx.artFromDrawing(berry);
const pageArt = (d) => ({ w: 255, h: 255, lw: 9, strokes: d.strokes.map((s) => ({ c: s.color, p: s.points.flat() })) });
const house = { parts: Object.fromEntries(Object.entries(fx.houseLayers()).map(([k, d]) => [k, pageArt(d)])), params: {} };
expansion.houses[0] = house; expansion.houses[1] = house;
expansion.stories.spring = { stage: "complete", done: true, data: { growth: 1, picked: 1, foodLabel: "apple" } };
for (const id of ["house-lot-1", "house-lot-2"]) expansion.stories[id] = { stage: "complete", done: true };
for (const [kind, d] of Object.entries({ sun: fx.sunDrawing, rain: fx.rainDrawing })) expansion.weatherDrawings[kind] = fx.artFromDrawing(d());

// A child's lake: an uneven kidney with a bay, painted with a wide brush (not an oval).
const lakeDabs = [];
for (let i = 0; i <= 80; i++) {
  const a = i / 80 * Math.PI * 2;
  const r = 4.3 + 1.1 * Math.sin(a * 2 + 0.6) - (Math.cos(a) > 0.7 ? 1.4 : 0);
  // 2026-12-16: across the expanded zone (x 20.5–43), ~1.55× wider than the 2026-12-13 fixture.
  lakeDabs.push({ x: 31.6 + Math.cos(a) * r * 2.05, z: -16.6 + Math.sin(a) * r * 0.95, r: 1.9 });
}
const lakeFit = fx.fitLake(lakeDabs);
if (!lakeFit.ok) throw new Error("fixture lake did not fit");
// Fireworks: a heart (pink), a star (gold), a flower (multi-colour).
const heart = [], star = [], petals = [];
for (let i = 0; i <= 60; i++) { const t = i / 60 * Math.PI * 2; heart.push(130 + 16 * Math.sin(t) ** 3 * 6, 120 - (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) * 6); }
for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2, r = i % 2 ? 45 : 110; star.push(130 + Math.cos(a) * r, 130 + Math.sin(a) * r); }
const flower = { w: 260, h: 260, lw: 9, strokes: [] };
for (let k = 0; k < 6; k++) {
  const a0 = k / 6 * Math.PI * 2, pts = [];
  for (let i = 0; i <= 16; i++) { const a = a0 - 0.4 + i / 16 * 0.8, r = 40 + 70 * Math.sin(i / 16 * Math.PI); pts.push(130 + Math.cos(a) * r, 130 + Math.sin(a) * r); }
  flower.strokes.push({ c: ["#e53935", "#fdd835", "#43a047", "#1e88e5", "#8e24aa", "#fb8c00"][k], p: pts });
}
flower.strokes.push({ c: "#ffffff", p: [125, 130, 135, 130, 130, 125, 130, 135] });
const fireworks = [{ w: 260, h: 260, lw: 9, strokes: [{ c: "#ec407a", p: heart }] }, { w: 260, h: 260, lw: 9, strokes: [{ c: "#fdd835", p: star }] }, flower];
const ring = { w: 200, h: 200, lw: 22, strokes: [] };
for (let k = 0; k < 8; k++) {
  const pts = [];
  for (let i = 0; i <= 6; i++) { const a = (k + i / 6) / 8 * Math.PI * 2; pts.push(100 + Math.cos(a) * 70, 100 + Math.sin(a) * 70); }
  ring.strokes.push({ c: k % 2 ? "#ffffff" : "#e53935", w: 34, p: pts });
}
const yukata = { v: 1, base: "#2f4f9e", obi: "#e8a33a", art: { w: 480, h: 600, lw: 9, strokes: [] } };
for (let k = 0; k < 26; k++) {
  const x = 165 + (k * 53) % 150, y = 90 + Math.floor(k / 3) * 58 + (k % 2) * 20;
  if (y > 240 && y < 330) continue;
  const pts = [];
  for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + i / 10 * Math.PI * 2, r = i % 2 ? 6 : 15; pts.push(x + Math.cos(a) * r, y + Math.sin(a) * r); }
  yukata.art.strokes.push({ c: k % 3 ? "#ffffff" : "#f8bbd0", w: 5, p: pts });
}
for (const [sx, sy] of [[95, 150], [385, 150], [70, 220], [410, 220]]) yukata.art.strokes.push({ c: "#ffffff", w: 6, p: [sx - 12, sy, sx + 12, sy, sx, sy - 12, sx, sy + 12] });

await mkdir(out, { recursive: true });
const port = Number(process.env.PREVIEW_PORT ?? (statSync(".git").isFile() ? 4281 : 4181));
const base = `http://127.0.0.1:${port}/`;
const server = await preview({ preview: { host: "127.0.0.1", port, strictPort: true } });
let browser;
try {
  if (await (await fetch(base)).text() !== await readFile("dist/index.html", "utf8")) throw new Error(`WRONG_SERVER: ${base}`);
  browser = await chromium.launch({ channel: "chromium" });
  const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(`console: ${m.text()}`); });
  const renderer = await page.evaluate(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    const ext = gl?.getExtension("WEBGL_debug_renderer_info");
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "not available";
  });
  console.log("[WebGL UNMASKED_RENDERER]", renderer);
  await page.addInitScript(({ save, expansion }) => {
    if (!sessionStorage.getItem("summer-shots-seeded")) {
      localStorage.setItem("ms.save.v1", JSON.stringify(save));
      localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
      localStorage.removeItem("ms.debug.seasons");
      sessionStorage.setItem("summer-shots-seeded", "1");
    }
  }, { save, expansion });
  await page.goto(`${base}?e2e=1&debug=1&go=1${preset === "finale" ? "&speed=1" : ""}`);
  await page.locator("[data-test=seasons-toggle]").click();
  await page.waitForFunction(() => !!window.__ms?.game.seasons);
  await page.locator("[data-test=seasons-go]").click();
  await page.waitForFunction(() => window.__ms?.state().seasons?.stage === "town", null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  const shots = [];
  const shoot = async (name) => {
    await page.waitForTimeout(120);
    const file = `${preset}-${name}.png`;
    await page.screenshot({ path: join(out, file) });
    const stats = await page.evaluate(() => window.__ms.game.engine.stats());
    shots.push({ file, drawCalls: stats.calls, triangles: stats.triangles });
    console.log(`${file}\t${stats.calls} calls\t${stats.triangles} tris`);
  };
  const view = (pos, look) => page.evaluate(({ pos, look }) => window.__ms.game.seasons.debugView(pos, look), { pos, look });
  const settle = () => page.waitForFunction(() => { const e = window.__ms.game.engine; return e.camPos.distanceTo(e.goalPos) < 0.05 && e.camLook.distanceTo(e.goalLook) < 0.05; }, null, { timeout: 15000 }).catch(() => {});
  const hideUi = () => page.addStyleTag({ content: `#ui > *:not(.ls-root):not([data-test=landscape-lake]) { visibility: hidden !important; } .dbg { visibility: hidden !important; }` });

  if (preset === "finale") {
    // The real story finale from the matsuri stage at normal speed: Ren's line, then a frame every 2.5 s.
    await page.evaluate(() => window.__ms.game.seasons.debugSetStoryStage("summer", "matsuri"));
    await page.waitForFunction(() => window.__ms.state().seasons?.summer?.stage === "matsuri" && window.__ms.state().seasons?.town?.summer?.evening === 1, null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    await shoot("matsuri");
    console.log(JSON.stringify(await page.evaluate(() => {
      const w = window.__ms.game.seasons.town.summer, r = (v) => v && [+v.x.toFixed(1), +v.y.toFixed(1), +v.z.toFixed(1)];
      const fv = w.fireworkViews(), sp = w.spots();
      return { sky: r(w.fireworkSky), viewing: sp.viewing.slice(0, 8).map((s) => [+s.x.toFixed(1), +s.z.toFixed(1)]), player: [sp.playerViewing.x, sp.playerViewing.z],
        crowd0: [r(fv.crowd(0).pos), r(fv.crowd(0).look)], crowd1: [r(fv.crowd(1).pos), r(fv.crowd(1).look)], pull1: [r(fv.pull(1).pos), r(fv.pull(1).look)],
        lake: w.state().lake };
    })));
    void page.evaluate(() => window.__ms.game.seasons.stories.run("house-lot-2", "summer")).catch(() => {});
    const next = page.locator(".dialogue [data-test=next]:not(.ghost)");
    // 2026-12-16: Ren suggests Taka's launcher, asks with Yes / Not yet, then "Let's watch the fireworks!".
    const yes = page.locator("[data-test=summer-finale-yes]");
    for (let i = 0; i < 6 && !(await yes.isVisible()); i++) {
      await next.or(yes).first().waitFor({ timeout: 15000 });
      if (await next.isVisible()) await next.click();
      await page.waitForTimeout(250);
    }
    await yes.click();
    await next.waitFor({ timeout: 15000 });
    await next.click();
    await hideUi();
    for (let t = 0; t <= 45; t += 2.5) {
      await shoot(`finale-${String(Math.round(t * 10)).padStart(3, "0")}`);
      await page.waitForTimeout(2380);
    }
  } else if (preset === "stations") {
    // 2026-12-16: the child at each festival station at night (stalls open, lanterns lit), with candidate cameras.
    await hideUi();
    await page.evaluate((params) => window.__ms.game.seasons.town.summer.buildLake(params, false), lakeFit.params);
    await page.evaluate(({ pizza, yukata }) => {
      const { game } = window.__ms, s = game.seasons.town.summer;
      s.setStalls([{ art: pizza, label: "pizza" }, { art: null, label: "kakigori" }, { art: null, label: "kakigori" }], true);
      s.setLanterns(true);
      s.setEvening(1);
      s.setYukata(game.player, yukata);
    }, { pizza: pizza ? fx.artFromDrawing(pizza) : null, yukata });
    const at = (spot) => page.evaluate((spot) => {
      const { game } = window.__ms, s = game.seasons.town.summer, p = s.spots()[spot];
      game.player.stop(); game.player.place(p.x, p.z, Math.atan2(p.look.x - p.x, p.look.z - p.z));
      return p;
    }, spot);
    const cams = JSON.parse(options.cams ?? "[]");
    for (const [spot, viewName] of [["launchFront", "launch"], ["goldfishFront", "goldfish"]]) {
      await at(spot);
      const g = await page.evaluate((name) => { const l = window.__ms.game.seasons.town.summer.views[name]; return { pos: l.pos.toArray(), look: l.look.toArray() }; }, viewName);
      await view(g.pos, g.look);
      await page.waitForTimeout(900);
      await shoot(`station-${viewName}`);
      if (viewName === "launch") {
        await page.evaluate(({ art }) => { const s = window.__ms.game.seasons.town.summer; s.pressLauncher(); void s.launchFirework(art, { index: 0.3 }); }, { art: fireworks[0] });
        await page.waitForTimeout(2300);
        await shoot("station-launch-burst");
        for (const [i, c] of cams.entries()) {
          const lf = await page.evaluate(() => window.__ms.game.seasons.town.summer.spots().launchFront);
          const sky = await page.evaluate(() => window.__ms.game.seasons.town.summer.fireworkSky);
          await view([lf.x + c[0], c[1], lf.z + c[2]], [sky.x + c[3], c[4], sky.z + c[5]]);
          await page.evaluate(({ art }) => { void window.__ms.game.seasons.town.summer.launchFirework(art, { index: 0.6 }); }, { art: fireworks[1] });
          await page.waitForTimeout(2300);
          await shoot(`station-launch-cam${i}`);
        }
      }
    }
  } else if (preset === "landscape") {
    const opened = page.evaluate(() => window.__ms.game.seasons.town.summer.drawLake().then((r) => { window.__lake = r; return !!r; }));
    await page.locator("[data-test=landscape-lake]").waitFor();
    await page.waitForTimeout(1500);
    await shoot("lake-empty");
    // Paint an outline loop with the wide brush (the fit fills it), with real pointer drags through the overlay.
    const pts = await page.evaluate((loop) => {
      const camera = window.__ms.game.engine.camera, V = camera.position.constructor;
      return loop.map(([x, z]) => { const v = new V(x, 0, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
    }, Array.from({ length: 41 }, (_, i) => { const a = i / 40 * Math.PI * 2; return [31.5 + Math.cos(a) * (8.5 + Math.sin(a * 3) * 1.4), -16.8 + Math.sin(a) * 4.4]; }));
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y, { steps: 3 });
    await page.mouse.up();
    await shoot("lake-painted");
    await page.locator("[data-test=landscape-done]").click();
    await page.waitForTimeout(400);
    await shoot("lake-preview");
    await page.locator("[data-test=landscape-ok]").click();
    if (!await opened) throw new Error("lake drawing cancelled");
    const result = await page.evaluate(() => window.__lake.params);
    const anim = page.evaluate((params) => window.__ms.game.seasons.town.summer.buildLake(params, true), result);
    await view([31, 18, 3], [31.5, 0, -16]);
    for (const t of [700, 1600, 2600, 3800]) { await page.waitForTimeout(t === 700 ? 700 : t - 700); await shoot(`lake-build-${t}`); }
    await anim;
    await page.waitForTimeout(400);
    await shoot("lake-built");
  } else {
    await hideUi();
    // Day: lake creation from above, then recreation.
    const lake = page.evaluate((params) => window.__ms.game.seasons.town.summer.buildLake(params, true), lakeFit.params);
    const v = await page.evaluate(() => { const s = window.__ms.game.seasons.town.summer; const l = s.views.lake; return { pos: l.pos.toArray(), look: l.look.toArray() }; });
    await view(v.pos, v.look);
    await page.waitForTimeout(1800);
    await shoot("lake-filling");
    await lake;
    await page.waitForTimeout(500);
    await shoot("lake-view");
    // Residents by the lake and two swimmers, one with the ring.
    await page.evaluate(({ ring }) => {
      const { game } = window.__ms, s = game.seasons.town.summer, spots = s.spots();
      const people = [...game.seasons.stories.residents.values()].map((r) => r.character).filter((c) => c.root.parent);
      window.__people = people;
      people.forEach((c, i) => {
        if (i < 2) { s.setSwimmer(c, spots.swim[i], i === 0 ? ring : null); return; }
        const seat = spots.lakeShore[(i * 3) % spots.lakeShore.length];
        c.stop(); c.place?.(seat.x, seat.z, Math.atan2(seat.look.x - seat.x, seat.look.z - seat.z));
      });
      s.setRingDisplay(ring);
      game.player.stop(); game.player.place(spots.entry[0].x - 1.2, spots.entry[0].z + 1.4, Math.PI);
    }, { ring });
    await view(null);
    await page.waitForTimeout(1500);
    await settle();
    await shoot("follow-lakeside");
    const sw = await page.evaluate(() => { const s = window.__ms.game.seasons.town.summer.spots().swim[0]; return s; });
    await view([sw.x + 1.6, 2.1, sw.z + 3.6], [sw.x, 0.3, sw.z]);
    await page.waitForTimeout(700);
    await shoot("swimmers");
    // The hill east of the farm is flat now; the farm and the lake from the bridge side.
    await view([12, 6, 2], [24, 0, -14]);
    await page.waitForTimeout(700);
    await shoot("farm-to-lake");
    // 2026-12-16: the player swimming with the ring (the same state the swim controller sets).
    await page.evaluate(({ ring }) => {
      const { game } = window.__ms, s = game.seasons.town.summer, spots = s.spots();
      const p = spots.swim[2] ?? spots.swim[0];
      game.player.stop(); game.player.place(p.x, p.z, Math.PI);
      game.player.root.position.y = -0.62; game.player.setBase("swim"); s.setRingOn(game.player, ring);
    }, { ring });
    {
      const p = await page.evaluate(() => { const v = window.__ms.game.player.root.position; return [v.x, v.z]; });
      await view([p[0] + 1.2, 1.6, p[1] + 3.2], [p[0], 0.2, p[1]]);
    }
    await page.waitForTimeout(1500);
    await shoot("player-swimming");
    await page.evaluate(() => { const { game } = window.__ms, s = game.seasons.town.summer; s.setRingOn(game.player, null); game.player.root.position.y = 0; game.player.setBase("idle"); });
    // The promenade beach and benches from the south.
    {
      const b = await page.evaluate(() => window.__ms.game.seasons.town.summer.spots().beach);
      await view([b.x - 2, 4.2, b.z + 7.5], [b.x + 1.5, 0.3, b.z - 3]);
    }
    await page.waitForTimeout(700);
    await shoot("promenade-beach");
    // Stalls set up (closed), then open, with the child's food; lanterns hung.
    await page.evaluate(({ pizza }) => {
      const s = window.__ms.game.seasons.town.summer, save = window.__ms.game.seasons.save;
      s.setStalls([{ art: pizza, label: "pizza" }, { art: save.creations["spring-strawberry"] ?? null, label: "strawberry" }, { art: null, label: "kakigori" }], false);
      s.setLanterns(true);
    }, { pizza: pizza ? fx.artFromDrawing(pizza) : null });
    const st = await page.evaluate(() => { const l = window.__ms.game.seasons.town.summer.views.stalls; return { pos: l.pos.toArray(), look: l.look.toArray() }; });
    await view(st.pos, st.look);
    await page.waitForTimeout(700);
    await shoot("stalls-closed");
    await page.evaluate(() => window.__ms.game.seasons.town.summer.setStalls(window.__ms.game.seasons.town.summer.stallItems.items, true));
    await page.waitForTimeout(400);
    await shoot("stalls-open");
    for (const name of ["grounds", "goldfish", "launch"]) {
      const g = await page.evaluate((name) => { const l = window.__ms.game.seasons.town.summer.views[name]; return { pos: l.pos.toArray(), look: l.look.toArray() }; }, name);
      await view(g.pos, g.look);
      await page.waitForTimeout(700);
      await shoot(`day-${name}`);
    }
    await view([37, 9, 2], [46, 0.5, -13]);
    await page.waitForTimeout(700);
    await shoot("day-grounds-high");
    await view([47, 24, -6], [46.5, 0, -13]);
    await page.waitForTimeout(700);
    await shoot("day-grounds-top");
    await view([20, 64, 60], [20, 0, -24]);
    await page.waitForTimeout(900);
    await shoot("townview-summer");
    // Evening: golden hour, then night; everyone in the yukata (hue-shifted for some), at the festival.
    await page.evaluate(({ yukata }) => {
      const { game } = window.__ms, s = game.seasons.town.summer, spots = s.spots();
      const colours = ["#2f4f9e", "#b03a48", "#2f7d6b", "#7a4fa0", "#d06a2a"];
      [game.player, ...window.__people].forEach((c, i) => {
        s.setSwimmer(c, false, null);
        s.setYukata(c, i < 2 ? yukata : { ...yukata, base: colours[i % colours.length] });
        if (c === game.player) return;
        const seat = spots.festival[i % spots.festival.length];
        c.stop(); c.place?.(seat.x, seat.z, Math.atan2(seat.look.x - seat.x, seat.look.z - seat.z));
        if (i === 3) s.carryFood(c, s.stallItems.items[0]);
        if (i === 4) s.carryFood(c, s.stallItems.items[2]);
      });
      const gate = spots.gate;
      game.player.stop(); game.player.place(gate.x - 0.4, gate.z - 1.6, Math.PI);
    }, { yukata });
    await page.evaluate(() => window.__ms.game.seasons.town.summer.setEvening(0.5));
    const fv = await page.evaluate(() => { const l = window.__ms.game.seasons.town.summer.views.festival; return { pos: l.pos.toArray(), look: l.look.toArray() }; });
    await view(fv.pos, fv.look);
    await page.waitForTimeout(900);
    await shoot("evening-golden");
    await page.evaluate(() => window.__ms.game.seasons.town.summer.setEvening(1));
    await page.waitForTimeout(600);
    await shoot("night-festival");
    await view(null);
    await page.waitForTimeout(1500);
    await settle();
    await shoot("night-follow");
    {
      const g = await page.evaluate(() => window.__ms.game.seasons.town.summer.spots().gate);
      await view([g.x - 0.1, 1.5, g.z - 0.3], [g.x - 0.4, 1.0, g.z - 2.4]);
    }
    await page.waitForTimeout(500);
    await shoot("yukata-close");
    // 2026-12-16: the east grounds at night — up the lane, the goldfish tank, the launch station over the lake.
    for (const name of ["grounds", "goldfish", "launch"]) {
      const g = await page.evaluate((name) => { const l = window.__ms.game.seasons.town.summer.views[name]; return { pos: l.pos.toArray(), look: l.look.toArray() }; }, name);
      await view(g.pos, g.look);
      await page.waitForTimeout(700);
      await shoot(`night-${name}`);
    }
    await view([37, 9, 2], [46, 0.5, -13]);
    await page.waitForTimeout(700);
    await shoot("night-grounds-high");
    // Fireworks: crowd view tilted to the sky, then the panorama, with bursts timed for the shape.
    const cam = async (which, t) => {
      const p = await page.evaluate(({ which, t }) => { const v = window.__ms.game.seasons.town.summer.fireworkViews()[which](t); return { pos: v.pos.toArray(), look: v.look.toArray() }; }, { which, t });
      await view(p.pos, p.look);
    };
    await cam("crowd", 0);
    await page.waitForTimeout(800);
    await shoot("finale-crowd0");
    await cam("crowd", 1);
    await page.waitForTimeout(900);
    const launch = (i, scale = 1) => page.evaluate(({ art, i, scale }) => { void window.__ms.game.seasons.town.summer.launchFirework(art, { index: i, scale }); }, { art: fireworks[i % 3], i, scale });
    await launch(0);
    await page.waitForTimeout(900);
    await shoot("fw-rocket");
    await page.waitForTimeout(800);
    await shoot("fw-burst-early");
    await page.waitForTimeout(600);
    await shoot("fw-burst-peak");
    await launch(1, 1.1);
    await page.waitForTimeout(2300);
    await shoot("fw-star-peak");
    await launch(2, 1.2);
    await page.waitForTimeout(1200);
    await cam("pull", 1);
    await launch(3, 0.9);
    await page.waitForTimeout(900);
    await shoot("fw-panorama-1");
    await launch(4, 1.2);
    await page.waitForTimeout(1900);
    await shoot("fw-panorama-2");
    // Bridge arch (side-on) in daylight.
    await page.evaluate(() => window.__ms.game.seasons.town.summer.setEvening(0));
    const b = await page.evaluate(() => { const v = window.__ms.game.seasons.town.spring.views.bridge; return { pos: v.pos.toArray(), look: v.look.toArray() }; });
    await view(b.pos, b.look);
    await page.waitForTimeout(800);
    await shoot("bridge-arch");
  }
  const state = await page.evaluate(() => window.__ms.state().seasons?.town?.summer);
  if (errors.length) throw new Error(errors.join("\n"));
  await writeFile(join(out, `report-${preset}.json`), JSON.stringify({ preset, renderer, shots, summer: state }, null, 2));
  console.log(`Wrote ${shots.length} shots to ${out}`);
} finally {
  try { await browser?.close(); } finally { await new Promise((resolve, reject) => server.httpServer.close((error) => error ? reject(error) : resolve())); }
}
