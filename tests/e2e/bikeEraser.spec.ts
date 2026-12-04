import { expect, test, type Page } from "@playwright/test";
import { sampleBikeDesign } from "../../src/game/bike/samples.ts";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { BIKES } from "../../src/world/areas/townLayout.ts";
import type { P } from "../../src/game/postgame.ts";

type Api = typeof window.__ms & { game: Game };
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

async function playUntil(page: Page, until: () => Promise<boolean>, click: string[] = [], timeout = 90_000) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect.poll(async () => {
    if (await until()) return true;
    for (const t of click) {
      const b = page.locator(`[data-test=${t}]`);
      if (await b.isVisible() && await b.isEnabled()) { await b.click().catch(() => {}); return false; }
    }
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout, intervals: [200, 300] }).toBe(true);
}

async function drag(page: Page, points: P[]) {
  const box = await page.locator("[data-test=bike-canvas]").boundingBox();
  expect(box, precondition("drawing canvas has bounds")).not.toBeNull();
  const at = ({ x, y }: P) => ({ x: box!.x + x * box!.width / 800, y: box!.y + y * box!.height / 420 });
  await page.mouse.move(at(points[0]).x, at(points[0]).y);
  await page.mouse.down();
  for (const p of points.slice(1)) await page.mouse.move(at(p).x, at(p).y, { steps: 6 });
  await page.mouse.up();
  await page.mouse.move(box!.x - 5, box!.y - 5);
}

const region = (page: Page, rect: [number, number, number, number]) => page.locator("[data-test=bike-canvas]").evaluate(async (canvas, rect) => {
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  const c = canvas as HTMLCanvasElement;
  return Array.from(c.getContext("2d")!.getImageData(...rect).data);
}, rect);

/** The same picture. Edges may be smoothed differently: Chrome moves a canvas off the GPU once it is read back. */
function expectSameInk(now: number[], before: number[]) {
  expect(now.length).toBe(before.length);
  expect(now.filter((v, i) => Math.abs(v - before[i]) > 90).length, "pixels whose ink came or went").toBeLessThan(300);
}

async function eraseWheel(page: Page) {
  await page.locator("[data-test=bike-tool-eraser]").click();
  await expect(page.locator("[data-test=bike-tool-eraser]")).toHaveAttribute("aria-pressed", "true");
  await page.locator("[data-test=bike-eraser-small]").click();
  await drag(page, [{ x: 155, y: 172 }, { x: 195, y: 172 }]);
  await expect(page.locator("[data-test=bike-problems]")).toContainText("Close the back wheel");
}

async function repairWheel(page: Page) {
  await page.locator("[data-test=bike-tool-pen]").click();
  const arc = Array.from({ length: 25 }, (_, i) => {
    const angle = -1.94 + i * 0.74 / 24;
    return { x: 175 + 113 * Math.cos(angle), y: 285 + 113 * Math.sin(angle) };
  });
  await drag(page, arc);
  await expect(page.locator("[data-test=bike-problems]")).toBeHidden();
}

async function eraseFrame(page: Page) {
  await page.locator("[data-test=bike-tool-eraser]").click();
  await page.locator("[data-test=bike-eraser-large]").click();
  await drag(page, [{ x: 455, y: 105 }, { x: 455, y: 305 }]);
  await expect(page.locator("[data-test=bike-problems] [data-problem=frameSplit]")).toBeVisible();
}

async function repairFrame(page: Page) {
  await page.locator("[data-test=bike-tool-pen]").click();
  await drag(page, [{ x: 348, y: 143 }, { x: 575.5, y: 141 }]);
  await drag(page, [{ x: 575.5, y: 141 }, { x: 364, y: 293 }]);
  await expect(page.locator("[data-test=bike-problems]")).toBeHidden();
}

