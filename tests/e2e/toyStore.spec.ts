import { expect, test, type Page } from "@playwright/test";
import type { Mesh, MeshBasicMaterial, MeshLambertMaterial } from "three";
import { artFromDrawing, type Art } from "../../src/draw/art.ts";
import { CRAYONS, type Drawing } from "../../src/draw/drawing.ts";
import type { Game } from "../../src/game/game.ts";
import { MAX_DESIGNS, SLOT_KEYS, STORE_STEPS, TOY_KINDS, type ToyKind, type ToySave } from "../../src/game/save.ts";
import { exchanges } from "../../src/game/orderTalk.ts";
import { TOY_TALKS } from "../../src/game/shopOrders.ts";
import type { PhraseId } from "../../src/speech/phrases.ts";
import { doorInside } from "../../src/world/areas/room.ts";
import { answerSentence, sentenceOption } from "./englishHelpers.ts";
// @ts-expect-error The standalone screenshot script is JavaScript.
import { captureToyShot } from "../../scripts/shops-shots.mjs";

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
  };
  __ms_toys: {
    state(): { phase: string; kind: ToyKind | null };
    stage(): Stage | null;
    input(key: string, down?: boolean): void;
    advance(seconds: number): void;
  };
  toyOrderObservations?: () => { drawingTitles: string[]; soccerBall: boolean; pictureMenu: boolean };
  restoreToyRecognizer?: () => void;
}

const ORDERS: Record<ToyKind, { title: string; ja: string; colour: string }> = {
  car: { title: "Design your car!", ja: "くるまを デザインしよう！", colour: "red" },
  kite: { title: "Design your kite!", ja: "たこを デザインしよう！", colour: "blue" },
  plush: { title: "Draw an animal!", ja: "「どうぶつ」を かこう！", colour: "pink" },
  kendama: { title: "Design your kendama ball!", ja: "けんだまの たまを デザインしよう！", colour: "blue" },
  top: { title: "Design your spinning top!", ja: "こまを デザインしよう！", colour: "yellow" }
};

const ART_COLOUR = "#dd167c";
const circle = (x: number, y: number, r: number) => Array.from({ length: 33 }, (_, i): [number, number] =>
  [x + Math.cos(i * Math.PI / 16) * r, y + Math.sin(i * Math.PI / 16) * r]);
