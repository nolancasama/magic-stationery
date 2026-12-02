import { expect, test, type Page } from "@playwright/test";
import type { Mesh, MeshBasicMaterial, MeshLambertMaterial } from "three";
import { artFromDrawing } from "../../src/draw/art.ts";
import { CRAYONS, type Drawing } from "../../src/draw/drawing.ts";
import type { Game } from "../../src/game/game.ts";
import { MAX_DESIGNS, SLOT_KEYS, STORE_STEPS, TOY_KINDS, type ToyKind, type ToySave } from "../../src/game/save.ts";
import { exchanges } from "../../src/game/orderTalk.ts";
import { TOY_TALKS } from "../../src/game/shopOrders.ts";
import { exampleFor } from "../../src/recognition/examples.ts";
import { PHRASES } from "../../src/speech/phrases.ts";
import type { WordId } from "../../src/recognition/vocab.ts";

interface Stage {
  kind: ToyKind;
  phase: string;
  seconds?: number;
  elapsed?: number;
  timing?: boolean;
  distance?: number;
  lane?: number;
  challenge?: number;
  completed?: number;
  lift?: number;
  target?: number;
  x?: number;
  aim?: { x: number; y: number } | null;
}

interface Harness {
  __ms: {
    game: Game;
    say(text: string): boolean;
    clickSlot(id: string): boolean;
    drawStrokes(drawing: Drawing): void;
  };
  __ms_toys: {
    state(): { phase: string; kind: ToyKind | null };
    stage(): Stage | null;
    input(key: string, down?: boolean): void;
    advance(seconds: number): void;
  };
}

const ORDERS: Record<ToyKind, { word: WordId; label: string; colour?: string }> = {
  car: { word: "apple", label: "apple", colour: "red" },
  kite: { word: "elephant", label: "elephant" },
  plush: { word: "panda", label: "panda" },
  kendama: { word: "penguin", label: "penguin", colour: "blue" },
  top: { word: "soccerBall", label: "soccer ball", colour: "yellow" }
};

const ART_COLOUR = "#dd167c";
/** The child's own toy shape drawn round the picture (2026-12-02 overhaul). */
const SHAPE_COLOUR = "#0b6fa4";
const SHAPE: Drawing = { strokes: [{ color: SHAPE_COLOUR, points: [[128, 4], [250, 110], [128, 250], [6, 110], [128, 4]] }] };
const FREE_COLOURS = ["#137b78", "#be4b17", "#534bbb", "#238e36"];
const SAVE_KEY = "ms.save.v1";
const SAVE = {
  v: 1,
  started: true,
  store: { steps: STORE_STEPS, slots: Object.fromEntries(SLOT_KEYS.map((key) => [key, { tints: [null] }])) },
  settings: { mic: false, help: "normal", japanese: true, slowVoice: false, music: true, sfx: true, touchpadPen: false }
};

const precondition = (label: string) => `HARNESS_PRECONDITION_FAILED - ${label}`;
const button = (page: Page, name: string) => page.locator(`[data-test="${name}"]`);
const currentStage = (page: Page) => page.evaluate(() => (window as unknown as Harness).__ms_toys.stage());
const shop = (page: Page) => page.evaluate(() => (window as unknown as Harness).__ms_toys.state());
const saved = (page: Page) => page.evaluate(() => (window as unknown as Harness).__ms.game.save.toys);
const persisted = (page: Page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "{}").toys as ToySave, SAVE_KEY);

async function showButton(page: Page, name: string) {
  const el = button(page, name);
  await expect(el, precondition(`${name} is visible`)).toBeVisible({ timeout: 12_000 });
  return el;
}

async function clickButton(page: Page, name: string) {
  await (await showButton(page, name)).click();
}

async function screenshot(page: Page, name: string) {
  await page.screenshot({ path: `${process.env.MS_SHOTS ?? ".tmp/shots-toys"}/${name}.png` });
}

/** Only advance dialogue while waiting for the explicitly named game state. */
async function throughDialogue(page: Page, ready: () => Promise<boolean>, label: string) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect.poll(async () => {
    if (await ready()) return true;
    if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 20_000, intervals: [50, 100, 150], message: precondition(label) }).toBe(true);
}

