/**
 * Winter expansion (2026-12-28) from debug checkpoints: Kai's arrival, the drawn mountain and snow; the lift chair,
 * the resort's construction, skis and a first ski run with the keys; the sled race; the lodge order; the snow
 * festival (lanterns tapped one by one, a snowman rolled, stacked and decorated); the year finale; free play; the
 * autumn finale's winter offer. Mic off throughout (sentence builder). `MS_SHOTS=<dir>` saves evidence frames.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { StoryEngine } from "../../src/seasons/stories/engine.ts";
import { liftChairDrawing, mountainDrawing, skisDrawing, sledDrawing, snowflakeDrawing } from "../../src/seasons/testArt.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import type { PhraseId } from "../../src/speech/phrases.ts";
import { answerSentence, sentenceOption } from "./englishHelpers.ts";

type SeasonsState = ReturnType<NonNullable<Game["seasons"]>["state"]>;
type TestWindow = Omit<Window, "__ms"> & {
  __ms: {
    game: Game; jumpToCheckpoint(id: string): void; state(): { seasons: SeasonsState | null };
    drawStrokes(d: Drawing, color?: string): void;
  };
};

const READY_TIMEOUT = 60_000;
const ready = (message: string) => ({ timeout: READY_TIMEOUT, message: `HARNESS_PRECONDITION_FAILED - ${message}` });
const byTest = (page: Page, id: string) => page.locator(`[data-test="${id}"]`);
const dialogue = (page: Page) => page.locator(".dialogue:not(.hidden)");
const spoken = (page: Page, line: string) => dialogue(page).locator(".en").filter({ hasText: line });
const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state().seasons);
const winter = async (page: Page) => (await state(page))?.stories.find((story) => story.id === "winter");
const KAI = "kai", EMI = "house-lot-1", REN = "house-lot-2";

async function shot(page: Page, name: string) {
  const dir = process.env.MS_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/winter-${name}.png` });
}

async function visible(locator: Locator, message: string) {
  const condition = ready(message);
  await expect(locator, condition.message).toBeVisible({ timeout: condition.timeout });
}

async function idle(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const { game, state } = (window as unknown as TestWindow).__ms;
    const seasons = state().seasons;
    return seasons?.stage === "town" && seasons.activity === null && !!game.seasons?.canWalk;
  }), ready("the child can explore")).toBe(true);
}

async function checkpoint(page: Page, id: string, stage: string, story = "winter") {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false, japanese: true });
  await page.addInitScript((original) => {
    if (sessionStorage.getItem("winter-test-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(original));
    sessionStorage.setItem("winter-test-seeded", "1");
  }, save);
  await page.goto("/?e2e=1&debug=1&speed=3");
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as TestWindow).__ms?.jumpToCheckpoint),
    ready("the debug checkpoint hook is installed")).toBe("function");
  await page.evaluate((target) => (window as unknown as TestWindow).__ms.jumpToCheckpoint(target), id);
  await page.waitForURL((url) => url.searchParams.get("go") === "1", { timeout: READY_TIMEOUT })
    .catch(() => { throw new Error(ready(`the checkpoint ${id} reloads the game`).message); });
  await expect.poll(async () => (await state(page))?.stories.find((entry) => entry.id === story),
    ready(`the checkpoint ${id} reaches ${stage}`)).toMatchObject({ stage });
  const panel = page.locator("[data-test=debug]");
  if (await panel.isVisible() && !(await panel.evaluate((el) => el.classList.contains("min")))) await panel.locator(".dbg-head").click();
}

/** Click a resident to talk; a near miss walks the child closer, so aim again (up to four clicks). */
async function talkTo(page: Page, id: string) {
  for (let attempt = 1; ; attempt++) {
    await idle(page);
    let target = { x: 0, y: 0 };
    await expect.poll(async () => {
      const point = await page.evaluate((id) => {
        const { game } = (window as unknown as TestWindow).__ms;
        const { engine } = game;
        if (engine.camPos.distanceTo(engine.goalPos) > 0.06 || engine.camLook.distanceTo(engine.goalLook) > 0.06) return null;
        const seasons = game.seasons;
        const stories = (seasons as unknown as { stories: StoryEngine | null })?.stories;
        if (!seasons || !stories) return null;
        const resident = stories.resident(id);
        if (!resident.root.visible || !resident.root.parent) return null;
        const head = resident.head.getWorldPosition(resident.position.clone());
        for (const point of [engine.toScreen(head), engine.toScreen(head.setY(head.y - 0.22))]) {
          if (!point || document.elementFromPoint(point.x, point.y) !== engine.canvas || !seasons.hits(point.x, point.y)) continue;
          return point;
        }
        return null;
      }, id);
      if (point) target = point;
      return !!point;
    }, ready(`${id} is visible and clickable`)).toBe(true);
    await page.mouse.click(target.x, target.y);
    const started = expect.poll(async () => (await state(page))?.activity,
      attempt < 4 ? { timeout: 4000 } : ready(`the click starts the conversation with ${id}`)).toBe(id);
    if (attempt === 4) { await started; return; }
    try { await started; return; } catch { /* a near miss walked the child closer: aim again */ }
  }
}

