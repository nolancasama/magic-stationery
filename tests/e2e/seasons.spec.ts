import { expect, test, type Page } from "@playwright/test";
import type { BufferAttribute, Mesh, Points } from "three";
import { artFromDrawing } from "../../src/draw/art.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { busDebug } from "../../src/game/town/bus.ts";
import { exampleFor } from "../../src/recognition/examples.ts";
import { POLICY } from "../../src/recognition/policy.ts";
import { SHAPE_LABELS } from "../../src/recognition/vocab.ts";
import { isFoodLabel } from "../../src/seasons/food.ts";
import { ARRIVAL, BUS_STOP as SEASONS_BUS_STOP, FARM, LAND, LOTS_V2, RIVER_SPINE } from "../../src/seasons/layout.ts";
import { seasonsDefaults, type SeasonsSave } from "../../src/seasons/save.ts";
import type { SpringScenery } from "../../src/seasons/spring/world.ts";
import { bareTreeDrawing, houseLayers, mountainDrawing, sandwichDrawing, seedSummerStage, strawberryDrawing,
  snowflakeDrawing, sunDrawing, swimmingRingDrawing, treeDrawing } from "../../src/seasons/testArt.ts";
import type { SeasonsTown } from "../../src/seasons/town.ts";
import { BUS_STOP } from "../../src/world/areas/townLayout.ts";
import { answerSentence, sentenceChoice, sentenceOption } from "./englishHelpers.ts";
import { followsPlayer } from "../support/seasonsCamera.ts";

type SeasonsState = ReturnType<NonNullable<Game["seasons"]>["state"]>;
type TestWindow = Omit<Window, "__ms"> & {
  __ms: Omit<Window["__ms"], "state"> & {
    game: Game;
    state(): ReturnType<Window["__ms"]["state"]> & { seasons: SeasonsState | null };
    postgame: { bus: typeof busDebug };
  };
};
/** Read-only semantic bridge surface; the browser harness already inspects this private town owner. */
type BridgeHarness = { inputLocked: boolean; town: { spring: Pick<SpringScenery, "bridgeTest" | "state" | "spots"> } };
const READY_TIMEOUT = 60_000;
const ready = (message: string) => ({ timeout: READY_TIMEOUT, message: `HARNESS_PRECONDITION_FAILED - ${message}` });
const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state());
const bus = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.postgame.bus.state());
const hud = (page: Page) => page.locator("[data-test=seasons-hud]");
/** Evidence only: MS_SHOTS=<dir> saves rendered views for the visual review (functional assertions are unchanged). */
async function shot(page: Page, name: string) {
  const dir = process.env.MS_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/seasons-${name}.png` });
}
/** Evidence only (MS_SHOTS): the whole countryside from above, for the worn-path progression (2026-12-15). */
async function overhead(page: Page, name: string) {
  if (!process.env.MS_SHOTS) return;
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugView([0, 46, 9], [0, 0, -8]));
  await page.waitForTimeout(700); // timed-mechanic: the debug camera and a repaint land before the frame
  await shot(page, `paths-${name}`);
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugView(null));
}
const BUS_ART = artFromDrawing({ strokes: [{ color: "#1565c0", width: 9,
  points: [[52, 55], [460, 55], [460, 282], [52, 282], [52, 55]] }] });
const STALE_SAVE = { v: 1, visited: true, firstJourneyDone: true, month: 8, weather: "sun", calendarUnlocked: true, missions: ["cal"] };

function seasonsRequests(page: Page) {
  const requests: string[] = [];
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (/(?:\/assets\/seasons-[^/]+\.js|\/src\/seasons\/seasons\.ts)$/.test(path)) requests.push(path);
  });
  return requests;
}

async function seed(page: Page, debug: boolean, expansion?: SeasonsSave, direct = true) {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false, japanese: true });
  save.postgame.bus = { art: BUS_ART, chassis: null, restored: true, passenger: "bench" };
  await page.addInitScript(({ save, expansion }) => {
    if (sessionStorage.getItem("seasons-test-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(save));
    localStorage.setItem("ms.debug.seasons", "1");
    localStorage.setItem("ms.debug.seasons.month", "12");
    if (expansion) localStorage.setItem("ms.seasons.v1", JSON.stringify(expansion));
    sessionStorage.setItem("seasons-test-seeded", "1");
  }, { save, expansion: debug ? expansion : STALE_SAVE });
  await page.goto(`/?e2e=1&speed=3${debug ? "&debug=1" : ""}${!debug || (expansion && direct) ? "&scene=seasons" : ""}`);
}

async function continueTown(page: Page) {
  await page.locator("[data-test=continue]").click();
  await expect.poll(async () => (await state(page))?.waiting, ready("original town accepts input")).toBe("place");
}
async function atOriginalStop(page: Page) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(x, z);
    (document.activeElement as HTMLElement | null)?.blur();
  }, { x: BUS_STOP.x, z: 9.55 });
}
async function settledCamera(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.15 && engine.camLook.distanceTo(engine.goalLook) < 0.15;
  }), ready("camera settles")).toBe(true);
}
const dialogue = (page: Page) => page.locator(".dialogue:not(.hidden)");
async function nextLine(page: Page, line: string) {
  await expect(dialogue(page).locator(".en"), ready(`the dialogue reaches “${line}”`).message).toContainText(line, { timeout: READY_TIMEOUT });
  const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
  await expect(next, ready("the dialogue can advance").message).toBeVisible({ timeout: READY_TIMEOUT });
  await next.click();
}
/** Ren offers the finale with Yes / Not yet after the first manual launch. */
async function acceptFinale(page: Page) {
  const yes = page.locator("[data-test=summer-finale-yes]");
  const spoken = dialogue(page).locator(".en");
  await expect.poll(async () => await yes.isVisible() || (await spoken.count() > 0 && (await spoken.first().textContent())?.includes("Are you ready for the big fireworks?")),
    ready("Ren asks whether the child is ready for the big fireworks")).toBeTruthy();
  if (!(await yes.isVisible())) await nextLine(page, "Are you ready for the big fireworks?");
  await expect(yes, ready("Ren offers Yes").message).toBeVisible({ timeout: READY_TIMEOUT });
  await yes.click();
  await nextLine(page, "Let's watch the fireworks!");
}
async function answer(page: Page, text: string) {
  await expect(page.locator(".ask:not(.hidden)"), ready("the speaking prompt is open").message).toBeVisible({ timeout: READY_TIMEOUT });
  expect(await page.evaluate((text) => (window as unknown as TestWindow).__ms.say(text), text)).toBe(true);
}
/** A question is said aloud before its prompt (2026-12-13 fs7): advance that line when it is showing. */
async function spokenQuestion(page: Page, question: string) {
  const prompt = page.locator(".ask:not(.hidden) .q > span:not(.mini)");
  const spoken = dialogue(page).locator(".en");
  await expect.poll(async () => (await prompt.count() && (await prompt.first().textContent())?.includes(question)) ||
    (await spoken.count() && (await spoken.first().textContent())?.includes(question)),
  ready(`the question “${question}” is said or asked`)).toBeTruthy();
  if (await spoken.count() && (await spoken.first().textContent())?.includes(question)) await nextLine(page, question);
}
async function answerQuestion(page: Page, question: string, response: string | ((text: string) => string)) {
  // A prompt with no question (the child thanks Haru straight away, 2026-12-15 §10) shows only the model phrase.
  if (!question) {
    await expect(page.locator(".ask:not(.hidden) .q"), ready("the prompt has no question line").message).toBeHidden();
    await answer(page, typeof response === "string" ? response : response(""));
    return;
  }
  await spokenQuestion(page, question);
  const line = page.locator(".ask:not(.hidden) .q > span:not(.mini)");
  await expect(line, ready(`the prompt asks “${question}”`).message).toContainText(question, { timeout: READY_TIMEOUT });
  await answer(page, typeof response === "string" ? response : response(await line.evaluate((el) => el.firstChild?.textContent ?? "")));
}
async function idle(page: Page, camera?: "follow" | "townView") {
  await expect.poll(() => page.evaluate((camera) => {
    const { game, state } = (window as unknown as TestWindow).__ms;
    const s = state().seasons;
    return s?.stage === "town" && !game.seasons!.inputLocked && s.activity === null &&
      (camera ? s.camera === camera : s.camera === "follow" || s.camera === "busStop");
  }, camera), ready("Seasons exploration resumes")).toBe(true);
}
const persistedSeasons = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "null") as SeasonsSave);
const spring = async (page: Page) => (await state(page)).seasons?.stories.find((story) => story.id === "spring");
const summer = async (page: Page) => (await state(page)).seasons?.stories.find((story) => story.id === "summer");
const drawCanvas = (page: Page) => page.locator("[data-test=draw-canvas]");
const summerOffer = (page: Page) => page.locator("[data-test=seasons-summer-offer]");

async function placePlayer(page: Page, at: { x: number; z: number }) {
  await page.evaluate(({ x, z }) => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(x, z);
  }, at);
  await settledCamera(page);
}

/**
 * Taps a resident's request star and confirms the activity started (input locked). A resident on a routine
 * can walk between the star read and the tap, so the tap lands on the ground (2026-12-13: the farmer at the
 * strawberries turn, about 1 run in 2); then the player is placed again and the star tapped again, as a child would.
 */
async function clickRequest(page: Page, storyId: "spring" | "summer", stage: string, marker: string) {
  for (let attempt = 1; ; attempt++) {
    await tapRequest(page, storyId, stage, marker);
    const started = await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.inputLocked),
      { timeout: 6000 }).toBe(true).then(() => true, () => false);
    if (started || attempt === 3) return;
  }
}

async function tapRequest(page: Page, storyId: "spring" | "summer", stage: string, marker: string) {
  await idle(page);
  const story = storyId === "spring" ? spring : summer;
  await expect.poll(() => story(page), ready(`${storyId} reaches ${stage} with ${marker}'s request`)).toMatchObject({ stage, marker });
  const residentPosition = async () => (await state(page)).seasons?.[storyId]?.residents[marker];
  await expect.poll(residentPosition, ready(`${marker} is present in town`)).toMatchObject({ visible: true });
  const at = (await residentPosition())!;
  const near = storyId === "spring" ? { x: at.x, z: at.z + 1.7 } : await page.evaluate(({ x, z }) => {
    const { player, seasons } = (window as unknown as TestWindow).__ms.game;
    const { nav } = (seasons as unknown as { town: SeasonsTown }).town;
    return [[0, 1.7], [1.3, 1.1], [-1.3, 1.1], [1.7, 0], [-1.7, 0], [0, -1.7]]
      .map(([dx, dz]) => ({ x: x + dx, z: z + dz }))
      .find((point) => !nav.collides(point.x, point.z, player.radius));
  }, at);
  expect(near, ready(`there is walkable ground next to ${marker}`).message).toBeDefined();
  await placePlayer(page, near!);
  await expect.poll(async () => (await story(page))?.star, ready(`${marker}'s request star is in view`)).toBeTruthy();
  // Re-read the star each poll: the camera may still be easing after the player is placed (2026-12-13 race).
  // Click only once the star has stopped moving between two polls: a click while the camera still eased
  // landed on the ground beside Haru and walked the player into the strawberry beds (fs7 Tier 1).
  let star = { x: 0, y: 0 };
  let previous: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    const latest = (await story(page))?.star;
    if (!latest) return false;
    const settled = !!previous && Math.hypot(latest.x - previous.x, latest.y - previous.y) < 2;
    previous = latest;
    if (!settled) return false;
    star = latest;
    return page.evaluate(({ x, y }) => {
      const game = (window as unknown as TestWindow).__ms.game;
      return document.elementFromPoint(x, y) === game.engine.canvas && game.seasons!.hits(x, y);
    }, latest);
  }, ready("the request star can be clicked")).toBe(true);
  await page.mouse.click(star.x, star.y);
}

const clickSpringRequest = (page: Page, stage: string, marker: string) => clickRequest(page, "spring", stage, marker);
const clickSummerRequest = (page: Page, stage: string, marker: string) => clickRequest(page, "summer", stage, marker);

async function submitDrawing(page: Page, drawing: Drawing, label: string) {
  await expect(drawCanvas(page), ready(`the ${label} drawing surface is ready`).message).toBeVisible({ timeout: READY_TIMEOUT });
  await page.evaluate((art) => (window as unknown as TestWindow).__ms.drawStrokes(art), drawing);
}

/** Landscape mode (2026-12-13): river and bridge are drawn over the real 3D land, not on a panel. */
const riverCanvas = (page: Page) => page.locator("[data-test=landscape-river] [data-test=landscape-canvas]");
const bridgeMode = (page: Page) => page.locator("[data-test=landscape-bridge]");

/** Waits until the held camera has arrived, then projects world points (x, z on the ground) to the page. */
async function toScreen(page: Page, points: (readonly [number, number])[], height = 0) {
  await expect.poll(() => page.evaluate(() => {
    const engine = (window as unknown as TestWindow).__ms.game.engine as unknown as {
      camPos: { distanceTo(v: unknown): number }; goalPos: unknown; camLook: { distanceTo(v: unknown): number }; goalLook: unknown };
    return engine.camPos.distanceTo(engine.goalPos) < 0.05 && engine.camLook.distanceTo(engine.goalLook) < 0.05;
  }), ready("the landscape camera has settled")).toBe(true);
  return page.evaluate(({ points, height }) => {
    const camera = (window as unknown as TestWindow).__ms.game.engine.camera as unknown as {
      position: { constructor: new (x: number, y: number, z: number) => { project(c: unknown): { x: number; y: number } } } };
    const V = camera.position.constructor;
    return points.map(([x, z]) => {
      const v = new V(x, height, z).project(camera);
      return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight] as [number, number];
    });
  }, { points, height });
}

