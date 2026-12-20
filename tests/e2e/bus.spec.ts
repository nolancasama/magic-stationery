import { expect, test, type Page } from "@playwright/test";
import type { Mesh, BufferGeometry } from "three";
import { artFromDrawing, CANVAS_LINE, type Art } from "../../src/draw/art.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import { silhouette } from "../../src/draw/silhouette.ts";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import { BUS_START_X, BUS_STOP_X, CRUISE } from "../../src/game/town/busCycle.ts";
import { BODY_Y, busHubs, savedChassisBusFit } from "../../src/game/town/busFit.ts";
import type { busDebug } from "../../src/game/town/bus.ts";
import { BUS_STOP } from "../../src/world/areas/townLayout.ts";

type Api = typeof window.__ms & { game: Game; postgame: { bus: typeof busDebug } };
const ready = (message: string) => ({ timeout: 60_000, message: `HARNESS_PRECONDITION_FAILED - ${message}` });
const canvas = (page: Page) => page.locator("[data-test=draw-canvas]");
const state = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).postgame.bus.state());
const savedBus = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus);
const drawing = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.draw.drawing);

function rectangle(top: number, bottom: number, color = "#1565c0", width = 9): Drawing {
  return { strokes: [{ color, width, points: [[52, top], [460, top], [460, bottom], [52, bottom], [52, top]] }] };
}
const short = rectangle(160, 224);
const tall = rectangle(55, 282);

test.describe("bus ink alignment", () => {
  test.use({ hasTouch: true });

  test("mouse and touch ink stays under the pointer after layout and viewport changes", async ({ page }) => {
    await page.setViewportSize({ width: 1366, height: 768 });
    await seed(page);
    await continueTown(page);
    await standAtStop(page);
    await page.keyboard.press("Space");
    await expect(canvas(page), ready("the bus drawing canvas is open").message).toBeVisible();
    await expect.poll(async () => (await drawing(page)).strokes.length, ready("the bus paper is empty")).toBe(0);

    const check = async (input: "mouse" | "touch") => {
      const box = await canvas(page).boundingBox();
      if (!box || box.width < 100 || box.height < 100) throw new Error(ready("the bus paper has drawable dimensions").message);
      const x = Math.round(box.x + box.width * 0.63), y = Math.round(box.y + box.height * 0.65);
      if (input === "mouse") await page.mouse.click(x, y);
      else await page.touchscreen.tap(x, y);
      await expect.poll(async () => (await drawing(page)).strokes.length, ready(`${input} created a stroke`)).toBe(1);
      const centroid = await canvas(page).evaluate((element) => {
        const c = element as HTMLCanvasElement, rect = c.getBoundingClientRect();
        const pixels = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
        let weight = 0, x = 0, y = 0;
        for (let i = 0; i < c.width * c.height; i++) {
          const alpha = pixels[i * 4 + 3];
          weight += alpha;
          x += (i % c.width + 0.5) * alpha;
          y += (Math.floor(i / c.width) + 0.5) * alpha;
        }
        return weight ? { x: rect.left + x / weight * rect.width / c.width, y: rect.top + y / weight * rect.height / c.height } : null;
      });
      expect(centroid, ready(`${input} produced visible ink`).message).not.toBeNull();
      expect(Math.abs(centroid!.x - x)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(centroid!.y - y)).toBeLessThanOrEqual(1.5);
      await page.locator(".draw-veil:not(.hidden) [data-test=draw-undo]").click();
      await expect.poll(async () => (await drawing(page)).strokes.length, ready("undo clears the test stroke")).toBe(0);
    };

    await check("mouse");
    // Simulate a late layout change without a window resize, as can happen after open.
    const before = await canvas(page).boundingBox();
    if (!before) throw new Error(ready("the bus paper is visible before layout change").message);
    await canvas(page).evaluate((element) => { (element.parentElement as HTMLElement).style.height = "calc(100% - 40px)"; });
    await expect.poll(async () => (await canvas(page).boundingBox())?.height, ready("the paper changed height without a window resize")).toBeLessThan(before.height - 20);
    await check("mouse");
    await page.setViewportSize({ width: 1024, height: 640 });
    await expect(canvas(page), ready("the bus paper remains open after resizing").message).toBeVisible();
    await check("mouse");
    await check("touch");
  });
});

async function seed(page: Page, art?: Art, chassis?: Art) {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false });
  if (art) save.postgame.bus = { art, chassis, restored: true, passenger: chassis ? "bench" : "away" };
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