const BODIES: Record<ToyKind, Drawing> = {
  kite: { strokes: [
    { color: ART_COLOUR, points: [[128, 9], [222, 97], [128, 246], [33, 96], [128, 9]] },
    { color: "#e7f8fe", points: [[61, 104], [92, 81], [128, 105], [166, 81], [195, 105]] },
    { color: "#e7f8fe", points: [[99, 139], [128, 162], [156, 140]] }
  ] },
  car: { strokes: [
    { color: ART_COLOUR, points: [[9, 141], [44, 127], [72, 88], [165, 86], [192, 122], [241, 132], [247, 157], [234, 175], [17, 175], [9, 141]] },
    { color: "#48275a", points: [[71, 120], [83, 99], [148, 98], [169, 121], [71, 120]] }
  ] },
  top: { strokes: [
    { color: ART_COLOUR, points: circle(128, 128, 111) },
    { color: "#4f369a", points: circle(128, 128, 78) },
    { color: "#27735b", points: [[76, 134], [102, 106], [127, 145], [150, 106], [178, 134]] }
  ] },
  kendama: { strokes: [
    { color: ART_COLOUR, points: circle(128, 128, 106) },
    { color: "#fff1a6", points: [[35, 97], [85, 83], [122, 113], [168, 83], [221, 96]] },
    { color: "#48275a", points: [[35, 146], [85, 132], [122, 162], [168, 132], [221, 146]] }
  ] },
  plush: { strokes: [
    { color: ART_COLOUR, points: [[77, 66], [39, 38], [26, 67], [49, 95], [43, 134], [65, 154], [53, 197], [68, 218], [123, 222], [180, 217], [194, 197], [181, 155], [205, 135], [203, 96], [229, 68], [213, 40], [175, 68], [127, 59], [77, 66]] },
    { color: "#48275a", points: circle(88, 108, 9) },
    { color: "#48275a", points: circle(160, 109, 9) },
    { color: "#48275a", points: [[108, 127], [126, 138], [142, 126]] }
  ] }
};
const FREE_COLOURS = ["#137b78", "#be4b17", "#534bbb", "#238e36"];
const SAVE_KEY = "ms.save.v1";
const SAVE = {
  v: 1,
  started: true,
  store: { steps: STORE_STEPS, slots: Object.fromEntries(SLOT_KEYS.map((key) => [key, { tints: [null] }])) },
  // The shop opens after the sports festival.
  gym: { steps: ["festival"], slots: {} },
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

async function watchOrder(page: Page) {
  await page.evaluate(() => {
    const observations = { drawingTitles: [] as string[], soccerBall: false, pictureMenu: false };
    const checkPictureMenu = () => {
      const phase = (window as unknown as Harness).__ms_toys.state().phase;
      if (phase === "picture-menu" || phase === "picture-drawing" || document.querySelector('[data-test="toy-add-picture"]')) {
        observations.pictureMenu = true;
      }
    };
    let frame: number;
    const watchPhase = () => {
      checkPictureMenu();
      frame = requestAnimationFrame(watchPhase);
    };
    watchPhase();
    const draw = document.querySelector(".draw-veil")!;
    const dialogue = document.querySelector(".dialogue")!;
    const ask = document.querySelector(".ask")!;
    let lastTitle: string | null = null;
    const observer = new MutationObserver(() => {
      checkPictureMenu();
      const title = draw.classList.contains("hidden") ? null : draw.querySelector(".draw-head .title")?.textContent ?? null;
      if (title && title !== lastTitle) observations.drawingTitles.push(title);
      lastTitle = title;
      if ([title, ...[dialogue, ask].filter((panel) => !panel.classList.contains("hidden")).map((panel) => panel.textContent)]
        .some((text) => /soccer ball|サッカーボール/i.test(text ?? ""))) observations.soccerBall = true;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    for (const panel of [draw, dialogue, ask]) observer.observe(panel, {
      subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class"]
    });
    (window as unknown as Harness).toyOrderObservations = () => {
      checkPictureMenu();
      cancelAnimationFrame(frame);
      observer.disconnect();
      return observations;
    };
  });
}

const observedOrder = (page: Page) => page.evaluate(() => (window as unknown as Harness).toyOrderObservations!());

async function clickButton(page: Page, name: string) {
  await (await showButton(page, name)).click();
}

const screenshot: (page: Page, name: string) => Promise<void> = captureToyShot;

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

async function answer(page: Page, id: PhraseId) {
  await throughDialogue(page, () => sentenceOption(page, id).isVisible(), `the builder offers ${id}`);
  await answerSentence(page, id);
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

async function injectDrawing(page: Page, drawing: Drawing, size = 0.8, y = 0) {
  await showButton(page, "draw-canvas");
  const applied = await page.evaluate(({ drawing, size, y }) => {
    const { draw } = (window as unknown as Harness).__ms.game;
    const { width, height } = draw.canvasRect;
    const scale = Math.min(width, height) * size / 255;
    const ox = (width - 255 * scale) / 2, oy = (height - 255 * scale) / 2 + height * y;
    const fit = (x: number, y: number): [number, number] => [ox + x * scale, oy + y * scale];
    draw.inject({
      strokes: drawing.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => fit(x, y)) })),
      fills: drawing.fills?.map(({ x, y, color }) => {
        const [fx, fy] = fit(x, y);
        return { x: fx, y: fy, color };
      })
    });
    return draw.drawing;
  }, { drawing, size, y });
  return artFromDrawing(applied);
}

