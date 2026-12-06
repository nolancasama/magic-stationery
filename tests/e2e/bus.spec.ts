import { expect, test, type Page } from "@playwright/test";
import type { Mesh, BufferGeometry } from "three";
import { artFromDrawing, type Art } from "../../src/draw/art.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { BODY_Y } from "../../src/game/town/busFit.ts";
import type { busDebug } from "../../src/game/town/bus.ts";
import { BUS_STOP } from "../../src/world/areas/townLayout.ts";

type Api = typeof window.__ms & { game: Game; postgame: { bus: typeof busDebug } };
const ready = (message: string) => ({ timeout: 60_000, message: `HARNESS_PRECONDITION_FAILED - ${message}` });
const canvas = (page: Page) => page.locator("[data-test=draw-canvas]");
const state = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).postgame.bus.state());

function rectangle(top: number, bottom: number): Drawing {
  return { strokes: [{ color: "#1565c0", points: [[52, top], [460, top], [460, bottom], [52, bottom], [52, top]] }] };
}
const short = rectangle(160, 224);
const tall = rectangle(55, 282);

async function seed(page: Page, art?: Art) {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false });
  if (art) save.postgame.bus = { art, restored: true, passenger: "away" };
  await page.addInitScript((save) => {
    if (sessionStorage.getItem("bus-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(save));
    sessionStorage.setItem("bus-seeded", "1");
  }, save);
  await page.goto("/?e2e=1&speed=3");
}

async function continueTown(page: Page) {
  const button = page.locator("[data-test=continue]");
  await expect(button, ready("the game has a Continue button").message).toBeVisible();
  await button.click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), ready("the town is ready")).toBe(true);
}

async function standAtStop(page: Page) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window.__ms as unknown as Api).game;
    player.stop();
    player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x: BUS_STOP.x, z: 9.55 });
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.prompt),
    ready("the bus-stop prompt is available")).toBe("bus");
}

async function submit(page: Page, drawing: Drawing) {
  await expect(canvas(page), ready("the bus drawing canvas is open").message).toBeVisible();
  const ink = await page.evaluate((drawing) => {
    const draw = (window.__ms as unknown as Api).game.draw;
    draw.inject(drawing);
    return draw.drawing;
  }, drawing);
  await page.locator("[data-test=draw-finish]").click();
  return ink;
}

async function chassisDrawing(page: Page, disconnected = false): Promise<Drawing> {
  await expect.poll(async () => {
    const s = await state(page);
    return s.designStage === "chassis" && !!s.draft && !!s.paper;
  }, ready("the chassis stage has a body, fitted hubs and its canvas transform")).toBe(true);
  await expect(canvas(page), ready("the chassis drawing canvas is open").message).toBeVisible();
  const { draft, paper } = await state(page);
  if (!draft || !paper) throw new Error(ready("the chassis guide remains available").message);
  const { fit, art } = draft;
  const [front, rear] = fit.wheels.x;
  const r = fit.wheels.r;
  const point = (x: number, y: number): [number, number] => [
    paper.x + (x + fit.width / 2) / fit.scale * paper.scale,
    paper.y + (art.h - (y - BODY_Y) / fit.scale) * paper.scale
  ];
  const stroke = (points: [number, number][]): Drawing["strokes"][number] => ({ color: "#ef6c00", width: 4, points });
  // A low rail clears the doorway. The rear rise touches the body beside the rear hub.
  const rail = r - 0.06;
  if (disconnected) return { strokes: [
    stroke([point(front, r), point(front, rail), point(front + (rear - front) * 0.3, rail)]),
    stroke([point(rear - (rear - front) * 0.3, rail), point(rear, rail), point(rear, Math.max(r, BODY_Y + 0.16))])
  ] };
  return { strokes: [stroke([
    point(front, r), point(front, rail), point(rear, rail), point(rear, Math.max(r, BODY_Y + 0.16))
  ])] };
}