async function preview(page: Page) {
  await expect(page.getByRole("heading", { name: /^Your bus!/ })).toContainText("きみの バス！");
  await expect(page.locator("[data-test=bus-preview]")).toBeVisible();
  await expect(page.locator("[data-test=bus-drive]")).toContainText("しゅっぱつ！");
  await expect(page.locator("[data-test=bus-revise]")).toContainText("かきなおす");
  await expect(canvas(page)).toBeHidden();
  expect(await state(page)).toMatchObject({ designStage: "preview", previewOpen: true, phase: "gone", visible: false });
}

type VisitFrame = Pick<Awaited<ReturnType<typeof state>>, "x" | "phase" | "visible" | "purpose" | "crossing"> & {
  buses: number; visibleBuses: number; seated: boolean; satoInTown: boolean;
};
type TraceWindow = Window & { busTestTrace: { frames: VisitFrame[]; stop: boolean } };

/** Sample the actual scene from before the preview until the visit has ended. */
async function recordVisit(page: Page) {
  await page.evaluate(() => {
    const { game, postgame } = window.__ms as unknown as Api;
    const trace: TraceWindow["busTestTrace"] = { frames: [], stop: false };
    (window as unknown as TraceWindow).busTestTrace = trace;
    const sample = () => {
      if (trace.stop) return;
      const { x, phase, visible, purpose, crossing } = postgame.bus.state();
      const buses = game.town.scene.children.filter((o) => o.name === "drawn-bus");
      trace.frames.push({ x, phase, visible, purpose, crossing, buses: buses.length,
        visibleBuses: buses.filter((o) => o.visible).length, seated: game.cast.sato.seated,
        satoInTown: game.cast.sato.root.parent === game.town.scene });
      requestAnimationFrame(sample);
    };
    sample();
  });
}

async function checkVisit(page: Page, purpose: "drop" | "pick") {
  await page.waitForFunction(() => {
    const { frames } = (window as unknown as TraceWindow).busTestTrace;
    return frames.at(-1)?.phase === "gone" && frames.some((frame) => frame.visible);
  }, undefined, { timeout: 60_000 });
  const frames = await page.evaluate(() => {
    const trace = (window as unknown as TraceWindow).busTestTrace;
    trace.stop = true;
    return trace.frames;
  });
  const arriving = frames.filter((frame) => frame.phase === "arriving");
  expect(frames[0]).toMatchObject({ phase: "gone", visible: false, x: BUS_START_X });
  expect(frames.filter((frame, i) => frame.visible && !frames[i - 1]?.visible)).toHaveLength(1);
  expect(frames.find((frame) => frame.visible)?.phase).toBe("arriving");
  expect(frames.every((frame) => frame.buses <= 1 && frame.visible === (frame.phase !== "gone") &&
    frame.visibleBuses === Number(frame.visible))).toBe(true);
  expect(arriving.length).toBeGreaterThan(1);
  // The first sampled frame may be one game tick after the road-entry pose.
  expect(arriving[0].x).toBeGreaterThanOrEqual(BUS_START_X - CRUISE * 0.15);
  expect(arriving[0].x).toBeLessThanOrEqual(BUS_START_X);
  expect(arriving.every((frame, i) => frame.x <= (arriving[i - 1]?.x ?? BUS_START_X) && frame.purpose === purpose)).toBe(true);
  expect(frames.find((frame) => frame.phase === "doorOpening")?.x).toBe(BUS_STOP_X);
  expect(frames.some((frame) => frame.crossing && frame.satoInTown)).toBe(true);
  if (purpose === "pick") expect(arriving.every((frame) => frame.seated && frame.satoInTown)).toBe(true);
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

test("short bus keeps its drawing, and one body drawing previews, drives in, exchanges passengers and reloads", async ({ page }) => {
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
  expect((await drawing(page)).strokes).toEqual([]);
  await recordVisit(page);
  const bodyInk = await submit(page, tall);
  await preview(page);
  expect((await savedBus(page)).art).toBeNull();
  await page.locator("[data-test=bus-revise]").click();
  await expect(canvas(page)).toBeVisible();
  expect(await state(page)).toMatchObject({ designStage: "body", previewOpen: false, visible: false });
  expect(await drawing(page)).toEqual(bodyInk);
  await page.locator("[data-test=draw-finish]").click();
  await preview(page);
  await page.locator("[data-test=bus-drive]").click();
  await expect.poll(async () => (await state(page)).phase, ready("the body drives in after Drive it")).toBe("arriving");
  const driving = await state(page);
  expect(driving).toMatchObject({ defaultPlatform: false, previewOpen: false, designStage: null, chassis: null });
  expect(driving.meshes).toContain("bus-hardware");
  expect(driving.meshes).not.toContain("bus-default-platform");
  expect(driving.meshes).not.toContain("bus-drawn-chassis");
  expect((await savedBus(page)).chassis).toBeNull();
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
  await checkVisit(page, "drop");
  const before = await state(page);
  expect(before.art).toBeTruthy();
  await page.reload();
  await continueTown(page);
  expect(await state(page)).toMatchObject({ art: before.art, chassis: null, fit: before.fit, legacy: false, defaultPlatform: false });

  await standAtStop(page);
  await page.evaluate(() => (window.__ms as unknown as Api).postgame.bus.soon());
  await crossing(page, "pick");
  await expect.poll(async () => (await savedBus(page)).passenger).toBe("away");
  await expect.poll(async () => (await state(page)).phase, ready("the return visit finishes")).toBe("gone");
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
  await expect(canvas(page)).toBeVisible();
  expect((await drawing(page)).strokes).toEqual([]);
  await submit(page, short);
  await expect(page.locator(".draw-veil:not(.hidden) .stencil[data-problem]")).toBeVisible();
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
    ready("the redesign has closed")).toBeNull();
  expect(await page.evaluate(() => (window.__ms as unknown as Api).game.save.postgame.bus)).toMatchObject({ art, restored: true });

  // An old body remains intact when the child goes back from the preview and cancels.
  await standAtStop(page);
  await page.keyboard.press("Space");
  await expect(page.locator("[data-test=bus-new]"), ready("legacy redesign is offered again").message).toBeVisible();
  await page.locator("[data-test=bus-new]").click();
  await submit(page, tall);
  await preview(page);
  expect(await savedBus(page)).toMatchObject({ art, restored: true });
  await page.locator("[data-test=bus-revise]").click();
  await expect(canvas(page)).toBeVisible();
  await page.locator("[data-test=draw-close]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
    ready("the legacy redesign has closed")).toBeNull();
  expect(await savedBus(page)).toMatchObject({ art, restored: true });
  expect(await state(page)).toMatchObject({ legacy: true, art, defaultPlatform: true });
  expect((await state(page)).chassis).toBeFalsy();
});