async function line(page: Page, english: string) {
  const dialogue = page.locator(".dialogue:not(.hidden)");
  const text = dialogue.locator(".en");
  await throughDialogue(page, async () => (await text.count()) === 1 && (await text.textContent()) === english, english);
  await expect(dialogue.locator(".ja")).not.toBeEmpty();
  const next = dialogue.locator("[data-test=next]:not(.ghost)");
  await expect(next, precondition(`Next is available after ${english}`)).toBeVisible();
  await next.click();
}

async function answer(page: Page, text: string, tap = false) {
  const card = page.locator(`.ask:not(.hidden) .say-card${tap ? ".tappable" : ""}`).filter({ hasText: text });
  await throughDialogue(page, () => card.isVisible(), `speaking card ${text}`);
  if (tap) await card.click();
  else expect(await page.evaluate((text) => (window as unknown as Harness).__ms.say(text), text), text).toBe(true);
}

/** Enter by clicking the actual Toy Store building on the town map. */
async function enterToyStore(page: Page, fromTitle = true) {
  if (fromTitle) await clickButton(page, "continue");
  await throughDialogue(page, () => page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.area === "town" && game.waitingFor === "place" && !game.scripting;
  }), "town is ready for travel");
  await clickButton(page, "map");
  await expect(button(page, "map")).toHaveAttribute("aria-pressed", "true");
  const target = () => page.evaluate(() => {
    const { game: { town, engine } } = (window as unknown as Harness).__ms;
    const p = engine.toScreen(town.places.toys.hotspot.position);
    return p && p.x > 0 && p.x < innerWidth && p.y > 0 && p.y < innerHeight &&
      engine.pick(p.x, p.y, town.pickables)?.object.userData.place === "toys" ? p : null;
  });
  await expect.poll(target, { message: precondition("Toy Store is pickable from the town map") }).not.toBeNull();
  const p = (await target())!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as Harness).__ms.game.area), {
    timeout: 12_000, message: precondition("entered the Toy Store from the town map")
  }).toBe("toys");
}

async function chooser(page: Page) {
  await throughDialogue(page, () => page.evaluate(() => {
    const { __ms: { game }, __ms_toys: toys } = window as unknown as Harness;
    const slots = game.waitingFor.replace(/^slot:/, "").split(",");
    return toys.state().phase === "choose" && game.waitingFor.startsWith("slot:") &&
      ["kite", "car", "top", "kendama", "plush"].every((kind) => slots.includes(kind));
  }), "all five displays are selectable");
}

async function pickDisplay(page: Page, kind: ToyKind, pointer = false) {
  await chooser(page);
  if (pointer) {
    const target = () => page.evaluate((kind) => {
      const { game: { toys, engine } } = (window as unknown as Harness).__ms;
      if (engine.camPos.distanceTo(engine.goalPos) > 0.12) return null;
      const p = engine.toScreen(toys.spots[kind].hotspot.position);
      return p && engine.pick(p.x, p.y, toys.pickables)?.object.userData.slot === kind ? p : null;
    }, kind);
    await expect.poll(target, { message: precondition(`${kind} display is pickable on screen`) }).not.toBeNull();
    const p = (await target())!;
    await page.mouse.click(p.x, p.y);
  } else expect(await page.evaluate((kind) => (window as unknown as Harness).__ms.clickSlot(kind), kind)).toBe(true);
  await expect.poll(async () => (await shop(page)).kind, { message: precondition(`${kind} was selected`) }).toBe(kind);
}