/** Stand the child next to a resident (out-of-frame residents are reached the way a child would walk up). */
async function stepTo(page: Page, id: string) {
  await page.evaluate((id) => {
    const g = (window as unknown as TestWindow).__ms.game;
    const seasons = g.seasons as unknown as { stories: StoryEngine; town: { nav: { collides(x: number, z: number, r: number): boolean } } };
    const p = seasons.stories.resident(id).position;
    const spot = [[0, 1.7], [1.3, 1.1], [-1.3, 1.1], [1.7, 0], [-1.7, 0], [0, -1.7]]
      .map(([dx, dz]) => ({ x: p.x + dx, z: p.z + dz }))
      .find((s) => !seasons.town.nav.collides(s.x, s.z, g.player.radius));
    if (spot) { g.player.stop(); g.player.place(spot.x, spot.z, Math.atan2(p.x - spot.x, p.z - spot.z)); }
  }, id);
}

async function nextLine(page: Page, line: string) {
  await visible(spoken(page, line), `the conversation reaches “${line}”`);
  const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
  await visible(next, "the dialogue has a Next button");
  await next.click();
}

/** Say (with the sentence builder) the child's line, after any lines before it. */
async function answer(page: Page, id: PhraseId) {
  const option = sentenceOption(page, id);
  for (let i = 0; i < 8 && !(await option.isVisible()); i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    await visible(option.or(next).first(), `the conversation reaches the answer ${id}`);
    if (await next.isVisible() && !(await option.isVisible())) await next.click();
  }
  await answerSentence(page, id);
}

/** Click through lines until `locator` shows (a menu, a drawing panel, a HUD). */
async function until(page: Page, locator: Locator, message: string) {
  for (let i = 0; i < 12 && !(await locator.isVisible()); i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    await visible(locator.or(next).first(), message);
    if (await next.isVisible() && !(await locator.isVisible())) await next.click().catch(() => {});
  }
  await visible(locator, message);
}

async function draw(page: Page, drawing: Drawing, what: string) {
  await until(page, byTest(page, "draw-canvas"), `the ${what} drawing opens`);
  await page.evaluate((d) => (window as unknown as TestWindow).__ms.drawStrokes(d), drawing);
}

/** Tap a scenery object (lift gate, lantern, lodge door, snowball pile) the way a child would: step near it, then
 * click it on screen. `pick` names it from the browser side. */
