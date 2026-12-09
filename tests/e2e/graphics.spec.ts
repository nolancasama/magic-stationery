import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Drawing } from "../../src/draw/drawing.ts";
import { artFromDrawing } from "../../src/draw/art.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults, MAX_DESIGNS, PRODUCT_KINDS, SCHOOL_STEPS, SLOT_KEYS, STORE_STEPS, type ProductKind, type SignMethod } from "../../src/game/save.ts";
import type { WordId } from "../../src/recognition/vocab.ts";
import { exchanges } from "../../src/game/orderTalk.ts";
import { GFX_TALKS } from "../../src/game/shopOrders.ts";
import { PHRASES } from "../../src/speech/phrases.ts";
import { GYM_BANNER, NOTICEBOARD, PLACES, TOWN_BALLOON } from "../../src/world/areas/townLayout.ts";
// @ts-expect-error Screenshot helpers are shared with the JavaScript evidence scripts.
import { captureClassroomPoster } from "../../scripts/pg-toys-shots.mjs";

interface SignState {
  stage: "letters" | "design";
  name: string;
  method: SignMethod;
  letters: ("space" | "magic" | "pending" | "handwritten")[];
  writing: number | null;
  reuse: number | null;
  freeStrokes: number;
  textSize: number | "fill";
  fontSize: number;
  layout: { x: number; y: number };
}

interface TestWindow {
  __ms: {
    game: Game;
    state(): { area: string; waiting: string; glyphModel: number; model: number };
    clickSlot(id: ProductKind): boolean;
    drawExample(word: WordId): boolean;
    drawStrokes(drawing: Drawing): void;
  };
  __ms_gfx?: { state(): { phase: string; kind: ProductKind | null } };
  __ms_gfxSign?: {
    state(): SignState;
    setName(name: string): unknown;
    injectLetter(drawing: Drawing): unknown;
    setColours(bg: string, fg: string): unknown;
  };
}

const FIXTURES = JSON.parse(readFileSync(new URL("../fixtures/drawings.json", import.meta.url), "utf8")) as Record<string, [number, number][][]>;
const INK = "#2f3a75";
const DECORATION = "#ec407a";
const DRAWING: Drawing = { strokes: [
  { color: "#e53935", points: [[40, 45], [110, 180], [170, 70], [228, 195]] },
  { color: "#8e24aa", points: [[165, 35], [196, 35], [215, 63], [177, 87], [165, 35]] }
] };
const LETTERS: Record<string, Drawing> = {
  P: { strokes: [{ color: INK, points: [[71, 236], [71, 29], [139, 29], [177, 40], [192, 60], [192, 85], [176, 105], [150, 118], [71, 118]] }] },
  O: { strokes: [{ color: INK, points: [[120, 29], [157, 39], [184, 67], [193, 119], [185, 170], [154, 205], [114, 210], [77, 191], [55, 149], [53, 102], [70, 57], [96, 34], [120, 29]] }] }
};

const ui = (page: Page, id: string) => page.locator(`[data-test="${id}"]`);
const next = (page: Page) => page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
const phase = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms_gfx?.state());
const signState = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms_gfxSign?.state());
const graphics = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.game.save.graphics);
const waiting = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state().waiting);

async function shot(page: Page, name: string) {
  await page.screenshot({ path: `.ai/s2-shots/gfx/${name}.png` });
}

async function reached<T>(read: () => Promise<T>, condition: (value: T) => boolean, description: string, timeout = 25_000) {
  await expect.poll(async () => condition(await read()), {
    message: `HARNESS_PRECONDITION_FAILED - ${description}`, timeout, intervals: [80, 125, 200]
  }).toBe(true);
}

async function visible(locator: Locator, description: string, timeout = 12_000) {
  await expect(locator, `HARNESS_PRECONDITION_FAILED - ${description}`).toBeVisible({ timeout });
}

async function dismissLine(page: Page) {
  for (const button of [ui(page, "complete-next"), next(page)]) {
    if (await button.isVisible()) {
      await button.click({ timeout: 1000 }).catch(() => {});
      return;
    }
  }
}

async function until(page: Page, check: () => Promise<boolean>, description: string, timeout = 30_000) {
  await reached(async () => {
    if (await check()) return true;
    await dismissLine(page);
    return false;
  }, Boolean, description, timeout);
}

async function poseTown(page: Page, x: number, y: number, z: number, distance: number) {
  await page.evaluate(({ x, y, z, distance }) => {
    const game = (window as unknown as TestWindow).__ms.game;
    game.setTownMap(true);
    game.engine.focus({ x: x + 0.35, y: y + 0.85, z: z + distance }, { x, y, z }, true);
  }, { x, y, z, distance });
}

async function boot(page: Page) {
  const save = defaults();
  save.started = true;
  save.store.steps = STORE_STEPS.slice();
  save.school.steps = SCHOOL_STEPS.slice();
  save.gym.steps = ["festival"]; // The shop opens after the sports festival.
  for (const key of SLOT_KEYS) save.store.slots[key] = { tints: [null] };
  save.settings = { ...save.settings, mic: false, music: false, sfx: false };
  save.rewards = { earned: ["pencilHat", "shopApron"], worn: ["pencilHat", "shopApron"] };
  await page.goto("/?e2e=1&speed=4");
  await page.evaluate((data) => localStorage.setItem("ms.save.v1", JSON.stringify(data)), save);
  await page.reload();
  const continueButton = ui(page, "continue");
  await visible(continueButton, "the town save is loaded");
  await continueButton.click();
  await reached(() => waiting(page), (s) => s === "place", "town travel is available");
}