async function injectDrawing(page: Page, drawing: Drawing, modelLabel?: string) {
  const rect = await page.evaluate(({ drawing, modelLabel }) => {
    const { __ms, __ms: { game } } = window as unknown as Harness;
    if (modelLabel) {
      // Keep the actual drawing pipeline and recognition policy. Only the ranked model output is fixed.
      const recognizer = game.recognizer;
      if (!recognizer) throw new Error("HARNESS_PRECONDITION_FAILED - recognizer was not loaded");
      recognizer.recognize = (strokes) => {
        const points = strokes.flat();
        const xs = points.map(([x]) => x);
        const ys = points.map(([, y]) => y);
        const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 0);
        const ink = strokes.reduce((sum, stroke) => sum + stroke.slice(1).reduce((length, [x, y], i) =>
          length + Math.hypot(x - stroke[i][0], y - stroke[i][1]), 0), 0);
        return { labels: [modelLabel], probs: new Float32Array([1]), ranked: [{ label: modelLabel, p: 1 }],
          ink, size, features: { aspect: 2, major: size, minor: size / 2 }, simplified: [], ms: 0 };
      };
    }
    const { width, height } = game.draw.canvasRect;
    __ms.drawStrokes(drawing);
    return { width, height };
  }, { drawing, modelLabel });
  const scale = (Math.min(rect.width, rect.height) * 0.7) / 255;
  const xOffset = (rect.width - 255 * scale) / 2;
  const yOffset = (rect.height - 255 * scale) / 2;
  return artFromDrawing({ strokes: drawing.strokes.map((stroke) => ({
    ...stroke, points: stroke.points.map(([x, y]) => [xOffset + x * scale, yOffset + y * scale])
  })) });
}

async function startOrder(page: Page, kind: ToyKind) {
  const order = ORDERS[kind];
  await pickDisplay(page, kind, kind === "car");
  if (kind === "car") {
    await expect.poll(() => page.evaluate(() => {
      const { __ms: { game } } = window as unknown as Harness;
      return game.entranceState?.id === "ken" && game.entranceState.phase === "follow" &&
        game.cast.ken.moving && game.cast.ken.position.x < game.toys.door.x - 0.65;
    }), { timeout: 8_000, intervals: [25, 50], message: precondition("Ken is walking into the Toy Store") }).toBe(true);
    await screenshot(page, "01-customer-entering");
  }
  // A general request, then only the missing details: no line repeats the order.
  const talk = TOY_TALKS[kind];
  await line(page, "Hello!");
  await line(page, talk.opening[0]);
  for (const step of exchanges(talk)) {
    await answer(page, PHRASES[step.question].en);
    await line(page, step.answer[0]);
  }
  if (order.colour) {
    const swatch = `toy-colour-${order.colour}`;
    await throughDialogue(page, () => button(page, swatch).isVisible(), `${order.colour} swatch is offered`);
    if (kind === "car") {
      await clickButton(page, "toy-colour-blue");
      await expect(page.locator(".toy-menu-feedback")).toContainText("Try red, please!");
      await throughDialogue(page, () => button(page, swatch).isVisible(), "red is still offered after a wrong colour");
      expect((await saved(page)).designs.car).toBeUndefined();
    }
    await clickButton(page, swatch);
  }
  const word = page.locator(".draw-head .title .word");
  await throughDialogue(page, () => word.isVisible(), `drawing panel for ${order.label}`);
  await expect(word).toHaveText(order.label);
  const drawing = exampleFor(order.word);
  expect(drawing, precondition(`drawing fixture for ${order.word}`)).not.toBeNull();
  drawing!.strokes[0].color = ART_COLOUR;
  const art = await injectDrawing(page, drawing!, order.label);
  if (kind !== "plush") {
    // The "make your toy" step: a free drawing with a guide (and, except kendama, the picture locked on it).
    const title = page.locator(".draw-head .title");
    await throughDialogue(page, async () => (await title.textContent())?.startsWith("Now ") ?? false, `${kind} shape step`);
    await expect(button(page, "paper-tag")).toBeVisible();
    if (kind === "car") await screenshot(page, "02a-make-your-car");
    await injectDrawing(page, SHAPE);
  }
  if (kind === "car") {
    await expect.poll(() => page.evaluate(() => {
      const { __ms: { game }, __ms_toys: toys } = window as unknown as Harness;
      const car = game.toys.scene.getObjectByName("toy-creation-car");
      return toys.state().phase === "creation-demo" && !!car?.visible && car.scale.x > 0.8;
    }), { timeout: 8_000, intervals: [25, 50], message: precondition("the new car is on the workbench") }).toBe(true);
    await screenshot(page, "02-creation-animation");
  }
  await answer(page, kind === "kendama" ? "Yes, I can" : "Yes, it can", kind === "car");
  await throughDialogue(page, async () => (await currentStage(page))?.kind === kind, `${kind} activity is open`);
  expect((await saved(page)).designs[kind], "an order is saved only after playing and handing it over").toBeUndefined();
  return art;
}

