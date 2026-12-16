import { expect, test, type Locator, type Page } from "@playwright/test";
import { presetSave } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { defaults } from "../../src/game/save.ts";
import type { StoryEngine } from "../../src/seasons/stories/engine.ts";
import { goldfishDrawing } from "../../src/seasons/testArt.ts";
import { answerSentence, sentenceOption } from "./englishHelpers.ts";

type SeasonsState = ReturnType<NonNullable<Game["seasons"]>["state"]>;
type TestWindow = Omit<Window, "__ms"> & {
  __ms: {
    game: Game;
    jumpToCheckpoint(id: string): void;
    state(): { seasons: SeasonsState | null };
  };
};

const READY_TIMEOUT = 60_000;
const ready = (message: string) => ({
  timeout: READY_TIMEOUT,
  message: `HARNESS_PRECONDITION_FAILED - ${message}`
});
const byTest = (page: Page, id: string) => page.locator(`[data-test="${id}"]`);
const dialogue = (page: Page) => page.locator(".dialogue:not(.hidden)");
const spoken = (page: Page, line: string) => dialogue(page).locator(".en").filter({ hasText: line });
const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state().seasons);
const summer = async (page: Page) => (await state(page))?.stories.find((story) => story.id === "summer");
const activities = async (page: Page) => (await summer(page))?.activity;

/** `MS_SHOTS=<dir>` saves evidence frames (still functional tests). */
async function shot(page: Page, name: string) {
  const dir = process.env.MS_SHOTS;
  if (dir) await page.screenshot({ path: `${dir}/summer-${name}.png` });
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
  }), ready("the festival is ready for exploration")).toBe(true);
}

async function checkpoint(page: Page, id: string, stage: string) {
  const save = presetSave("done", { ...defaults().settings, mic: false, music: false, sfx: false, japanese: true });
  await page.addInitScript((original) => {
    if (sessionStorage.getItem("summer-test-seeded")) return;
    localStorage.setItem("ms.save.v1", JSON.stringify(original));
    sessionStorage.setItem("summer-test-seeded", "1");
  }, save);
  await page.goto("/?e2e=1&debug=1&speed=3");
  await expect.poll(() => page.evaluate(() => typeof (window as unknown as TestWindow).__ms?.jumpToCheckpoint),
    ready("the debug checkpoint hook is installed")).toBe("function");
  await page.evaluate((target) => (window as unknown as TestWindow).__ms.jumpToCheckpoint(target), id);
  await page.waitForURL((url) => url.searchParams.get("go") === "1", { timeout: READY_TIMEOUT })
    .catch(() => { throw new Error(ready(`the checkpoint ${id} reloads the game`).message); });
  await idle(page);
  await expect.poll(() => summer(page), ready(`the checkpoint ${id} reaches ${stage}`)).toMatchObject({ stage });
  // Minimise the debug panel so it never covers the conversation's sentence tiles.
  const panel = page.locator("[data-test=debug]");
  if (await panel.isVisible() && !(await panel.evaluate((el) => el.classList.contains("min")))) await panel.locator(".dbg-head").click();
  if (stage === "matsuri") {
    await expect.poll(() => activities(page), ready(`the checkpoint ${id} places the child`))
      .toMatchObject({ checkpoint: id });
    await expect.poll(async () => (await state(page))?.town?.summer, ready("the evening festival is open"))
      .toMatchObject({ stalls: { open: true }, evening: 1 });
  }
}

/** Poll for a point on the intended resident that is currently clickable through the real game canvas. */
async function talkTo(page: Page, id: string) {
  await idle(page);
  let target = { x: 0, y: 0 };
  await expect.poll(async () => {
    const point = await page.evaluate((id) => {
      const { game, state } = (window as unknown as TestWindow).__ms;
      const { engine } = game;
      if (engine.camPos.distanceTo(engine.goalPos) > 0.06 || engine.camLook.distanceTo(engine.goalLook) > 0.06) return null;
      const seasons = game.seasons;
      const stories = (seasons as unknown as { stories: StoryEngine | null })?.stories;
      if (!seasons || !stories) return null;
      const resident = stories.resident(id);
      if (!resident.root.visible || !resident.root.parent) return null;
      const clickable = (point: { x: number; y: number } | null) => point &&
        document.elementFromPoint(point.x, point.y) === engine.canvas && seasons.hits(point.x, point.y);
      const marker = state().seasons?.stories.find((story) => story.marker === id)?.star;
      if (marker && clickable(marker)) return marker;
      const head = resident.head.getWorldPosition(resident.position.clone());
      for (const point of [engine.toScreen(head), engine.toScreen(head.setY(head.y - 0.22))]) {
        if (!point || !clickable(point)) continue;
        const hit = engine.pick(point.x, point.y, stories.roots());
        if (hit && stories.hit(hit.object) === id) return point;
      }
      return null;
    }, id);
    if (point) target = point;
    return !!point;
  }, ready(`${id} is visible and clickable beside this checkpoint`)).toBe(true);
  await page.mouse.click(target.x, target.y);
  await expect.poll(async () => (await state(page))?.activity, ready(`the click starts the conversation with ${id}`)).toBe(id);
}