async function travel(page: Page, area: "graphics" | "school") {
  await reached(() => waiting(page), (s) => s === "place", `the town is ready for ${area}`);
  expect(await page.evaluate((id) => (window as unknown as TestWindow).__ms.game.travelTo(id), area),
    `HARNESS_PRECONDITION_FAILED - ${area} is open on the town map`).toBe(true);
}

async function enter(page: Page, evidence = false) {
  if (evidence) {
    await expect.poll(() => graphics(page)).toMatchObject({ sign: null, steps: [], designs: {} });
    await poseTown(page, PLACES.graphics.at.x, 2.15, 4.35, 6.0);
    await shot(page, "01-blank-sign");
    await page.evaluate(() => (window as unknown as TestWindow).__ms.game.setTownMap(false));
  }
  await travel(page, "graphics");
  if (evidence) {
    for (const line of ["Hello! Welcome to my new shop!", "Oh no! My shop doesn't have a sign!", "Can you make one?", "What is your shop's name?"]) {
      const text = page.locator(".dialogue:not(.hidden) .en");
      await expect(text, `HARNESS_PRECONDITION_FAILED - intro reaches “${line}”`).toContainText(line, { timeout: 15_000 });
      await visible(next(page), "the intro line can advance");
      await next(page).click();
    }
  }
  await until(page, async () => (await signState(page))?.stage === "design" && await ui(page, "gfx-sign-paper").isVisible(),
    "the sign drawing surface opens directly");
}

async function ink(page: Page, paper: Locator, points: [number, number][]) {
  await visible(paper, "the free drawing surface is ready");
  const box = await paper.boundingBox();
  if (!box) throw new Error("HARNESS_PRECONDITION_FAILED - no drawing surface bounds");
  const move = async ([x, y]: [number, number]) => page.mouse.move(box.x + x * box.width, box.y + y * box.height, { steps: 5 });
  await move(points[0]);
  await page.mouse.down();
  for (const point of points.slice(1)) await move(point);
  await page.mouse.up();
}

async function withLetters(page: Page) {
  await ui(page, "gfx-sign-name").fill("POP ART");
  await reached(() => page.evaluate(() => (window as unknown as TestWindow).__ms.state().glyphModel), (count) => count > 0, "the real glyph model is available");
  await ui(page, "gfx-sign-letters").click();
  for (const [index, letter] of ["P", "O"].entries()) {
    await reached(() => signState(page), (s) => s?.writing === index, `the writing panel targets ${letter}`);
    await visible(ui(page, "draw-finish"), "the writing panel accepts strokes");
    await page.evaluate((drawing) => (window as unknown as TestWindow).__ms_gfxSign!.injectLetter(drawing), LETTERS[letter]);
    await reached(() => signState(page), (s) => s?.letters[index] === "handwritten", `the original ${letter} is accepted as handwriting`);
  }
  await visible(ui(page, "gfx-sign-use-again"), "the repeated P offers handwriting reuse");
  await shot(page, "04-letters-and-reuse");
  await ui(page, "gfx-sign-use-again").click();
  await reached(() => signState(page), (s) => s?.writing === 4, "the next handwritten letter would be A");
  await visible(ui(page, "gfx-sign-magic-writing"), "Finish with Magic is available while writing");
  await ui(page, "gfx-sign-magic-writing").click();
  await reached(() => signState(page), (s) => s?.stage === "design", "the sign moves to its design stage");
  expect((await signState(page))?.letters.slice(0, 4)).toEqual(["handwritten", "handwritten", "handwritten", "space"]);
  await page.evaluate(() => (window as unknown as TestWindow).__ms_gfxSign!.setColours("#fff09f", "#2f3a75"));
  await page.getByRole("button", { name: "Crayons: pink" }).click();
  await page.getByRole("button", { name: "Move name left" }).click();
  await ink(page, ui(page, "gfx-sign-paper"), [[0.73, 0.17], [0.90, 0.25], [0.77, 0.35], [0.73, 0.17]]);
  await reached(() => signState(page), (s) => !!s?.freeStrokes, "the sign has an original decoration stroke");
  await shot(page, "06-sign-decorations");
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => page.evaluate(() => {
    const w = window as unknown as TestWindow;
    return w.__ms.game.cutaway && w.__ms_gfx?.state().phase === "sign-reveal";
  }), "the sign reveal cuts to the town storefront");
  await until(page, async () => (await phase(page))?.phase === "orders", "the sign reveal finishes and orders open");
  const sign = (await graphics(page)).sign;
  expect(sign).toMatchObject({ name: "POP ART", method: "letters", free: { strokes: [expect.objectContaining({ c: DECORATION })] } });
  expect(sign!.layout.x).toBeLessThan(0.5);
  expect(sign?.letters.slice(0, 3)).toEqual([expect.any(Object), expect.any(Object), sign?.letters[0]]);
  expect(sign?.letters.slice(3)).toEqual([null, null, null, null]);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as TestWindow).__ms;
    const mesh = game.town.places.graphics.sign;
    const texture = (mesh.material as { map?: { image?: HTMLCanvasElement } }).map?.image;
    if (!(texture instanceof HTMLCanvasElement)) return false;
    const pixels = texture.getContext("2d")!.getImageData(0, 0, texture.width, texture.height).data;
    let namePixels = 0;
    let backgroundPixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i] === 47 && pixels[i + 1] === 58 && pixels[i + 2] === 117) namePixels++;
      if (pixels[i] === 255 && pixels[i + 1] === 240 && pixels[i + 2] === 159) backgroundPixels++;
    }
    return namePixels > 100 && backgroundPixels > 100;
  })).toBe(true);
}