async function drag(page: Page, world: (readonly [number, number])[], steps = 4, height = 0) {
  const points = await toScreen(page, world, height);
  await page.mouse.move(...points[0]);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...point, { steps });
  await page.mouse.up();
}

/**
 * Paints the river onto the land with a real pointer drag: down from the hills along the designer
 * spine, then off to the east side. Done previews it on the land; OK accepts it.
 */
async function drawRiver(page: Page) {
  const canvas = riverCanvas(page);
  await expect(canvas, ready("the river landscape mode is open").message).toBeVisible({ timeout: READY_TIMEOUT });
  const points: (readonly [number, number])[] = RIVER_SPINE.filter(([x, z]) => x <= LAND.maxX && z >= LAND.minZ - 3);
  points.push([LAND.maxX + 2, -0.65]);
  await drag(page, points, 6);
  await page.locator("[data-test=landscape-done]").click();
  await expect(page.locator("[data-test=landscape-ok]"), ready("the painted river fits and is previewed").message).toBeVisible();
  await page.locator("[data-test=landscape-ok]").click();
  await expect(canvas, ready("landscape mode closes after OK").message).toBeHidden({ timeout: READY_TIMEOUT });
}

/**
 * The lake: one wide-brush outline loop east of the farm with a real pointer drag (the fit fills it),
 * Done previews the fitted lake on the land, then "Make the lake!" accepts it.
 */
async function paintLake(page: Page) {
  const mode = page.locator("[data-test=landscape-lake]");
  await expect(mode, ready("the lake landscape mode is open").message).toBeVisible({ timeout: READY_TIMEOUT });
  const loop = Array.from({ length: 41 }, (_, i) => {
    const a = i / 40 * Math.PI * 2;
    return [27.5 + Math.cos(a) * (5.5 + Math.sin(a * 3)), -16.8 + Math.sin(a) * 4.4] as const;
  });
  await drag(page, loop, 3);
  await page.locator("[data-test=landscape-done]").click();
  await expect(page.locator("[data-test=landscape-ok]"), ready("the painted lake fits and is previewed").message).toBeVisible();
  await page.locator("[data-test=landscape-ok]").click();
  await expect(mode, ready("landscape mode closes after the lake is accepted").message).toBeHidden({ timeout: READY_TIMEOUT });
}

/** The yukata designer: a cloth colour, two stamps on the template, Done. */
async function designYukata(page: Page) {
  const dialog = page.locator("[data-test=yukata-designer]");
  const canvas = dialog.locator("[data-test=yukata-canvas]");
  await expect(canvas, ready("the yukata designer is open").message).toBeVisible({ timeout: READY_TIMEOUT });
  const box = (await canvas.boundingBox())!;
  await dialog.locator("[data-test=yukata-cloth-pink]").click();
  for (const [motif, x, y] of [["star", 240, 175], ["flower", 375, 160]] as const) {
    await dialog.locator(`[data-test=yukata-stamp-${motif}]`).click();
    await page.mouse.click(box.x + x * box.width / 480, box.y + y * box.height / 600);
  }
  await expect(dialog).toHaveAttribute("data-paint-groups", "2");
  await dialog.locator("[data-test=yukata-done]").click();
  await expect(dialog).toHaveCount(0);
}

/**
 * Keep the offered crossing and draw a solid deck, undo the whole gesture, then redraw it.
 */
async function drawBridge(page: Page) {
  await expect(bridgeMode(page), ready("the bridge landscape mode is open").message).toBeVisible({ timeout: READY_TIMEOUT });
  await page.locator("[data-test=landscape-build-here]").click();
  await expect(page.locator("[data-test=landscape-ink-0]"), ready("the bridge drawing tools appear").message).toBeVisible();
  const site = await page.evaluate(() => {
    const spring = (window as unknown as { __ms: { game: { seasons: { town: { spring: {
      shape: { siteAt(s: number): { span: number; community: { x: number; z: number }; across: { x: number; z: number } } } } } } } } })
      .__ms.game.seasons.town.spring;
    const s = Number((document.querySelector("[data-test=landscape-bridge] [data-test=landscape-canvas]") as HTMLElement).dataset.s);
    return spring.shape.siteAt(s);
  });
  const deck = (along: number, side: number) => {
    const a = along - 0.8, c = side - 1.7;
    return [site.community.x - site.across.x * a - site.across.z * c, site.community.z - site.across.z * a + site.across.x * c] as const;
  };
  const len = site.span + 1.6;
  const canvas = bridgeMode(page).locator("[data-test=landscape-canvas]");
  await page.locator("[data-test=bridge-shape-tools] [data-test=shape-rectangle]").click();
  await page.locator("[data-test=bridge-shape-tools] [data-test=shape-filled]").click();
  const drawDeck = () => drag(page, [deck(0.1, 0.65), deck(len - 0.1, 2.75)], 12, 0.14); // DECK_Y: the actual ink plane
  await drawDeck();
  await expect(canvas).toHaveAttribute("data-gestures", "1");
  await page.locator("[data-test=landscape-undo]").click();
  await expect(canvas).toHaveAttribute("data-gestures", "0");
  await drawDeck();
  await expect(canvas).toHaveAttribute("data-gestures", "1");
  await page.locator("[data-test=landscape-done]").click();
  await expect(bridgeMode(page), ready("landscape mode closes after the bridge is drawn").message).toBeHidden({ timeout: READY_TIMEOUT });
}

async function testDrawnBridge(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const expansion = (window as unknown as TestWindow).__ms.game.seasons as unknown as BridgeHarness;
    return !expansion.inputLocked && expansion.town!.spring.bridgeTest.phase === "testing";
  }), ready("ordinary play is available for the bridge test")).toBe(true);
  await expect.poll(() => page.evaluate(() => ((window as unknown as TestWindow).__ms.game.seasons as unknown as BridgeHarness).town.spring.state().bridgeRoute?.length ?? 0),
    ready("the painted deck has a support route before attempting the crossing")).toBeGreaterThan(1);
  expect((await persistedSeasons(page)).geography.bridge).toMatchObject({ v: 3, verified: false });
  const target = await page.evaluate(() => {
    const { community, farm } = ((window as unknown as TestWindow).__ms.game.seasons as unknown as BridgeHarness).town.spring.spots().bridge!;
    const dx = farm.x - community.x, dz = farm.z - community.z, span = Math.hypot(dx, dz);
    return [farm.x + dx / span * 0.45, farm.z + dz / span * 0.45] as [number, number];
  });
  const [point] = await toScreen(page, [target]);
  await page.mouse.click(...point);
  await expect.poll(async () => (await persistedSeasons(page)).geography.bridge,
    { timeout: READY_TIMEOUT, message: "The player must verify the painted bridge by crossing it" }).toMatchObject({ v: 3, verified: true });
}

let turnFrame = 0;
async function finishSpringTurn(page: Page, stage: string, options: {
  drawings?: { label: string; drawing: Drawing }[];
  answers?: { question: string; response: string | ((text: string) => string) }[];
  choices?: string[];
  untilSummerOffer?: boolean;
  untilEatingGame?: boolean;
  bridge?: boolean;
} = {}) {
  const { drawings = [], answers = [], choices = [], untilSummerOffer = false, untilEatingGame = false, bridge = false } = options;
  let drawn = 0, answered = 0, bridged = 0;
  let chosen = 0;
  const lines: string[] = [];
  for (let step = 0; step < 35; step++) {
    let kind = "wait";
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    const ask = page.locator(".ask:not(.hidden)");
    const choice = choices[chosen] ? page.locator(`[data-test=${choices[chosen]}]`) : null;
    // Other activities name their buttons "Play! · …"; the picnic game ends on its own Continue.
    const game = page.getByRole("button", { name: /^(play|start|stop|continue)(!|$|\s·)/i })
      .or(page.locator("[data-test=eating-continue]")).filter({ visible: true }).first();
    await expect.poll(async () => {
      const active = await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.inputLocked);
      if (untilEatingGame ? await page.locator("[data-test=eating-game]").isVisible()
        : untilSummerOffer ? await summerOffer(page).isVisible() : !active && (await spring(page))?.stage === stage) kind = "done";
      else if (await choice?.isVisible()) kind = "choice";
      else if (await bridgeMode(page).isVisible()) kind = "bridge";
      else if (bridge && !active && await page.evaluate(() => ((window as unknown as TestWindow).__ms.game.seasons as unknown as BridgeHarness).town.spring.bridgeTest.phase === "testing")) kind = "bridge-test";
      else if (await drawCanvas(page).isVisible()) kind = "draw";
      else if (await ask.isVisible()) kind = "ask";
      else if (await next.isVisible()) kind = "next";
      else if (await game.isVisible()) kind = "game-next";
      else kind = "wait";
      return kind;
    }, ready(`the spring turn reaches its next interaction on the way to ${untilSummerOffer ? "the summer offer" : stage}`)).not.toBe("wait");
    switch (kind) {
      case "done":
        expect(drawn).toBe(drawings.length);
        expect(answered).toBe(answers.length);
        expect(chosen).toBe(choices.length);
        expect(bridged).toBe(bridge ? 1 : 0);
        return lines;
      case "draw": {
        const art = drawings[drawn++];
        expect(art, ready("this is the expected drawing request").message).toBeDefined();
        await submitDrawing(page, art.drawing, art.label);
        await expect(drawCanvas(page), ready(`the ${art.label} drawing closes after submitting`).message).toBeHidden({ timeout: READY_TIMEOUT });
        break;
      }
      case "ask": {
        const prompt = answers[answered++];
        expect(prompt, ready("this is the expected speaking prompt").message).toBeDefined();
        await answerQuestion(page, prompt.question, prompt.response);
        await expect(ask, ready("the speaking prompt closes after the answer").message).toBeHidden({ timeout: READY_TIMEOUT });
        break;
      }
      case "choice": await choice!.click(); chosen++; break;
      case "bridge":
        expect(bridge && bridged === 0, ready("this is the expected bridge landscape mode").message).toBe(true);
        await drawBridge(page); bridged++;
        break;
      case "bridge-test": await testDrawnBridge(page); break;
      case "game-next": await game.click(); break;
      case "next":
        lines.push(await dialogue(page).locator(".en").innerText());
        if (untilEatingGame && lines[lines.length - 1]?.includes("Look at the cherry blossoms!")) {
          expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.player.seated),
            "the child sits with the residents during the picnic dialogue").toBe(true);
          expect((await state(page)).seasons?.spring?.basket).toMatchObject({ holder: "picnic", count: 3 });
          await shot(page, "hanami-picnic");
        }
        // Evidence only (MS_SHOTS): one frame per spoken line, named by the stage it leads to.
        await shot(page, `turn-${stage}-${String(++turnFrame).padStart(3, "0")}`);
        await next.click();
        break;
    }
  }
  throw new Error(`HARNESS_PRECONDITION_FAILED - the spring turn did not return to exploration at ${stage}`);
}

async function openCalendarTravel(page: Page) {
  await hud(page).click();
  await nextLine(page, "What month do you want to go to?");
}

test("a non-debug load ignores the stale flag, scene URL and save, and the regular bus visit still runs", async ({ page }) => {
  const requests = seasonsRequests(page);
  await seed(page, false);
  await continueTown(page);
  const initial = await bus(page);
  expect(initial).toMatchObject({ phase: "gone", visible: false, door: 0, art: BUS_ART });
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.cast.sato.seated)).toBe(true);

  await atOriginalStop(page);
  await page.evaluate(() => (window as unknown as TestWindow).__ms.postgame.bus.soon());
  await expect.poll(async () => (await bus(page)).phase, ready("the bus starts its ordinary return visit")).toBe("arriving");
  expect(await bus(page)).toMatchObject({ visible: true, purpose: "pick", art: BUS_ART });
  let exchange: Awaited<ReturnType<typeof bus>> | undefined;
  await expect.poll(async () => {
    exchange = await bus(page);
    return exchange.phase;
  }, ready("the regular bus reaches the passenger exchange")).toBe("exchange");
  expect(exchange).toMatchObject({ door: 1, visible: true });
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.save.postgame.bus.passenger),
    ready("Mr. Sato completes his usual boarding")).toBe("away");
  await expect.poll(async () => (await bus(page)).phase, ready("the ordinary bus visit ends")).toBe("gone");
  expect(await bus(page)).toMatchObject({ visible: false, door: 0, art: BUS_ART });

  expect((await state(page)).seasons).toBeNull();
  await expect(hud(page)).toHaveCount(0);
  await expect(page.locator("[data-test=seasons-town-view]")).toHaveCount(0);
  expect(await persistedSeasons(page)).toEqual(STALE_SAVE);
  expect(requests).toEqual([]);
});