async function tapScenery(page: Page, pick: string, arg: number | null, what: string) {
  const locate = (move: boolean) => page.evaluate(([pick, arg, move]) => {
    const { game } = (window as unknown as TestWindow).__ms;
    const seasons = game.seasons as unknown as { stories: StoryEngine; town: { winter: {
      resort: { targets: Record<string, import("three").Object3D> }; lanterns: { targets(): import("three").Object3D[] };
      pile: import("three").Object3D; }; nav: { nearestFree(x: number, z: number): [number, number] } } };
    const w = seasons.town.winter;
    const object = pick === "lantern" ? w.lanterns.targets()[arg as number] : pick === "pile" ? w.pile : w.resort.targets[pick as string];
    if (!object) return null;
    const at = object.getWorldPosition(object.position.clone());
    if (move) {
      const [x, z] = seasons.town.nav.nearestFree(at.x, at.z + 2.4);
      game.player.stop();
      game.player.place(x, z, Math.atan2(at.x - x, at.z - z));
      return null;
    }
    const engine = game.engine;
    if (engine.camPos.distanceTo(engine.goalPos) > 0.08) return null;
    // Aim at the object's own vertices (a lift gate is two posts and a bar: its centre is empty air).
    const meshes: import("three").Mesh[] = [];
    object.traverse((node) => { if ((node as import("three").Mesh).isMesh) meshes.push(node as import("three").Mesh); });
    for (const mesh of meshes) {
      const positions = mesh.geometry.attributes.position;
      const stride = Math.max(1, Math.floor(positions.count / 40));
      for (let i = 0; i < positions.count; i += stride) {
        const p = engine.toScreen(at.clone().fromBufferAttribute(positions, i).applyMatrix4(mesh.matrixWorld));
        if (p && p.x > 20 && p.y > 20 && p.x < innerWidth - 20 && p.y < innerHeight - 20
          && document.elementFromPoint(p.x, p.y) === engine.canvas && engine.pick(p.x, p.y, [object])) return p;
      }
    }
    return null;
  }, [pick, arg, move] as const);
  await locate(true);
  // The follow camera keeps easing after the child is placed: aim only once the point holds still between polls.
  let target: { x: number; y: number } | null = null;
  await expect.poll(async () => {
    const p = await locate(false);
    const steady = !!p && !!target && Math.hypot(p.x - target.x, p.y - target.y) < 1.5;
    target = p;
    return steady;
  }, { ...ready(`${what} is on screen and tappable`), intervals: [250] }).toBe(true);
  await page.mouse.click(target!.x, target!.y);
}

/** Hold steering keys in turns until the run finishes, then press OK. */
async function skiToTheEnd(page: Page, label: string) {
  await expect.poll(async () => (await state(page))?.slope?.phase, ready(`the ${label} run starts`)).toMatch(/countdown|running|fallen|finished/);
  await shot(page, `${label}-start`);
  let shotMid = false;
  for (let i = 0; i < 400; i++) {
    const run = (await state(page))?.slope;
    if (!run || run.phase === "finished") break;
    if (!shotMid && run.progress > 0.4) { await shot(page, `${label}-mid`); shotMid = true; }
    const key = Math.floor(i / 3) % 2 ? "ArrowLeft" : "ArrowRight";
    await page.keyboard.down(key);
    await page.waitForTimeout(250); // timed-mechanic: a short steering hold, like a child's tap on the key
    await page.keyboard.up(key);
  }
  await expect.poll(async () => (await state(page))?.slope?.phase ?? "closed", ready(`the ${label} run finishes`)).toMatch(/finished|closed/);
  await shot(page, `${label}-finish`);
  const ok = byTest(page, "slope-done");
  if (await ok.isVisible().catch(() => false)) await ok.click();
  await expect.poll(async () => (await state(page))?.slope ?? null, ready(`the ${label} run closes`)).toBe(null);
}

test("Kai's arrival, the mountain drawn and risen, and snow over the district", async ({ page }) => {
  test.setTimeout(240_000);
  await checkpoint(page, "winter-arrival", "arrival");
  await shot(page, "arrival");
  await stepTo(page, KAI);
  await talkTo(page, KAI);
  await answer(page, "itsCold");
  await answer(page, "iLikeWinter");
  await nextLine(page, "I want to go skiing! But there's no mountain.");
  await idle(page);
  await expect.poll(() => winter(page)).toMatchObject({ stage: "mountain" });

  await talkTo(page, KAI);
  await answer(page, "letsMakeAMountain");
  await draw(page, mountainDrawing(), "mountain");
  await expect.poll(async () => (await state(page))?.town?.mountain, ready("the mountain rises")).toMatchObject({ built: true, ok: true });
  await expect.poll(async () => (await state(page))?.town?.mountain.rise, ready("the mountain finishes its rise")).toBe(1);
  await shot(page, "mountain");
  await idle(page);
  await expect.poll(() => winter(page)).toMatchObject({ stage: "snow" });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "{}"));
  expect(saved.creations["winter-mountain"]).toBeTruthy();

  await talkTo(page, KAI);
  const reuse = byTest(page, "seasons-weather-reuse"), canvas = byTest(page, "draw-canvas");
  await until(page, reuse.or(canvas).first(), "Kai asks for snow");
  if (await reuse.isVisible()) await reuse.click();
  else await page.evaluate((d) => (window as unknown as TestWindow).__ms.drawStrokes(d), snowflakeDrawing());
  // Kai's request line may repeat after the drawing: click through until the snow cinematic covers the district.
  for (let i = 0; i < 40 && ((await state(page))?.weatherState?.snowCoverage ?? 0) <= 0.8; i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    if (await sentenceOption(page, "iWantSnow").isVisible().catch(() => false)) await answerSentence(page, "iWantSnow");
    else if (await next.isVisible().catch(() => false)) await next.click().catch(() => {});
    else await page.waitForTimeout(500);
  }
  await expect.poll(async () => (await state(page))?.weatherState?.snowCoverage ?? 0, ready("snow covers the district")).toBeGreaterThan(0.8);
  await shot(page, "snow");
  await idle(page);
  await expect.poll(() => winter(page)).toMatchObject({ stage: "resort" });
});