async function finishOrder(page: Page, kind: ToyKind, art: ReturnType<typeof artFromDrawing>, last = false) {
  await answer(page, "Here you are.");
  await answer(page, "You're welcome!");
  if (last) {
    await line(page, "Wonderful! My toy store is full!");
    await line(page, "Now you can make your own toys!");
  }
  await chooser(page);
  const save = await saved(page);
  const colour = CRAYONS.find((c) => c.id === ORDERS[kind].colour)?.hex ?? null;
  expect(save.steps).toContain(kind);
  expect(save.designs[kind]).toHaveLength(1);
  expect(save.designs[kind]![0]).toMatchObject({ art, color: colour });
  // The child's toy shape is saved with it (none for the plush: the drawing is the animal).
  if (kind === "plush") expect(save.designs[kind]![0].body).toBeUndefined();
  else expect(save.designs[kind]![0].body?.strokes.some((s) => s.c === SHAPE_COLOUR)).toBe(true);
  expect(await shelf(page, kind, ART_COLOUR)).toEqual({ mainVisible: true, visible: 1, painted: true, opacity: 1 });
  if (kind !== "plush") expect((await shelf(page, kind, SHAPE_COLOUR)).painted, `${kind} shows the child's own shape`).toBe(true);
}

async function shelf(page: Page, kind: ToyKind, ink: string) {
  return page.evaluate(({ kind, ink }) => {
    const { game } = (window as unknown as Harness).__ms;
    const mesh = game.toys.toyMesh(kind);
    const material = mesh.material as MeshLambertMaterial;
    const canvas = material.map?.image as HTMLCanvasElement | undefined;
    const pixels = canvas?.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
    const rgb = [1, 3, 5].map((i) => Number.parseInt(ink.slice(i, i + 2), 16));
    let painted = false;
    if (pixels) for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i + 3] > 220 && rgb.every((c, j) => Math.abs(c - pixels[i + j]) < 10)) { painted = true; break; }
    }
    return { mainVisible: mesh.visible && !!material.map, visible: game.toys.displays[kind].meshes.filter((mesh) => mesh.visible).length,
      painted, opacity: material.opacity };
  }, { kind, ink });
}

const advance = (page: Page, seconds: number) => page.evaluate((s) => (window as unknown as Harness).__ms_toys.advance(s), seconds);

async function stageIs(page: Page, kind: ToyKind, phase: string) {
  await expect.poll(() => currentStage(page), { message: precondition(`${kind} activity is ${phase}`) }).toMatchObject({ kind, phase });
}

async function race(page: Page, capture = false) {
  await stageIs(page, "car", "ready");
  if (capture) {
    await page.keyboard.down("Space");
    try {
      await stageIs(page, "car", "running");
      await page.keyboard.press("ArrowUp");
      await expect.poll(async () => (await currentStage(page))?.lane).toBe(0);
      await advance(page, 10);
      const midRace = await currentStage(page);
      expect(midRace, precondition("the car is moving down the track")).toMatchObject({ kind: "car", phase: "running" });
      expect(midRace!.distance).toBeGreaterThan(0);
      await screenshot(page, "03-car-mid-race");
    } finally {
      await page.keyboard.up("Space");
    }
  }
  const end = await page.evaluate(() => {
    const api = (window as unknown as Harness).__ms_toys;
    api.input("Space");
    api.advance(60);
    api.advance(20);
    api.input("Space", false);
    return api.stage();
  });
  expect(["won", "finished"]).toContain(end?.phase);
  expect(end!.seconds).toBeGreaterThan(25);
  await clickButton(page, "toy-done");
}