test("snow tracks follow steps and the bus, fill in, and clear in spring", async ({ page }) => {
  test.setTimeout(180_000);
  const expansion = seasonsDefaults(12);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.stories.spring = { stage: "river", done: false };
  expansion.weather = "snowflake";
  expansion.weatherDrawings.snowflake = artFromDrawing(snowflakeDrawing());
  // Enter by the real bus so the return journey can exercise its fitted wheels.
  await seed(page, true, expansion, false);
  await continueTown(page);
  await atOriginalStop(page);
  await expect.poll(async () => !!(await state(page)).seasons?.star, ready("the Seasons bus star appears")).toBe(true);
  const star = (await state(page)).seasons!.star!;
  await page.mouse.click(star.x, star.y);
  await idle(page);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0,
    ready("winter snow covers the ground")).toBeGreaterThan(0.6);
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(0, 5.5, Math.PI / 2);
  });
  await settledCamera(page);
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.player.walkTo(4, 5.5); });
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.player.position.x),
    ready("the player walks along the snowy road")).toBeGreaterThan(3.5);
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.player.moving),
    ready("the player finishes walking")).toBe(false);
  const prints = () => state(page).then((s) => s.seasons!.tracks!.recent.filter((p) =>
    p.kind === "foot" && p.x >= 0 && p.x <= 4.2 && Math.abs(p.z - 5.5) < 0.6));
  await expect.poll(async () => (await prints()).length, ready("footprints appear behind the player")).toBeGreaterThanOrEqual(3);
  const walked = await prints();
  for (let i = 1; i < walked.length; i++) {
    expect(walked[i].side).not.toBe(walked[i - 1].side);
    expect(walked[i].x).toBeGreaterThan(walked[i - 1].x);
    expect(Math.abs(walked[i].heading - Math.PI / 2)).toBeLessThan(0.4);
  }
  await shot(page, "footprints");
  const first = walked[0];
  await page.waitForTimeout(3000); // timed-mechanic: three seconds standing while snowfall fills older prints
  const standing = await prints();
  expect(standing.length).toBe(walked.length);
  const filled = standing.find((p) => p.x === first.x && p.z === first.z);
  expect(filled?.opacity).toBeLessThan(first.opacity);
  await shot(page, "footprints-filling");

  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.returnToOriginal(); });
  await expect.poll(async () => (await state(page)).seasons?.stage, ready("the return bus starts arriving")).toBe("boarding");
  await expect.poll(async () => (await state(page)).seasons?.tracks?.byKind.tyre ?? 0,
    ready("the moving bus leaves tyre tracks")).toBeGreaterThanOrEqual(4);
  const tyres = (await state(page)).seasons!.tracks!.recent.filter((p) => p.kind === "tyre");
  expect(new Set(tyres.map((p) => p.z.toFixed(2))).size).toBeGreaterThanOrEqual(2);
  await shot(page, "bus-tracks");
  await expect.poll(async () => (await state(page)).seasons?.stage, ready("the bus returns to the original town")).toBe("original");

  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.debugGo(); });
  await idle(page);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0,
    ready("snow covers the ground again on re-entry")).toBeGreaterThan(0.6);
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(0, 5.5, Math.PI / 2);
    void player.walkTo(3, 5.5);
  });
  await expect.poll(async () => (await state(page)).seasons?.tracks?.byKind.foot ?? 0,
    ready("winter footprints exist before the month change")).toBeGreaterThan(0);
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(4));
  await expect.poll(async () => (await state(page)).seasons?.tracks?.count,
    ready("spring clears the winter tracks")).toBe(0);
  expect((await state(page)).seasons?.season).toBe("spring");
});

test("the first bus visit starts in spring, then the river and bridge bring two residents", async ({ page }) => {
  test.setTimeout(240_000);
  await seed(page, true);
  await continueTown(page);
  await page.evaluate(() => {
    const game = (window as unknown as TestWindow).__ms.game;
    const original = game.say.bind(game);
    const lines: string[] = [];
    (window as unknown as { arrivalLines: string[] }).arrivalLines = lines;
    game.say = (...args) => { lines.push(args[1]); return original(...args); };
  });
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  await page.locator("[data-test=debug] .dbg-head").click();
  await atOriginalStop(page);
  await expect.poll(async () => (await state(page)).seasons?.star, ready("experimental bus star appears")).toBeTruthy();
  await shot(page, "bus-returned");
  const busStar = (await state(page)).seasons!.star!;
  await page.mouse.click(busStar.x, busStar.y);
  await nextLine(page, "Where do you want to go?");
  await answer(page, "I want to go to Four Seasons Town.");
  await nextLine(page, "Wow!");
  await nextLine(page, "There's hardly anything here!");
  expect(await page.evaluate(() => (window as unknown as { arrivalLines: string[] }).arrivalLines)).not.toContain("What month is it?");
  await idle(page);

  const arrived = (await state(page)).seasons!;
  expect(arrived).toMatchObject({ month: 3, visited: true, firstJourneyDone: true, allowedMonths: [3, 4, 5] });
  expect(arrived.stories.filter((story) => story.marker)).toMatchObject([{ id: "spring", stage: "river", marker: "spring-farmer" }]);
  await expect(page.locator("[data-test=objective] .en")).toHaveText("Talk to Haru!");
  expect(arrived.spring).toMatchObject({ signs: false, residents: {
    "spring-farmer": { visible: true }, "house-lot-1": { visible: false }, "house-lot-2": { visible: false }
  } });
  expect(arrived.town!.houses.every((lot) => !lot.built)).toBe(true);

  await openCalendarTravel(page);
  await expect(sentenceOption(page, "wantToGoToMarch"), ready("the spring travel choices are ready").message).toBeVisible();
  await expect(sentenceChoice(page, "wantToGoToJune")).toHaveCount(0);
  await answer(page, "I want to go to June.");
  await nextLine(page, "Let's finish spring first!");
  await idle(page);
  expect((await state(page)).seasons!.month).toBe(3);
  await overhead(page, "1-fresh");

  async function openRiver() {
    await clickSpringRequest(page, "river", "spring-farmer");
    for (const line of ["Hello!", "I'm a farmer.", "My plants need water.", "I want a river."]) await nextLine(page, line);
    await answerQuestion(page, "Can you make a river?", "Let's make a river!");
    await expect(riverCanvas(page), ready("the river landscape mode opens").message).toBeVisible({ timeout: READY_TIMEOUT });
  }
  await openRiver();
  await page.locator("[data-test=landscape-cancel]").click();
  await idle(page);
  expect(await spring(page)).toMatchObject({ stage: "river", done: false, marker: "spring-farmer" });
  expect((await persistedSeasons(page)).geography.river).toBeUndefined();

  await openRiver();
  // 2026-12-15 third pass regression: through the player's own "Make the river!" press, record every frame's camera,
  // fill phase and water front. The rush shot used to end during the trench carve (no front yet read as "done").
  await page.evaluate(() => {
    type V = { x: number; y: number; z: number; distanceTo(v: V): number };
    type W = { riverFillPhase: string; riverFront: number | null;
      riverShots(): { rush: { pos: V }; admire: { pos: V }; rushLens: number; at: number } | null };
    const ms = (window as unknown as { __ms: { game: { engine: { camPos: V }; seasons: { town: { spring: W } } } } }).__ms;
    const frames: { t: number; phase: string; front: number | null; shot: "rush" | "admire" | "other" }[] = [];
    let shots: ReturnType<W["riverShots"]> = null, t0 = 0;
    const tick = (now: number) => {
      const w = ms.game.seasons.town.spring;
      if (w.riverFillPhase !== "idle" || frames.length) {
        shots ??= w.riverShots();
        if (!t0) t0 = now;
        const cam = ms.game.engine.camPos;
        const shot = !shots ? "other" : cam.distanceTo(shots.rush.pos) < 0.3 ? "rush" : cam.distanceTo(shots.admire.pos) < 0.3 ? "admire" : "other";
        frames.push({ t: (now - t0) / 1000, phase: w.riverFillPhase, front: w.riverFront, shot });
      }
      if (!frames.length || frames[frames.length - 1].t < 14) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    (window as unknown as { __riverCine: unknown }).__riverCine = { frames, shots: () => shots && { rushLens: shots.rushLens, at: shots.at } };
  });
  await drawRiver(page);
  // Evidence only (MS_SHOTS): both shots of the real cinematic, a frame every ~0.25 s from the press.
  if (process.env.MS_SHOTS) for (let k = 0; k < 28; k++) {
    await shot(page, `river-cine-${String(k).padStart(2, "0")}`);
    await page.waitForTimeout(250); // timed-mechanic: evidence frame spacing
  }
  await expect.poll(() => page.evaluate(() => {
    const rec = (window as unknown as { __riverCine: { frames: { phase: string }[] } }).__riverCine;
    return rec.frames.some((f) => f.phase === "settling");
  }), ready("the river fill finishes").message).toBe(true);
  const cine = await page.evaluate(() => {
    const rec = (window as unknown as { __riverCine: { frames: { t: number; phase: string; front: number | null; shot: string }[]; shots(): { rushLens: number; at: number } } }).__riverCine;
    return { frames: rec.frames.slice(), ...rec.shots() };
  });
  const rush = cine.frames.filter((f) => f.shot === "rush"), firstAdmire = cine.frames.findIndex((f) => f.shot === "admire");
  // Shot 1 establishes the empty trench, then holds on the water coming at the lens.
  expect(rush.filter((f) => f.phase === "carving").length, "rush shot shows the dry trench being carved").toBeGreaterThan(20);
  expect(rush.filter((f) => f.phase === "filling").length, "rush shot shows the water coming").toBeGreaterThan(20);
  const lastRush = rush[rush.length - 1];
  expect(lastRush.front ?? 0, "shot 1 holds until the front is at the lens").toBeGreaterThan(cine.rushLens - 1.2);
  // Shot 2 picks up the same fill, still coming: it was not restarted and has not yet reached the two.
  expect(firstAdmire, "the cut to Haru and the child happens").toBeGreaterThan(0);
  const cut = cine.frames[firstAdmire];
  expect(cut.phase).toBe("filling");
  expect(cut.front!).toBeGreaterThanOrEqual(lastRush.front!);
  expect(cut.front!).toBeLessThan(cine.at);
  // 2026-12-14 fs10: the river cinematic flows straight into Haru's bridge request and the bridge drawing (no
  // second tap); after the verified crossing Haru crosses once and the residents arrive under the same lock.
  const [arrivalLines] = await Promise.all([
    finishSpringTurn(page, "houses", { bridge: true }),
    expect.poll(() => page.evaluate(() => {
      const { game, state } = (window as unknown as TestWindow).__ms;
      const bus = game.engine.scene.getObjectByName("drawn-bus");
      return bus?.visible && state().seasons?.spring?.stage === "arrivals";
    }), ready("the drawn bus returns for the residents during the arrivals stage")).toBe(true)
  ]);
  expect(arrivalLines).toContain("I like this river.");
  expect(arrivalLines).toContain("I want to live here!");
  for (const line of ["A river!", "Thank you!", "My farm is over there.", "Can you make a bridge?", "You did it!"]) {
    expect(arrivalLines.filter((said) => said === line), `"${line}" is said exactly once`).toHaveLength(1);
  }
  expect(arrivalLines).not.toContain("Let's try crossing the bridge again.");
  const riverSave = await persistedSeasons(page);
  expect(riverSave.creations["spring-river"]).toBeTruthy();
  expect(riverSave.geography.river).toMatchObject({ v: 2 });
  expect(riverSave.geography.river?.offsets).toHaveLength(96);
  const built = (await state(page)).seasons!;
  const houseSave = await persistedSeasons(page);
  expect(houseSave.creations["spring-bridge"]).toBeTruthy();
  expect(houseSave.geography.bridge).toMatchObject({ v: 3, s: expect.any(Number), verified: true });
  expect(built.spring).toMatchObject({ river: true, bridge: true, signs: true, residents: {
    "house-lot-1": { visible: true }, "house-lot-2": { visible: true }
  } });
  // Arrivals finish just after the verified crossing (2026-12-13 fs7): wait for Emi's request rather than one read.
  await expect.poll(async () => (await state(page)).seasons!.stories.filter((story) => story.marker), ready("Emi's house request appears"))
    .toMatchObject([{ id: "spring", stage: "houses", marker: "house-lot-1" }]);
  await overhead(page, "2-river-bridge");
  await expect(page.locator("[data-test=objective] .en")).toHaveText("Talk to Emi!");
  await shot(page, "river-bridge-arrivals");

  await page.reload();
  await continueTown(page);
  await page.locator("[data-test=debug] .dbg-head").click();
  await atOriginalStop(page);
  await expect.poll(async () => (await state(page)).seasons?.star, ready("the return bus is available after reload")).toBeTruthy();
  const recall = (await state(page)).seasons!.star!;
  await page.mouse.click(recall.x, recall.y);
  await idle(page);
  expect(await spring(page)).toMatchObject({ stage: "houses", marker: "house-lot-1" });
  expect((await state(page)).seasons!.spring).toMatchObject({ river: true, bridge: true, signs: true });
  expect(await persistedSeasons(page)).toEqual(houseSave);
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
});

test("teacher settings govern calendar travel and Town View returns after conversations and month changes", async ({ page }) => {
  test.setTimeout(180_000);
  const expansion = seasonsDefaults(12);
  expansion.teacher = { allowedSeasons: ["spring", "summer", "winter"], startingMonth: 4 };
  expansion.stories.spring = { stage: "river", done: false };
  expansion.creations["winter-mountain"] = artFromDrawing(mountainDrawing());
  expansion.seasonal.winter = { weather: "snowflake", visited: true };
  expansion.weatherDrawings.snowflake = artFromDrawing(snowflakeDrawing());
  await seed(page, true, expansion);
  const debugHeader = page.locator(".dbg-head");
  await debugHeader.click();
  await idle(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  expect((await state(page)).seasons).toMatchObject({ month: 4, season: "spring", weather: "sun" });

  await debugHeader.click();
  await page.locator("[data-test=seasons-allow-summer]").uncheck();
  await expect(page.locator("[data-test=seasons-starting-month]")).toHaveValue("4");
  expect((await persistedSeasons(page)).teacher).toMatchObject({ allowedSeasons: ["spring", "winter"], startingMonth: 4 });
  await debugHeader.click();

  const view = page.locator("[data-test=seasons-town-view]");
  await expect(view).toContainText("Town View");
  await expect(view).toContainText("まちを みる");
  await view.click();
  await idle(page, "townView");
  await settledCamera(page);
  await expect(view).toContainText("Return to Player");
  await expect(view).toContainText("もどる");
  await expect(view).toHaveAttribute("aria-pressed", "true");
  await expect.poll(async () => (await state(page)).seasons?.town?.mountain, ready("the saved mountain is built in spring"))
    .toMatchObject({ built: true, ok: true, rise: 1 });

  for (const [width, height] of [[1366, 768], [1280, 720], [1024, 768]]) {
    await page.setViewportSize({ width, height });
    // Town View is a high oblique overview since the spring redesign (2026-12-12): every lot, the farm,
    // the bus stop and the land's northern edge in frame, and the winter mountain beyond.
    const framing = await page.evaluate((points) => {
      const { engine } = (window as unknown as TestWindow).__ms.game;
      const { camera } = engine;
      const inFrame = (p: { x: number; y: number; z: number }) => Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) < 1;
      const mountain = engine.scene.getObjectByName("winter-mountain-landform") as Mesh;
      mountain.geometry.computeBoundingBox();
      const peak = mountain.geometry.boundingBox!.getCenter(camera.position.clone());
      peak.y = mountain.geometry.boundingBox!.max.y;
      mountain.localToWorld(peak).project(camera);
      return {
        outOfFrame: points.filter(([x, z]) => !inFrame(camera.position.clone().set(x, 0, z).project(camera))),
        mountainInFrame: inFrame(peak)
      };
    }, [...LOTS_V2.map(({ x, z }) => [x, z]), [FARM.minX, FARM.minZ], [FARM.maxX, FARM.maxZ], [SEASONS_BUS_STOP.x, SEASONS_BUS_STOP.z],
      [LAND.minX + 4, LAND.minZ], [LAND.maxX - 4, LAND.minZ]]);
    expect(framing.outOfFrame).toEqual([]);
    expect(framing.mountainInFrame).toBe(true);
    const bounds = await view.boundingBox();
    expect(bounds, ready("Town View control is visible")).not.toBeNull();
    expect(bounds!.height).toBeGreaterThanOrEqual(44);
    expect(bounds!.width).toBeGreaterThanOrEqual(44);
    expect(bounds!.x).toBeGreaterThan(width / 2);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    for (const control of ["settings", "seasons-hud", "seasons-weather-btn"]) {
      const other = await page.locator(`[data-test=${control}]`).boundingBox();
      expect(other, ready(`${control} is visible`)).not.toBeNull();
      expect(bounds!.x >= other!.x + other!.width || other!.x >= bounds!.x + bounds!.width ||
        bounds!.y >= other!.y + other!.height || other!.y >= bounds!.y + bounds!.height).toBe(true);
    }
    if (width === 1366) await shot(page, "town-view-button-1366");
  }
  await page.setViewportSize({ width: 1366, height: 768 });
  await shot(page, "town-view-spring-sun");
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.canWalk)).toBe(false);

  await openCalendarTravel(page);
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("calendar keeps Town View")).toBe("townView");
  await expect(sentenceOption(page, "wantToGoToJanuary"), ready("January appears in the tap fallback")).toBeVisible();
  await expect(sentenceChoice(page)).toHaveCount(6);
  await expect(sentenceChoice(page, "wantToGoToJuly")).toHaveCount(0);
  await answer(page, "I want to go to July.");
  await nextLine(page, "That season is closed today.");
  await idle(page, "townView");
  expect((await state(page)).seasons?.month).toBe(4);

  await openCalendarTravel(page);
  await expect(page.locator("[data-test=mic]")).toBeHidden();
  await answerSentence(page, "wantToGoToJanuary");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsSpring");
  await nextLine(page, "Winter is December, January and February. Try again!");
  await nextLine(page, "What season is it?");
  await expect(sentenceOption(page, "itsWinter"), ready("Calendar offers the right answer after the correction")).toBeVisible();
  await expect(sentenceChoice(page)).toHaveCount(0);
  await answerSentence(page, "itsWinter");
  await nextLine(page, "That's right! Let's go to January!");
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("January's travel cinematic starts")).toBe("cinematic");
  await nextLine(page, "Winter stories are coming soon!");
  await idle(page, "townView");
  await settledCamera(page);
  expect((await state(page)).seasons).toMatchObject({ month: 1, season: "winter", weather: "snowflake" });
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.mountainSnowParticles ?? 0,
    ready("snow particles reach the mountain in Town View")).toBeGreaterThan(0);
  const snowVersion = () => page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    const snow = engine.scene.getObjectByName("particles-mountain-snow") as Points;
    return (snow.geometry.getAttribute("position") as BufferAttribute).version;
  });
  const firstSnowFrame = await snowVersion();
  await expect.poll(snowVersion).toBeGreaterThan(firstSnowFrame);
  await shot(page, "town-view-winter-snow");
  await view.click();
  await idle(page);
  await settledCamera(page);
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.canWalk)).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
});