async function nextLine(page: Page, line: string) {
  await visible(spoken(page, line), `the conversation reaches “${line}”`);
  const next = dialogue(page).locator("[data-test=next]:not(.ghost)");
  await visible(next, "the dialogue has a Next button");
  await next.click();
}

async function nextLineOrControl(page: Page, line: string, control: Locator) {
  await visible(spoken(page, line).or(control).first(), `“${line}” or its response control is visible`);
  if (await spoken(page, line).isVisible()) await nextLine(page, line);
  await visible(control, `the response control for “${line}” is visible`);
}

test("orders stall food and eats it in three bites", async ({ page }) => {
  await checkpoint(page, "summer-food-order", "matsuri");
  await expect.poll(() => activities(page), ready("the child starts with empty hands")).toMatchObject({ heldFood: null });
  await talkTo(page, "summer-aki");
  await nextLineOrControl(page, "What do you want?", sentenceOption(page, "summerFood:strawberry"));
  await answerSentence(page, "summerFood:strawberry");
  await nextLine(page, "Here you are!");
  await visible(sentenceOption(page, "thankYou"), "the keeper has handed over the order");
  await answerSentence(page, "thankYou");
  await idle(page);

  const eat = byTest(page, "summer-eat");
  await expect.poll(() => activities(page)).toMatchObject({ heldFood: "strawberry", bites: 0 });
  await shot(page, "food-held");
  for (const bites of [1, 2, 3]) {
    await visible(eat, "the Eat button is available while carrying food");
    await eat.click();
    if (bites < 3) {
      await expect.poll(() => activities(page)).toMatchObject({ heldFood: "strawberry", bites, eating: false });
      await idle(page);
      await shot(page, `food-bite${bites}`);
    }
  }
  await expect.poll(() => activities(page)).toMatchObject({ heldFood: null, eating: false });
  await expect(eat).toBeHidden();
});

test("draws Sora's first goldfish with the pointer and leaves the game through Done", async ({ page }) => {
  await checkpoint(page, "summer-goldfish-draw", "matsuri");
  await talkTo(page, "summer-sora");
  await nextLine(page, "Can you draw a goldfish?");
  const canvas = byTest(page, "draw-canvas");
  await visible(canvas, "the goldfish canvas is open");
  const box = await canvas.boundingBox();
  expect(box, ready("the goldfish canvas has pointer coordinates").message).toBeTruthy();
  const { x, y, width, height } = box!;
  const scale = Math.min(width, height) * 0.8 / 255;
  const offset = { x: x + (width - 255 * scale) / 2, y: y + (height - 255 * scale) / 2 };
  for (const { points } of goldfishDrawing().strokes) {
    await page.mouse.move(offset.x + scale * points[0][0], offset.y + scale * points[0][1]);
    await page.mouse.down();
    for (const [u, v] of points.slice(1)) await page.mouse.move(offset.x + scale * u, offset.y + scale * v, { steps: 3 });
    await page.mouse.up();
  }
  await byTest(page, "draw-finish").click();
  await nextLine(page, "Let's scoop goldfish!");
  const overlay = byTest(page, "goldfish-overlay");
  await expect(overlay).toBeVisible();
  if (process.env.MS_SHOTS) {
    await shot(page, "goldfish-start");
    const tank = (await overlay.locator("canvas").first().boundingBox())!;
    await page.mouse.move(tank.x + tank.width * 0.3, tank.y + tank.height * 0.5);
    await page.mouse.down();
    for (let i = 0; i <= 24; i++) {
      await page.mouse.move(tank.x + tank.width * (0.3 + 0.4 * i / 24), tank.y + tank.height * (0.5 + 0.2 * Math.sin(i / 3)), { steps: 2 });
      if (i === 12) await shot(page, "goldfish-scooping");
    }
    await page.mouse.up();
    await page.waitForTimeout(600);
    await shot(page, "goldfish-lifted");
  }
  const done = overlay.getByRole("button", { name: /\bDone\b/i });
  await visible(done, "the goldfish game offers Done");
  await done.click();
  await expect(overlay).toBeHidden();
  await nextLine(page, "Let's try again!");
  await idle(page);
  expect(await page.evaluate(() => !!JSON.parse(localStorage.getItem("ms.seasons.v1") ?? "{}").creations?.["summer-goldfish"]))
    .toBe(true);
});