test("the drawn lift chair builds the resort, then skis, “Can you ski?” and the first ski run with the keys", async ({ page }) => {
  test.setTimeout(300_000);
  await checkpoint(page, "winter-resort", "resort");
  await stepTo(page, KAI);
  await talkTo(page, KAI);
  await answer(page, "letsMakeASkiLift");
  await draw(page, liftChairDrawing(), "lift chair");
  await expect.poll(async () => (await state(page))?.camera, ready("the construction cinematic plays")).toBe("cinematic");
  await page.waitForTimeout(2500); // timed-mechanic: part-way through the construction reveal
  await shot(page, "construction");
  await idle(page);
  await expect.poll(() => winter(page), ready("the resort is built")).toMatchObject({ stage: "ski" });
  expect((await state(page))?.winter?.resort?.built).toEqual(expect.arrayContaining(["lodge", "rental", "liftBase", "liftTop", "liftLine"]));
  await shot(page, "resort");

  await stepTo(page, KAI);
  await talkTo(page, KAI);
  await draw(page, skisDrawing(), "skis");
  await answer(page, "yesICan");
  await answer(page, "letsGoSkiing");
  await expect.poll(async () => (await state(page))?.slope?.phase, ready("the lift ride starts")).toMatch(/lift|ready/);
  await shot(page, "lift");
  const skip = byTest(page, "slope-skip-lift");
  if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => {});
  await answer(page, "imReady");
  await skiToTheEnd(page, "ski");
  await idle(page);
  await expect.poll(() => winter(page), ready("a finished run moves on to sledding")).toMatchObject({ stage: "sled" });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "{}"));
  expect(saved.creations["winter-skis"]).toBeTruthy();
  expect(saved.creations["winter-lift-chair"]).toBeTruthy();
});

test("Emi's sled race, then the lodge: Yuki asks “What do you want?”, soup is served and eaten", async ({ page }) => {
  test.setTimeout(300_000);
  await checkpoint(page, "winter-sledding", "sled");
  await stepTo(page, EMI);
  await talkTo(page, EMI);
  await answer(page, "letsGoSledding");
  await draw(page, sledDrawing(), "sled");
  await skiToTheEnd(page, "sled");
  await expect.poll(() => winter(page), ready("the race moves on to the lodge")).toMatchObject({ stage: "lodge" });
  await nextLine(page, "Come in! Let's warm up in the lodge.");
  await idle(page);

  await tapScenery(page, "lodgeDoor", null, "the lodge door");
  await expect.poll(async () => (await state(page))?.place, ready("the door leads into the lodge")).toBe("lodge");
  // The order opens on one dish's builder; "Change choice" picks soup instead.
  const anyBuilder = page.locator(".ask:not(.hidden) [data-test=sentence-builder]");
  await until(page, anyBuilder.or(sentenceOption(page, "iWantSoup")).first(), "Yuki asks what the child wants");
  if (await anyBuilder.isVisible() && await anyBuilder.getAttribute("data-target") !== "iWantSoup") {
    await page.locator(".ask:not(.hidden) .sentence-meaning-back").click();
  }
  await answer(page, "iWantSoup");
  await answer(page, "thankYou");
  await shot(page, "lodge-served");
  const eat = byTest(page, "lodge-eat");
  await visible(eat, "the served soup can be eaten");
  for (let bite = 1; bite <= 3; bite++) {
    await visible(eat, `bite ${bite} can be taken`);
    await expect(eat).toBeEnabled({ timeout: READY_TIMEOUT });
    await eat.click();
    if (bite === 1) {
      await answer(page, "itsHot");
      await shot(page, "lodge-eating");
    }
    await page.waitForTimeout(1200); // timed-mechanic: each bite animates before the next press
  }
  await idle(page);
  await expect.poll(async () => (await winter(page))?.activity, ready("the lodge visit is recorded")).toMatchObject({ lodgeVisited: true });
  await shot(page, "lodge-after");
  // Out through the door: the festival begins.
  const goOutside = byTest(page, "town");
  await expect(goOutside).toHaveAttribute("aria-label", "Go outside");
  await goOutside.click();
  await expect.poll(async () => (await state(page))?.place, ready("the child goes back outside")).toBe("town");
  await expect.poll(() => winter(page), ready("leaving after the meal starts the festival")).toMatchObject({ stage: "festival" });
});