test("legacy houses are offered for reuse and the old ridge, tree and weather are kept", async ({ page }) => {
  test.setTimeout(120_000);
  const expansion = seasonsDefaults(12);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.mountains[0] = artFromDrawing(mountainDrawing());
  // House layers share one page, as in the designer; cropping each one loses their alignment.
  const pageArt = (drawing: Drawing) => ({ w: 255, h: 255, lw: 9,
    strokes: drawing.strokes.map((stroke) => ({ c: stroke.color, p: stroke.points.flat() })) });
  expansion.houses[0] = { parts: Object.fromEntries(Object.entries(houseLayers()).map(([key, drawing]) => [key, pageArt(drawing)])), params: {}, floors: 1 };
  expansion.trees[0].winter = artFromDrawing(bareTreeDrawing());
  expansion.weatherDrawings.sun = artFromDrawing(sunDrawing());
  await seed(page, true, expansion);
  await nextLine(page, "Wow!");
  await nextLine(page, "There's hardly anything here!");
  await idle(page);
  const restored = (await state(page)).seasons!;
  expect(restored).toMatchObject({ month: 3, season: "spring" });
  expect(restored.town?.ridges[0].built).toBe(true);
  expect(restored.town?.houses.every((lot) => !lot.built)).toBe(true);
  expect(restored.spring).toMatchObject({ signs: false });
  expect((await persistedSeasons(page)).legacyHouses?.[0]).toEqual(expansion.houses[0]);
  await page.locator("[data-test=debug] .dbg-head").click();
  await page.locator("[data-test=seasons-weather-btn]").click();
  await page.locator("[data-test=seasons-weather-sun]").click();
  await nextLine(page, "What weather do you want?");
  await answer(page, "I want a sunny day.");
  await idle(page);
  expect((await state(page)).seasons?.weather).toBe("sun");
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(12));
  await expect(hud(page), ready("winter is active").message).toContainText("December");
  // Legacy tree spots are not part of the countryside layout (2026-12-12); their drawings stay in the save.
  expect(Object.keys((await persistedSeasons(page)).trees?.[0] ?? {}).length).toBeGreaterThan(0);
  await page.evaluate(() => {
    const seasons = (window as unknown as TestWindow).__ms.game.seasons!;
    seasons.debugSetMonth(3);
    seasons.debugSetStoryStage("spring", "houses");
  });
  await clickSpringRequest(page, "houses", "house-lot-1");
  await nextLine(page, "I want a house.");
  await nextLine(page, "I want to live here.");
  await answerQuestion(page, "Can you make a house?", "Let's make a house!");
  const reuse = page.locator("[data-test=spring-house-reuse]");
  await expect(reuse, ready("the old house drawing is offered").message).toBeVisible({ timeout: READY_TIMEOUT });
  await reuse.click();
  const preview = page.locator("[data-test=seasons-house-preview]");
  await expect(preview, ready("the archived layers open in the house preview").message).toBeVisible({ timeout: READY_TIMEOUT });
  await page.locator("[data-test=toy-menu-done]").click();
  await idle(page);
  expect((await persistedSeasons(page)).legacyHouses?.[0]).toEqual(expansion.houses[0]);
  expect((await persistedSeasons(page)).houses[0]).toBeNull();
});

test.describe("spring residential lots", () => {
  test.use({ hasTouch: true });

  test("tap the sale sign, build and move in, keep the house through winter and cancel renovation", async ({ page }) => {
    test.setTimeout(240_000);
    const expansion = seasonsDefaults(4);
    expansion.visited = expansion.firstJourneyDone = true;
    expansion.stories.spring = { stage: "river", done: false };
    expansion.weatherDrawings.snowflake = artFromDrawing(snowflakeDrawing());
    await seed(page, true, expansion);
    await idle(page);
    const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
    await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetStoryStage("spring", "houses"));
    await expect.poll(() => spring(page), ready("the first residential request is active")).toMatchObject({ stage: "houses", marker: "house-lot-1" });
    const lot = async () => (await state(page)).seasons!.town!.houses[0];
    const designer = async () => (await state(page)).seasons!.houseDesigner;
    async function faceLot() {
      const plot = await page.evaluate(() => {
        const { engine } = (window as unknown as TestWindow).__ms.game;
        const root = engine.scene.getObjectByName("seasons-land-for-sale-0");
        return root ? { x: root.position.x, z: root.position.z + 2.6 } : null;
      });
      expect(plot, ready("the lot has a world position").message).not.toBeNull();
      await placePlayer(page, plot!);
      // The follow goal is updated on the next frame after place(), so the previous
      // goal can still look settled immediately after teleporting the player.
      await expect.poll(async () => {
        const goal = await page.evaluate(() => {
          const { engine } = (window as unknown as TestWindow).__ms.game;
          return { x: engine.goalLook.x, z: engine.goalLook.z };
        });
        return followsPlayer(goal, plot!);
      },
      ready("the follow camera targets the player at the lot")).toBe(true);
      await settledCamera(page);
      await expect.poll(async () => (await state(page)).seasons?.houseTargets[0], ready("the lot target is in view")).toBeTruthy();
      const target = (await state(page)).seasons!.houseTargets[0]!;
      if (!(await lot()).built) await expect.poll(() => page.evaluate(({ x, y }) => {
        const { engine } = (window as unknown as TestWindow).__ms.game;
        const root = engine.scene.getObjectByName("seasons-land-for-sale-0");
        return !!root && document.elementFromPoint(x, y) === engine.canvas && !!engine.pick(x, y, [root]);
      }, target), ready("the lot target reaches the sign on the scene canvas")).toBe(true);
      return target;
    }

    const sale = await faceLot();
    expect(await lot()).toMatchObject({ built: false, sign: true });
    expect(await page.evaluate(() => {
      const { engine } = (window as unknown as TestWindow).__ms.game;
      return { sign: engine.scene.getObjectByName("seasons-land-for-sale-0")?.visible,
        house: !!engine.scene.getObjectByName("seasons-house-0") };
    })).toEqual({ sign: true, house: false });
    await shot(page, "house-sale-lot");
    await page.touchscreen.tap(sale.x, sale.y);
    await expect.poll(async () => (await state(page)).seasons?.activity, ready("tapping the sale sign starts the approach")).toBe("house-lot-1");
    await nextLine(page, "I want a house.");
    await nextLine(page, "I want to live here.");
    await answerQuestion(page, "Can you make a house?", "Let's make a house!");

    const floors = page.locator("[data-test=seasons-house-floors-3]");
    await expect(floors, ready("the floor choice is ready").message).toBeVisible({ timeout: READY_TIMEOUT });
    await floors.click();

    const drag = async (x1: number, y1: number, x2: number, y2: number) => {
      const box = (await page.locator("[data-test=draw-canvas]").boundingBox())!;
      await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * x2, box.y + box.height * y2, { steps: 8 });
      await page.mouse.up();
    };
    for (const [index, part] of ["walls", "roof", "door", "windows"].entries()) {
      await expect.poll(async () => (await designer())?.step, ready(`the ${part} drawing stage opens`)).toBe(part);
      await expect(page.locator("[data-test=draw-canvas]"), ready(`the ${part} canvas is ready`)).toBeVisible();
      expect((await designer())!.guideLayers).toBe(index);
      await shot(page, `house-${part}`);
      if (part === "walls") {
        await page.locator("[data-test=shape-rectangle]").click();
        await page.locator("[data-test=shape-filled]").click();
        await drag(.18, .32, .82, .88);
      } else if (part === "roof") {
        await page.locator("[data-test=shape-triangle]").click();
        await drag(.15, .08, .85, .32);
      } else if (part === "door") {
        await page.locator("[data-test=shape-rectangle]").click();
        await drag(.43, .58, .57, .88);
      } else {
        await page.locator("[data-test=shape-square]").click();
        await drag(.25, .40, .36, .51);
        await page.locator("[data-test=shape-circle]").click();
        await drag(.64, .40, .75, .51);
        await page.locator("[data-test=shape-pen]").click();
        await drag(.28, .45, .33, .45);
        await page.locator("[data-test=draw-undo]").click();
      }
      await shot(page, `house-${part}-drawn`);
      await page.locator("[data-test=draw-finish]").click();
    }

    const preview = page.locator("[data-test=seasons-house-preview]");
    await expect(preview, ready("the open roof and other layers reach the 3D preview")).toBeVisible();
    const angle = (await designer())!.angle;
    await preview.press("ArrowRight");
    await expect.poll(async () => (await designer())?.angle).toBeGreaterThan(angle);
    await shot(page, "house-preview");
    await page.locator("[data-test=seasons-house-build]").click();
    await expect.poll(async () => (await lot()).built, ready("the confirmed model appears on the lot")).toBe(true);
    expect((await lot()).sign).toBe(false);
    const savedHouse = (await persistedSeasons(page)).houses[0];
    expect(savedHouse?.floors).toBe(3);
    expect((await lot()).size!.h).toBeGreaterThan(6.9);
    expect(savedHouse?.parts.roof).toBeTruthy();
    await expect.poll(async () => {
      const { door, resident } = await lot();
      return door > 0 && (resident.phase === "at-door" || resident.phase === "entering");
    }, { ...ready("the resident reaches the opening door"), intervals: [50] }).toBe(true);
    await shot(page, "house-resident-at-door");
    await expect.poll(async () => (await lot()).resident, ready("the resident completes both door crossings"))
      .toMatchObject({ entries: 1, exits: 1, phase: "outside" });
    await idle(page);
    expect(await lot()).toMatchObject({ built: true, rise: 1, snow: 0, glow: false, windowsOpen: true });
    await faceLot();
    await shot(page, "house-spring");

    await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(12));
    await expect(hud(page), ready("December is active")).toContainText("December");
    await page.locator("[data-test=seasons-weather-btn]").click();
    await page.locator("[data-test=seasons-weather-snowflake]").click();
    await nextLine(page, "What weather do you want?");
    await answer(page, "I want snow.");
    await idle(page);
    await expect.poll(async () => (await lot()).snow, ready("snow is accumulating on the house")).toBeGreaterThanOrEqual(0.1875);
    expect(await lot()).toMatchObject({ built: true, sign: false, glow: true, windowsOpen: false });
    expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.engine.scene
      .getObjectByName("seasons-house-0")?.getObjectByName("house-roof-snow")?.visible)).toBe(true);
    await faceLot();
    await shot(page, "house-winter-glow");

    await page.reload();
    await idle(page);
    expect((await persistedSeasons(page)).houses[0]).toEqual(savedHouse);
    expect(await lot()).toMatchObject({ built: true, sign: false, glow: true });
    const built = await faceLot();
    await page.mouse.click(built.x, built.y);
    const change = page.locator("[data-test=seasons-house-change]");
    await expect(change, ready("approaching the built lot offers renovation")).toBeVisible();
    await change.click();
    await expect(preview, ready("renovation starts from the saved house")).toBeVisible();
    expect((await lot()).built).toBe(true);
    await page.locator("[data-test=toy-menu-done]").click();
    await idle(page);
    expect((await persistedSeasons(page)).houses[0]).toEqual(savedHouse);
    expect(await lot()).toMatchObject({ built: true, sign: false });
    expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
  });
});

