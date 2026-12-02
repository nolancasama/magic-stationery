import { readFileSync } from "node:fs";
import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Drawing } from "../../src/draw/drawing.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults, MAX_DESIGNS, PRODUCT_KINDS, SLOT_KEYS, STORE_STEPS, type ProductKind, type SignMethod } from "../../src/game/save.ts";
import type { WordId } from "../../src/recognition/vocab.ts";
import { exchanges } from "../../src/game/orderTalk.ts";
import { GFX_TALKS } from "../../src/game/shopOrders.ts";
import { PHRASES } from "../../src/speech/phrases.ts";
import { GYM_BANNER, NOTICEBOARD, PLACES, TOWN_BALLOON } from "../../src/world/areas/townLayout.ts";

interface SignState {
  stage: "choose" | "examples" | "name" | "method" | "letters" | "free" | "design";
  name: string;
  method: SignMethod;
  letters: ("space" | "magic" | "pending" | "handwritten")[];
  writing: number | null;
  reuse: number | null;
  decorationStrokes: number;
  freeStrokes: number;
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
  await page.screenshot({ path: `.tmp/shots-gfx/${name}.png` });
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

async function enter(page: Page, evidence = false) {
  await boot(page);
  if (evidence) {
    await expect.poll(() => graphics(page)).toMatchObject({ sign: null, steps: [], designs: {} });
    await poseTown(page, PLACES.graphics.at.x, 2.15, 4.35, 6.0);
    await shot(page, "01-blank-sign");
    await page.evaluate(() => (window as unknown as TestWindow).__ms.game.setTownMap(false));
  }
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.travelTo("graphics")),
    "HARNESS_PRECONDITION_FAILED - the Graphics Shop is open on the town map").toBe(true);
  if (evidence) {
    for (const line of ["Hello! Welcome to my new shop!", "Oh no! My shop doesn't have a sign!", "Can you make one?", "What is your shop's name?"]) {
      const text = page.locator(".dialogue:not(.hidden) .en");
      await expect(text, `HARNESS_PRECONDITION_FAILED - intro reaches “${line}”`).toContainText(line, { timeout: 15_000 });
      await visible(next(page), "the intro line can advance");
      await next(page).click();
    }
  }
  await until(page, async () => (await signState(page))?.stage === "choose", "the sign name chooser is open");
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
  await shot(page, "02-name-chooser");
  await ui(page, "gfx-sign-choose-own").click();
  await ui(page, "gfx-sign-name").fill("POP ART");
  await ui(page, "gfx-sign-next").click();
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
  await ink(page, ui(page, "gfx-sign-deco-paper"), [[0.73, 0.17], [0.90, 0.25], [0.77, 0.35], [0.73, 0.17]]);
  await reached(() => signState(page), (s) => !!s?.decorationStrokes, "the sign has an original decoration stroke");
  await shot(page, "06-sign-decorations");
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => page.evaluate(() => {
    const w = window as unknown as TestWindow;
    return w.__ms.game.cutaway && w.__ms_gfx?.state().phase === "sign-reveal";
  }), "the sign reveal cuts to the town storefront");
  await until(page, async () => (await phase(page))?.phase === "orders", "the sign reveal finishes and orders open");
  const sign = (await graphics(page)).sign;
  expect(sign).toMatchObject({ name: "POP ART", method: "letters", deco: { strokes: [expect.objectContaining({ c: DECORATION })] }, decoAt: expect.any(Object) });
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

async function customerShot(page: Page, npc: "ken" | "penny", name: string) {
  await page.evaluate((id) => {
    const g = (window as unknown as TestWindow).__ms.game;
    const customer = g.cast[id];
    const { x, z } = customer.position;
    const angle = customer.heading + 0.45;
    g.engine.focus({ x: x + 2.5 * Math.sin(angle), y: 1.65, z: z + 2.5 * Math.cos(angle) }, { x, y: 1.0, z }, true);
  }, npc);
  await shot(page, name);
}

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