test("localized wheel and frame erasing survives Undo, navigation and redesign after a test ride", async ({ page }) => {
  test.setTimeout(240_000);
  await start(page, true);
  const original = sampleBikeDesign("circle");
  await page.evaluate((design) => {
    const g = (window.__ms as unknown as Api).game;
    g.save.postgame.bike.design = design;
  }, original);
  await page.evaluate(([x, z]) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x + 0.4, z + 0.9);
    (document.activeElement as HTMLElement | null)?.blur();
  }, [BIKES[0][0], BIKES[0][1]]);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await page.keyboard.press("Space");
  const designer = page.locator("[data-test=bike-designer]");
  await playUntil(page, () => designer.isVisible());
  await expect(designer).toHaveAttribute("data-stage", "1");
  const hub = await designer.getAttribute("data-rear");
  const size = () => page.locator("[data-test=bike-canvas]").evaluate((c) => { const { width, height } = c.getBoundingClientRect(); return { w: (c as HTMLCanvasElement).width, h: (c as HTMLCanvasElement).height, width, height }; });
  const paper = await size();
  const frontPixels = await region(page, [500, 165, 250, 240]);
  await page.locator("[data-test=bike-next]").click();
  const framePixels = await region(page, [305, 100, 270, 210]);
  await page.locator("[data-test=bike-back]").click();
  const rearPixels = await region(page, [50, 160, 250, 240]);

  await eraseWheel(page);
  expect(await size(), "the paper does not change size while drawing").toEqual(paper);
  await expect(designer).toHaveAttribute("data-rear-strokes", "2");
  await expect(designer).toHaveAttribute("data-front-strokes", "1");
  await expect(designer).toHaveAttribute("data-frame-strokes", "5");
  await expect(designer).toHaveAttribute("data-rear", hub!);
  const erased = await region(page, [50, 160, 250, 240]);
  expect(erased.filter((v, i) => Math.abs(v - rearPixels[i]) > 90).length, "the rubbed-out part is gone from the picture").toBeGreaterThan(600);
  expectSameInk(await region(page, [500, 165, 250, 240]), frontPixels);
  await page.locator("[data-test=bike-next]").click();
  expectSameInk(await region(page, [305, 100, 270, 210]), framePixels);
  await page.locator("[data-test=bike-next]").click();
  await expect(page.locator("[data-test=bike-test-ride]")).toBeDisabled();
  await page.locator("[data-test=bike-back]").click();
  await page.locator("[data-test=bike-back]").click();
  await page.locator("[data-test=bike-rear-undo]").click();
  await expect(designer).toHaveAttribute("data-rear-strokes", "1");
  await expect(designer).toHaveAttribute("data-rear", hub!);
  await expect(page.locator("[data-test=bike-rear-undo]")).toBeDisabled();
  await expect(page.locator("[data-test=bike-problems]")).toBeHidden();

  await eraseWheel(page);
  await repairWheel(page);
  await page.locator("[data-test=bike-next]").click();
  await eraseFrame(page);
  await page.locator("[data-test=bike-frame-undo]").click();
  await expect(designer).toHaveAttribute("data-frame-strokes", "5");
  await expect(page.locator("[data-test=bike-frame-undo]")).toBeDisabled();
  expectSameInk(await region(page, [305, 100, 270, 210]), framePixels);
  await eraseFrame(page);
  await repairFrame(page);
  const frameCount = await designer.getAttribute("data-frame-strokes");
  await page.locator("[data-test=bike-back]").click();
  await expect(designer).toHaveAttribute("data-rear-strokes", "3");
  await expect(designer).toHaveAttribute("data-front-strokes", "1");
  await page.locator("[data-test=bike-next]").click();
  await expect(designer).toHaveAttribute("data-frame-strokes", frameCount!);
  await page.locator("[data-test=bike-next]").click();
  await expect(page.locator("[data-test=bike-test-ride]")).toBeEnabled();
  await page.locator("[data-test=bike-test-ride]").click();
  await expect(designer).toHaveCount(0);
  await playUntil(page, () => page.locator("[data-test=bike-redesign]").isVisible(), [], 120_000);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bike.design!.front.art)).toEqual(original.front.art);
  await page.locator("[data-test=bike-redesign]").click();
  await expect(designer).toBeVisible();
  await expect(designer).toHaveAttribute("data-stage", "1");
  await eraseWheel(page);
  await page.locator("[data-test=bike-rear-undo]").click();
  await expect(page.locator("[data-test=bike-problems]")).toBeHidden();
  await page.locator("[data-test=bike-next]").click();
  await eraseFrame(page);
  await page.locator("[data-test=bike-frame-undo]").click();
  await expect(page.locator("[data-test=bike-problems]")).toBeHidden();
});

test("the eraser works with a finger and with the touchpad pen", async ({ page }) => {
  await start(page, true);
  await page.evaluate((design) => { (window.__ms as unknown as Api).game.save.postgame.bike.design = design; }, sampleBikeDesign("circle"));
  await page.evaluate(([x, z]) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x + 0.4, z + 0.9);
    (document.activeElement as HTMLElement | null)?.blur();
  }, [BIKES[0][0], BIKES[0][1]]);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt)).toBe("bike");
  await page.keyboard.press("Space");
  const designer = page.locator("[data-test=bike-designer]");
  await playUntil(page, () => designer.isVisible());
  await page.locator("[data-test=bike-tool-eraser]").click();
  const box = (await page.locator("[data-test=bike-canvas]").boundingBox())!;
  const at = (x: number, y: number) => ({ x: box.x + x * box.width / 800, y: box.y + y * box.height / 420 });

  // A finger (browser-level touch events; no real touchscreen here) over the front wheel's top.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at(605, 172)] });
  for (let x = 610; x <= 645; x += 5) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [at(x, 172)] });
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await expect(designer).toHaveAttribute("data-front-strokes", "2");
  await expect(designer).toHaveAttribute("data-rear-strokes", "1");
  await expect(page.locator("[data-test=bike-problems]")).toContainText("Close the front wheel");
  await page.locator("[data-test=bike-front-undo]").click();
  await expect(designer).toHaveAttribute("data-front-strokes", "1");

  // Touchpad pen: click, move without holding, click.
  await page.locator("[data-test=bike-tool-eraser]").click();
  await designer.getByRole("button", { name: /Touchpad pen/ }).click();
  const from = at(155, 172), to = at(195, 172);
  await page.mouse.click(from.x, from.y);
  await page.mouse.move(to.x, to.y, { steps: 6 });
  await page.mouse.click(to.x, to.y);
  await expect(designer).toHaveAttribute("data-rear-strokes", "2");
  await page.locator("[data-test=bike-rear-undo]").click();
  await expect(designer).toHaveAttribute("data-rear-strokes", "1");
});