test("January's skier creates a permanent mountain, then snow gradually covers town and melts in spring", async ({ page }) => {
  test.setTimeout(240_000);
  const expansion = seasonsDefaults(1);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.stories.spring = { stage: "river", done: false };
  await seed(page, true, expansion);
  await idle(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  await page.evaluate(() => {
    const { player } = (window as unknown as TestWindow).__ms.game;
    player.stop(); player.place(-2, -14.2);
  });
  await settledCamera(page);
  const winterStory = async () => (await state(page)).seasons!.stories.find((story) => story.id === "winter-ski")!;
  await expect.poll(async () => !!(await winterStory()).star, ready("Kai's waiting winter request is in view")).toBe(true);
  expect(await winterStory()).toMatchObject({ stage: "mountain", done: false, marker: "kai" });
  const kai = (await winterStory()).star!;
  await page.mouse.click(kai.x, kai.y);
  await spokenQuestion(page, "I want to go skiing, but there is no mountain!");
  await expect(page.locator(".ask:not(.hidden)")).toContainText("I want to go skiing, but there is no mountain!", { timeout: READY_TIMEOUT });
  await answer(page, "Yes, let's!");
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen),
    ready("the skier's strict mountain drawing opens")).toBe(true);
  // Both drawings are also checked against the real recognition model in testArt.test.ts.
  await page.evaluate((drawing) => (window as unknown as TestWindow).__ms.drawStrokes(drawing), mountainDrawing());
  // The rise lasts under a second at speed=3: poll quickly and catch it part-way (it must animate, not appear).
  await expect.poll(async () => {
    const m = (await state(page)).seasons?.town?.mountain;
    return !!m && "ok" in m && m.built && m.ok && m.rise > 0 && m.rise < 1;
  }, { ...ready("the mountain is seen part-way through its rise"), intervals: [40] }).toBe(true);
  expect((await state(page)).seasons?.camera).toBe("cinematic");
  await expect.poll(async () => (await state(page)).seasons?.town?.mountain.rise, ready("the mountain finishes its rise")).toBe(1);
  await shot(page, "mountain-rising");
  await spokenQuestion(page, "A mountain! Thank you!");
  await expect(page.locator(".ask:not(.hidden)")).toContainText("A mountain! Thank you!", { timeout: READY_TIMEOUT });
  expect((await state(page)).seasons!.town!.mountain).toMatchObject({
    built: true, ok: true, rise: 1, height: expect.any(Number), width: expect.any(Number)
  });
  const mountain = (await state(page)).seasons!.town!.mountain;
  expect("height" in mountain && mountain.height).toBeGreaterThanOrEqual(16);
  expect("width" in mountain && mountain.width).toBeGreaterThanOrEqual(34);
  const mountainArt = (await persistedSeasons(page)).creations["winter-mountain"];
  expect(mountainArt).toBeTruthy();
  expect((await persistedSeasons(page)).mountains).toEqual([null, null, null]);
  await answer(page, "You're welcome!");
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.draw.isOpen),
    ready("the snowflake drawing opens")).toBe(true);
  await page.evaluate((drawing) => (window as unknown as TestWindow).__ms.drawStrokes(drawing), snowflakeDrawing());
  await spokenQuestion(page, "There is no snow. I want snow! I want to go skiing.");
  await expect(page.locator(".ask:not(.hidden)")).toContainText("There is no snow. I want snow! I want to go skiing.", { timeout: READY_TIMEOUT });
  await answer(page, "I want snow.");
  await expect.poll(async () => (await state(page)).seasons?.camera, ready("the snowy mountain cinematic starts")).toBe("cinematic");
  const firstSnow = (await state(page)).seasons!.weatherState!.snowCoverage;
  expect(firstSnow).toBeLessThan(0.9);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowParticles ?? 0,
    ready("snow falls over the town")).toBeGreaterThan(0);
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.mountainSnowParticles ?? 0,
    ready("snow also falls over the mountain")).toBeGreaterThan(0);
  await spokenQuestion(page, "Now I can ski! Thank you!");
  await expect(page.locator(".ask:not(.hidden)")).toContainText("Now I can ski! Thank you!", { timeout: READY_TIMEOUT });
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage ?? 0,
    ready("snow accumulates gradually after it begins falling")).toBeGreaterThan(Math.max(0.5, firstSnow + 0.1));
  await shot(page, "snow");
  await answer(page, "You can ski in winter.");
  await idle(page);
  await settledCamera(page);
  await shot(page, "winter-follow");
  expect(await winterStory()).toMatchObject({ stage: "complete", done: true, marker: null });
  expect((await persistedSeasons(page)).weatherDrawings.snowflake).toBeTruthy();
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.engine.scene.getObjectByName("winter-skier-skis")?.visible)).toBe(true);
  const skier = await page.evaluate(() => {
    const { engine } = (window as unknown as TestWindow).__ms.game;
    const root = engine.scene.getObjectByName("seasons-resident-kai")!;
    return engine.toScreen(root.position.clone().setY(1.1))!;
  });
  expect(skier.x).toBeGreaterThan(0);
  expect(skier.x).toBeLessThan(1366);
  expect(skier.y).toBeGreaterThan(0);
  expect(skier.y).toBeLessThan(768);
  await page.mouse.click(skier.x, skier.y);
  await spokenQuestion(page, "The ski area is coming soon!");
  await expect(page.locator(".ask:not(.hidden)")).toContainText("The ski area is coming soon!", { timeout: READY_TIMEOUT });
  await answer(page, "Yes, let's!");
  await idle(page);

  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(4));
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ month: 4, season: "spring", weather: "sun" });
  await expect.poll(async () => (await state(page)).seasons?.weatherState?.snowCoverage,
    ready("spring melts the temporary snow cover")).toBe(0);
  expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  for (const month of [7, 10, 4]) {
    await page.evaluate((month) => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(month), month);
    expect((await state(page)).seasons!.town!.mountain).toMatchObject({ built: true, ok: true, rise: 1 });
    expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  }

  // Returning disposes the Seasons scene. Revisit must rebuild the same permanent creation.
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.returnToOriginal(); });
  await expect.poll(async () => (await state(page)).seasons?.stage, ready("return to the original town finishes")).toBe("original");
  await expect.poll(() => page.evaluate(() => {
    const game = (window as unknown as TestWindow).__ms.game;
    return game.canWalk && !game.seasons!.inputLocked;
  }), ready("the original town accepts a new visit")).toBe(true);
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.seasons!.debugGo(); });
  await idle(page);
  expect((await state(page)).seasons!.town!.mountain).toMatchObject({ built: true, ok: true, rise: 1 });
  expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  expect((await state(page)).seasons?.stories.find((story) => story.id === "winter-ski")).toMatchObject({ done: true, marker: null });
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);

  await page.reload();
  await idle(page);
  expect((await state(page)).seasons!.town!.mountain).toMatchObject({ built: true, ok: true, rise: 1 });
  expect((await persistedSeasons(page)).creations["winter-mountain"]).toEqual(mountainArt);
  expect((await state(page)).seasons).toMatchObject({ month: 4, season: "spring" });
});

test("building the second house with the player on its plot resumes spring exploration", async ({ page }) => {
  test.setTimeout(240_000);
  const expansion = seasonsDefaults(4);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.stories.spring = { stage: "houses", done: false };
  expansion.geography.river = { v: 1, offsets: Array(48).fill(0) };
  expansion.geography.bridge = { v: 1, rise: 0.2 };
  expansion.creations["spring-river"] = artFromDrawing({ strokes: [{ color: "#1e88e5", points: [[125, 10], [130, 85], [138, 156], [190, 183], [248, 184]] }] });
  expansion.creations["spring-bridge"] = artFromDrawing({ strokes: [{ color: "#8d6e63", points: [[18, 103], [64, 80], [118, 69],
    [179, 77], [238, 103], [238, 138], [179, 110], [118, 103], [64, 112], [18, 138], [18, 103]] }] });
  await seed(page, true, expansion);
  await idle(page);

  for (const [index, marker] of ["house-lot-1", "house-lot-2"].entries()) {
    if (index === 0) await clickSpringRequest(page, "houses", marker);
    else {
      await expect.poll(() => spring(page), ready("Ren's house request is active")).toMatchObject({ stage: "houses", marker });
      const plot = await page.evaluate(() => {
        const { town } = (window as unknown as TestWindow).__ms.game.seasons as unknown as { town: SeasonsTown };
        const lot = town.lots.slots[1], approach = lot.approach;
        return { x: approach.x + (lot.x - approach.x) * 0.55, z: approach.z + (lot.z - approach.z) * 0.55 };
      });
      await placePlayer(page, plot);
      let previous: { x: number; y: number } | null = null;
      let star = { x: 0, y: 0 };
      await expect.poll(async () => {
        const current = (await spring(page))?.star;
        if (!current) return false;
        const settled = previous && Math.hypot(current.x - previous.x, current.y - previous.y) < 2;
        previous = current;
        if (!settled) return false;
        star = current;
        return page.evaluate(({ x, y }) => {
          const game = (window as unknown as TestWindow).__ms.game;
          return document.elementFromPoint(x, y) === game.engine.canvas && game.seasons!.hits(x, y);
        }, current);
      }, ready("Ren's star is clickable from the plot")).toBe(true);
      await page.mouse.click(star.x, star.y);
    }
    await nextLine(page, "I want a house.");
    await nextLine(page, "I want to live here.");
    await answerQuestion(page, "Can you make a house?", "Let's make a house!");
    const floors = page.locator("[data-test=seasons-house-floors-1]");
    await expect(floors).toBeVisible({ timeout: READY_TIMEOUT });
    await floors.click();
    for (const [part, drawing] of Object.entries(houseLayers())) {
      await expect.poll(async () => (await state(page)).seasons?.houseDesigner?.step, ready(`the ${part} layer opens`)).toBe(part);
      await submitDrawing(page, drawing, part);
    }
    await page.locator("[data-test=seasons-house-build]").click();
    if (index === 0) await idle(page);
  }

  await expect.poll(() => page.evaluate(() => {
    const { game, state } = (window as unknown as TestWindow).__ms;
    const s = state().seasons;
    return s?.stage === "town" && !game.seasons!.inputLocked && s.activity === null && s.camera === "follow";
  }), { timeout: 60_000, message: "exploration resumes after the second house" }).toBe(true);
  await expect.poll(() => spring(page), ready("Emi's riverbank request appears")).toMatchObject({ stage: "sakura", marker: "house-lot-1" });
  await expect(page.locator("[data-test=objective] .en")).toHaveText("Talk to Emi by the river!");
  await overhead(page, "3-two-houses-v1-river");
  // 2026-12-15 sixth pass: only Emi gathers at the river (Ren keeps to house life until the picnic set-up).
  await expect.poll(async () => {
    const { residents, riverbank } = (await state(page)).seasons!.spring!;
    return Math.hypot(residents["house-lot-1"].x - riverbank[0].x, residents["house-lot-1"].z - riverbank[0].z);
  }, ready("Emi reaches her riverbank place")).toBeLessThan(1.5);
  const before = await page.evaluate(() => {
    const { x, z } = (window as unknown as TestWindow).__ms.game.player.position;
    return { x, z };
  });
  await page.keyboard.down("ArrowDown");
  await expect.poll(() => page.evaluate(({ x, z }) => {
    const p = (window as unknown as TestWindow).__ms.game.player.position;
    return Math.hypot(p.x - x, p.z - z);
  }, before), ready("the player can move again")).toBeGreaterThan(0.1);
  await page.keyboard.up("ArrowDown");
});

