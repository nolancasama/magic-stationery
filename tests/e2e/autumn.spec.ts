/**
 * Autumn expansion (2026-12-28): Waterfall Valley from debug checkpoints. Ren's invitation, the trail from the
 * lake's north shore into the valley and back, the waterfall painted on the cliff with the pointer and its
 * restoration, persistence over a reload, the trail closed in another season, the harvest order with tapped
 * produce, and the finale. Mic off throughout (sentence builder). `MS_SHOTS=<dir>` saves evidence frames.
 */
import { expect, test, type Locator, type Page } from "@playwright/test";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { StoryEngine } from "../../src/seasons/stories/engine.ts";
import { appleDrawing } from "../../src/seasons/testArt.ts";
import type { PhraseId } from "../../src/speech/phrases.ts";
import { answerSentence, sentenceOption } from "./englishHelpers.ts";

type SeasonsState = ReturnType<NonNullable<Game["seasons"]>["state"]>;
type TestWindow = Omit<Window, "__ms"> & {
  __ms: { game: Game; jumpToCheckpoint(id: string): void; state(): { seasons: SeasonsState | null } };
};

const READY_TIMEOUT = 60_000;
const ready = (message: string) => ({ timeout: READY_TIMEOUT, message: `HARNESS_PRECONDITION_FAILED - ${message}` });
const byTest = (page: Page, id: string) => page.locator(`[data-test="${id}"]`);
const dialogue = (page: Page) => page.locator(".dialogue:not(.hidden)");
const spoken = (page: Page, line: string) => dialogue(page).locator(".en").filter({ hasText: line });
const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state().seasons);
const autumn = async (page: Page) => (await state(page))?.stories.find((story) => story.id === "autumn");
const REN = "house-lot-2", EMI = "house-lot-1";