const ORDERS = [
  { kind: "tshirt", word: "panda", npc: "ken", colour: "blue", hex: "#1e88e5" },
  { kind: "balloon", word: "monkey", npc: "yui", colour: "orange", hex: "#fb8c00" },
  { kind: "poster", word: "apple", npc: "mori" },
  { kind: "tote", word: "penguin", npc: "penny" },
  { kind: "banner", word: "soccerBall", npc: "kato" }
] as const;

async function submitRequired(page: Page, word: WordId) {
  const fixture = FIXTURES[word];
  if (fixture) {
    await page.evaluate((d) => (window as unknown as TestWindow).__ms.drawStrokes(d), { strokes: fixture.map((points) => ({ color: INK, points })) });
  } else {
    expect(await page.evaluate((id) => (window as unknown as TestWindow).__ms.drawExample(id), word),
      `HARNESS_PRECONDITION_FAILED - an example of ${word} is available`).toBe(true);
  }
}

async function customerShot(page: Page, npc: "ken" | "penny" | "mori", name: string) {
  await page.evaluate((id) => {
    const g = (window as unknown as TestWindow).__ms.game;
    const customer = g.cast[id];
    const { x, z } = customer.position;
    const angle = customer.heading + 0.45;
    g.engine.focus({ x: x + 2.5 * Math.sin(angle), y: 1.65, z: z + 2.5 * Math.cos(angle) }, { x, y: 1.0, z }, true);
  }, npc);
  await shot(page, name);
}

async function posterWalkShots(page: Page, receiveHeading: number) {
  // Observe the actual departure. Use an animation-frame predicate for the brief turn.
  await page.waitForFunction((original) => {
    const w = window as unknown as TestWindow;
    const mori = w.__ms.game.cast.mori;
    const turn = mori.heading - original;
    return w.__ms_gfx?.state().phase === "leaving" && mori.carried?.name === "poster" && mori.moving &&
      Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) > 0.19;
  }, receiveHeading, { timeout: 8_000 }).catch(() => {
    throw new Error("HARNESS_PRECONDITION_FAILED - Mori turns while departing with the poster");
  });
  await customerShot(page, "mori", "mori-poster-turn");
  await reached(() => page.evaluate(() => {
    const mori = (window as unknown as TestWindow).__ms.game.cast.mori;
    return mori.carried?.name === "poster" && mori.moving && mori.position.x > -0.35;
  }), Boolean, "Mori is walking through the shop with the poster");
  await customerShot(page, "mori", "mori-poster-walk");
}

async function classroomPoster(page: Page, expected: boolean, evidence = false) {
  await travel(page, "school");
  await reached(() => page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return g.area === "school" && !g.scripting && g.engine.camPos.distanceTo(g.school.views.overview.pos) < 0.06;
  }), Boolean, "the classroom is open at its overview camera");
  const poster = await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    const group = g.school.scene.getObjectByName("classroom-poster");
    const art = group?.getObjectByName("classroom-poster-art") as
      (import("three").Object3D & { material?: { map?: { image: HTMLCanvasElement } } }) | undefined;
    const p = group?.visible && art ? g.engine.toScreen(art.getWorldPosition(art.position.clone())) : null;
    const unobstructed = !!(group && p && p.x >= 0 && p.x < innerWidth && p.y >= 0 && p.y < innerHeight &&
      g.engine.pick(p.x, p.y, [...g.school.solids, group])?.object === art);
    return { visible: group?.visible, print: art?.material?.map?.image.toDataURL() ?? null, unobstructed };
  });
  expect(poster.visible).toBe(expected);
  expect(!!poster.print).toBe(expected);
  expect(poster.unobstructed, "The classroom poster is visible from the normal overview camera").toBe(expected);
  if (evidence) await captureClassroomPoster(page);
  await ui(page, "town").click();
  await until(page, async () => (await waiting(page)) === "place", "the classroom exit returns to town");
  return poster.print;
}

const townPoster = (page: Page) => page.evaluate(() => {
  const g = (window as unknown as TestWindow).__ms.game;
  const town = g.town as unknown as { decor: { poster: { visible: boolean; children: import("three").Object3D[] } } };
  const holder = town.decor.poster;
  if (!holder.visible) return null;
  const sheet = holder.children[0]?.children[1] as { material?: { map?: { image: HTMLCanvasElement } } } | undefined;
  return sheet?.material?.map?.image.toDataURL() ?? null;
});

const signImage = (page: Page, indoor = false) => page.evaluate((inside) => {
  const g = (window as unknown as TestWindow).__ms.game;
  const sign = inside ? g.graphics.scene.getObjectByName("graphics-shop-sign") : g.town.places.graphics.sign;
  const mesh = sign as { material?: { map?: { image: HTMLCanvasElement } } } | undefined;
  return mesh?.material?.map?.image.toDataURL() ?? null;
}, indoor);

/** Share of pixels whose colour differs noticeably between two same-size images (1 when either is missing). */
const pixelDifference = (page: Page, a: string | null, b: string | null) => page.evaluate(async ([a, b]) => {
  if (!a || !b) return 1;
  const load = (src: string) => new Promise<HTMLImageElement>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.src = src;
  });
  const [x, y] = await Promise.all([load(a), load(b)]);
  if (x.width !== y.width || x.height !== y.height) return 1;
  const read = (img: HTMLImageElement) => {
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    return ctx.getImageData(0, 0, c.width, c.height).data;
  };
  const p = read(x), q = read(y);
  let differ = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 24) differ++;
  }
  return differ / (p.length / 4);
}, [a, b] as const);

/** Every sentence the child said during the current order, in order. */
const asked: string[] = [];

/** The questions a child asks for this order: only the details the customer has not given. */
function expectedQuestions(kind: keyof typeof GFX_TALKS) {
  const talk = GFX_TALKS[kind];
  return [...(talk.reply ? [PHRASES[talk.reply.phrase].en] : []), ...exchanges(talk).map((e) => PHRASES[e.question].en), "Here you are.", "You're welcome!"];
}