async function playOrder(page: Page, order: typeof ORDERS[number]) {
  const { kind, word, npc } = order;
  asked.length = 0;
  await until(page, async () => (await waiting(page)).replace(/^slot:/, "").split(",").includes(kind), `${kind} is available in the order chooser`);
  expect(await page.evaluate((id) => (window as unknown as TestWindow).__ms.clickSlot(id), kind),
    `HARNESS_PRECONDITION_FAILED - ${kind} can be selected`).toBe(true);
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
  await talkUntil(page, async () => (await graphics(page)).steps.includes(kind), `the ${kind} handoff completes`);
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
  await enter(page, true);
  await withLetters(page);
  for (const order of ORDERS) await playOrder(page, order);
  const freeDesign = page.getByRole("button", { name: /^Free Design(?:$|\s)/i }).first();
  await until(page, () => freeDesign.isVisible(), "Free Design unlocks after the sign and all five orders");
  expect((await graphics(page)).steps).toEqual(["gfxIntro", "sign", ...PRODUCT_KINDS]);
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return g.cast.iro.root.parent === g.graphics.scene;
  })).toBe(true);
  await takeDisplayShots(page);
  // 2026-12-02: a finished display is clickable and opens its own menu (Free Design stays a shortcut).
  await until(page, async () => (await waiting(page)) === `slot:${PRODUCT_KINDS.join(",")}`, "the restored shop waits for any display");
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.clickSlot("poster"))).toBe(true);
  await studioControl(page, "New Design");
  await shot(page, "21a-poster-display-menu");
  await (await studioControl(page, "Back")).click();
  await until(page, async () => (await waiting(page)) === `slot:${PRODUCT_KINDS.join(",")}`, "back to the shop floor after the display menu");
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
  expect(await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return { index: g.save.graphics.shirt, print: g.player.shirtPrinted, worn: g.save.rewards?.worn };
  })).toEqual({ index: 3, print: true, worn: ["pencilHat"] });
  await page.goto("/?e2e=1&speed=4");
  await visible(ui(page, "start"), "New Game can reset the existing save");
  await Promise.all([page.waitForEvent("domcontentloaded"), ui(page, "start").click()]);
  await reached(() => page.evaluate(() => !!(window as unknown as TestWindow).__ms && !(window as unknown as TestWindow).__ms.game.save.started),
    Boolean, "New Game reloads the title with a fresh save");
  expect(await graphics(page)).toEqual(defaults().graphics);
  expect(errors).toEqual([]);
});

test("Graphics Shop accepts an edited example as a typed name and an unrestricted freehand sign", async ({ page }) => {
  test.setTimeout(135_000);
  await enter(page);
  await ui(page, "gfx-sign-choose-examples").click();
  await page.locator('[data-test="gfx-sign-example"][data-name="ART SHOP"]').click();
  await reached(() => signState(page), (s) => s?.stage === "name" && s.name === "ART SHOP", "the example fills an editable name");
  await ui(page, "gfx-sign-name").fill("Sun & Moon 2!");
  await ui(page, "gfx-sign-next").click();
  await ui(page, "gfx-sign-typed").click();
  await visible(ui(page, "gfx-sign-preview"), "the edited name has a rendered preview");
  await shot(page, "03-typed-preview");
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => (await phase(page))?.phase === "orders", "the typed sign is confirmed");
  expect((await graphics(page)).sign).toMatchObject({ name: "Sun & Moon 2!", method: "typed", free: null });

  await enter(page);
  await ui(page, "gfx-sign-choose-free").click();
  const paper = ui(page, "gfx-sign-free-paper");
  await ink(page, paper, [[0.15, 0.30], [0.31, 0.78], [0.55, 0.17], [0.71, 0.78], [0.84, 0.35]]);
  await reached(() => signState(page), (s) => !!s?.freeStrokes, "the freehand sign records the drawn line");
  await shot(page, "05-freehand-sign");
  await ui(page, "gfx-sign-next").click();
  await visible(ui(page, "gfx-sign-confirm"), "the freely drawn sign can be confirmed");
  await ui(page, "gfx-sign-confirm").click();
  await until(page, async () => (await phase(page))?.phase === "orders", "the freehand sign is confirmed");
  expect((await graphics(page)).sign).toMatchObject({ method: "free", free: { strokes: [expect.any(Object)] } });
});