test("manually launches one firework at Taka's station", async ({ page }) => {
  await checkpoint(page, "summer-launch", "matsuri");
  const before = (await activities(page))?.manualLaunches;
  if (typeof before !== "number") throw new Error(ready("the launch checkpoint exposes a launch count").message);
  await talkTo(page, "summer-taka");
  const panel = byTest(page, "launch-panel");
  await expect(panel).toBeVisible();
  const launch = panel.getByRole("button", { name: /\bLaunch\b/i });
  await visible(launch, "the launch panel offers a Launch button");
  await expect(launch, ready("a firework design can be launched").message).toBeEnabled({ timeout: READY_TIMEOUT });
  await shot(page, "launch-panel");
  await launch.click();
  await expect.poll(() => activities(page)).toMatchObject({ manualLaunches: before + 1 });
  if (process.env.MS_SHOTS) { await page.waitForTimeout(2500); await shot(page, "launch-burst"); }
});

test("Ren waits for a Yes before starting the fireworks finale", async ({ page }) => {
  await checkpoint(page, "summer-matsuri", "matsuri");
  expect(await summer(page)).toMatchObject({ marker: "summer-taka" });
  await expect(page.locator("[data-test=objective] .en")).toHaveText("Launch your fireworks with Taka!");
  await talkTo(page, "summer-taka");
  await nextLineOrControl(page, "Are you ready?", sentenceOption(page, "letsGo"));
  await answerSentence(page, "letsGo");
  const panel = byTest(page, "launch-panel");
  await panel.getByRole("button", { name: /\bLaunch\b/i }).click();
  await expect.poll(() => activities(page)).toMatchObject({ manualLaunches: 1 });
  await panel.getByRole("button", { name: /\bExit\b/i }).click();
  await nextLine(page, "Beautiful! Enjoy the festival!");
  const yes = byTest(page, "summer-finale-yes");
  async function offer() {
    // Ren waits at the festival gate, out of the launch deck's frame: step next to him first.
    await page.evaluate(() => {
      const g = (window as unknown as TestWindow).__ms.game;
      const seasons = g.seasons as unknown as { stories: StoryEngine; town: { nav: { collides(x: number, z: number, r: number): boolean } } };
      const ren = seasons.stories.resident("house-lot-2").position;
      const spot = [[0, 1.7], [1.3, 1.1], [-1.3, 1.1], [1.7, 0], [-1.7, 0], [0, -1.7]]
        .map(([dx, dz]) => ({ x: ren.x + dx, z: ren.z + dz }))
        .find((p) => !seasons.town.nav.collides(p.x, p.z, g.player.radius));
      if (spot) { g.player.stop(); g.player.place(spot.x, spot.z, Math.atan2(ren.x - spot.x, ren.z - spot.z)); }
    });
    await talkTo(page, "house-lot-2");
    await nextLineOrControl(page, "Are you ready for the big fireworks?", yes);
  }
  await offer();
  const no = byTest(page, "summer-finale-no");
  await visible(no, "Ren offers Not yet");
  await no.click();
  await idle(page);
  expect(await summer(page)).toMatchObject({ stage: "matsuri", done: false });

  await offer();
  await yes.click();
  await nextLine(page, "Let's watch the fireworks!");
  await expect.poll(() => summer(page)).toMatchObject({ stage: "finale", done: false });
});

test("completed summer can switch from day to night and back", async ({ page }) => {
  await checkpoint(page, "summer-free", "complete");
  const toggle = byTest(page, "summer-daynight");
  const evening = async () => (await state(page))?.town?.summer.evening;
  await expect.poll(evening, ready("completed summer starts in daylight")).toBe(0);
  await visible(toggle, "completed summer has a Day/Night button");
  await expect(toggle).toContainText("Night");
  await toggle.click();
  await expect.poll(evening).toBe(1);
  await idle(page);
  await expect(toggle).toContainText("Day");
  await shot(page, "free-night");
  await toggle.click();
  await expect.poll(evening).toBe(0);
  await idle(page);
  await expect(toggle).toContainText("Night");
});