test("a save left at the bridge stage with a verified bridge finishes Haru's crossing and the arrival without a tap", async ({ page }) => {
  // 2026-12-14 fs10 regression: Haru's walk used to fail after the child's verified crossing, the stage stuck at
  // "bridge", and a tap on Haru asked the child to cross again.
  test.setTimeout(180_000);
  const expansion = seasonsDefaults(4);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.stories.spring = { stage: "bridge", done: false };
  expansion.geography.river = { v: 1, offsets: Array(48).fill(0) };
  expansion.geography.bridge = { v: 1, rise: 0.2 };
  expansion.creations["spring-river"] = artFromDrawing({ strokes: [{ color: "#1e88e5", points: [[125, 10], [130, 85], [138, 156], [190, 183], [248, 184]] }] });
  expansion.creations["spring-bridge"] = artFromDrawing({ strokes: [{ color: "#8d6e63", points: [[18, 103], [64, 80], [118, 69],
    [179, 77], [238, 103], [238, 138], [179, 110], [118, 103], [64, 112], [18, 138], [18, 103]] }] });
  await seed(page, true, expansion);
  const lines = await finishSpringTurn(page, "houses");
  expect(lines).not.toContain("Let's try crossing the bridge again.");
  expect(lines).toContain("I want to live here!");
  expect((await persistedSeasons(page)).stories.spring?.data).toMatchObject({ arrivalBus: true, residentsArrived: true });
  await expect.poll(() => spring(page), ready("Emi's house request appears")).toMatchObject({ stage: "houses", marker: "house-lot-1" });
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.inputLocked)).toBe(false);
});