async function openBody(page: Page, kind: ToyKind, capture = false) {
  const order = ORDERS[kind];
  await pickDisplay(page, kind, kind === "car");
  if (kind === "car" && capture) {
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
  const questions = exchanges(talk);
  expect(questions.map(({ detail }) => detail)).toEqual(["product", "colour"]);
  for (const step of questions) {
    await answer(page, step.question);
    await line(page, step.answer[0]);
  }
  const swatch = `toy-colour-${order.colour}`;
  await throughDialogue(page, () => button(page, swatch).isVisible(), `${order.colour} swatch is offered`);
  await expect.poll(() => shop(page), { message: precondition(`${kind} colour selection is active`) }).toEqual({ kind, phase: "colour" });
  if (kind === "kite" && capture) await screenshot(page, "colour-selection");
  if (kind === "car" && capture) {
    await clickButton(page, "toy-colour-blue");
    await expect(page.locator(".toy-menu-feedback")).toContainText("Try red, please!");
    await expect(button(page, swatch)).toBeVisible();
    expect((await saved(page)).designs.car).toBeUndefined();
  }
  await clickButton(page, swatch);
  await throughDialogue(page, () => button(page, "draw-canvas").isVisible(), `${kind} body canvas is open`);
  await expect.poll(() => shop(page)).toEqual({ kind, phase: "drawing" });
  await expect(page.locator(".draw-head .title")).toHaveText(order.title);
  await expect(page.locator(".draw-head .ja")).toHaveText(order.ja);
  await expect(button(page, "paper-tag")).toContainText("any pen colour");
  await expect(page.locator(".paper-wrap")).toHaveCSS("background-color",
    `rgb(${CRAYONS.find(({ id }) => id === order.colour)!.hex.slice(1).match(/../g)!.map((hex) => Number.parseInt(hex, 16)).join(", ")})`);
}

async function playOrder(page: Page, kind: ToyKind) {
  await answer(page, kind === "kendama" ? "yesICan" : "yesItCan");
  await throughDialogue(page, async () => (await currentStage(page))?.kind === kind, `${kind} activity is open`);
  expect((await saved(page)).designs[kind], "an order saves after playing and handing it over").toBeUndefined();
}

async function startOrder(page: Page, kind: ToyKind) {
  await watchOrder(page);
  await openBody(page, kind, true);
  const art = await injectDrawing(page, BODIES[kind], kind === "car" ? 1.3 : 0.95, kind === "car" ? -0.06 : 0);
  if (kind === "plush") {
    // Establish an ambiguous accepted animal, without relying on the fixture's current top class.
    expect(await page.evaluate(() => !!(window as unknown as Harness).__ms.game.recognizer),
      precondition("sketch model loaded for species confirmation")).toBe(true);
    await page.evaluate(() => {
      const harness = window as unknown as Harness;
      const recognizer = harness.__ms.game.recognizer!;
      const original = recognizer.recognize;
      const scores: Record<string, number> = { rabbit: 0.36, cat: 0.32, "teddy-bear": 0.18, squiggle: 0.14 };
      for (const label of Object.keys(scores)) {
        if (!recognizer.labels.includes(label)) throw new Error(`HARNESS_PRECONDITION_FAILED - model lacks ${label}`);
      }
      recognizer.recognize = function (strokes) {
        const rec = original.call(this, strokes);
        const probs = Float32Array.from(rec.labels, (label) => scores[label] ?? 0);
        return { ...rec, probs, ranked: rec.labels.map((label, i) => ({ label, p: probs[i] }))
          .sort((a, b) => b.p - a.p).slice(0, 8) };
      };
      harness.restoreToyRecognizer = () => { recognizer.recognize = original; };
    });
  }
  if (kind === "kite" || kind === "top" || kind === "kendama") await screenshot(page, `${kind}-design-canvas`);
  await clickButton(page, "draw-finish");
  if (kind === "plush") {
    try {
      await expect.poll(() => shop(page), { message: precondition("ambiguous animal opens tap confirmation") })
        .toEqual({ kind, phase: "species-confirm" });
      expect(await page.evaluate(() => (window as unknown as Harness).__ms.game.toys.scene.userData.plushSpeciesDecision))
        .toMatchObject({ kind: "confirm", species: "rabbit", alternatives: expect.arrayContaining(["cat"]) });
      await expect(page.locator(".toy-menu h2")).toContainText("I think it's a rabbit. Is that right?");
      await showButton(page, "toy-species-cat");
      await showButton(page, "toy-species-other");
      await screenshot(page, "species-confirm");
      await clickButton(page, "toy-species-other");
      // "Other" offers every species: the grid must fit the 1366x768 screen.
      await showButton(page, "toy-species-rabbit");
      await screenshot(page, "species-other-grid");
      expect(await page.evaluate(() => {
        const r = document.querySelector(".toy-menu")!.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth;
      }), "the species grid fits on screen").toBe(true);
      await clickButton(page, "toy-species-rabbit");
      await line(page, "It's a rabbit!");
    } finally {
      await page.evaluate(() => (window as unknown as Harness).restoreToyRecognizer?.());
    }
  }
  await expect.poll(() => shop(page), { message: "Body drawing goes straight to creation" })
    .toEqual({ kind, phase: expect.stringMatching(/^creation-(flight|demo)$/) });
  await expect(button(page, "toy-add-picture")).toHaveCount(0);
  if (kind === "car") {
    await expect.poll(() => page.evaluate(() => {
      const { __ms: { game }, __ms_toys: toys } = window as unknown as Harness;
      const car = game.toys.scene.getObjectByName("toy-creation-car");
      return toys.state().phase === "creation-demo" && !!car?.visible && car.scale.x > 0.8;
    }), { timeout: 8_000, intervals: [25, 50], message: precondition("the new car is on the workbench") }).toBe(true);
    await screenshot(page, "02-creation-animation");
  }
  await playOrder(page, kind);
  return { art, ...(kind === "plush" ? { species: "rabbit" } : {}) };
}

async function finishOrder(page: Page, kind: ToyKind, { art, species }: { art: Art; species?: string }, last = false) {
  await throughDialogue(page, () => sentenceOption(page, "hereYouAre").isVisible(), "the handover answer is ready");
  expect(await page.evaluate((toyKind) => !!(window as unknown as Harness).__ms.game.toys.scene.getObjectByName(`toy-handover-${toyKind}`), kind),
    "the toy has not been handed over before the answer").toBe(false);
  await answerSentence(page, "hereYouAre");
  await expect.poll(() => page.evaluate((toyKind) => !!(window as unknown as Harness).__ms.game.toys.scene.getObjectByName(`toy-handover-${toyKind}`), kind),
    { intervals: [25, 50], message: "the toy moves to the customer after the answer" }).toBe(true);
  await answer(page, "youreWelcome");
  if (last) {
    await line(page, "Wonderful! My toy store is full!");
    await line(page, "Now you can make your own toys!");
  }
  await chooser(page);
  const save = await saved(page);
  const colour = CRAYONS.find((c) => c.id === ORDERS[kind].colour)?.hex ?? null;
  expect(save.steps).toContain(kind);
  expect(save.designs[kind]).toHaveLength(1);
  expect(save.designs[kind]![0]).toEqual({ creation: "body", art, color: colour, ...(species ? { species } : {}) });
  expect((await persisted(page)).designs[kind]![0]).toEqual(save.designs[kind]![0]);
  expect(await shelf(page, kind, ART_COLOUR)).toEqual({ mainVisible: true, visible: 1, painted: true, opacity: 1 });
  const observations = await observedOrder(page);
  expect(observations.pictureMenu, "No extra-picture menu or drawing phase appeared during the order").toBe(false);
  expect(observations.drawingTitles).toEqual([ORDERS[kind].title]);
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

/** The 2.5D solid on a display's main place (null: the flat picture shows), measured in world metres. */
async function solid(page: Page, kind: ToyKind) {
  return page.evaluate((kind) => {
    const { game } = (window as unknown as Harness).__ms;
    const model = game.toys.displays[kind].models[0];
    if (!model) return null;
    // three.js's Box3, borrowed from a mesh (bare module imports do not resolve in the page).
    let first: Mesh | undefined;
    model.root.traverse((o) => { if (!first && (o as Mesh).isMesh) first = o as Mesh; });
    first!.geometry.computeBoundingBox();
    const Box3 = first!.geometry.boundingBox!.constructor as typeof import("three").Box3;
    // Measure in the toy's own frame (its turn on the shelf would widen a world box).
    const root = model.root;
    const yaw = root.rotation.y;
    root.rotation.y = 0;
    root.updateMatrixWorld(true);
    const box = new Box3().setFromObject(root);
    root.rotation.y = yaw;
    root.updateMatrixWorld(true);
    const parts: string[] = [];
    root.traverse((o) => { if ((o as Mesh).isMesh && o.name) parts.push(o.name); });
    const material = game.toys.toyMesh(kind).material as MeshLambertMaterial;
    return { layered: model.layered, pictureShown: material.visible, inScene: root.parent === game.toys.scene,
      depth: box.max.z - box.min.z, height: box.max.y - box.min.y, parts };
  }, kind);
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
      await screenshot(page, "car-racing");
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
  // 2026-12-06: a good race is about 15-20 s (it was 30-60 s); still a real race, not instant.
  expect(end!.seconds).toBeGreaterThan(10);
  expect(end!.seconds).toBeLessThan(30);
  await clickButton(page, "toy-done");
}

async function fly(page: Page, customer = true) {
  await stageIs(page, "kite", "flying");
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.cutaway && game.engine.scene === game.town.scene && game.player.root.parent === game.town.scene;
  })).toBe(true);
  if (customer) expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.cast.taro.root.parent === game.town.scene;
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
  if (customer) await screenshot(page, "kite-flying");
  expect(await steer(3)).toMatchObject({ phase: "won", target: 3 });
  await clickButton(page, "toy-kite-done");
  await line(page, "Wow! It can fly!");
  await expect.poll(() => page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return !game.cutaway && game.engine.scene === game.toys.scene;
  }), { message: precondition("the kite cutaway returned to the Toy Store") }).toBe(true);
}

