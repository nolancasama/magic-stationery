import { expect, test, type Page } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import { sampleBikeDesign } from "../../src/game/bike/samples.ts";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { BIKES } from "../../src/world/areas/townLayout.ts";

type Api = typeof window.__ms & { game: Game };
type BikeState = { riding: string | null; parked: boolean; facing: number; lastTest: { bumpiness: number; feedback: string } | null };
const precondition = (m: string) => `HARNESS_PRECONDITION_FAILED - ${m}`;

async function start(page: Page, festival: boolean, keep = false) {
  if (!keep) {
    const save = defaults();
    save.started = true;
    save.settings.mic = false;
    for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
    if (!festival) save.gym.steps = save.gym.steps.filter((s) => s !== "festival");
    else if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
    save.postgame.bike.design = festival ? sampleBikeDesign("oval") : null;
    await page.addInitScript((save) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ms.save.v1", JSON.stringify(save)); sessionStorage.setItem("seeded", "1"); } }, save);
  }
  await page.goto("/?e2e=1&speed=3");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("town ready") }).toBe(true);
}

const bike = (page: Page) => page.evaluate(() => (window.__ms as unknown as { postgame: { bike: { state(): BikeState } } }).postgame.bike.state());
/** Watch the whole test ride: at every look the bike and rider are in frame with nothing in front. */
async function watchRide(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { sights: { x: number; inFrame: boolean; blocked: string[]; riding: boolean }[] };
    const { game, postgame: { bike } } = window.__ms as unknown as Api & { postgame: { bike: { state(): BikeState; testSight(g: Game): { x: number; inFrame: boolean; blocked: string[] } | null } } };
    w.sights = [];
    const look = () => {
      const s = bike.testSight(game);
      if (s) w.sights.push({ ...s, riding: bike.state().riding === "test" });
      else if (w.sights.length) return;
      setTimeout(look, 150);
    };
    look();
  });
}
async function expectClearRide(page: Page) {
  const all = await page.evaluate(() => (window as unknown as { sights: { x: number; inFrame: boolean; blocked: string[]; riding: boolean }[] }).sights);
  const ride = all.filter((s) => s.riding), after = all.slice(all.map((s) => s.riding).lastIndexOf(true) + 1);
  expect(Math.max(...ride.map((s) => s.x)) - Math.min(...ride.map((s) => s.x)), "the whole route was watched").toBeGreaterThan(7);
  expect(after.length, "feedback was watched too").toBeGreaterThan(0);
  expect(all.filter((s) => s.blocked.length)).toEqual([]);
  expect([...ride, ...after].filter((s) => !s.inFrame)).toEqual([]);
}

const levels = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels);

async function standByBike(page: Page) {
  await page.evaluate(([x, z]) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x + 0.4, z + 0.9);
    (document.activeElement as HTMLElement | null)?.blur();
  }, [BIKES[0][0], BIKES[0][1]]);
}

/** Advance lines until `until` holds; click menu buttons on the way when asked. */
async function playUntil(page: Page, until: () => Promise<boolean>, click: string[] = [], timeout = 90_000, message?: string) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect.poll(async () => {
    if (await until()) return true;
    for (const t of click) {
      const b = page.locator(`[data-test=${t}]`);
      if (await b.isVisible() && await b.isEnabled()) { await b.click().catch(() => {}); return false; }
    }
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout, message, intervals: [200, 300] }).toBe(true);
}