test("two houses lead to a riverside picnic and both paths into summer", async ({ page }) => {
  // The whole spring chain, including one real 45–60 s picnic game round.
  test.setTimeout(480_000);
  const expansion = seasonsDefaults(4);
  expansion.visited = expansion.firstJourneyDone = true;
  expansion.stories.spring = { stage: "houses", done: false };
  expansion.geography.river = { v: 1, offsets: Array(48).fill(0) };
  expansion.geography.bridge = { v: 1, rise: 0.2 };
  expansion.creations["spring-river"] = artFromDrawing({ strokes: [{ color: "#1e88e5", points: [[125, 10], [130, 85], [138, 156], [190, 183], [248, 184]] }] });
  // A legacy (v1) side-view bridge drawing: this chain also covers loading older spring saves.
  expansion.creations["spring-bridge"] = artFromDrawing({ strokes: [{ color: "#8d6e63", points: [[18, 103], [64, 80], [118, 69],
    [179, 77], [238, 103], [238, 138], [179, 110], [118, 103], [64, 112], [18, 138], [18, 103]] }] });
  expansion.creations["hanami-sakura"] = artFromDrawing(treeDrawing("#e91e63"));
  expansion.weatherDrawings.sun = artFromDrawing(sunDrawing());
  await seed(page, true, expansion);
  await idle(page);
  const originalSave = await page.evaluate(() => localStorage.getItem("ms.save.v1"));

  for (const [index, marker] of ["house-lot-1", "house-lot-2"].entries()) {
    await clickSpringRequest(page, "houses", marker);
    await nextLine(page, "I want a house.");
    await nextLine(page, "I want to live here.");
    await answerQuestion(page, "Can you make a house?", "Let's make a house!");
    const floors = page.locator("[data-test=seasons-house-floors-1]");
    await expect(floors, ready("the floor choice is ready").message).toBeVisible({ timeout: READY_TIMEOUT });
    await floors.click();
    for (const [part, drawing] of Object.entries(houseLayers())) {
      await expect.poll(async () => (await state(page)).seasons?.houseDesigner?.step,
        ready(`the house designer opens the ${part} layer`)).toBe(part);
      await submitDrawing(page, drawing, part);
    }
    const build = page.locator("[data-test=seasons-house-build]");
    await expect(build, ready("the four drawn layers are ready to build").message).toBeVisible({ timeout: READY_TIMEOUT });
    await build.click();
    await idle(page);
    const houses = (await state(page)).seasons!.town!.houses;
    expect(houses[index]).toMatchObject({ built: true, sign: false });
    expect(houses.slice(index + 1).every((lot) => !lot.built && lot.sign)).toBe(true);
    expect((await persistedSeasons(page)).houses[index]?.parts.windows).toBeTruthy();
  }

  async function checkRiverbankRequest() {
    await idle(page);
    await expect.poll(() => spring(page), ready("the gathering finishes and Emi's riverbank request becomes available"))
      .toMatchObject({ stage: "sakura", done: false, marker: "house-lot-1" });
    await expect(page.locator("[data-test=objective] .en")).toHaveText("Talk to Emi by the river!");
    // Emi walks from her (moved, 2026-12-13 fs7) house to the river; Ren is not required there (2026-12-15 sixth pass).
    await expect.poll(async () => {
      const { residents, riverbank } = (await state(page)).seasons!.spring!;
      return Math.hypot(residents["house-lot-1"].x - riverbank[0].x, residents["house-lot-1"].z - riverbank[0].z);
    }, ready("Emi reaches the riverbank")).toBeLessThan(1.5);
    const { residents } = (await state(page)).seasons!.spring!;
    expect(residents["house-lot-1"]).toMatchObject({ visible: true, reachable: true, pinned: true });
  }
  await checkRiverbankRequest();
  await page.reload();
  await checkRiverbankRequest();

  await clickSpringRequest(page, "sakura", "house-lot-1");
  // 2026-12-15 §8: "What season is April?" — a wrong season only asks again, then the child says "It's spring."
  const sakuraLines = await finishSpringTurn(page, "strawberries", {
    choices: ["spring-season-summer", "spring-season-spring", "spring-sakura-reuse"],
    answers: [{ question: "What season is April?", response: "It's spring." }]
  });
  expect(sakuraLines).toEqual(expect.arrayContaining(["It's April!", "That's right!", "I like cherry blossoms.", "I want to see cherry blossoms.", "Let's have a picnic!"]));
  expect(sakuraLines).not.toContain("It's spring!");
  const grove = await persistedSeasons(page);
  expect(grove.creations["spring-sakura"]).toEqual(expansion.creations["hanami-sakura"]);
  expect(grove.creations["hanami-sakura"]).toEqual(expansion.creations["hanami-sakura"]);

  await clickSpringRequest(page, "strawberries", "spring-farmer");
  const harvestLines = await finishSpringTurn(page, "hungry", {
    drawings: [{ label: "strawberry", drawing: strawberryDrawing() }],
    answers: [
      { question: "How many strawberries?", response: (text) => {
        expect(text.trim()).toBe("How many strawberries?");
        return "Three, please.";
      } },
      { question: "", response: "Thank you!" }
    ]
  });
  expect(harvestLines).toContain("Here you are!");
  expect(harvestLines).not.toContain("What do you say?");
  expect(harvestLines).toContain("You're welcome!");
  const harvest = await persistedSeasons(page);
  expect(harvest.creations["spring-strawberry"]).toBeTruthy();
  expect(harvest.stories.spring.data).toMatchObject({ irrigated: true, harvestCount: 3, handedOver: true });
  expect((await state(page)).seasons).toMatchObject({ weather: "sun", spring: {
    strawberries: { growth: 1, picked: 1 }, basket: { count: 3 }
  } });
  await shot(page, "spring-harvest");

  const candidates = [sunDrawing(), exampleFor("chair"), exampleFor("elephant"), exampleFor("panda")]
    .filter((drawing): drawing is Drawing => drawing !== null);
  let nonFoodIndex = -1;
  await expect.poll(async () => {
    const guesses = await page.evaluate((drawings) => {
      const { recognizer } = (window as unknown as TestWindow).__ms.game;
      return drawings.map((drawing) => recognizer?.recognize(drawing.strokes.map((stroke) => stroke.points)).ranked[0]);
    }, candidates);
    nonFoodIndex = guesses.findIndex((guess) => !!guess && guess.p >= 0.45
      && !isFoodLabel(guess.label) && !SHAPE_LABELS.has(guess.label));
    return nonFoodIndex;
  }, ready("the drawing model confidently recognises a non-food fixture")).toBeGreaterThanOrEqual(0);
  const nonFood = candidates[nonFoodIndex];
  await clickSpringRequest(page, "hungry", "house-lot-1");
  for (const line of ["I'm hungry.", "I want something to eat.", "Can you make some food?"]) await nextLine(page, line);
  const suggestions = page.locator("[data-test=spring-food-suggestions]");
  await expect(suggestions, ready("the open food drawing shows suggestions").message).toBeVisible({ timeout: READY_TIMEOUT });
  await expect(suggestions).toContainText(/apple/i);
  await expect(suggestions).toContainText(/banana/i);
  await page.evaluate(() => {
    const monitor = window as unknown as TestWindow & { __springPicnicMonitor: { repeatedObjective: boolean; unlocked: boolean; observer: MutationObserver } };
    const check = () => {
      const stage = monitor.__ms.state().seasons?.spring?.stage;
      if (stage !== "picnic" && stage !== "minigame") return;
      const objective = document.querySelector("[data-test=objective] .en");
      if (objective?.textContent?.trim() === "Talk to Emi!" && objective.getClientRects().length > 0)
        monitor.__springPicnicMonitor.repeatedObjective = true;
      if (!monitor.__ms.game.seasons!.inputLocked) monitor.__springPicnicMonitor.unlocked = true;
    };
    const observer = new MutationObserver(check);
    monitor.__springPicnicMonitor = { repeatedObjective: false, unlocked: false, observer };
    observer.observe(document.body, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const foodLines = await finishSpringTurn(page, "minigame", {
    untilEatingGame: true,
    drawings: [
      { label: "first non-food attempt", drawing: nonFood },
      { label: "second non-food attempt", drawing: nonFood },
      { label: "guided apple", drawing: exampleFor("apple")! }
    ],
    choices: ["spring-food-apple"],
    answers: [{ question: "Do you like cherry blossoms?", response: "Yes, I do." }]
  });
  expect(foodLines.filter((line) => line.includes("It's not food."))).toHaveLength(2);
  expect(foodLines).toContain("Delicious!");
  const food = await persistedSeasons(page);
  expect(food.creations["spring-food"]).toBeTruthy();
  expect(food.stories.spring.data?.foodLabel).toBe("apple");

  const picnicLines = foodLines;
  expect(picnicLines).toContain("Look at the cherry blossoms!");
  // 2026-12-13 fs7: the question is now asked aloud and answered; after the sun Ren only says "Thank you!".
  expect(picnicLines).toContain("Do you like cherry blossoms?");
  expect(picnicLines).toContain("Me too!");
  expect(picnicLines).not.toContain("I love spring!");
  expect((await state(page)).seasons?.spring?.basket).toMatchObject({ holder: "picnic", count: 3 });
  expect(picnicLines).toContain("Let's play a game!");
  expect(await page.evaluate(() => {
    const monitor = (window as unknown as { __springPicnicMonitor: { repeatedObjective: boolean; unlocked: boolean; observer: MutationObserver } }).__springPicnicMonitor;
    monitor.observer.disconnect();
    return { repeatedObjective: monitor.repeatedObjective, unlocked: monitor.unlocked };
  }), "food, picnic and the eating game stay in one locked event without a second Emi objective")
    .toEqual({ repeatedObjective: false, unlocked: false });
  const eatingGame = page.locator("[data-test=eating-game]");
  await expect(eatingGame, ready("the picnic game starts").message).toBeVisible({ timeout: READY_TIMEOUT });
  await expect(eatingGame.locator("[data-test=eating-continue]"), ready("the game reaches its results").message)
    .toBeVisible({ timeout: READY_TIMEOUT });
  await eatingGame.locator("[data-test=eating-continue]").click();
  await expect.poll(() => spring(page), ready("normal game completion starts the finale")).toMatchObject({ stage: "finale" });
  expect(await spring(page)).toMatchObject({ marker: null });
  expect((await persistedSeasons(page)).stories.spring.data).toMatchObject({
    lastScore: expect.any(Number), best: expect.any(Number)
  });
  const dishCount = (await state(page)).seasons!.spring!.picnic;
  expect(dishCount).toBeGreaterThanOrEqual(2);

  const reachSummerOffer = async () => {
    await finishSpringTurn(page, "finale", {
      untilSummerOffer: true,
      choices: ["seasons-weather-reuse"],
      answers: [{ question: "Can you make it sunny?", response: "Let's make it sunny!" }]
    });
    await expect(summerOffer(page)).toContainText("Do you want to go to summer?");
    expect(await spring(page)).toMatchObject({ stage: "finale", marker: null });
    expect((await state(page)).seasons).toMatchObject({ weather: "sun", camera: "cinematic", panorama: true,
      spring: { data: { sunshine: true } } });
  };
  await expect.poll(async () => (await state(page)).seasons?.weather, ready("the finale reaches its rain beat")).toBe("rain");
  await shot(page, "hanami-rain");
  await reachSummerOffer();
  await shot(page, "spring-summer-offer");
  await summerOffer(page).locator("[data-test=seasons-summer-no]").click();
  await idle(page);
  await expect(summerOffer(page)).toHaveCount(0);
  expect(await spring(page)).toMatchObject({ done: true, marker: null });
  expect((await state(page)).seasons).toMatchObject({ month: 4, allowedMonths: [3, 4, 5, 6, 7, 8] });
  expect((await persistedSeasons(page)).calendarUnlocked).toBe(true);

  await placePlayer(page, ARRIVAL);
  // The open debug panel covers the sentence tiles at the left of the answer card.
  const debugPanel = page.locator("[data-test=debug]");
  if (!(await debugPanel.evaluate((panel) => panel.classList.contains("min")))) await debugPanel.locator(".dbg-head").click();
  await openCalendarTravel(page);
  await answerSentence(page, "wantToGoToJune");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsSummer");
  await nextLine(page, "That's right! Let's go to June!");
  await idle(page);
  expect(await summer(page)).toMatchObject({ stage: "arrival", done: false, marker: "house-lot-2" });
  expect((await state(page)).seasons).toMatchObject({ season: "summer", spring: {
    river: true, bridge: true, grove: true, picnic: 0, strawberries: { growth: 0, picked: 0 }
  } });
  expect((await state(page)).seasons!.town!.houses.map((lot) => lot.built)).toEqual([true, true, false, false]);

  await openCalendarTravel(page);
  await expect(sentenceOption(page, "wantToGoToJune"), ready("the summer travel choices are available").message).toBeVisible();
  await expect(sentenceChoice(page, "wantToGoToSeptember")).toHaveCount(0);
  await answer(page, "I want to go to September.");
  await nextLine(page, "Let's finish summer first!");
  await idle(page);
  expect((await state(page)).seasons?.month).toBe(6);

  await openCalendarTravel(page);
  await answerSentence(page, "wantToGoToApril");
  await nextLine(page, "What season is it?");
  await answerSentence(page, "itsSpring");
  await nextLine(page, "That's right! Let's go to April!");
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ season: "spring", weather: "sun", spring: {
    picnic: dishCount, strawberries: { growth: 1, picked: 1 }
  } });
  const completed = await persistedSeasons(page);
  await page.reload();
  await idle(page);
  expect(await persistedSeasons(page)).toEqual(completed);
  expect(await spring(page)).toMatchObject({ stage: "complete", done: true, marker: null });
  await expect(summerOffer(page)).toHaveCount(0);

  // Re-enter the finale from the completed April save to exercise the direct August branch.
  await page.evaluate((data) => {
    (window as unknown as TestWindow).__ms.game.seasons!.debugSetStoryStage("spring", "finale", data);
  }, { ...completed.stories.spring.data, sunshine: false, summerAccepted: false });
  await reachSummerOffer();
  await summerOffer(page).locator("[data-test=seasons-summer-yes]").click();
  const calendar = page.locator("[data-test=seasons-calendar-lapse]");
  await expect(calendar, ready("Yes starts the calendar time-lapse").message).toBeVisible({ timeout: READY_TIMEOUT });
  expect((await state(page)).seasons).toMatchObject({ month: 4, camera: "cinematic", spring: {
    data: { summerAccepted: true }
  } });
  await expect(calendar, ready("the calendar reaches August").message).toHaveAttribute("data-month", "8", { timeout: READY_TIMEOUT });
  await idle(page);
  await expect(calendar).toHaveCount(0);
  expect(await spring(page)).toMatchObject({ stage: "complete", done: true, marker: null });
  expect((await state(page)).seasons).toMatchObject({ month: 8, season: "summer", spring: {
    data: { harvestCount: 3, augustArrived: true }, river: true, bridge: true, grove: true
  } });
  const august = await persistedSeasons(page);
  expect(august).toMatchObject({ month: 8, calendarUnlocked: true, houses: completed.houses,
    creations: completed.creations, geography: completed.geography });
  await page.reload();
  await idle(page);
  expect((await state(page)).seasons).toMatchObject({ season: "summer", month: 8 });
  expect(await persistedSeasons(page)).toEqual(august);
  await expect(summerOffer(page)).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(originalSave);
});

function augustAfterSpring() {
  const save = seasonsDefaults(8);
  save.visited = save.firstJourneyDone = save.calendarUnlocked = true;
  save.stories.spring = { stage: "complete", done: true, data: { augustArrived: true, foodLabel: "sandwich" } };
  save.geography.river = { v: 1, offsets: Array(48).fill(0) };
  save.geography.bridge = { v: 1, rise: 0.2 };
  save.creations["spring-river"] = artFromDrawing({ strokes: [{ color: "#1e88e5", points: [[20, 0], [20, 85], [110, 150]] }] });
  save.creations["spring-bridge"] = artFromDrawing({ strokes: [{ color: "#8d6e63", points: [
    [18, 103], [64, 80], [118, 69], [179, 77], [238, 103], [238, 138], [179, 110], [118, 103], [64, 112], [18, 138], [18, 103]
  ] }] });
  save.creations["spring-food"] = artFromDrawing(sandwichDrawing());
  save.creations["spring-strawberry"] = artFromDrawing(strawberryDrawing());
  const parts = Object.fromEntries(Object.entries(houseLayers()).map(([part, drawing]) => [part, {
    w: 255, h: 255, lw: artFromDrawing(drawing).lw, strokes: drawing.strokes.map(({ color, points }) => ({ c: color, p: points.flat() }))
  }]));
  save.houses[0] = save.houses[1] = { floors: 1, parts, params: {} };
  return save;
}

const REN = "house-lot-2";
const EMI = "house-lot-1";
const HARU = "spring-farmer";
const TAKA = "summer-taka";
const summerWorld = async (page: Page) => (await state(page)).seasons?.town?.summer;

test("the whole August story makes a lake, opens the matsuri and ends with the child's fireworks", async ({ page }) => {
  test.setTimeout(360_000);
  const expansion = augustAfterSpring();
  await seed(page, true, expansion);
  await idle(page);
  const original = await page.evaluate(() => localStorage.getItem("ms.save.v1"));
  expect((await state(page)).seasons).toMatchObject({ season: "summer", month: 8, allowedMonths: [3, 4, 5, 6, 7, 8] });

  await clickSummerRequest(page, "arrival", REN);
  for (const line of ["It's hot!", "I want to swim.", "I want a lake."]) await nextLine(page, line);
  await answerQuestion(page, "Can you make a lake?", "Let's make a lake!");
  await paintLake(page);
  await answerQuestion(page, "What's this?", "It's a lake.");
  await nextLine(page, "A lake! Let's go swimming!");
  await idle(page);
  expect(await summerWorld(page)).toMatchObject({ lake: { built: true }, swimmers: 2 });
  expect((await persistedSeasons(page)).geography.lake).toMatchObject({ v: 1 });

  await clickSummerRequest(page, "swim", EMI);
  for (const line of ["I want to swim.", "I want a swimming ring.", "Can you make a swimming ring?"]) await nextLine(page, line);
  await submitDrawing(page, swimmingRingDrawing(), "swimming ring");
  await nextLine(page, "Thank you! Let's swim!");
  await clickSummerRequest(page, "festival", HARU);
  for (const line of ["Let's have a festival!", "I want a matsuri.", "I want to wear a yukata.",
    "I want to eat good food.", "I want to see fireworks."]) await nextLine(page, line);
  await idle(page);
  expect(await summerWorld(page)).toMatchObject({ stalls: { count: 3, open: false }, lanterns: true, evening: 0 });

  await clickSummerRequest(page, "yukata", EMI);
  await nextLine(page, "I want a yukata.");
  await nextLine(page, "Can you make a yukata?");
  await designYukata(page);
  await nextLine(page, "Thank you! I like my yukata!");
  await idle(page);
  expect(await summerWorld(page)).toMatchObject({ yukata: 1 });

  const apple = exampleFor("apple")!;
  const berry = strawberryDrawing();
  await expect.poll(() => page.evaluate((drawing) => {
    const { recognizer } = (window as unknown as TestWindow).__ms.game;
    const best = recognizer?.recognize(drawing.strokes.map((stroke) => stroke.points)).ranked[0];
    return best?.label === "strawberry" ? best.p : 0;
  }, berry), ready("the model confidently recognises the strawberry fixture")).toBeGreaterThanOrEqual(POLICY.acceptScore);

  await clickSummerRequest(page, "food", EMI);
  await expect(page.locator(".ask:not(.hidden) .q"), ready("Emi asks the food question").message).toContainText("What food do you like?");
  for (const phrase of ["iLikePizza", "iLikeIceCream", "iLikeHamburgers", "iLikeHotDogs", "iLikeDonuts", "iLikeCake",
    "iLikeCookies", "iLikeWatermelon", "iLikeStrawberries", "iLikeBananas", "iLikeApples"] as const) {
    await expect(sentenceOption(page, phrase), ready(`the food question offers ${phrase}`).message).toBeVisible();
  }
  await answer(page, "I like apples.");
  await submitDrawing(page, apple, "favorite food");
  await clickSummerRequest(page, "stalls", HARU);
  await nextLine(page, "Can you make some food?");
  await submitDrawing(page, berry, "second stall's food");
  await idle(page);
  expect(await summerWorld(page)).toMatchObject({ stalls: { open: false, labels: ["apple", "strawberry", "sandwich"] } });

  await clickSummerRequest(page, "fireworks", REN);
  await nextLine(page, "I want to see fireworks.");
  await nextLine(page, "Can you make fireworks?");
  const skyPaper = page.locator("[data-test=paper-tag]");
  await expect(skyPaper, ready("the firework panel opens on night sky paper").message).toBeVisible();
  expect(await skyPaper.textContent()).toContain("Night sky");
  await submitDrawing(page, sunDrawing(), "firework");
  const no = page.locator("[data-test=summer-firework-no]");
  await expect(no, ready("the first saved firework offers another drawing").message).toBeVisible();
  await no.click();
  await nextLine(page, "Tonight!");
  await nextLine(page, "Let's launch your fireworks! Talk to Taka!");
  await idle(page);
  expect(await summer(page)).toMatchObject({ stage: "matsuri", marker: TAKA });
  await expect(page.locator("[data-test=objective] .en")).toHaveText("Launch your fireworks with Taka!");
  expect(await summerWorld(page)).toMatchObject({ stalls: { open: true }, lanterns: true, evening: 1, yukata: 7, fireworks: 0 });
  const beforeShow = await persistedSeasons(page);
  expect(Object.keys(beforeShow.creations).filter((key) => key.startsWith("summer-")).sort()).toEqual([
    "summer-firework-0", "summer-food-0", "summer-food-1", "summer-lake", "summer-ring", "summer-yukata"
  ]);
  expect(beforeShow.creations["spring-food"]).toEqual(expansion.creations["spring-food"]);
  await shot(page, "summer-matsuri");

  // Use a clear ground tap while the festival is open, before choosing to start the finale.
  await settledCamera(page);
  const walk = await page.evaluate(() => {
    const { engine, player, seasons } = (window as unknown as TestWindow).__ms.game;
    const { nav } = (seasons as unknown as { town: SeasonsTown }).town;
    const { x, z } = player.position;
    for (const [dx, dz] of [[1.8, 0], [-1.8, 0], [0, 1.8], [0, -1.8]]) {
      if (!nav.clearLine(x, z, x + dx, z + dz, player.radius)) continue;
      const screen = engine.toScreen(player.position.clone().set(x + dx, 0, z + dz));
      if (screen && document.elementFromPoint(screen.x, screen.y) === engine.canvas && !seasons!.hits(screen.x, screen.y)) {
        return { x: screen.x, y: screen.y, from: { x, z } };
      }
    }
    return null;
  });
  expect(walk, ready("the open festival has a ground tap in frame").message).toBeTruthy();
  await page.mouse.click(walk!.x, walk!.y);
  await expect.poll(() => page.evaluate(({ x, z }) => {
    const { position } = (window as unknown as TestWindow).__ms.game.player;
    return Math.hypot(position.x - x, position.z - z);
  }, walk!.from)).toBeGreaterThan(0.5);

  await clickSummerRequest(page, "matsuri", TAKA);
  await answerQuestion(page, "Are you ready?", "Let's go!");
  const launchPanel = page.locator("[data-test=launch-panel]");
  await launchPanel.getByRole("button", { name: /\bLaunch\b/i }).click();
  await expect.poll(async () => (await summer(page))?.activity?.manualLaunches).toBe(1);
  await launchPanel.getByRole("button", { name: /\bExit\b/i }).click();
  await nextLine(page, "Beautiful! Enjoy the festival!");
  await clickSummerRequest(page, "matsuri", REN);
  await acceptFinale(page);
  await expect.poll(() => summer(page), ready("Ren starts the finale after free play")).toMatchObject({ stage: "finale" });
  await expect(page.locator("body"), ready("the finale switches to the clean panorama").message).toHaveClass(/(?:^|\s)ms-scenic(?:\s|$)/, { timeout: READY_TIMEOUT });
  await shot(page, "summer-fireworks");
  // 2026-12-28: autumn follows the festival; "Not yet." keeps the child in the summer town.
  await nextLine(page, "The leaves are changing. Autumn is coming!");
  await page.locator("[data-test=seasons-autumn-no]").click();
  await nextLine(page, "OK! Tap the calendar to go to autumn.");
  await idle(page);
  expect(await summer(page)).toMatchObject({ stage: "complete", done: true, marker: null });
  expect((await summerWorld(page))!.fireworks).toBeGreaterThanOrEqual(6);
  expect(await summerWorld(page)).toMatchObject({ stalls: { open: true }, evening: 0 });
  expect((await state(page)).seasons?.allowedMonths).toContain(9);
  expect((await persistedSeasons(page)).creations).toEqual(beforeShow.creations);
  expect(await page.evaluate(() => localStorage.getItem("ms.save.v1"))).toBe(original);
});

test("reloading mid-matsuri restores the open evening festival without repeating rewards", async ({ page }) => {
  const expansion = augustAfterSpring();
  const data = seedSummerStage(expansion, "matsuri");
  expansion.stories.summer = { stage: "matsuri", done: false, data: { ...data, food0: "apple", food1: "strawberry" } };
  expansion.creations["summer-food-0"] = artFromDrawing(exampleFor("apple")!);
  expansion.creations["summer-food-1"] = artFromDrawing(strawberryDrawing());
  await seed(page, true, expansion);

  async function checkOpenFestival() {
    await idle(page);
    await expect.poll(() => summer(page), ready("the saved matsuri returns to free exploration")).toMatchObject({ stage: "matsuri", marker: TAKA });
    expect(await summerWorld(page)).toMatchObject({ lake: { built: true }, stalls: { count: 3, open: true,
      labels: ["apple", "strawberry", "sandwich"] }, lanterns: true, evening: 1, yukata: 7, fireworks: 0 });
    await expect(page.locator("[data-test=objective] .en")).toHaveText("Launch your fireworks with Taka!");
  }
  await checkOpenFestival();
  const before = await persistedSeasons(page);
  await page.reload();
  await checkOpenFestival();
  expect(await persistedSeasons(page)).toEqual(before);
});

/**
 * Re-entry freeze (2026-12-15 report): spring finished with "Not yet", back to the original town and back again by
 * the real bus, the child stood still off the bus. These round trips use only the player-facing bus (never debugGo)
 * and require real movement, by keys and by a ground click, after every arrival.
 */
test.describe("bus round trips after spring", () => {
  function springDone() {
    const save = augustAfterSpring();
    save.month = 4;
    save.weather = "sun";
    save.stories.spring = { stage: "complete", done: true,
      data: { foodLabel: "sandwich", summerAccepted: false, springCompleted: true, finaleBeat: "complete", best: 40, lastScore: 30 } };
    save.creations["hanami-sakura"] = artFromDrawing(treeDrawing("#e91e63"));
    save.weatherDrawings.sun = artFromDrawing(sunDrawing());
    return save;
  }
  /** Everything that can hold the child still, for the failure message. */
  const probe = (page: Page) => page.evaluate(() => {
    const { game } = (window as unknown as TestWindow).__ms;
    // Private fields are read loosely: this probe only describes the failure.
    const g = game as unknown as { scripting: boolean; fade: HTMLElement; cutaway: unknown; townMap: unknown; taroTalk: unknown; afterTalk: unknown };
    const seasons = game.seasons!;
    const viewing = (seasons as unknown as { viewingTown: boolean }).viewingTown;
    const s = seasons.state();
    const p = game.player as unknown as Game["player"] & { seated?: unknown };
    return {
      canWalk: game.canWalk, canInteract: seasons.canInteract, inputLocked: seasons.inputLocked, scripting: g.scripting,
      viewingTown: viewing, stage: s.stage, arrival: s.arrivalMotion.phase, camera: s.camera, activity: s.activity,
      month: s.month, season: s.season, spring: s.spring?.stage, summer: s.summer?.stage, prompt: s.prompt,
      dialogue: !document.querySelector(".dialogue")?.classList.contains("hidden"), asking: !!document.querySelector(".ask:not(.hidden)"),
      drawing: game.draw.isOpen, modal: !!document.querySelector("dialog[open], [aria-modal=true]:not([hidden]), .modal-veil:not([hidden])"),
      fade: g.fade.style.opacity, cutaway: g.cutaway, townMap: g.townMap, taroTalk: !!g.taroTalk, afterTalk: !!g.afterTalk,
      focus: document.activeElement?.tagName, player: { x: +p.position.x.toFixed(2), y: +p.position.y.toFixed(2), z: +p.position.z.toFixed(2),
        moving: p.moving, seated: p.seated ?? null, speed: p.speed, visible: p.root.visible, inScene: !!p.root.parent }
    };
  });
  const playerAt = (page: Page) => page.evaluate(() => {
    const { x, z } = (window as unknown as TestWindow).__ms.game.player.position;
    return { x, z };
  });
  async function arriveByBus(page: Page) {
    await atOriginalStop(page);
    await expect.poll(async () => !!(await state(page)).seasons?.star, ready("the Seasons bus star appears")).toBe(true);
    const star = (await state(page)).seasons!.star!;
    await page.mouse.click(star.x, star.y);
    await expect.poll(async () => (await state(page)).seasons?.arrivalMotion.phase, ready("the bus arrival completes"))
      .toBe("complete");
    // Normal control must return promptly once the bus has gone (the reported freeze never released).
    await expect.poll(async () => {
      const s = await probe(page);
      return s.stage === "town" && s.canWalk && s.activity === null && (s.camera === "busStop" || s.camera === "follow");
    }, { timeout: 15_000, message: "control returns after the bus arrival" }).toBe(true)
      .catch(async (error) => { throw new Error(`${error.message}\nstate: ${JSON.stringify(await probe(page))}`); });
  }
  async function walkFreely(page: Page) {
    await page.locator("canvas").first().click({ position: { x: 5, y: 760 } }).catch(() => {});
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    let from = await playerAt(page);
    await page.keyboard.down("ArrowUp");
    await page.waitForTimeout(700); // timed-mechanic: hold the key long enough to walk a measurable distance
    await page.keyboard.up("ArrowUp");
    let to = await playerAt(page);
    expect(Math.hypot(to.x - from.x, to.z - from.z), `keys move the child: ${JSON.stringify(await probe(page))}`).toBeGreaterThan(0.4);
    await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.player.moving)).toBe(false);
    // A click on open ground a few metres away walks there.
    from = await playerAt(page);
    const target = await page.evaluate(({ x, z }) => {
      const { game } = (window as unknown as TestWindow).__ms;
      const nav = (game.seasons as unknown as { town: SeasonsTown }).town.nav;
      for (const [dx, dz] of [[2.5, -1.5], [-2.5, -1.5], [2.5, 1], [-2.5, 1], [0, -3]]) {
        if (nav.collides(x + dx, z + dz, 0.4)) continue;
        const p = game.engine.toScreen(game.player.position.clone().set(x + dx, 0, z + dz));
        if (p && p.x > 40 && p.x < innerWidth - 40 && p.y > 160 && p.y < innerHeight - 40) return p;
      }
      return null;
    }, from);
    expect(target, "a reachable ground point is on screen").not.toBeNull();
    await page.mouse.click(target!.x, target!.y);
    await expect.poll(async () => {
      to = await playerAt(page);
      return Math.hypot(to.x - from.x, to.z - from.z);
    }, { timeout: 10_000, message: `a ground click walks: ${JSON.stringify(await probe(page))}` }).toBeGreaterThan(1);
    expect(await page.evaluate(() => !(window as unknown as TestWindow).__ms.game.hud.townBtn.disabled)).toBe(true);
    await expect(hud(page)).toBeEnabled();
  }
  async function leaveByBus(page: Page) {
    await page.locator("[data-test=town]").click();
    await expect.poll(async () => (await state(page)).seasons?.stage, { timeout: 90_000, message: "back in the original town" })
      .toBe("original");
    await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.canWalk), ready("original town control"))
      .toBe(true);
  }

  test("three round trips after spring keep normal control, with Town View left on once", async ({ page }) => {
    test.setTimeout(480_000);
    await seed(page, true, springDone(), false);
    await continueTown(page);
    for (const trip of [1, 2, 3]) {
      await arriveByBus(page);
      await walkFreely(page);
      expect((await state(page)).seasons).toMatchObject({ month: 4, weather: "sun" });
      expect((await persistedSeasons(page)).stories.spring).toMatchObject({ stage: "complete", done: true });
      expect((await state(page)).seasons!.town!.houses.slice(0, 2).every((lot) => lot.built)).toBe(true);
      if (trip === 1) {
        // Leave while Town View is on: the next arrival must still start in normal control.
        await page.locator("[data-test=seasons-town-view]").click();
        await expect.poll(async () => (await state(page)).seasons?.camera).toBe("townView");
      }
      await leaveByBus(page);
    }
    await arriveByBus(page);
    await expect(page.locator("[data-test=seasons-town-view]")).toHaveAttribute("aria-pressed", "false");
    // Haru still talks (an ordinary completed-spring line).
    const haru = (await state(page)).seasons!.stories.find((story) => story.id === "spring");
    expect(haru?.stage).toBe("complete");
  });

  test("a reload of the completed save, then a bus round trip, keeps normal control", async ({ page }) => {
    test.setTimeout(300_000);
    await seed(page, true, springDone(), false);
    await continueTown(page);
    await arriveByBus(page);
    await page.reload();
    await continueTown(page);
    await arriveByBus(page);
    await walkFreely(page);
    await leaveByBus(page);
    await arriveByBus(page);
    await walkFreely(page);
  });

  test("after summer has begun, and after a month change, the bus round trip keeps normal control", async ({ page }) => {
    test.setTimeout(300_000);
    const save = augustAfterSpring();
    save.stories.summer = { stage: "arrival", done: false };
    await seed(page, true, save, false);
    await continueTown(page);
    await arriveByBus(page);
    await walkFreely(page);
    // The calendar's own travel flow is covered by the teacher-settings test; here only the month left behind matters.
    await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons!.debugSetMonth(7));
    await expect.poll(async () => (await state(page)).seasons?.month).toBe(7);
    await leaveByBus(page);
    await arriveByBus(page);
    expect((await state(page)).seasons?.month).toBe(7);
    await walkFreely(page);
  });
});