async function fly(page: Page) {
  await stageIs(page, "kite", "flying");
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.cutaway && game.engine.scene === game.town.scene && game.player.root.parent === game.town.scene &&
      game.cast.taro.root.parent === game.town.scene;
  })).toBe(true);
  const steer = (rings: number) => page.evaluate((rings) => {
    const api = (window as unknown as Harness).__ms_toys;
    for (let i = 0; i < 500; i++) {
      const flight = api.stage();
      if (flight?.phase !== "flying" || !flight.aim || flight.target! >= rings) break;
      const dx = flight.aim.x - flight.x!;
      api.input("ArrowLeft", dx < -0.18);
      api.input("ArrowRight", dx > 0.18);
      api.advance(0.13);
    }
    api.input("ArrowLeft", false);
    api.input("ArrowRight", false);
    return api.stage();
  }, rings);
  const midFlight = await steer(1);
  expect(midFlight, precondition("the kite reached its first ring in the meadow")).toMatchObject({ phase: "flying", target: 1 });
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    const kite = game.town.scene.getObjectByName("flying-kite") as Mesh | undefined;
    return !!kite?.visible && !!(kite.material as MeshBasicMaterial).map;
  })).toBe(true);
  await screenshot(page, "04-kite-in-meadow");
  expect(await steer(3)).toMatchObject({ phase: "won", target: 3 });
  await clickButton(page, "toy-kite-done");
  await line(page, "Wow! It can fly!");
  await expect.poll(() => page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return !game.cutaway && game.engine.scene === game.toys.scene;
  }), { message: precondition("the kite cutaway returned to the Toy Store") }).toBe(true);
}

async function spin(page: Page) {
  await stageIs(page, "top", "ready");
  await clickButton(page, "toy-canvas");
  await stageIs(page, "top", "spinning");
  await advance(page, 0.65);
  await screenshot(page, "05-top-spinning");
  const result = await page.evaluate(() => {
    const api = (window as unknown as Harness).__ms_toys;
    let inWindow = false;
    for (let i = 0; i < 180; i++) {
      const s = api.stage();
      if (s?.phase !== "spinning") break;
      if (s.timing && !inWindow) {
        api.input("Space");
        api.input("Space", false);
      }
      inWindow = !!s.timing;
      api.advance(4 / 60);
    }
    return api.stage();
  });
  expect(result?.phase).toBe("finished");
  await clickButton(page, "toy-done");
}

async function catchKendama(page: Page, challenge: number) {
  await stageIs(page, "kendama", "ready");
  expect(await currentStage(page)).toMatchObject({ challenge });
  await page.keyboard.press("Space");
  await stageIs(page, "kendama", "flying");
  const { catchWindow, caught } = await page.evaluate(() => {
    const api = (window as unknown as Harness).__ms_toys;
    for (let i = 0; i < 150; i++) {
      const s = api.stage();
      if (s?.phase !== "flying") break;
      if (s.timing) {
        api.input("Space");
        api.input("Space", false);
        api.advance(0.25);
        return { catchWindow: s, caught: api.stage() };
      }
      api.advance(1 / 60);
    }
    return { catchWindow: api.stage(), caught: null };
  });
  expect(catchWindow, precondition("the descending ball is in the catch window")).toMatchObject({ phase: "flying", timing: true });
  expect(caught).toMatchObject({ phase: "caught", challenge });
  await screenshot(page, ["06-kendama-big-cup", "07-kendama-small-cup", "08-kendama-spike"][challenge - 1]);
  await clickButton(page, "toy-done");
}

async function commandPlush(page: Page) {
  await stageIs(page, "plush", "demo");
  await advance(page, 0.28);
  const hop = await currentStage(page);
  expect(hop, precondition("the plush is airborne during its jump demo")).toMatchObject({ kind: "plush", phase: "demo", lift: expect.any(Number) });
  expect(hop!.lift, precondition("the plush is off the floor")).toBeGreaterThan(40);
  await screenshot(page, "09-plush-jump");
  await advance(page, 2);
  // Any command works: the child chooses (Jump first here, which the old fixed order refused).
  for (const command of ["Jump!", "Turn!", "Walk!"]) {
    await answer(page, command, command === "Jump!");
    await stageIs(page, "plush", "animating");
    await advance(page, 3);
  }
  await stageIs(page, "plush", "finished");
  expect(await currentStage(page)).toMatchObject({ completed: 3 });
  await clickButton(page, "toy-done");
}

async function freeCar(page: Page, drawingIndex: number, viaShelf = false) {
  if (viaShelf) {
    await pickDisplay(page, "car");
    await clickButton(page, "toy-make-new");
  } else await clickButton(page, "toy-make-car");
  await clickButton(page, "toy-colour-purple");
  await expect(button(page, "draw-canvas"), precondition("free drawing panel is open")).toBeVisible();
  const ink = FREE_COLOURS[drawingIndex];
  const art = await injectDrawing(page, { strokes: [{ color: ink, points: [[25, 180], [100, 38], [230, 60 + drawingIndex * 20], [215, 215], [25, 180]] }] });
  await throughDialogue(page, async () => (await currentStage(page))?.kind === "car", "free car activity is open");
  expect(await page.evaluate(() => (window as unknown as Harness).__ms.game.entranceState)).toBeNull();
  await race(page);
  return art;
}