test("the snow festival: eight lanterns tapped, a snowman rolled, stacked and decorated, then the candlelit evening", async ({ page }) => {
  test.setTimeout(360_000);
  await checkpoint(page, "winter-snowman", "festival");
  await stepTo(page, KAI);
  await talkTo(page, KAI);
  await until(page, byTest(page, "winter-lanterns"), "Kai offers the festival tasks");
  await byTest(page, "winter-lanterns").click();
  await answer(page, "letsLightTheLanterns");
  await idle(page);
  await expect.poll(async () => (await winter(page))?.activity).toMatchObject({ lighting: true });
  for (let i = 0; i < 8; i++) {
    await idle(page);
    await tapScenery(page, "lantern", i, `lantern ${i + 1}`);
    await expect.poll(async () => ((await winter(page))?.activity as { lanterns?: number[] } | undefined)?.lanterns?.length, ready(`lantern ${i + 1} lights`)).toBe(i + 1);
  }
  await shot(page, "lanterns");
  await idle(page);

  await stepTo(page, KAI);
  await talkTo(page, KAI);
  await until(page, byTest(page, "winter-snowman"), "Kai offers the snowman");
  await byTest(page, "winter-snowman").click();
  await answer(page, "letsMakeASnowman");
  await visible(byTest(page, "snowman-hud"), "the snowball rolling starts");
  const roll = async (button: string) => {
    const target = byTest(page, button);
    const legs: [number, number][] = [[-30.5, -2.5], [-43.5, -2.5], [-43.5, 0.8], [-30.5, 0.8], [-30.5, -5.6], [-43.5, -5.6]];
    for (let i = 0; i < 24 && !(await target.isEnabled().catch(() => false) && await target.isVisible()); i++) {
      const [x, z] = legs[i % legs.length];
      await page.evaluate(([x, z]) => { void (window as unknown as TestWindow).__ms.game.player.go(x, z); }, [x, z]);
      await page.waitForTimeout(1200); // timed-mechanic: walking rolls the ball bigger
    }
    await expect(target, ready(`${button} becomes available`).message).toBeEnabled({ timeout: 30_000 });
    await target.click();
  };
  await roll("snowman-done");
  await shot(page, "snowman-base");
  await roll("snowman-stack");
  const finish = byTest(page, "snowman-finish");
  await visible(finish, "the two-ball snowman can be finished");
  await shot(page, "snowman-stacked");
  await finish.click();
  await visible(byTest(page, "snowman-designer"), "the snowman designer opens");
  const part = page.locator("[data-test^=snowman-part-hat-]").nth(1);
  if (await part.isVisible().catch(() => false)) await part.click();
  await shot(page, "snowman-designer");
  await byTest(page, "snowman-designer-done").click();
  await expect.poll(async () => (await state(page))?.winter?.snowmen, ready("the snowman stands in the field")).toBeGreaterThanOrEqual(1);
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "{}"));
  expect(saved.snowmen.length).toBeGreaterThanOrEqual(1);

  // All three tasks done: the candlelit evening, then the finale stage.
  await expect.poll(async () => (await state(page))?.winter?.evening ?? 0, ready("the evening falls")).toBeGreaterThan(0.5);
  await page.waitForTimeout(1500); // timed-mechanic: the evening camera settles
  await shot(page, "evening");
  for (let i = 0; i < 12 && (await winter(page))?.stage === "festival"; i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    if (await next.isVisible().catch(() => false)) await next.click().catch(() => {});
    else await page.waitForTimeout(500);
  }
  await expect.poll(() => winter(page), ready("the festival moves on to the finale")).toMatchObject({ stage: "finale" });
});