async function talkUntil(page: Page, check: () => Promise<boolean>, description: string) {
  await reached(async () => {
    if (await check()) return true;
    if (await waiting(page) === "ask") {
      // The prompt's own matcher decides: the one sentence it accepts is the right answer. "What do
      // you want?" goes first because "What colour/picture do you want?" would also satisfy it.
      const said = await page.evaluate(() => {
        const ms = (window as unknown as { __ms: { say(text: string): boolean } }).__ms;
        return ["Here you are.", "You're welcome!", "Yes, I do.", "What do you want?", "What colour do you want?", "What picture do you want?"]
          .find((text) => ms.say(text)) ?? null;
      });
      if (said) asked.push(said);
    } else await dismissLine(page);
    return false;
  }, Boolean, description, 40_000);
}

async function chooseOrder(page: Page, kind: ProductKind) {
  await until(page, async () => (await waiting(page)).replace(/^slot:/, "").split(",").includes(kind), `${kind} is available in the order chooser`);
  expect(await page.evaluate((id) => (window as unknown as TestWindow).__ms.clickSlot(id), kind),
    `HARNESS_PRECONDITION_FAILED - ${kind} can be selected`).toBe(true);
}

async function stopAnOrder(page: Page) {
  await chooseOrder(page, "tshirt");
  const blue = page.getByRole("button", { name: /^blue$/i });
  await talkUntil(page, async () => (await phase(page))?.phase === "colour" && await blue.isVisible(), "the T-shirt colour menu is active");
  await visible(ui(page, "gfx-stop"), "the order menu has a Stop control");
  await ui(page, "gfx-stop").click();
  const confirmation = page.getByRole("dialog", { name: "Stop this order?" });
  await visible(confirmation, "the menu opens the stop confirmation");
  await confirmation.getByRole("button", { name: "Keep going" }).click();
  await visible(blue, "Keep going resumes the same product colour menu");
  await blue.click();
  await reached(() => waiting(page), (s) => s === "draw", "the required drawing is active");
  await visible(ui(page, "draw-close"), "the commission drawing can be closed");
  await ui(page, "draw-close").click();
  await visible(confirmation, "closing the drawing asks before stopping the order");
  await confirmation.getByRole("button", { name: "Stop", exact: true }).click();
  await reached(() => phase(page), (s) => s?.phase === "orders", "the stopped order returns to idle shop");
  expect(await graphics(page)).toMatchObject({ steps: ["gfxIntro", "sign"], designs: {} });
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return g.cast.ken.root.parent === g.graphics.scene || g.draw.isOpen || g.asker.open || !!g.graphics.productAt("tshirt");
  })).toBe(false);
  await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    g.player.place(g.room.door.x - 0.7, g.room.door.z);
  });
  await visible(ui(page, "door-exit-yes"), "the shop door works after the stopped order");
  await ui(page, "door-exit-yes").click();
  await travel(page, "graphics");
}