async function crossing(page: Page, purpose: "drop" | "pick") {
  const sample = await page.waitForFunction((purpose) => {
    const { postgame, game } = window.__ms as unknown as Api;
    const { phase, crossing, purpose: visit, door, threshold } = postgame.bus.state();
    const sato = game.cast.sato;
    if (phase !== "exchange" || visit !== purpose || !crossing || !threshold || Math.abs(sato.position.z - threshold.z) > 0.1) return null;
    return { door, threshold, x: sato.position.x, y: sato.position.y, inTown: sato.root.parent === game.town.scene };
  }, purpose, { timeout: 60_000 }).catch((cause) => {
    throw new Error(ready(`Mr. Sato reaches the doorway on the ${purpose} visit`).message, { cause });
  });
  const observed = await sample.jsonValue();
  expect(observed!.inTown).toBe(true);
  expect(observed!.door).toBe(1);
  expect(observed!.x).toBeCloseTo(observed!.threshold.x, 4);
  expect(observed!.y).toBeCloseTo(observed!.threshold.y, 4);
}

test("short bus keeps its drawing, and an engineered bus previews, exchanges passengers and reloads", async ({ page }) => {
  await seed(page);
  await continueTown(page);
  await standAtStop(page);
  await page.keyboard.press("Space");
  const ink = await submit(page, short);
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("Make your bus taller! People need room to get inside!");
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("バスを もっと たかく してね！");
  await expect(page.locator(".draw-veil:not(.hidden) .stencil[data-problem]")).toBeVisible();
  expect(await page.evaluate(() => {
    const { draw, save } = (window.__ms as unknown as Api).game;
    return { drawing: draw.drawing, art: save.postgame.bus.art };
  })).toEqual({ drawing: ink, art: null });

  await page.locator("[data-test=draw-undo]").click();
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.drawing.strokes)).toEqual([]);
  await submit(page, tall);
  const disconnected = await chassisDrawing(page, true);
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("Draw a chassis to connect the wheels!");
  await expect(page.locator(".draw-veil:not(.hidden) .draw-head .ja")).toContainText("タイヤを つなぐ フレームを かこう！");
  await expect(page.locator("[data-test=draw-eraser]"), ready("the chassis eraser is available").message).toBeVisible();
  const disconnectedInk = await submit(page, disconnected);
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("Connect the two wheels!");
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("ふたつの タイヤを つなげよう！");
  await expect(page.locator(".draw-veil:not(.hidden) .stencil[data-problem]")).toBeVisible();
  expect(await state(page)).toMatchObject({ designStage: "chassis", chassisCheck: { ok: false } });
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.drawing)).toEqual(disconnectedInk);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus.art)).toBeNull();
  await page.locator("[data-test=draw-clear]").click();
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.draw.drawing.strokes)).toEqual([]);
  await submit(page, await chassisDrawing(page));
  await expect.poll(async () => (await state(page)).preview, {
    ...ready("the valid body and chassis reach the bus preview"), intervals: [30, 60]
  }).toBe(true);
  expect(await state(page)).toMatchObject({ defaultPlatform: false, chassisCheck: { ok: true } });
  expect((await state(page)).meshes).toContain("bus-drawn-chassis");
  const geometry = await page.evaluate(() => {
    const { game, postgame } = window.__ms as unknown as Api;
    const root = game.town.scene.getObjectByName("drawn-bus");
    const body = root?.getObjectByName("bus-body") as Mesh<BufferGeometry> | undefined;
    const fit = postgame.bus.state().fit;
    if (!body || !fit) return null;
    const p = body.geometry.getAttribute("position");
    const x = fit.door.x, y = fit.door.bottom + fit.door.h * 0.43;
    const southFaceCovers = (x: number, y: number) => {
      for (let i = 0; i < p.count; i += 3) {
        const ids = [i, i + 1, i + 2];
        if (!ids.every((j) => Math.abs(p.getZ(j) - fit.depth) < 0.0001)) continue;
        const side = ids.map((a, j) => {
          const b = ids[(j + 1) % 3];
          return (p.getX(b) - p.getX(a)) * (y - p.getY(a)) - (p.getY(b) - p.getY(a)) * (x - p.getX(a));
        });
        if (side.every((s) => s >= 0) || side.every((s) => s <= 0)) return true;
      }
      return false;
    };
    return { doorway: southFaceCovers(x, y), above: southFaceCovers(x, fit.door.bottom + fit.door.h + 0.1),
      lined: !!root?.getObjectByName("bus-door-interior") };
  });
  expect(geometry, ready("the actual extruded bus geometry is mounted").message).not.toBeNull();
  expect(geometry).toEqual({ doorway: false, above: true, lined: true });

  await crossing(page, "drop");
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect(next, ready("the first visit reaches Mr. Sato's thank-you").message).toBeVisible({ timeout: 60_000 });
  expect(await page.evaluate(() => {
    const { save, cast, town } = (window.__ms as unknown as Api).game;
    return { restored: town.spotLevels.busStop, passenger: save.postgame.bus.passenger, seated: cast.sato.seated };
  })).toEqual({ restored: 1, passenger: "bench", seated: true });
  const before = await state(page);
  expect(before.art).toBeTruthy();
  expect(before.chassis?.strokes.length).toBeGreaterThan(0);
  await page.reload();
  await continueTown(page);
  expect(await state(page)).toMatchObject({ art: before.art, chassis: before.chassis, fit: before.fit, legacy: false, defaultPlatform: false });
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus.chassis)).toEqual(before.chassis);

  await standAtStop(page);
  await page.evaluate(() => (window.__ms as unknown as Api).postgame.bus.soon());
  await crossing(page, "pick");
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus.passenger)).toBe("away");
  await expect.poll(async () => (await state(page)).phase, ready("the return visit finishes before editing the chassis")).toBe("gone");
  await standAtStop(page);
  await page.keyboard.press("Space");
  await expect(page.locator("[data-test=bus-chassis]"), ready("the saved bus offers chassis redesign").message).toBeVisible();
  await page.locator("[data-test=bus-chassis]").click();
  await chassisDrawing(page);
  const reopened = await page.evaluate(() => {
    const { draw, save } = (window.__ms as unknown as Api).game;
    return { body: save.postgame.bus.art, drawing: draw.drawing };
  });
  expect(reopened.body).toEqual(before.art);
  expect(reopened.drawing.strokes.length).toBe(before.chassis!.strokes.length);
  expect(reopened.drawing.strokes.map((stroke) => stroke.color)).toEqual(before.chassis!.strokes.map((stroke) => stroke.c));
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
    ready("the chassis editor closes")).toBeNull();
  expect((await state(page)).chassis).toEqual(before.chassis);
});