test("a saved chassis survives reload and Change My Bus replaces it on one ordinary visit", async ({ page }) => {
  // This body has a low skirt at the door and a high rear mount from the older chassis fit.
  const art: Art = { w: 380, h: 260, lw: 9, strokes: [{ c: "#20659e", p: [8, 8, 372, 8, 372, 212, 180, 212, 180, 252, 50, 252, 50, 212, 8, 212, 8, 8] }] };
  const previous = savedChassisBusFit(art, silhouette(art)!);
  if (!previous.ok) throw new Error("The chassis fixture must fit the original bus design rules");
  const { fit } = previous;
  const [front, rear] = busHubs(art, fit);
  const rail = front[1] + 0.06 / fit.scale;
  const rearMount = art.h - (fit.wheels.mounts[1] + 0.025 - BODY_Y) / fit.scale;
  const chassis: Art = { ...art, strokes: [{ c: "#ef6c00", w: 4,
    p: [...front, front[0], rail, rear[0], rail, ...rear, rear[0], rearMount] }] };
  await seed(page, art, chassis);
  await continueTown(page);
  expect(await state(page)).toMatchObject({ art, chassis, fit, legacy: false, defaultPlatform: false });
  expect((await state(page)).meshes).toContain("bus-drawn-chassis");
  await page.reload();
  await continueTown(page);
  expect(await savedBus(page)).toEqual({ art, chassis, restored: true, passenger: "bench" });
  expect(await state(page)).toMatchObject({ art, chassis, fit });
  expect((await state(page)).meshes).toContain("bus-drawn-chassis");

  await standAtStop(page);
  await page.keyboard.press("Space");
  const change = page.locator("[data-test=bus-change]");
  await expect(change).toContainText("Change My Bus");
  await expect(change).toContainText("バスを かきなおす");
  await expect(page.locator("[data-test=bus-chassis]")).toHaveCount(0);
  await change.click();
  await expect(canvas(page)).toBeVisible();
  const { strokes: [reopened] } = await drawing(page);
  expect(reopened.color).toBe(art.strokes[0].c);
  expect(reopened.points).toHaveLength(art.strokes[0].p.length / 2);
  const [x0, y0] = reopened.points[0];
  const scale = (reopened.points[1][0] - x0) / (372 - 8);
  expect(reopened.width ?? CANVAS_LINE).toBeCloseTo(art.lw * scale, 4);
  const bounds = (await canvas(page).boundingBox())!;
  const xs = reopened.points.map(([x]) => x), ys = reopened.points.map(([, y]) => y);
  expect(Math.min(...xs)).toBeGreaterThanOrEqual(bounds.width * 0.08);
  expect(Math.max(...xs)).toBeLessThanOrEqual(bounds.width * 0.92);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(bounds.height * 0.22);
  expect(Math.max(...ys)).toBeLessThanOrEqual(bounds.height * 0.76);
  reopened.points.forEach(([x, y], i) => {
    expect(x).toBeCloseTo(x0 + (art.strokes[0].p[i * 2] - 8) * scale, 4);
    expect(y).toBeCloseTo(y0 + (art.strokes[0].p[i * 2 + 1] - 8) * scale, 4);
  });

  const newColour = "#7b1fa2";
  await recordVisit(page);
  await submit(page, rectangle(55, 282, newColour, 13));
  await preview(page);
  expect(await savedBus(page)).toMatchObject({ art, chassis, passenger: "bench" });
  await page.locator("[data-test=bus-drive]").click();
  await crossing(page, "pick");
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active),
    ready("the redesign finishes without a second restoration scene")).toBeNull();
  await checkVisit(page, "pick");
  const replacement = await savedBus(page);
  expect(replacement).toMatchObject({ chassis: null, restored: true, passenger: "away" });
  expect(replacement.art?.strokes[0].c).toBe(newColour);
  expect((await state(page)).meshes).not.toContain("bus-drawn-chassis");
  await page.reload();
  await continueTown(page);
  expect(await state(page)).toMatchObject({ art: replacement.art, chassis: null, defaultPlatform: false });
});

