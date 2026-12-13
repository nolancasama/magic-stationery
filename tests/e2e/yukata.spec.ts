import { expect, test } from "@playwright/test";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { YUKATA_TEMPLATE, type YukataDesign } from "../../src/seasons/summer/api.ts";

type YukataWindow = Window & { __ms: Window["__ms"] & { game: Game }; yukataResult?: Promise<YukataDesign | null> };
const ready = (message: string) => ({ timeout: 60_000, message: `HARNESS_PRECONDITION_FAILED - ${message}` });

test("decorate the yukata and undo the last brush gesture", async ({ page }) => {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false });
  await page.addInitScript((initialSave) => {
    localStorage.setItem("ms.debug.seasons", "1");
    localStorage.setItem("ms.save.v1", JSON.stringify(initialSave));
  }, save);
  await page.goto("/?e2e=1&debug=1&go=1");
  await expect.poll(() => page.evaluate(() => {
    const hooks = (window as unknown as YukataWindow).__ms;
    return hooks?.state().waiting === "place" && typeof hooks.game.seasons?.debugDesignYukata === "function";
  }), ready("town is ready and the debug-only yukata hook is available")).toBe(true);
  await page.evaluate(() => {
    const harness = window as unknown as YukataWindow;
    harness.yukataResult = harness.__ms.game.seasons!.debugDesignYukata();
  });
  const dialog = page.locator("[data-test=yukata-designer]");
  const canvas = dialog.locator("[data-test=yukata-canvas]");
  await expect(canvas, ready("the template canvas is visible")).toBeVisible();
  const box = await canvas.boundingBox();
  expect(box, ready("the template canvas has a pointer target").message).not.toBeNull();
  const { w, h, body, sleeves, obi } = YUKATA_TEMPLATE;
  const at = (x: number, y: number) => ({
    x: box!.x + x * box!.width / w, y: box!.y + y * box!.height / h
  });
  const tool = (id: string) => dialog.locator(`[data-test=yukata-${id}]`);
  await tool("cloth-pink").click();
  for (const [motif, x, y] of [["dots", 95, 160], ["star", 240, 175], ["flower", 375, 160]] as const) {
    await tool(`stamp-${motif}`).click();
    const point = at(x, y);
    await page.mouse.click(point.x, point.y);
  }
  await expect(dialog).toHaveAttribute("data-paint-groups", "3");

  await tool("brush-9").click();
  const start = at(200, 205), end = at(280, 365);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 12 });
  await page.mouse.up();
  await expect(dialog).toHaveAttribute("data-paint-groups", "4");
  await tool("undo").click();
  await expect(dialog).toHaveAttribute("data-paint-groups", "3");

  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/yukata-designer.png` });
  await tool("done").click();
  await expect(dialog).toHaveCount(0);
  const design = await page.evaluate(() => (window as unknown as YukataWindow).yukataResult);
  expect(design).toMatchObject({ v: 1, base: "#ed93b4", art: { w, h, lw: 9 } });
  const strokes = design!.art.strokes;
  expect(strokes).toHaveLength(9); // Three dots, one star outline and five petals.
  const inside = (x: number, y: number, rect: typeof body | typeof sleeves[number] | typeof obi) =>
    x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
  for (const { p } of strokes) {
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1];
      expect([body, ...sleeves].some((rect) => inside(x, y, rect)) && !inside(x, y, obi)).toBe(true);
    }
  }
});