async function spin(page: Page, capture = true) {
  await stageIs(page, "top", "ready");
  // Real mouse circles on the dial start the top and keep its momentum up.
  const dial = await page.locator("[data-test=toy-spin-dial]").boundingBox();
  expect(dial, precondition("the spin dial is shown")).not.toBeNull();
  const cx = dial!.x + dial!.width / 2, cy = dial!.y + dial!.height / 2, r = dial!.width * 0.35;
  await page.mouse.move(cx + r, cy);
  await page.mouse.down();
  for (let i = 1; i <= 48; i++) {
    const a = (i / 16) * Math.PI * 2;
    await page.mouse.move(cx + r * Math.cos(a), cy + r * Math.sin(a));
    await page.waitForTimeout(25); // timed-mechanic: a steady ~1.5 turns per second, like a child's finger
  }
  if (capture) await screenshot(page, "top-spinning");
  await page.mouse.up();
  const circled = await page.evaluate(() => (window as unknown as Harness).__ms_toys.stage() as { phase?: string; momentum?: number } | null);
  expect(circled?.phase).toBe("spinning");
  expect(circled?.momentum ?? 0).toBeGreaterThan(0.5);
  const result = await page.evaluate(() => {
    const api = (window as unknown as Harness).__ms_toys;
    for (let i = 0; i < 400; i++) {
      const s = api.stage();
      if (s?.phase !== "spinning") break;
      // The Space alternative: a tap about every half second.
      if (i % 8 === 0) {
        api.input("Space");
        api.advance(1 / 60);
        api.input("Space", false);
      }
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
  await screenshot(page, ["kendama-big-cup", "kendama-small-cup", "kendama-spike"][challenge - 1]);
  await clickButton(page, "toy-done");
}

async function commandPlush(page: Page) {
  await stageIs(page, "plush", "demo");
  await advance(page, 0.28);
  const hop = await currentStage(page);
  expect(hop, precondition("the plush is airborne during its jump demo")).toMatchObject({ kind: "plush", phase: "demo", lift: expect.any(Number) });
  expect(hop!.lift, precondition("the plush is off the floor")).toBeGreaterThan(40);
  await advance(page, 2);
  // Any command works: the child chooses (Jump first here, which the old fixed order refused).
  for (const command of ["jump", "turn", "walk"] as const) {
    await answer(page, command);
    await stageIs(page, "plush", "animating");
    if (command === "walk") {
      await advance(page, 0.35);
      await expect.poll(() => currentStage(page), { message: precondition("the plush is walking") })
        .toMatchObject({ animation: "waddle" });
      await screenshot(page, "plush-walking");
    }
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
  await clickButton(page, "draw-finish");
  await throughDialogue(page, async () => (await currentStage(page))?.kind === "car", "free car activity is open");
  expect(await page.evaluate(() => (window as unknown as Harness).__ms.game.entranceState)).toBeNull();
  await race(page);
  return { art };
}

async function stopConfirm(page: Page, kind: ToyKind, keep: boolean) {
  await showButton(page, "toy-stop");
  await expect.poll(() => shop(page), { message: precondition("the stop confirmation is open") }).toEqual({ kind, phase: "stop-confirm" });
  const heading = page.locator(".toy-menu h2");
  await expect(heading).toContainText("Stop this order?");
  await expect(heading.locator(".ja")).toHaveText("この ちゅうもんを やめる？");
  await clickButton(page, keep ? "toy-keep-going" : "toy-stop");
}

async function stopCarOrder(page: Page) {
  const before = await persisted(page);
  await openBody(page, "car");
  await clickButton(page, "draw-finish");
  await expect(page.locator(".pen-bubble")).toContainText("Draw something first!");
  const art = await injectDrawing(page, BODIES.car);
  await clickButton(page, "draw-close");
  await stopConfirm(page, "car", true);
  await showButton(page, "draw-canvas");
  const resumed = await page.evaluate(() => (window as unknown as Harness).__ms.game.draw.drawing);
  expect(artFromDrawing(resumed)).toEqual(art);
  await clickButton(page, "draw-finish");
  await playOrder(page, "car");
  await stageIs(page, "car", "ready");
  await clickButton(page, "toy-done");
  await stopConfirm(page, "car", false);
  await chooser(page);
  expect(await currentStage(page)).toBeNull();
  expect(await saved(page)).toEqual(before);
  expect(await persisted(page)).toEqual(before);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.cast.ken.root.parent === game.toys.scene || !!game.toys.scene.getObjectByName("toy-creation-car");
  })).toBe(false);
  const exitPoint = await page.evaluate(() => {
    const { door } = (window as unknown as Harness).__ms.game.toys;
    return { x: door.x, z: door.z, outsideX: door.outsideX };
  });
  const x = doorInside(exitPoint).x;
  await page.evaluate(({ x, z }) => (window as unknown as Harness).__ms.game.player.place(x, z), { x, z: exitPoint.z });
  const doorPrompt = page.locator("[data-test=door-exit]");
  await expect(doorPrompt).toBeVisible();
  await doorPrompt.getByRole("button", { name: /Yes/ }).click();
  await enterToyStore(page, false);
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

  const kite = await startOrder(page, "kite");
  await fly(page);
  await finishOrder(page, "kite", kite);
  await stopCarOrder(page);
  const car = await startOrder(page, "car");
  expect((await persisted(page)).designs.car).toBeUndefined();
  await race(page, true);
  await finishOrder(page, "car", car);
  const kendama = await startOrder(page, "kendama");
  await catchKendama(page, 1);
  await finishOrder(page, "kendama", kendama);
  expect((await observedOrder(page)).drawingTitles).toEqual([ORDERS.kendama.title]);
  expect((await saved(page)).kendama).toBe(1);
  const plush = await startOrder(page, "plush");
  await commandPlush(page);
  await finishOrder(page, "plush", plush);
  const top = await startOrder(page, "top");
  await spin(page);
  await finishOrder(page, "top", top, true);
  expect(await observedOrder(page)).toEqual({ drawingTitles: [ORDERS.top.title], soccerBall: false, pictureMenu: false });

  expect((await saved(page)).steps).toEqual(["toyIntro", ...TOY_KINDS]);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    return game.cast.tomo.root.parent === game.toys.scene;
  })).toBe(true);
  for (const kind of TOY_KINDS) expect(await shelf(page, kind, ART_COLOUR), kind).toMatchObject({ mainVisible: true, painted: true });
  // The car stays 2.5D; plush displays the child's flat, forward-facing picture.
  for (const kind of ["car"] as const) {
    const s = await solid(page, kind);
    expect(s, kind).toMatchObject({ layered: false, pictureShown: false, inScene: true });
    expect(s!.depth / s!.height, `${kind} has visible depth`).toBeGreaterThan(0.15);
    expect(s!.depth / s!.height, `${kind} stays shallow`).toBeLessThan(0.6);
  }
  if (await solid(page, "car")) expect((await solid(page, "car"))!.parts).toEqual(["toy-car-body", "toy-car-tyres", "toy-car-wheel-faces"]);
  // 2026-12-19 "Draw to 3D for drawn objects": the top, kendama and plush displays are reconstructed
  // volumes; the kite stays the child's flat art (its play stage is unchanged too).
  expect(await solid(page, "kite"), "kite").toBeNull();
  for (const kind of ["top", "kendama", "plush"] as const) expect(await solid(page, kind), kind).not.toBeNull();
  expect(await page.evaluate(() => {
    const mesh = (window as unknown as Harness).__ms.game.toys.toyMesh("plush");
    const material = mesh.material as MeshLambertMaterial;
    return { shown: material.visible, flat: mesh.geometry.type === "PlaneGeometry", positiveScale: mesh.scale.x > 0 && mesh.scale.y > 0,
      facingFront: Math.abs(mesh.rotation.y) < Math.PI / 2, unmirroredTexture: material.map?.repeat.x === 1 };
    // The flat cut-out stays as the play stage's take-off reference but is hidden behind the plush volume.
  })).toEqual({ shown: false, flat: true, positiveScale: true, facingFront: true, unmirroredTexture: true });
  expect((await saved(page)).kendama, "big cup alone restores the shop").toBe(1);
  await expect(button(page, "objective")).toContainText(/Free Toy.Making/i);
  await expect.poll(() => page.evaluate(() => {
    const { engine } = (window as unknown as Harness).__ms.game;
    return engine.camPos.distanceTo(engine.goalPos);
  }), { message: precondition("shelf overview camera has settled") }).toBeLessThan(0.1);
  await screenshot(page, "10-full-shelves");

  const tomoTarget = () => page.evaluate(() => {
    const { game } = (window as unknown as Harness).__ms;
    const { cast: { tomo }, engine } = game;
    for (const y of [1.1, 0.9, 1.3, 0.7]) {
      const p = engine.toScreen(tomo.position.clone().setY(y));
      if (p && document.elementFromPoint(p.x, p.y) === engine.canvas && engine.pick(p.x, p.y, [tomo.root])) return p;
    }
    return null;
  });
  await expect.poll(tomoTarget, { message: precondition("Tomo is under the pointer while the shelves wait") }).not.toBeNull();
  const tomo = await tomoTarget();
  await page.mouse.click(tomo!.x, tomo!.y);
  await expect.poll(() => page.evaluate(() => (window as unknown as Harness).__ms.game.afterTalkState.npc),
    { message: "Clicking Tomo starts his conversation while the shelf picker waits" }).toBe("tomo");
  await answer(page, "yesIDo");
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
  for (const kind of ["kite", "top", "plush"] as const) {
    await pickDisplay(page, kind);
    await clickButton(page, "toy-play");
    await throughDialogue(page, async () => (await currentStage(page))?.kind === kind, `${kind} replay is open`);
    if (kind === "kite") await fly(page, false);
    else if (kind === "top") await spin(page, false);
    else {
      for (const command of ["walk", "turn", "stop"]) {
        await stageIs(page, "plush", "awaiting");
        await clickButton(page, `toy-action-${command}`);
        await stageIs(page, "plush", "animating");
        await advance(page, 2);
      }
      await stageIs(page, "plush", "finished");
      await clickButton(page, "toy-done");
    }
    await chooser(page);
    expect((await saved(page)).designs[kind]).toEqual(beforeReplay.designs[kind]);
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
  expect((await saved(page)).designs.car?.[1]).toMatchObject({ creation: "body", ...firstFree, free: true });
  expect((await saved(page)).designs.car?.[1]).not.toHaveProperty("decoration");
  expect((await saved(page)).shown.car).toBe(1);
  expect(await shelf(page, "car", FREE_COLOURS[0])).toMatchObject({ visible: 2, painted: true });

  await clickButton(page, "toy-free");
  await showButton(page, "toy-make-car");
  await expect(page.locator(".toy-menu .ja").first()).toContainText("じゆうに おもちゃを つくろう！");
  await screenshot(page, "11-free-toy-making");
  for (let i = 1; i < MAX_DESIGNS - 1; i++) {
    const design = await freeCar(page, i);
    await clickButton(page, "toy-show-no");
    await showButton(page, "toy-make-car");
    expect((await saved(page)).designs.car?.[i + 1]).toMatchObject({ creation: "body", ...design, free: true });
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
  await clickButton(page, "toy-keep-design");
  await clickButton(page, "toy-replace-2");
  await clickButton(page, "toy-show-yes");
  await showButton(page, "toy-make-car");
  const replaced = await saved(page);
  expect(replaced.designs.car).toEqual([full[0], full[1], { ...full[2], ...replacement }, full[3]]);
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
  await Promise.all([page.waitForEvent("domcontentloaded"), clickButton(page, "start")]);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __ms?: { game: { save: { started: boolean } } } }).__ms?.game.save.started),
    { message: precondition("New Game started a new game in one click") }).toBe(true);
  await expect(button(page, "start")).toHaveCount(0);
  expect(await saved(page)).toEqual({ steps: [], slots: {}, designs: {}, shown: {}, kendama: 0, records: {} });
  expect(errors).toEqual([]);
});