test("the restored stop keeps a legacy drawing and offers an optional redesign", async ({ page }) => {
  const art = artFromDrawing(short);
  await seed(page, art);
  await continueTown(page);
  expect(await state(page)).toMatchObject({ legacy: true, art, defaultPlatform: true });
  expect((await state(page)).chassis).toBeFalsy();
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.town.spotLevels.busStop)).toBe(1);
  await standAtStop(page);
  await page.evaluate(() => (window.__ms as unknown as Api).postgame.bus.soon());
  await expect.poll(async () => (await state(page)).phase, ready("the restored bus starts its return visit")).toBe("arriving");
  const visiting = await state(page);
  expect(visiting).toMatchObject({ visible: true, art, legacy: true });
  expect(visiting.fit!.door.h).toBeLessThan(1.5);
  await expect.poll(async () => (await state(page)).phase, ready("the legacy bus finishes its visit")).toBe("gone");

  await standAtStop(page);
  await page.keyboard.press("Space");
  // The menu heading carries the Japanese line too.
  await expect(page.getByRole("heading", { name: /^Let's make your bus even better!/ })).toBeVisible();
  await page.locator("[data-test=bus-new]").click();
  await submit(page, short);
  await expect(page.locator(".draw-veil:not(.hidden) .stencil[data-problem]")).toBeVisible();
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
    ready("the redesign has closed")).toBeNull();
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus)).toMatchObject({ art, restored: true });

  // An old body remains intact when a replacement reaches, then cancels, the new stage.
  await standAtStop(page);
  await page.keyboard.press("Space");
  await expect(page.locator("[data-test=bus-new]"), ready("legacy redesign is offered again").message).toBeVisible();
  await page.locator("[data-test=bus-new]").click();
  await submit(page, tall);
  await chassisDrawing(page);
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus)).toMatchObject({ art, restored: true });
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
    ready("the legacy chassis redesign has closed")).toBeNull();
  expect(await state(page)).toMatchObject({ legacy: true, art, defaultPlatform: true });
  expect((await state(page)).chassis).toBeFalsy();
});