test("designer navigation and drawing workspace stay in view at each viewport", async ({ page }) => {
  test.setTimeout(180_000);
  await start(page, true);
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt), { message: precondition("bike prompt") }).toBe("bike");
  await page.keyboard.press("Space");
  const designer = page.locator("[data-test=bike-designer]");
  await playUntil(page, () => designer.isVisible(), [], 90_000, precondition("designer opened"));
  const shots = process.env.MS_BIKE_UI_SHOTS;
  if (shots) await mkdir(shots, { recursive: true });
  const instructions = ["Draw two wheels!", "Draw the frame! Don't draw the seat or handlebars. You'll add them next!", "Drag the seat and handlebars onto your bicycle!"];
  for (const [width, height] of [[1366, 768], [1280, 720], [1024, 768], [1366, 600]]) {
    await page.setViewportSize({ width, height });
    for (let stage = 1; stage <= 3; stage++) {
      await expect(designer, precondition(`stage ${stage} open`)).toHaveAttribute("data-stage", String(stage));
      const instruction = page.locator("[data-test=bike-tip]");
      await expect(instruction).toContainText(instructions[stage - 1]);
      const selectors = ["bike-tip", "bike-help", "bike-back", stage === 3 ? "bike-test-ride" : "bike-next"];
      const geometry = await page.evaluate((selectors) => {
        const rect = (el: Element) => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
        return { canvas: rect(document.querySelector('[data-test="bike-canvas"]')!), controls: selectors.map((s) => rect(document.querySelector(`[data-test="${s}"]`)!)), scroll: document.scrollingElement!.scrollTop };
      }, selectors);
      expect(geometry.scroll).toBe(0);
      for (const [index, box] of geometry.controls.entries()) {
        expect(box.x).toBeGreaterThanOrEqual(0); expect(box.y).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(width); expect(box.bottom).toBeLessThanOrEqual(height);
        expect(box.bottom).toBeLessThanOrEqual(geometry.canvas.y);
        if (index > 0) { expect(box.width).toBeGreaterThanOrEqual(44); expect(box.height).toBeGreaterThanOrEqual(44); }
      }
      expect(geometry.canvas.bottom).toBeLessThanOrEqual(height);
      if (stage < 3) {
        for (const name of ["bike-tool-pen", "bike-tool-eraser", "bike-rear-undo"].slice(0, stage === 1 ? 3 : 2)) {
          const box = await page.locator(`[data-test=${name}]`).boundingBox();
          expect(box, precondition(`${name} visible`)).not.toBeNull();
          expect(box!.y + box!.height).toBeLessThanOrEqual(height);
        }
      }
      if (shots && ((width === 1366 && height === 768) || (stage === 3 && (width === 1024 || height === 600))))
        await page.screenshot({ path: `${shots}/stage-${stage}-${width}x${height}.png` });
      if (stage < 3) await page.locator("[data-test=bike-next]").click();
    }
    if (width !== 1366 || height !== 600) {
      await page.locator("[data-test=bike-back]").click();
      await page.locator("[data-test=bike-back]").click();
    }
  }
  await expect(page.locator("[data-test=bike-test-ride]"), precondition("seeded bike is rideable")).toBeEnabled();
  await page.locator("[data-test=bike-test-ride]").click();
  await expect.poll(async () => (await bike(page)).riding, { timeout: 20_000 }).toBe("test");
});

test("the bike is locked before the festival and only the first bike is grey", async ({ page }) => {
  await start(page, false);
  await standByBike(page);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBeNull();
  expect((await levels(page)).bike).toBeCloseTo(0.1);
});