async function playOrder(page: Page, order: typeof ORDERS[number]) {
  const { kind, word, npc } = order;
  asked.length = 0;
  await chooseOrder(page, kind);
  if (kind === "tshirt") {
    await reached(async () => page.evaluate(() => {
      const g = (window as unknown as TestWindow).__ms.game;
      return (window as unknown as TestWindow).__ms_gfx?.state().phase === "entering" && g.cast.ken.root.parent === g.graphics.scene && g.cast.ken.moving;
    }), Boolean, "Ken is walking into the shop");
    await shot(page, "08-customer-entering");
  }
  if ("colour" in order) {
    const swatch = page.getByRole("button", { name: new RegExp(`^${order.colour}(?:$|\\s)`, "i") });
    await talkUntil(page, async () => (await phase(page))?.phase === "colour" && await swatch.first().isVisible(), "a customer requests a product colour");
    if (kind === "tshirt") {
      const wrong = page.getByRole("button", { name: /^red(?:$|\s)/i }).first();
      await visible(wrong, "a different shirt colour can be tried");
      await wrong.click();
      await visible(swatch.first(), "the requested swatch stays available after a wrong colour");
      await expect(page.getByRole("status").filter({ hasText: "Try blue, please!" })).toBeVisible();
      expect((await graphics(page)).designs.tshirt).toBeUndefined();
    }
    await swatch.first().click();
  }
  await talkUntil(page, async () => (await phase(page))?.phase === "required" && (await waiting(page)) === "draw", `the drawing panel requests ${word}`);
  await submitRequired(page, word);
  const add = page.getByRole("button", { name: /^Add more(?:$|\s)/i }).first();
  const skip = page.getByRole("button", { name: /^No thanks(?:$|\s)/i }).first();
  await until(page, async () => await add.isVisible() && await skip.isVisible(), "the accepted picture can be decorated or printed as-is");
  expect((await graphics(page)).designs[kind]).toBeUndefined();
  if (kind === "tshirt") {
    await add.click();
    await visible(ui(page, "draw-finish"), "unrecognised decorations can be drawn over the commission");
    await ui(page, "draw-clear").click();
    await page.locator(".draw-panel [data-color=pink]").click();
    await ink(page, ui(page, "draw-canvas"), [[0.72, 0.13], [0.87, 0.21], [0.77, 0.29], [0.87, 0.35]]);
    await ui(page, "draw-finish").click();
    await reached(() => phase(page), (s) => s?.phase === "printed", "the T-shirt emerges on the output tray");
    await shot(page, "09-printing");
  } else await skip.click();
  let receiveHeading: number | undefined;
  if (kind === "poster") {
    await talkUntil(page, async () => (await phase(page))?.phase === "receiving" && await waiting(page) === "ask",
      "Mori is holding the poster and waiting for the child to answer her thanks");
    const received = await page.evaluate(() => {
      const mori = (window as unknown as TestWindow).__ms.game.cast.mori;
      return { name: mori.carried?.name, heading: mori.heading, moving: mori.moving };
    });
    expect(received).toMatchObject({ name: "poster", moving: false });
    receiveHeading = received.heading;
    await customerShot(page, "mori", "mori-poster-receive");
  }
  await talkUntil(page, async () => (await graphics(page)).steps.includes(kind), `the ${kind} handoff completes`);
  if (receiveHeading !== undefined) await posterWalkShots(page, receiveHeading);
  await talkUntil(page, async () => asked.length >= expectedQuestions(kind).length, `the ${kind} thanks are answered`);
  expect(asked, `${kind}: questions only about missing details`).toEqual(expectedQuestions(kind));
  // Colour comes back during this visit (no leaving and re-entering).
  // (Before 2026-12-02 the room's level stayed at its entry value until the child left and came back.)
  const levels = await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return { room: (g.graphics as unknown as { level: number }).level, saved: g.save.graphics.steps.filter((s) => s !== "gfxIntro").length / 6 };
  });
  expect(levels.room).toBeCloseTo(levels.saved, 5);
  const result = (await graphics(page)).designs[kind];
  expect(result).toHaveLength(1);
  expect(result?.[0]).toMatchObject({ art: { strokes: expect.any(Array) } });
  if ("hex" in order) expect(result?.[0].color).toBe(order.hex);
  if (kind === "tshirt") {
    expect(result?.[0].art.strokes.some((stroke) => stroke.c === DECORATION)).toBe(true);
    expect(result?.[0].art.strokes.some((stroke) => stroke.c === INK)).toBe(true);
    await reached(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.cast.ken.shirtPrinted), Boolean, "Ken has the commissioned print on his chest");
    await customerShot(page, "ken", "11-ken-wears-shirt");
  }
  if (kind === "tote") {
    await reached(() => page.evaluate(() => {
      const g = (window as unknown as TestWindow).__ms.game;
      return g.cast.penny.root.parent === g.graphics.scene && !!g.cast.penny.carried;
    }), Boolean, "Penny is carrying the tote in the shop");
    await customerShot(page, "penny", "15-penny-with-tote");
  }
  expect(await page.evaluate((id) => {
    const g = (window as unknown as TestWindow).__ms.game;
    return g.graphics.productAt(id)?.root.parent === g.graphics.scene;
  }, kind)).toBe(true);
  expect(await page.evaluate((id) => (window as unknown as TestWindow).__ms.game.events.includes(`verdict:${id}:accept`), word)).toBe(true);
  await until(page, async () => page.evaluate((id) => {
    const g = (window as unknown as TestWindow).__ms.game;
    return g.cast[id].root.parent !== g.graphics.scene;
  }, npc), `${npc} leaves after the handoff`);
}

async function studioControl(page: Page, label: string) {
  const locator = page.getByRole("button", { name: new RegExp(`^${label}(?:$|\\s)`, "i") }).first();
  await visible(locator, `${label} is available in Free Design`);
  return locator;
}

async function studioPrint(page: Page, colour: string, evidence = false) {
  await (await studioControl(page, "New Design")).click();
  await (await studioControl(page, colour)).click();
  await visible(ui(page, "draw-finish"), "the Free Design drawing panel is ready");
  if (evidence) await shot(page, "21-free-design");
  await page.evaluate((d) => (window as unknown as TestWindow).__ms.drawStrokes(d), DRAWING);
  const print = await studioControl(page, "Print");
  if (evidence) await shot(page, "21b-free-design-preview");
  await print.click();
}

async function takeDisplayShots(page: Page) {
  for (const [kind, file] of [["tshirt", "10-tshirt-mannequin"], ["poster", "12-poster-display"], ["banner", "13-banner-display"], ["balloon", "14-balloon-display"], ["tote", "16-tote-display"]] as const) {
    const shown = await page.evaluate((id) => {
      const g = (window as unknown as TestWindow).__ms.game;
      if (!g.graphics.productAt(id)) return false;
      g.focus(g.graphics.views[id], true);
      return true;
    }, kind);
    expect(shown, `HARNESS_PRECONDITION_FAILED - ${kind} is displayed for the screenshot`).toBe(true);
    await shot(page, file);
  }
}