test("the bus designer offers the shared shape tools and a bus built from shapes alone passes validation", async ({ page }) => {
  await seed(page);
  await continueTown(page);
  await standAtStop(page);
  await page.keyboard.press("Space");
  await expect(canvas(page), ready("the bus drawing canvas is open").message).toBeVisible();
  for (const kind of ["pen", "line", "rectangle", "roundedRectangle", "square", "triangle", "circle", "filled"]) {
    await expect(page.locator(`.draw-veil:not(.hidden) [data-test=shape-${kind}]`)).toBeVisible();
  }
  await expect(page.locator(".draw-veil:not(.hidden) [data-test=draw-undo]")).toBeVisible();
  const drag = async (x1: number, y1: number, x2: number, y2: number) => {
    const box = (await canvas(page).boundingBox())!;
    await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 8 });
    await page.mouse.up();
  };
  // Body: a filled rounded rectangle; windows: outline squares; a door: a rectangle.
  await page.locator("[data-test=shape-roundedRectangle]").click();
  await page.locator("[data-test=shape-filled]").click();
  await drag(.06, .03, .94, .74);
  await page.locator("[data-test=shape-filled]").click();
  await page.locator(".draw-veil:not(.hidden) .crayon-btn[data-color=yellow]").click();
  await page.locator("[data-test=shape-square]").click();
  for (const x of [.3, .48, .66]) await drag(x, .12, x + .12, .3);
  await page.locator("[data-test=shape-rectangle]").click();
  await drag(.1, .2, .22, .7);
  // A headlight and a stripe (the paper's wheels are supplied, as the guide says: drawn wheels are not part of the body).
  await page.locator("[data-test=shape-circle]").click();
  await drag(.07, .5, .1, .56);
  await page.locator(".draw-veil:not(.hidden) .crayon-btn[data-color=red]").click();
  await page.locator("[data-test=shape-line]").click();
  await drag(.25, .55, .9, .55);
  // One Undo per gesture: the stripe goes and is drawn again.
  const before = (await drawing(page)).strokes.length;
  await page.locator("[data-test=draw-undo]").click();
  expect((await drawing(page)).strokes.length).toBeLessThan(before);
  await drag(.25, .55, .9, .55);
  // Wheels drawn on the guide's wheel circles are refused with a wheels message (the game supplies the wheels).
  await page.locator(".draw-veil:not(.hidden) .crayon-btn[data-color=black]").click();
  await page.locator("[data-test=shape-circle]").click();
  await drag(.34, .66, .46, .83);
  await drag(.73, .66, .85, .83);
  await page.locator("[data-test=draw-finish]").click();
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("The wheels are ready! Erase the wheels you drew.");
  await expect(page.locator(".draw-veil:not(.hidden) .pen-bubble")).toContainText("タイヤは もう あるよ！");
  await page.screenshot({ path: test.info().outputPath("bus-wheels-advisory.png") });
  await page.locator("[data-test=draw-undo]").click();
  await page.locator("[data-test=draw-undo]").click();
  await page.screenshot({ path: test.info().outputPath("bus-shapes.png") });
  await page.locator("[data-test=draw-finish]").click();
  await preview(page);
  await page.locator("[data-test=bus-drive]").click();
  await expect.poll(async () => (await state(page)).phase, ready("the shape-built bus drives in")).toBe("arriving");
  expect((await savedBus(page)).art).not.toBeNull();
});