test("oval wheels ride bumpier than round ones; Finish restores once; Hana rides the child's bike and parks it", async ({ page }) => {
  test.setTimeout(300_000);
  await start(page, true);
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await expect(page.locator("[data-test=town-spot]")).toContainText("Make a Bicycle!");
  await page.keyboard.press("Space");
  // The designer opens with the saved oval design: Test Ride.
  await watchRide(page);
  await playUntil(page, async () => (await bike(page)).lastTest !== null, ["bike-next", "bike-test-ride"]);
  const oval = (await bike(page)).lastTest!;
  expect(oval.feedback).toBe("It's bumpy!");
  await playUntil(page, () => page.locator("[data-test=bike-again]").isVisible());
  await expectClearRide(page);
  // Straight into a second ride: it starts from the beginning with the same clear view.
  await watchRide(page);
  await page.locator("[data-test=bike-again]").click();
  await expect.poll(async () => (await bike(page)).riding, { timeout: 20_000 }).toBe("test");
  await expect.poll(async () => (await bike(page)).riding, { timeout: 40_000 }).toBeNull();
  await playUntil(page, () => page.locator("[data-test=bike-again]").isVisible());
  await expectClearRide(page);
  // Finish: Hana thanks the child in shot, beside the bike (2026-12-06), then it is restored once.
  await page.evaluate(() => {
    const w = window as unknown as { thanks: unknown[] };
    const { game, postgame: { bike } } = window.__ms as unknown as Api & { postgame: { bike: { thankSight(g: Game): unknown } } };
    w.thanks = [];
    const look = () => {
      const line = document.querySelector(".dialogue:not(.hidden)")?.textContent ?? "";
      if (line.includes("Thank you! I like my bicycle!")) w.thanks.push(bike.thankSight(game));
      if (w.thanks.length < 6) setTimeout(look, 60);
    };
    look();
  });
  await playUntil(page, async () => (await levels(page)).bike === 1 && !(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active)), ["bike-finish"]);
  const thanks = await page.evaluate(() => (window as unknown as { thanks: { hanaVisible: boolean; hanaInFrame: boolean; bikeInFrame: boolean; clear: boolean }[] }).thanks);
  expect(thanks.length, "Hana's thank-you line was seen").toBeGreaterThan(0);
  // The camera moves before she walks over, so at every look during the line all of her and the bike are in shot.
  expect(thanks.filter((s) => !(s.hanaVisible && s.hanaInFrame && s.bikeInFrame && s.clear))).toEqual([]);
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/hana-thanks.png` });
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bike.restored)).toBe(true);
  // The town has its camera back.
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.townView ?? null)).toBeNull();

  // Change to round wheels and ride again: smoother, measured by the same simulation.
  await page.evaluate((d) => { (window.__ms as unknown as Api).game.save.postgame.bike.design = d; }, sampleBikeDesign("circle"));
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await page.keyboard.press("Space");
  await playUntil(page, async () => (await bike(page)).lastTest?.feedback === "It's smooth!", ["bike-change", "bike-next", "bike-test-ride"]);
  const round = (await bike(page)).lastTest!;
  expect(round.bumpiness).toBeLessThan(oval.bumpiness / 3);
  await playUntil(page, async () => !(await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active)), ["bike-finish"]);
  expect((await levels(page)).bike).toBe(1);

  // A town ride: the parked obstacle goes, one bike rides, and it comes back into its spot.
  await page.evaluate(() => (window.__ms as unknown as { postgame: { bike: { rideSoon(): void } } }).postgame.bike.rideSoon());
  await expect.poll(async () => (await bike(page)).riding, { timeout: 20_000 }).toBe("town");
  expect(await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    let n = 0;
    g.town.scene.traverse((o) => { if (o.name === "child-bike" || o.name === "test-bike") n++; });
    return { bikes: n, obstacle: g.town.nav.collides(-4.35, 4.65, 0.2) };
  })).toEqual({ bikes: 1, obstacle: false });
  await expect.poll(async () => (await bike(page)).riding, { timeout: 120_000 }).toBeNull();
  expect(await bike(page)).toMatchObject({ parked: true, facing: -1 });

  // Reload: the child's bike is still parked and coloured.
  await start(page, true, true);
  expect((await levels(page)).bike).toBe(1);
  expect((await bike(page)).parked).toBe(true);
});

test("an incomplete saved bicycle cannot be test-ridden and shows what to fix", async ({ page }) => {
  await start(page, true);
  const design = sampleBikeDesign("circle");
  design.front.art.strokes = [];
  design.seat.y = design.rear.hub.y;
  design.bars.y = design.front.hub.y;
  await page.evaluate((draft) => { (window.__ms as unknown as Api).game.save.postgame.bike.design = draft; }, design);
  await standByBike(page);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt), { message: precondition("bike prompt") }).toBe("bike");
  await page.keyboard.press("Space");
  const designer = page.locator("[data-test=bike-designer]");
  await playUntil(page, () => designer.isVisible(), [], 90_000, precondition("designer opened with the saved bicycle"));
  await expect(page.locator("[data-test=bike-frame-example]")).toHaveCount(0);
  await page.locator("[data-test=bike-next]").click();
  // Stage 2 says to draw only the frame: the seat and handlebars are premade (2026-12-07).
  await expect(designer).toHaveAttribute("data-stage", "2");
  const tip = page.locator("[data-test=bike-tip]");
  await expect(tip).toContainText("Draw the frame! Don't draw the seat or handlebars. You'll add them next!");
  await expect(tip).toContainText("サドルと ハンドルは かかないでね");
  await expect(page.locator("[data-test=bike-frame-example]")).toBeVisible();
  await expect(page.locator("[data-test=bike-frame-example]")).toContainText("Example");
  if (process.env.MS_SHOTS) await designer.screenshot({ path: `${process.env.MS_SHOTS}/bike-frame-stage.png` });
  await page.locator("[data-test=bike-next]").click();
  await expect(designer, precondition("designer entered the fittings stage")).toHaveAttribute("data-stage", "3");
  await expect(tip).toContainText("Drag the seat and handlebars onto your bicycle!");
  await expect(page.locator("[data-test=bike-frame-example]")).toHaveCount(0);
  await expect(page.locator("[data-test=bike-test-ride]")).toBeDisabled();
  const problems = page.locator("[data-test=bike-problems]");
  await expect(problems).toContainText("front wheel");
  await expect(problems).toContainText("Move the seat higher!");
  await expect(problems).toContainText("サドルを もっと うえに！");
  await expect(problems).toContainText("Move the handlebars higher!");
  await expect(problems).toContainText("ハンドルを もっと うえに！");
  await expect(designer).toHaveAttribute("data-seat", `${design.seat.x.toFixed(2)},${design.seat.y.toFixed(2)}`);
  await expect(designer).toHaveAttribute("data-bars", `${design.bars.x.toFixed(2)},${design.bars.y.toFixed(2)}`);
});