test("Graphics Shop restores all five displays, then saves, edits, replaces and wears original Free Designs", async ({ page }) => {
  test.setTimeout(420_000);
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await boot(page);
  await classroomPoster(page, false);
  await enter(page, true);
  await withLetters(page);
  await stopAnOrder(page);
  for (const order of ORDERS) await playOrder(page, order);
  const freeDesign = page.getByRole("button", { name: /^Free Design(?:$|\s)/i }).first();
  await until(page, () => freeDesign.isVisible(), "Free Design unlocks after the sign and all five orders");
  expect((await graphics(page)).steps).toEqual(["gfxIntro", "sign", ...PRODUCT_KINDS]);
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return g.cast.iro.root.parent === g.graphics.scene;
  })).toBe(true);
  await reached(() => waiting(page), (s) => s === `slot:${PRODUCT_KINDS.join(",")}`, "the restored shop is idle");
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.afterTalkState.available)).toContain("iro");
  await takeDisplayShots(page);
  // 2026-12-02: a finished display is clickable and opens its own menu (Free Design stays a shortcut).
  await until(page, async () => (await waiting(page)) === `slot:${PRODUCT_KINDS.join(",")}`, "the restored shop waits for any display");
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.clickSlot("poster"))).toBe(true);
  await studioControl(page, "New Design");
  await shot(page, "21a-poster-display-menu");
  await (await studioControl(page, "Back")).click();
  await until(page, async () => (await waiting(page)) === `slot:${PRODUCT_KINDS.join(",")}`, "back to the shop floor after the display menu");
  await freeDesign.click();
  await (await studioControl(page, "Poster")).click();
  await (await studioControl(page, "New Design")).click();
  await (await studioControl(page, "purple")).click();
  await visible(ui(page, "draw-finish"), "the studio has an active drawing to cancel");
  await visible(ui(page, "gfx-stop"), "the studio drawing has a Stop control");
  await ui(page, "gfx-stop").click();
  await reached(() => phase(page), (s) => s?.phase === "ready", "stopping a studio drawing returns to the idle shop");
  expect((await graphics(page)).designs.poster).toHaveLength(1);
  await freeDesign.click();
  await (await studioControl(page, "T-shirt")).click();
  const order = (await graphics(page)).designs.tshirt?.[0];
  for (const [index, colour] of ["purple", "red", "green"].entries()) {
    await studioPrint(page, colour, index === 0);
    await reached(() => graphics(page), (s) => s.designs.tshirt?.length === index + 2, "the new design is saved in a new slot");
    expect((await graphics(page)).designs.tshirt?.[index + 1]?.free).toBe(true);
  }
  const beforeReplacement = (await graphics(page)).designs.tshirt;
  expect(beforeReplacement).toHaveLength(MAX_DESIGNS);
  await studioPrint(page, "orange");
  const orderReplacement = await studioControl(page, "Replace Design 1");
  await shot(page, "22-replace-chooser");
  await orderReplacement.click();
  const confirm = await studioControl(page, "Replace Order Design");
  expect((await graphics(page)).designs.tshirt).toEqual(beforeReplacement);
  expect(await confirm.isVisible()).toBe(true);
  await (await studioControl(page, "Cancel")).click();
  const replaceFourth = page.getByRole("button", { name: /^Replace Design 4(?:$|\s)/i }).first();
  if (!(await replaceFourth.isVisible())) await studioPrint(page, "orange");
  await visible(replaceFourth, "an existing Free Design can be selected for replacement");
  await replaceFourth.click();
  await reached(() => graphics(page), (s) => s.designs.tshirt?.[3]?.color === "#fb8c00", "the selected design slot has been replaced");
  expect((await graphics(page)).designs.tshirt?.[0]).toEqual(order);
  expect((await graphics(page)).designs.tshirt).toHaveLength(MAX_DESIGNS);

  await (await studioControl(page, "Edit Design 4")).click();
  await (await studioControl(page, "orange")).click();
  await visible(ui(page, "draw-clear"), "the saved design opens as editable strokes");
  await ui(page, "draw-clear").click();
  await page.locator(".draw-panel [data-color=pink]").click();
  await ink(page, ui(page, "draw-canvas"), [[0.20, 0.50], [0.45, 0.16], [0.55, 0.65], [0.84, 0.20]]);
  await ui(page, "draw-finish").click();
  await (await studioControl(page, "Print")).click();
  await reached(() => graphics(page), (s) => s.designs.tshirt?.[3]?.art.strokes[0]?.c === DECORATION, "the confirmed edit replaces just its selected design");
  expect((await graphics(page)).designs.tshirt?.[3]?.art.strokes).toHaveLength(1);
  expect((await graphics(page)).designs.tshirt?.slice(0, 3)).toEqual(beforeReplacement?.slice(0, 3));

  await (await studioControl(page, "Show Design 4")).click();
  await reached(() => graphics(page), (s) => s.shown.tshirt === 3, "the child selects which print the mannequin shows");
  await (await studioControl(page, "Back")).click();
  await (await studioControl(page, "Cancel")).click();
  await ui(page, "wardrobe").click();
  const shirt = page.getByRole("button", { name: /^(?:My )?T-shirt 4(?:$|\s)/i }).first();
  await visible(shirt, "the custom shirt appears in the wardrobe");
  await shirt.click();
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return { selected: g.save.graphics.shirt, print: g.player.shirtPrinted, worn: g.save.rewards?.worn };
  })).toEqual({ selected: 3, print: true, worn: ["pencilHat"] });
  await page.locator("[data-reward=shopApron]").click();
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return { selected: g.save.graphics.shirt, print: g.player.shirtPrinted, worn: g.save.rewards?.worn };
  })).toEqual({ selected: null, print: false, worn: ["pencilHat", "shopApron"] });
  await shirt.click();
  await page.getByRole("button", { name: "Close wardrobe" }).click();
  await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    const { x, z } = g.player.position;
    g.player.place(x, z, 0);
    g.engine.focus({ x: x + 0.1, y: 1.5, z: z + 3.2 }, { x, y: 1.1, z }, true);
  });
  await shot(page, "23-player-shirt-and-hat");

  await ui(page, "town").click();
  await until(page, async () => (await waiting(page)) === "place", "the finished shop can be left for town");
  const decor = await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    const town = g.town as unknown as { decor: Record<"poster" | "banner" | "balloon", { visible: boolean }> };
    return { poster: town.decor.poster.visible, banner: town.decor.banner.visible, balloon: town.decor.balloon.visible,
      name: g.town.places.graphics.name, ken: g.cast.ken.shirtPrinted, penny: g.cast.penny.carried?.name };
  });
  expect(decor).toEqual({ poster: true, banner: true, balloon: true, name: "Graphics Shop", ken: true, penny: "tote" });
  const commissionedTownPrint = await townPoster(page);
  expect(commissionedTownPrint).toBeTruthy();
  await poseTown(page, PLACES.graphics.at.x, 2.15, 4.35, 6.0);
  await shot(page, "07-finished-sign");
  await poseTown(page, NOTICEBOARD.x, 1.05, NOTICEBOARD.z, 2.7);
  await shot(page, "17-town-poster");
  await poseTown(page, GYM_BANNER.x, GYM_BANNER.top, PLACES.gym.at.z + 1.8, 3.3);
  await shot(page, "18-town-banner");
  await poseTown(page, TOWN_BALLOON.x, 1.45, TOWN_BALLOON.z, 3.2);
  await shot(page, "19-town-balloon");
  const penny = await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    const c = g.cast.penny;
    return c.root.parent === g.town.scene ? { x: c.position.x, z: c.position.z, heading: c.heading } : null;
  });
  if (!penny) throw new Error("HARNESS_PRECONDITION_FAILED - Penny must be in the town scene");
  await page.evaluate(({ x, z, heading }) => {
    const g = (window as unknown as TestWindow).__ms.game;
    g.engine.focus({ x: x + 2.3 * Math.sin(heading), y: 1.5, z: z + 2.3 * Math.cos(heading) }, { x, y: 1.0, z }, true);
  }, penny);
  await shot(page, "20-town-tote");
  await page.reload();
  await visible(ui(page, "continue"), "Continue is available after reload");
  await ui(page, "continue").click();
  await reached(() => waiting(page), (s) => s === "place", "the town is ready after reload");
  expect(await townPoster(page)).toBe(commissionedTownPrint);
  expect(await classroomPoster(page, true, true)).toBe(commissionedTownPrint);
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return { index: g.save.graphics.shirt, print: g.player.shirtPrinted, worn: g.save.rewards?.worn };
  })).toEqual({ index: 3, print: true, worn: ["pencilHat"] });
  await travel(page, "graphics");
  await until(page, () => freeDesign.isVisible(), "the restored shop opens after reload");
  await freeDesign.click();
  await (await studioControl(page, "Poster")).click();
  await studioControl(page, "Show Design 1");
  await expect(page.getByRole("button", { name: "Edit Design 1", exact: true })).toHaveCount(0);
  await studioPrint(page, "yellow");
  await reached(() => graphics(page), (s) => s.designs.poster?.length === 2, "a Free Design poster is saved next to the commission");
  await (await studioControl(page, "Show Design 2")).click();
  await reached(() => graphics(page), (s) => s.shown.poster === 1, "the Free Design poster is chosen for the shop display");
  await (await studioControl(page, "Back")).click();
  await (await studioControl(page, "Cancel")).click();
  await ui(page, "town").click();
  await until(page, async () => (await waiting(page)) === "place", "the changed display has synced to town");
  const shownTownPrint = await townPoster(page);
  expect(shownTownPrint).toBeTruthy();
  expect(shownTownPrint).not.toBe(commissionedTownPrint);
  expect(await classroomPoster(page, true)).toBe(commissionedTownPrint);
  await page.goto("/?e2e=1&speed=4");
  await visible(ui(page, "start"), "New Game can reset the existing save");
  await Promise.all([page.waitForEvent("domcontentloaded"), ui(page, "start").click()]);
  await reached(() => page.evaluate(() => !!(window as unknown as TestWindow).__ms?.game.save.started),
    Boolean, "New Game reloads straight into a new game with a fresh save");
  await expect(ui(page, "start")).toHaveCount(0);
  expect(await graphics(page)).toEqual(defaults().graphics);
  expect(errors).toEqual([]);
});