async function shot(page: Page, name: string) {
  const dir = process.env.MS_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/autumn-${name}.png` });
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

async function checkpoint(page: Page, id: string, stage: string, story = "autumn") {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false, japanese: true });
  await page.addInitScript((original) => {
    if (sessionStorage.getItem("autumn-test-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(original));
    sessionStorage.setItem("autumn-test-seeded", "1");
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

/** Click a resident to talk. A far resident is a few pixels tall: a click that lands on the ground instead walks the
 * child closer, so aim again (up to four clicks) rather than fail on one near miss. */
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

async function walk(page: Page, x: number, z: number) {
  await page.evaluate(([x, z]) => { void (window as unknown as TestWindow).__ms.game.player.go(x, z); }, [x, z]);
}

async function place(page: Page) {
  return (await state(page))?.place;
}

test("Ren's invitation, the trail into the valley, the painted waterfall and its restoration, back to the lake and a reload", async ({ page }) => {
  test.setTimeout(300_000);
  await checkpoint(page, "autumn-arrival", "arrival");
  await shot(page, "arrival");
  await talkTo(page, REN);
  await answer(page, "letsGo");
  await nextLine(page, "The mountain trail starts here");
  await idle(page);
  await expect.poll(() => autumn(page)).toMatchObject({ stage: "trail" });
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.state().seasons?.trail)).toMatchObject({ open: true });

  // Up the trail: a tap on the ground first (touch-style movement), then on to the trail's top.
  await walk(page, 32.2, -26.2);
  await expect.poll(async () => (await state(page))?.player?.z ?? 0, ready("the child reaches the north shore")).toBeLessThan(-25);
  await shot(page, "trail-mouth");
  await walk(page, 32.2, -33.4);
  await expect.poll(() => place(page), ready("the trail leads into the valley")).toBe("valley");
  await nextLine(page, "Welcome to Waterfall Valley!");
  await nextLine(page, "Look at the mountain!");
  await shot(page, "valley-welcome");
  await answer(page, "aWaterfall");
  await answer(page, "letsMakeAWaterfall");

  // Paint two streams down the cliff with the pointer, joined lower down.
  const mode = byTest(page, "landscape-waterfall");
  await visible(mode, "landscape mode opens on the cliff");
  await page.waitForTimeout(1600); // timed-mechanic: the held camera eases onto the cliff
  const screen = (points: [number, number][]) => page.evaluate((points) => {
    const { game } = (window as unknown as TestWindow).__ms;
    const camera = game.engine.camera;
    const canvas = document.querySelector("[data-test=landscape-canvas]")!.getBoundingClientRect();
    return points.map(([x, y]) => {
      const z = -27.6 + 0.011 * x * x + 0.55;
      const v = camera.position.clone().set(x, y, z).project(camera);
      return [canvas.left + (v.x + 1) / 2 * canvas.width, canvas.top + (1 - v.y) / 2 * canvas.height] as [number, number];
    });
  }, points);
  for (const stroke of [[[-1.6, 13], [-1.4, 10], [-0.8, 7.5]], [[1.8, 12.6], [1.4, 10], [0.6, 7.5], [0.4, 4.5]]] as [number, number][][]) {
    const pts = await screen(stroke);
    await page.mouse.move(pts[0][0], pts[0][1]);
    await page.mouse.down();
    for (const [x, y] of pts.slice(1)) await page.mouse.move(x, y, { steps: 8 });
    await page.mouse.up();
  }
  await shot(page, "waterfall-painted");
  await byTest(page, "landscape-done").click();
  await visible(byTest(page, "landscape-ok"), "the fitted waterfall is offered");
  await shot(page, "waterfall-fitted");
  await byTest(page, "landscape-ok").click();
  await expect.poll(async () => (await state(page))?.panorama, ready("the restoration cinematic plays")).toBe(true);
  await page.waitForTimeout(2500);
  await shot(page, "restoration");
  await nextLine(page, "A waterfall! It's beautiful!");
  await nextLine(page, "Thank you!");
  await nextLine(page, "Let's go back to town.");
  await idle(page);
  await expect.poll(() => autumn(page)).toMatchObject({ stage: "harvest" });
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "{}"));
  expect(saved.geography.waterfall).toMatchObject({ v: 1 });
  expect(saved.creations["autumn-waterfall"]).toBeTruthy();
  expect((await state(page))?.valley).toMatchObject({ restored: true, flow: { fall: 1, basin: 1, stream: 1 } });
  await shot(page, "valley-restored");

  // Down the trail: the valley's south exit returns the child to the lake's north shore.
  await walk(page, 0.4, 40.6);
  await expect.poll(() => place(page), ready("the exit returns to town")).toBe("town");
  const back = (await state(page))?.player;
  expect(back?.x).toBeGreaterThan(30);
  expect(back?.z).toBeGreaterThan(-33);
  expect(back?.z).toBeLessThan(-26);
  await idle(page);
  expect((await state(page))?.trail).toMatchObject({ creek: true });

  // Reload: the waterfall is still there (the checkpoint's sandbox save; back into Four Seasons from the panel).
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!(window as unknown as TestWindow).__ms?.game), ready("the game reloads")).toBe(true);
  const seasonsOn = await expect.poll(() => page.evaluate(() => !!(window as unknown as TestWindow).__ms.game.seasons), { timeout: 5000 })
    .toBe(true).then(() => true, () => false);
  if (!seasonsOn) await byTest(page, "seasons-toggle").click();
  if ((await state(page))?.stage !== "town") {
    await visible(byTest(page, "seasons-go"), "the debug panel offers Four Seasons");
    await byTest(page, "seasons-go").click();
  }
  await expect.poll(() => autumn(page), ready("the reload restores autumn")).toMatchObject({ stage: "harvest" });
  await idle(page);
  await walk(page, 32.2, -33.4);
  await expect.poll(() => place(page), ready("the trail opens again after the reload")).toBe("valley");
  await expect.poll(async () => (await state(page))?.valley).toMatchObject({ restored: true });
  await idle(page);
  await shot(page, "valley-after-reload");
});

test("the trail is closed outside autumn and the harvest order is picked by hand and handed over", async ({ page }) => {
  test.setTimeout(240_000);
  await checkpoint(page, "autumn-harvest", "harvest");
  await idle(page);
  // Another season: the trail turns the child back with a note (the valley waits for autumn).
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons?.debugSetMonth(8));
  await walk(page, 32.2, -33.4);
  await visible(page.getByText("Let's come back in autumn!"), "the trail refuses outside autumn");
  expect(await place(page)).toBe("town");
  await page.evaluate(() => (window as unknown as TestWindow).__ms.game.seasons?.debugSetMonth(10));
  await expect.poll(() => autumn(page)).toMatchObject({ stage: "harvest" });
  await page.evaluate(() => { void (window as unknown as TestWindow).__ms.game.player.go(13.9, -7.2); });
  await idle(page);

  await talkTo(page, EMI);
  await answer(page, "whatDoYouWant");
  await answer(page, "howMany");
  await nextLine(page, "Three, please.");
  const canvas = byTest(page, "draw-canvas");
  await visible(canvas, "the apple drawing opens");
  const box = (await canvas.boundingBox())!;
  const scale = Math.min(box.width, box.height) * 0.8 / 255;
  const offset = { x: box.x + (box.width - 255 * scale) / 2, y: box.y + (box.height - 255 * scale) / 2 };
  for (const { points } of appleDrawing().strokes) {
    await page.mouse.move(offset.x + scale * points[0][0], offset.y + scale * points[0][1]);
    await page.mouse.down();
    for (const [u, v] of points.slice(1)) await page.mouse.move(offset.x + scale * u, offset.y + scale * v, { steps: 2 });
    await page.mouse.up();
  }
  await byTest(page, "draw-finish").click();
  await nextLine(page, "Please pick three apples!");
  await idle(page);
  await shot(page, "harvest-grown");

  for (let picked = 1; picked <= 3; picked++) {
    let target = { x: 0, y: 0 };
    await expect.poll(async () => {
      const point = await page.evaluate(() => {
        const { game } = (window as unknown as TestWindow).__ms;
        const stories = (game.seasons as unknown as { stories: StoryEngine | null })?.stories;
        const engine = game.engine;
        if (!stories || engine.camPos.distanceTo(engine.goalPos) > 0.08) return null;
        for (const sprite of stories.sceneryTargets()) {
          const p = engine.toScreen(sprite.getWorldPosition(sprite.position.clone()).setY(sprite.getWorldPosition(sprite.position.clone()).y + 0.12));
          if (p && document.elementFromPoint(p.x, p.y) === engine.canvas && engine.pick(p.x, p.y, [sprite])) return p;
        }
        return null;
      });
      if (point) target = point;
      return !!point;
    }, ready(`a ripe apple is tappable (${picked})`)).toBe(true);
    await page.mouse.click(target.x, target.y);
    await expect.poll(async () => (await autumn(page))?.activity, ready(`the apple is picked (${picked})`)).toMatchObject({ picked });
    await idle(page);
  }
  await shot(page, "harvest-picked");
  await talkTo(page, EMI);
  await answer(page, "hereYouAre");
  await nextLine(page, "Thank you.");
  await nextLine(page, "Talk to Ren next!");
  await idle(page);
  await expect.poll(async () => (await autumn(page))?.activity).toMatchObject({ delivered: ["apple"], picked: 0, order: "sweetPotato" });
  await expect.poll(async () => (await autumn(page))?.marker, ready("Ren takes the next order")).toBe(REN);
});

test("the autumn finale gathers everyone in the valley and completes autumn", async ({ page }) => {
  test.setTimeout(240_000);
  await checkpoint(page, "autumn-finale", "finale");
  await expect.poll(() => place(page), ready("the finale checkpoint walks up into the valley")).toBe("valley");
  await nextLine(page, "Look at the mountain!");
  await nextLine(page, "It's beautiful!");
  await nextLine(page, "Thank you for the waterfall!");
  await page.waitForTimeout(4000);
  await shot(page, "finale-flurry");
  await nextLine(page, "Brr! It's cold.");
  await shot(page, "finale-snow");
  await nextLine(page, "Winter is coming!");
  // 2026-12-28 winter: Ren offers winter (Yes is covered in winter.spec); Not yet keeps autumn's free play.
  const notYet = byTest(page, "seasons-winter-no");
  for (let i = 0; i < 6 && !(await notYet.isVisible()); i++) {
    const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
    await visible(notYet.or(next).first(), "Ren offers winter");
    if (await next.isVisible() && !(await notYet.isVisible())) await next.click();
  }
  await notYet.click();
  await nextLine(page, "Tap the calendar to go to winter.");
  await idle(page);
  await expect.poll(() => autumn(page)).toMatchObject({ stage: "complete", done: true });
  expect((await state(page))?.valley?.guests?.length).toBeGreaterThanOrEqual(3);
  await shot(page, "free-play");
});

test("the summer finale offers autumn: Yes turns the town to October and Ren invites the child to the mountains", async ({ page }) => {
  test.setTimeout(240_000);
  // The proven summer.spec path: one launch at Taka's station, then Ren's finale offer.
  await checkpoint(page, "summer-matsuri", "matsuri", "summer");
  await talkTo(page, "summer-taka");
  await visible(spoken(page, "Are you ready?").or(sentenceOption(page, "letsGo")).first(), "Taka asks if the child is ready");
  if (await spoken(page, "Are you ready?").isVisible()) await nextLine(page, "Are you ready?");
  await answerSentence(page, "letsGo");
  const panel = byTest(page, "launch-panel");
  await panel.getByRole("button", { name: /\bLaunch\b/i }).click();
  await expect.poll(async () => (await state(page))?.stories.find((entry) => entry.id === "summer")?.activity?.manualLaunches).toBe(1);
  await panel.getByRole("button", { name: /\bExit\b/i }).click();
  await nextLine(page, "Beautiful! Enjoy the festival!");
  // Ren waits at the festival gate, out of the launch deck's frame: step next to him first (as summer.spec does).
  await page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    const seasons = g.seasons as unknown as { stories: StoryEngine; town: { nav: { collides(x: number, z: number, r: number): boolean } } };
    const ren = seasons.stories.resident("house-lot-2").position;
    const spot = [[0, 1.7], [1.3, 1.1], [-1.3, 1.1], [1.7, 0], [-1.7, 0], [0, -1.7]]
      .map(([dx, dz]) => ({ x: ren.x + dx, z: ren.z + dz }))
      .find((p) => !seasons.town.nav.collides(p.x, p.z, g.player.radius));
    if (spot) { g.player.stop(); g.player.place(spot.x, spot.z, Math.atan2(ren.x - spot.x, ren.z - spot.z)); }
  });
  await talkTo(page, REN);
  const finaleYes = byTest(page, "summer-finale-yes");
  await visible(spoken(page, "Are you ready for the big fireworks?").or(finaleYes).first(), "Ren offers the fireworks finale");
  if (await spoken(page, "Are you ready for the big fireworks?").isVisible()) await nextLine(page, "Are you ready for the big fireworks?");
  await visible(finaleYes, "Ren offers Yes");
  await finaleYes.click();
  await nextLine(page, "Let's watch the fireworks!");
  await nextLine(page, "The leaves are changing. Autumn is coming!");
  const yes = byTest(page, "seasons-autumn-yes");
  await visible(yes, "Ren offers autumn");
  await yes.click();
  await visible(byTest(page, "seasons-autumn-lapse"), "the summer-to-autumn lapse plays");
  await shot(page, "lapse");
  await idle(page);
  expect(await state(page)).toMatchObject({ month: 10, season: "autumn" });
  await expect.poll(() => autumn(page), ready("autumn begins with Ren's invitation")).toMatchObject({ stage: "arrival", marker: REN });
  await expect(page.locator("[data-test=objective] .en")).toHaveText("Talk to Ren by the lake!");
});