test("swim into and out of the lake with keys and click", async ({ page }) => {
  test.setTimeout(180_000);
  const save = augustAfterSpring();
  const data = seedSummerStage(save, "festival");
  save.stories.summer = { stage: "festival", done: false, data };
  await seed(page, true, save);
  await idle(page);
  await expect.poll(async () => (await state(page)).seasons?.summer?.swim.enabled, ready("swimming is enabled")).toBe(true);
  const route = await page.evaluate(() => {
    const { game } = (window as unknown as TestWindow).__ms;
    const town = (game.seasons as unknown as { town: SeasonsTown }).town;
    for (let x = 20; x < 35; x += 0.25) for (let z = -10; z > -25; z -= 0.25) {
      if (town.summer.lakeDepth(x, z) > 0.5 && town.summer.lakeDepth(x, z + 3) === 0 &&
        !town.nav.collides(x, z + 3, game.player.radius)) return { x, water: z, land: z + 3 };
    }
    return null;
  });
  expect(route, ready("a straight shore approach exists").message).not.toBeNull();
  await page.evaluate(({ x, land }) => {
    const p = (window as unknown as TestWindow).__ms.game.player;
    p.stop(); p.place(x, land);
  }, route!);
  await page.keyboard.down("ArrowUp");
  await expect.poll(async () => (await state(page)).seasons?.summer?.swim.swimming, ready("the player reaches swimming depth")).toBe(true);
  await page.keyboard.up("ArrowUp");
  await expect.poll(() => page.evaluate(() => {
    const { player, engine } = (window as unknown as TestWindow).__ms.game;
    let near = false;
    engine.scene.traverse((object) => { if (object.name === "swim-ring" && object.position.distanceTo(player.position) < 2) near = true; });
    return near && player.position.y < -0.4;
  }), ready("the ring and immersed player are visible")).toBe(true);
  await page.keyboard.down("ArrowDown");
  await expect.poll(async () => (await state(page)).seasons?.summer?.swim.swimming, ready("the player returns to the shore")).toBe(false);
  await expect.poll(() => page.evaluate(() => Math.abs((window as unknown as TestWindow).__ms.game.player.position.y)), ready("the player stands on land")).toBeLessThan(0.05);
  await page.keyboard.up("ArrowDown");
  await settledCamera(page);
  const screen = await page.evaluate(({ x, water }) => {
    const { engine, player } = (window as unknown as TestWindow).__ms.game;
    return engine.toScreen(player.position.clone().set(x, -0.05, water));
  }, route!);
  expect(screen, ready("the water target is on screen").message).not.toBeNull();
  await page.mouse.click(screen!.x, screen!.y);
  await expect.poll(async () => (await state(page)).seasons?.summer?.swim.swimming, ready("the water click reaches swimming depth")).toBe(true);
});