test("The sign opens on a drawing canvas and saves layers, Fill Sign and text position", async ({ page }) => {
  test.setTimeout(135_000);
  await boot(page);
  await enter(page);
  await expect(page.getByRole("heading", { name: /Make Your Shop Sign!/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Make My Own Name|Choose an Example|Draw My Sign Freely/ })).toHaveCount(0);
  const paper = ui(page, "gfx-sign-paper");
  const examples = ui(page, "gfx-sign-examples");
  await visible(examples, "the optional example chips are shown on the canvas screen");
  const bounds = await paper.boundingBox();
  const examplesBounds = await examples.boundingBox();
  if (!bounds || !examplesBounds) throw new Error("HARNESS_PRECONDITION_FAILED - canvas and example chip bounds are available");
  expect(examplesBounds.y).toBeGreaterThanOrEqual(bounds.y + bounds.height);
  await expect(ui(page, "gfx-sign-example")).toHaveCount(7);
  await expect(ui(page, "gfx-sign-confirm")).toBeDisabled();
  await shot(page, "sign-editor-open");
  await ink(page, paper, [[0.1, 0.22], [0.3, 0.16], [0.42, 0.25], [0.55, 0.15]]);
  await reached(() => signState(page), (s) => s?.freeStrokes === 1, "the first drawing stroke is on the board");
  const artShop = page.locator('[data-test="gfx-sign-example"][data-name="ART SHOP"]');
  await artShop.click();
  await expect(ui(page, "gfx-sign-name")).toHaveValue("ART SHOP");
  expect((await signState(page))?.freeStrokes).toBe(1);
  await shot(page, "sign-examples-below-canvas");
  await ui(page, "gfx-sign-remove-text").click();
  await expect(ui(page, "gfx-sign-name")).toHaveValue("");
  expect((await signState(page))?.freeStrokes).toBe(1);
  await artShop.click();
  const before = await signState(page);
  if (!before?.fontSize) throw new Error("HARNESS_PRECONDITION_FAILED - the typed text is sized before Fill Sign");
  await ui(page, "gfx-sign-fill").click();
  await reached(() => signState(page), (s) => s?.textSize === "fill", "Fill Sign is selected");
  const filled = (await signState(page))!;
  expect(filled.fontSize).toBeGreaterThan(before.fontSize);
  await shot(page, "sign-fill");
  await page.getByRole("button", { name: "Move name up" }).click();
  expect((await signState(page))!.layout.y).toBeLessThan(filled.layout.y);
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => (await phase(page))?.phase === "orders", "the composed sign is confirmed");
  const saved = (await graphics(page)).sign;
  expect(saved).toMatchObject({ name: "ART SHOP", method: "typed", textSize: "fill", free: { strokes: [expect.any(Object)] } });
  expect(saved!.layout.y).toBeLessThan(filled.layout.y);
  const print = await signImage(page, true);
  expect(print).toBeTruthy();
  // The town board is synced on town entry; it is compared after the reload below.
  await page.reload();
  await visible(ui(page, "continue"), "Continue is available for the composed sign save");
  await ui(page, "continue").click();
  await reached(() => waiting(page), (s) => s === "place", "the town is loaded after the sign save");
  expect((await graphics(page)).sign).toEqual(saved);
  // A re-rendered canvas can differ by a few anti-aliased bytes, so compare pixels with a tolerance.
  expect(await pixelDifference(page, await signImage(page), print)).toBeLessThan(0.002);
  await poseTown(page, PLACES.graphics.at.x, 2.15, 4.35, 6.0);
  await shot(page, "finished-sign-outside");
  await travel(page, "graphics");
  await reached(() => phase(page), (s) => s?.phase === "orders", "the signed shop opens at the order floor after reload");
  expect(await pixelDifference(page, await signImage(page, true), print)).toBeLessThan(0.002);
});