test("the year finale: Kai's goodbye, the memory tour into spring, “What season do you like?”, Four Seasons complete", async ({ page }) => {
  test.setTimeout(300_000);
  await checkpoint(page, "winter-finale", "finale");
  await stepTo(page, KAI);
  await talkTo(page, KAI);
  await nextLine(page, "Goodbye! See you next winter!");
  await visible(byTest(page, "winter-memories"), "the memory album shows the child's creations");
  await shot(page, "finale-album");
  await expect.poll(async () => (await state(page))?.season, { ...ready("the town turns to spring"), timeout: 120_000 }).toBe("spring");
  await nextLine(page, "The cherry blossoms are back. It's spring again!");
  await shot(page, "finale-spring");
  await nextLine(page, "You made our river, our houses, the lake, the waterfall and the mountain.");
  await nextLine(page, "Thank you for making our town!");
  await answer(page, "iLikeWinter");
  await nextLine(page, "I like winter, too!");
  for (let i = 0; i < 20 && (await winter(page))?.stage !== "complete"; i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    if (await next.isVisible().catch(() => false)) await next.click().catch(() => {});
    else await page.waitForTimeout(800);
  }
  await expect.poll(() => winter(page), { ...ready("winter completes"), timeout: 120_000 }).toMatchObject({ stage: "complete", done: true });
  await shot(page, "finale-complete");
});

test("free play: the lift menu offers three courses, the sled runs again, the lodge opens in spring, the lift waits for winter", async ({ page }) => {
  test.setTimeout(300_000);
  await checkpoint(page, "winter-free", "complete");
  await idle(page);
  await shot(page, "free-play");
  await tapScenery(page, "liftGate", null, "the lift gate");
  await visible(byTest(page, "winter-ski-hard"), "the course menu opens");
  await expect(byTest(page, "winter-ski-easy")).toBeVisible();
  await byTest(page, "winter-ski-normal").click();
  await expect.poll(async () => (await state(page))?.slope?.level, ready("the normal course starts")).toBe("normal");
  const skip = byTest(page, "slope-skip-lift");
  if (await skip.isVisible().catch(() => false)) await skip.click().catch(() => {});
  // Steering on touch: the on-screen buttons work too.
  const right = byTest(page, "slope-right");
  await expect.poll(async () => (await state(page))?.slope?.phase, ready("the normal run starts")).toMatch(/countdown|running|fallen/);
  if (await right.isVisible().catch(() => false)) {
    const box = (await right.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await expect.poll(async () => (await state(page))?.slope?.steer ?? 0, ready("the touch button steers")).toBeGreaterThan(0);
    await page.mouse.up();
  }
  await skiToTheEnd(page, "free-ski");
  await idle(page);

  await tapScenery(page, "sledStart", null, "the sled start");
  await skiToTheEnd(page, "free-sled");
  await idle(page);

  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons?.debugSetMonth(4));
  await idle(page);
  await tapScenery(page, "liftGate", null, "the lift gate in spring");
  await nextLine(page, "Let's come back in winter!");
  await idle(page);
  await tapScenery(page, "lodgeDoor", null, "the lodge door in spring");
  await expect.poll(async () => (await state(page))?.place, ready("the lodge is open in spring")).toBe("lodge");
  await shot(page, "lodge-spring");
});

test("the autumn finale offers winter: Yes turns the town to December and Kai waits in the plaza", async ({ page }) => {
  test.setTimeout(300_000);
  await checkpoint(page, "autumn-finale", "finale", "autumn");
  await expect.poll(async () => (await state(page))?.place, ready("the autumn finale walks up into the valley")).toBe("valley");
  const yes = byTest(page, "seasons-winter-yes");
  await until(page, yes, "Ren offers winter after the autumn finale");
  await shot(page, "offer");
  await yes.click();
  await visible(byTest(page, "seasons-winter-lapse"), "the autumn-to-winter lapse plays");
  await shot(page, "lapse");
  await nextLine(page, "Look! Snow! Our scarves are warm.");
  await shot(page, "lapse-scarves");
  for (let i = 0; i < 6; i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    if (!(await next.isVisible({ timeout: 1500 }).catch(() => false))) break;
    await next.click().catch(() => {});
  }
  await idle(page);
  expect(await state(page)).toMatchObject({ month: 12, season: "winter" });
  await expect.poll(() => winter(page), ready("winter begins with Kai")).toMatchObject({ stage: "arrival", marker: KAI });
  void REN;
});