test("Toy Store orders, cutaway, activities, shelf replay and free making survive a reload", async ({ page }) => {
  test.setTimeout(360_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/?e2e=1&speed=3");
  await page.evaluate(({ key, save }) => localStorage.setItem(key, JSON.stringify(save)), { key: SAVE_KEY, save: SAVE });
  await page.reload();
  await enterToyStore(page);
  await line(page, "Hello! Welcome to my toy store!");
  await line(page, "Oh no! My toys are missing!");
  await line(page, "Can you help me?");
  await line(page, "Let's make some toys!");
  await chooser(page);
  await expect(button(page, "objective")).toContainText("Which toy? You choose!");
  await expect(button(page, "toy-free")).toBeHidden();
  expect((await saved(page)).steps).toEqual(["toyIntro"]);

  // Car first, with real keyboard controls, then the outdoor order. Other orders use scripted inputs.
  const car = await startOrder(page, "car");
  expect((await persisted(page)).designs.car).toBeUndefined();
  await race(page, true);
  await finishOrder(page, "car", car);
  const kite = await startOrder(page, "kite");
  await fly(page);
  await finishOrder(page, "kite", kite);
  const kendama = await startOrder(page, "kendama");
  await catchKendama(page, 1);
  await finishOrder(page, "kendama", kendama);
  expect((await saved(page)).kendama).toBe(1);
  const plush = await startOrder(page, "plush");
  await commandPlush(page);
  await finishOrder(page, "plush", plush);
  const top = await startOrder(page, "top");
  await spin(page);
  await finishOrder(page, "top", top, true);

  expect((await saved(page)).steps).toEqual(["toyIntro", ...TOY_KINDS]);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.cast.tomo.root.parent === game.toys.scene;
  })).toBe(true);
  for (const kind of TOY_KINDS) expect(await shelf(page, kind, ART_COLOUR), kind).toMatchObject({ mainVisible: true, painted: true });
  expect((await saved(page)).kendama, "big cup alone restores the shop").toBe(1);
  await expect(button(page, "objective")).toContainText(/Free Toy.Making/i);
  await expect.poll(() => page.evaluate(() => {
    const { engine } = (window as unknown as Harness).__ms.game;
    return engine.camPos.distanceTo(engine.goalPos);
  }), { message: precondition("shelf overview camera has settled") }).toBeLessThan(0.1);
  await screenshot(page, "10-full-shelves");

  // 2026-12-02: the owner can be talked to in the completed shop while the displays wait for a click.
  await expect.poll(() => page.evaluate(() => (window as unknown as Harness).__ms.game.afterTalkState.available), {
    message: precondition("Mr. Tomo is talkable while the shelves wait")
  }).toContain("tomo");
  const tomo = await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.engine.toScreen(game.cast.tomo.position.clone().setY(1.1));
  });
  await page.mouse.click(tomo!.x, tomo!.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as Harness).__ms.game.afterTalkState.npc)).toBe("tomo");
  await answer(page, "Yes, I do.");
  await throughDialogue(page, () => page.evaluate(() => (window as unknown as Harness).__ms.game.afterTalkState.earned.includes("toyCrown")),
    "the Toy Crown conversation finished");
  await throughDialogue(page, () => page.evaluate(() => (window as unknown as Harness).__ms.game.afterTalkState.phase === "idle"), "talk ended");
  // The shelves are still clickable afterwards (no orphaned wait).
  await chooser(page);

  await clickButton(page, "town");
  await enterToyStore(page, false);
  await chooser(page);
  const beforeReplay = await saved(page);
  await pickDisplay(page, "car");
  await clickButton(page, "toy-play");
  await throughDialogue(page, async () => (await currentStage(page))?.kind === "car", "car replay is open");
  await race(page);
  await chooser(page);
  expect((await saved(page)).designs.car).toEqual(beforeReplay.designs.car);
  expect((await saved(page)).records.car).toBeGreaterThan(0);
  for (const challenge of [2, 3]) {
    await pickDisplay(page, "kendama");
    await clickButton(page, "toy-play");
    await clickButton(page, `toy-challenge-${challenge}`);
    await catchKendama(page, challenge);
    await chooser(page);
    expect((await saved(page)).kendama).toBe(challenge);
  }

  // Both entry points reach real free drawing, with no customer order or drawing recognition.
  await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    if (!game.recognizer) throw new Error("HARNESS_PRECONDITION_FAILED - recognizer was not loaded");
    game.recognizer.recognize = () => { throw new Error("Free Toy-Making called the drawing recognizer"); };
  });
  const firstFree = await freeCar(page, 0, true);
  await clickButton(page, "toy-show-yes");
  await chooser(page);
  expect((await saved(page)).designs.car?.[1]).toMatchObject({ art: firstFree, free: true });
  expect((await saved(page)).shown.car).toBe(1);
  expect(await shelf(page, "car", FREE_COLOURS[0])).toMatchObject({ visible: 2, painted: true });

  await clickButton(page, "toy-free");
  await showButton(page, "toy-make-car");
  await expect(page.locator(".toy-menu .ja").first()).toContainText("じゆうに おもちゃを つくろう！");
  await screenshot(page, "11-free-toy-making");
  for (let i = 1; i < MAX_DESIGNS - 1; i++) {
    const art = await freeCar(page, i);
    await clickButton(page, "toy-show-no");
    await showButton(page, "toy-make-car");
    expect((await saved(page)).designs.car?.[i + 1]).toMatchObject({ art, free: true });
  }
  const full = (await saved(page)).designs.car!;
  expect(full).toHaveLength(MAX_DESIGNS);
  const replacement = await freeCar(page, 3);
  for (let i = 0; i < MAX_DESIGNS; i++) {
    const option = await showButton(page, `toy-replace-${i}`);
    await expect(option.locator("canvas")).toBeVisible();
  }
  expect((await saved(page)).designs.car).toEqual(full);
  await screenshot(page, "12-replace-chooser");
  await clickButton(page, "toy-replace-0");
  await showButton(page, "toy-confirm-replace");
  expect((await saved(page)).designs.car).toEqual(full);
  await clickButton(page, "toy-menu-done");
  await clickButton(page, "toy-replace-2");
  await clickButton(page, "toy-show-yes");
  await showButton(page, "toy-make-car");
  const replaced = await saved(page);
  expect(replaced.designs.car).toEqual([full[0], full[1], { ...full[2], art: replacement, body: replacement }, full[3]]);
  expect(replaced.shown.car).toBe(2);
  expect(await shelf(page, "car", FREE_COLOURS[3])).toMatchObject({ visible: MAX_DESIGNS, painted: true });
  await clickButton(page, "toy-menu-done");

  await pickDisplay(page, "car");
  await clickButton(page, "toy-show-on-shelf");
  await clickButton(page, "toy-design-0");
  await chooser(page);
  expect((await saved(page)).shown.car ?? 0).toBe(0);
  expect(await shelf(page, "car", ART_COLOUR)).toMatchObject({ visible: MAX_DESIGNS, painted: true });
  await pickDisplay(page, "car");
  await clickButton(page, "toy-show-on-shelf");
  await clickButton(page, "toy-design-2");
  await chooser(page);
  const beforeReload = await persisted(page);
  expect(beforeReload.shown.car).toBe(2);
  expect(beforeReload).toEqual(await saved(page));

  await page.reload();
  await enterToyStore(page);
  await chooser(page);
  expect(await saved(page)).toEqual(beforeReload);
  for (const kind of TOY_KINDS) {
    expect(await shelf(page, kind, kind === "car" ? FREE_COLOURS[3] : ART_COLOUR)).toMatchObject({ mainVisible: true, painted: true });
  }

  await page.reload();
  await expect(button(page, "start")).toContainText("New game");
  await clickButton(page, "start");
  await expect(button(page, "start"), precondition("New Game reloaded clean progress")).toContainText("Start!");
  expect(await saved(page)).toEqual({ steps: [], slots: {}, designs: {}, shown: {}, kendama: 0, records: {} });
  expect(errors).toEqual([]);
});