test("An unsaved sign can be cancelled and restarted, and a drawing-only sign can be confirmed", async ({ page }) => {
  await boot(page);
  await enter(page);
  await ui(page, "gfx-sign-cancel").click();
  await reached(() => phase(page), (s) => s?.phase === "sign-idle", "cancelling a sign keeps the shop open");
  expect((await graphics(page)).sign).toBeNull();
  expect((await graphics(page)).steps).not.toContain("sign");
  await ui(page, "town").click();
  await enter(page);
  await ui(page, "gfx-sign-cancel").click();
  const reopen = ui(page, "gfx-sign-reopen");
  await visible(reopen, "the idle shop offers the sign again");
  await reopen.click();
  const paper = ui(page, "gfx-sign-paper");
  await ink(page, paper, [[0.15, 0.30], [0.31, 0.78], [0.55, 0.17], [0.71, 0.78], [0.84, 0.35]]);
  await reached(() => signState(page), (s) => !!s?.freeStrokes, "the freehand sign records the drawn line");
  await shot(page, "05-freehand-sign");
  await visible(ui(page, "gfx-sign-confirm"), "the freely drawn sign can be confirmed");
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => (await phase(page))?.phase === "orders", "the freehand sign is confirmed");
  expect((await graphics(page)).sign).toMatchObject({ name: "", free: { strokes: [expect.any(Object)] } });
});

test("An order picture requires genuine changes before Finish with Help and keeps the child's picture", async ({ page }) => {
  await boot(page);
  await enter(page);
  await ui(page, "gfx-sign-name").fill("MAGIC PRINTS");
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => (await phase(page))?.phase === "orders", "the sign is finished and orders open");
  await chooseOrder(page, "poster");
  await talkUntil(page, async () => (await phase(page))?.phase === "required" && await waiting(page) === "draw", "the poster requests an apple picture");
  await reached(() => page.evaluate(() => (window as unknown as TestWindow).__ms.state().model), (count) => count > 0, "the real picture model is available");
  const assist = ui(page, "draw-assist");
  const finish = ui(page, "draw-finish");
  for (let i = 0; i < 4; i++) await ui(page, "draw-hint").click();
  await expect(assist).toBeHidden();
  const scribble: Drawing = { strokes: [{ color: INK, points: Array.from({ length: 24 }, (_, i) => [55 + i * 10, 55 + (i % 2) * 180]) }] };
  await page.evaluate((d) => (window as unknown as TestWindow).__ms.game.draw.inject(d), scribble);
  await finish.click();
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.events.filter((e) => e.startsWith("verdict:apple:")).length)).toBeGreaterThan(0);
  for (let i = 0; i < 10; i++) await finish.click();
  await expect(page.locator(".pen-bubble")).toContainText("Try changing your picture, or use Hint!");
  await expect(assist).toBeHidden();
  expect((await phase(page))?.phase).toBe("required");
  expect((await graphics(page)).designs.poster).toBeUndefined();

  const revised: Drawing = { strokes: scribble.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [185 + x * 0.55, 15 + y * 0.55]) })) };
  await page.evaluate((d) => (window as unknown as TestWindow).__ms.game.draw.inject(d), revised);
  await finish.click();
  await expect(assist).toBeVisible();
  await assist.evaluate((button) => {
    (button as HTMLButtonElement).click();
    (document.querySelector("[data-test=draw-finish]") as HTMLButtonElement).click();
    (button as HTMLButtonElement).click();
  });
  const skip = page.getByRole("button", { name: /^No thanks(?:$|\s)/i }).first();
  await visible(skip, "the helped picture advances to the normal printing choice");
  await expect(page.locator(".draw-veil")).toBeHidden();
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.events.filter((e) => e === "verdict:apple:assist").length)).toBe(1);
  await skip.click();
  await talkUntil(page, async () => (await graphics(page)).steps.includes("poster"), "the normal handoff saves the poster");
  expect((await graphics(page)).designs.poster?.[0]?.art).toEqual(artFromDrawing(revised));
  expect((await graphics(page)).designs.poster).toHaveLength(1);
});
