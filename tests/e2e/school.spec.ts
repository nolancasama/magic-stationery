/**
 * Plays Level 2 (the Classroom) end to end through the real UI at Chromebook
 * size, starting from a save where the shop is finished. Speech goes through
 * the test hook; desks and chairs are real Quick, Draw! drawings; the
 * characters are real held-out handwriting (UJI Pen Characters v2) judged by
 * the real glyph model. On the way: a wrong letter ("b" for "d") and a wrong
 * time ("seven o'clock") get a gentle second chance.
 */
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { PHRASES } from "../../src/speech/phrases.ts";
import { CLASS_CHAIRS } from "../../src/world/areas/classroom.ts";
import { artFromDrawing } from "../../src/draw/art.ts";
import type { Drawing } from "../../src/draw/drawing.ts";
import { speechOptions } from "./englishHelpers.ts";

type Strokes = number[][][];
const FIX = JSON.parse(fs.readFileSync(new URL("../fixtures/drawings.json", import.meta.url), "utf8")) as Record<string, Strokes>;
const GLYPHS = JSON.parse(fs.readFileSync(new URL("../fixtures/glyphs.json", import.meta.url), "utf8")) as Record<string, Strokes>;

interface Api {
  game: Game;
  state(): {
    area: string | null;
    waiting: string;
    steps: string[];
    school: { steps: string[]; slots: string[]; glyphs: string[] };
    model: number;
    glyphModel: number;
    events: string[];
    dialogue: string | null;
    stats: { calls: number };
  };
  say(text: string): boolean;
  clickSlot(id: string): boolean;
  clickPlace(id?: string): boolean;
  writeExample(target: string): boolean;
  drawStrokes(d: { strokes: { color: string; points: [number, number][] }[] }, color?: string): void;
}
const state = (page: Page) => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.state());

const SHOP_DONE = {
  v: 1,
  started: true,
  store: {
    steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"],
    slots: Object.fromEntries(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"].map((k) => [k, { tints: [null, null, null] }]))
  },
  settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: true, sfx: true, touchpadPen: false }
};

async function put(page: Page, strokes: Strokes, color = "#2f3a75") {
  const d = { strokes: strokes.map((s) => ({ color, points: s.map(([x, y]) => [x, y] as [number, number]) })) };
  await page.evaluate((dd) => (window as unknown as { __ms: Api }).__ms.drawStrokes(dd as never), d);
}

async function step(page: Page, seen: Set<string>) {
  const s = await state(page);
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  if (await page.locator("[data-test=complete-next]").isVisible()) {
    await page.click("[data-test=complete-next]");
    return;
  }
  if (s.waiting === "ask") {
    const options = await speechOptions(page);
    let text: string;
    if (options.length === 1) text = PHRASES[options[0]].en;
    else if (!s.school.steps.includes("time")) {
      // Answer the first time question wrongly once: the clock says eight.
      text = seen.has("wrongTime") ? "it's eight o'clock" : "it's seven o'clock";
      seen.add("wrongTime");
    } else text = "it's eight thirty";
    expect(await page.evaluate((t) => (window as unknown as { __ms: Api }).__ms.say(t), text)).toBe(true);
    return;
  }
  if (s.waiting.startsWith("slot:")) {
    const id = s.waiting.slice(5).split(",")[0];
    expect(await page.evaluate((i) => (window as unknown as { __ms: Api }).__ms.clickSlot(i), id)).toBe(true);
    return;
  }
  if (s.waiting === "draw") {
    const word = ((await page.locator(".draw-head .title .word").textContent()) ?? "").trim();
    const writing = await page.locator(".draw-panel.writing").count();
    if (!writing) {
      await put(page, FIX[word === "desk" ? "table" : word]);
      return;
    }
    if (word === "d" && !seen.has("wrongLetter")) {
      seen.add("wrongLetter");
      await put(page, GLYPHS.b);
      return;
    }
    if (GLYPHS[word]) await put(page, GLYPHS[word]);
    else expect(await page.evaluate((w) => (window as unknown as { __ms: Api }).__ms.writeExample(w), word)).toBe(true);
    return;
  }
  if (await next.isVisible()) {
    await next.click({ timeout: 2000 }).catch(() => {});
    return;
  }
  await page.waitForFunction((waiting) => {
    const { game } = (window as unknown as { __ms: Api }).__ms;
    const ready = document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost), [data-test=complete-next]");
    return game.waitingFor !== waiting || !game.scripting || !!ready?.getClientRects().length;
  }, s.waiting);
}

test("Level 2 can be completed: desks, chairs, the clock, the ABC and the bell", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&speed=5");
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), SHOP_DONE);
  await page.reload();
  await page.click("[data-test=continue]");
  await expect.poll(async () => (await state(page)).glyphModel, { timeout: 15000 }).toBe(63);
  await expect.poll(async () => (await state(page)).waiting, { timeout: 15000 }).toBe("place");
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.clickPlace("school"))).toBe(true);
  await expect.poll(async () => (await state(page)).area).toBe("school");

  const seen = new Set<string>();
  const t0 = Date.now();
  let classCaptured = false;
  for (;;) {
    const s = await state(page);
    if (!classCaptured && s.school.steps.includes("bell")) {
      const lineup = await page.evaluate((spots) => {
        const { game } = (window as unknown as { __ms: Api }).__ms;
        return ["ken", "yui", "taro"].map((id, i) => {
          const student = game.cast[id as "ken" | "yui" | "taro"];
          return {
            id, seated: student.seated, inClass: student.root.parent === game.school.scene,
            distance: Math.hypot(student.position.x - spots[i].x, student.position.z - spots[i].z)
          };
        });
      }, CLASS_CHAIRS);
      for (const student of lineup) {
        expect(student.inClass, student.id).toBe(true);
        expect(student.seated, student.id).toBe(true);
        expect(student.distance, student.id).toBeLessThanOrEqual(0.25);
      }
      await expect.poll(() => page.evaluate(() => {
        const { engine } = (window as unknown as { __ms: Api }).__ms.game;
        return engine.camPos.distanceTo(engine.goalPos);
      }), { message: "HARNESS_PRECONDITION_FAILED - classroom camera must settle" }).toBeLessThan(0.15);
      await page.screenshot({ path: ".tmp/shots-d/school-seated.png" });
      classCaptured = true;
    }
    if (s.school.steps.includes("bell") && await page.evaluate(() => !(window as unknown as { __ms: Api }).__ms.game.scripting)) break;
    if (Date.now() - t0 > Number(process.env.MS_PLAY_LIMIT ?? 420_000)) {
      throw new Error((classCaptured ? "Stuck after seating: " : "HARNESS_PRECONDITION_FAILED - class start not reached: ") + JSON.stringify(s));
    }
    await step(page, seen);
  }
  const s = await state(page);
  expect(s.school.steps).toEqual(["arrive", "desks", "clock", "time", "letters", "bell"]);
  expect(s.school.slots.sort()).toEqual(["chairs", "desks"]);
  expect(s.school.glyphs.sort()).toEqual(["ld", "lg", "lm", "lt", "n12", "n3", "n6", "n9"]);
  expect(s.stats.calls).toBeLessThan(110);
  const events = await page.evaluate(() => (window as unknown as { __ms: { game: { events: string[] } } }).__ms.game.events);
  expect(classCaptured, "HARNESS_PRECONDITION_FAILED - class start must be reached").toBe(true);
  expect(events.filter((event) => /^(stage|enter):fallback:/.test(event))).toEqual([]);
  // "b" for "d" was named, not accepted; real handwriting was accepted by the model (not the pen's help).
  expect(events.some((e) => e.startsWith("write:d:other"))).toBe(true);
  for (const t of ["3", "6", "9", "g", "m", "t"]) expect(events, t).toContain(`write:${t}:accept`);
  expect(errors).toEqual([]);

  // The handwriting survives a reload and the town shows the School restored.
  await page.reload();
  await page.click("[data-test=continue]");
  const after = await state(page);
  expect(after.school.glyphs.length).toBe(8);
  expect(after.school.steps).toContain("bell");
});

for (const writing of [false, true]) {
  test(`${writing ? "Writing 12" : "Drawing a desk"}: unchanged Finish presses do not replace effort, and explicit help finishes once`, async ({ page }) => {
    const word = writing ? "12" : "desk";
    const key = writing ? "n12" : "desks";
    const prefix = writing ? "write:12" : "verdict:desk";
    const save = {
      ...SHOP_DONE,
      settings: { ...SHOP_DONE.settings, mic: false, music: false, sfx: false },
      school: {
        steps: writing ? ["arrive", "desks"] : ["arrive"],
        slots: writing ? { desks: { tints: [null] }, chairs: { tints: [null] } } : {},
        glyphs: {}
      }
    };
    await page.goto("/?e2e=1&speed=5");
    await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), save);
    await page.reload();
    await page.locator("[data-test=continue]").click();
    await expect.poll(async () => (await state(page)).model, { timeout: 15_000 }).toBeGreaterThan(0);
    await expect.poll(async () => (await state(page)).glyphModel, { timeout: 15_000 }).toBe(63);
    await expect.poll(async () => (await state(page)).waiting).toBe("place");
    expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.clickPlace("school"))).toBe(true);
    const seen = new Set<string>();
    await expect.poll(async () => {
      if ((await state(page)).waiting === "draw") return true;
      await step(page, seen);
      return false;
    }, { timeout: 30_000, intervals: [80, 125] }).toBe(true);
    await expect(page.locator(".draw-head .word")).toHaveText(word);
    const finish = page.locator("[data-test=draw-finish]");
    const assist = page.locator("[data-test=draw-assist]");
    const hint = page.locator("[data-test=draw-hint]");
    for (let i = 0; i < 4; i++) await hint.click();
    await expect(assist, "Hint alone never unlocks completion help").toBeHidden();

    // This is one continuous scribble, so it cannot split into the two requested digits.
    // Chromium's touch input produces real pointerType=touch events and pointer capture.
    const paper = await page.locator("[data-test=draw-canvas]").boundingBox();
    if (!paper) throw new Error("HARNESS_PRECONDITION_FAILED - drawing paper has bounds");
    const touch = await page.context().newCDPSession(page);
    const points = Array.from({ length: 24 }, (_, i) => ({ x: paper.x + 55 + i * 10, y: paper.y + 55 + (i % 2) * 180 }));
    await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ ...points[0], id: 1 }] });
    for (const point of points.slice(1)) await touch.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ ...point, id: 1 }] });
    await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await touch.detach();
    const original = await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.draw.drawing);
    expect(original.strokes).toHaveLength(1);
    const settleAttempt = async (drawing: Drawing) => {
      const verdict = await page.evaluate((p) => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith(p + ":")).at(-1), prefix);
      expect(verdict).not.toBe(prefix + ":accept");
      if (verdict?.startsWith(prefix + ":surprise:")) {
        // A real model may confidently name this scribble. The first genuine
        // surprise reopens blank; redraw the same geometry to test its baseline.
        await expect.poll(() => page.evaluate(() => {
          const { draw } = (window as unknown as { __ms: Api }).__ms.game;
          return draw.isOpen && draw.drawing.strokes.length === 0;
        }), { timeout: 20_000 }).toBe(true);
        await page.evaluate((d) => (window as unknown as { __ms: Api }).__ms.game.draw.inject(d), drawing);
      }
    };
    await finish.click();
    await expect.poll(() => page.evaluate((p) => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith(p + ":")).length, prefix)).toBeGreaterThan(0);
    await settleAttempt(original);
    await expect(assist).toBeHidden();
    // Individual rapid presses allow recognition to run between presses; every drawing is unchanged.
    for (let i = 0; i < 10; i++) await finish.click();
    const nudge = writing ? "Try changing your letter, or use Hint!" : "Try changing your picture, or use Hint!";
    await expect(page.locator(".pen-bubble")).toContainText(nudge);
    await expect(assist).toBeHidden();
    expect(await page.evaluate((p) => (window as unknown as { __ms: Api }).__ms.game.events.some((e) => e === p + ":accept" || e === p + ":assist"), prefix)).toBe(false);

    await page.locator("[data-test=draw-close]").click();
    await page.locator("[data-test=draw-stop]").click();
    await expect.poll(async () => (await state(page)).waiting).toBe(`slot:${key}`);
    expect(await page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.clickSlot(id), key)).toBe(true);
    await expect(finish).toBeVisible();
    await page.evaluate((d) => (window as unknown as { __ms: Api }).__ms.game.draw.inject(d), original);
    await finish.click();
    await expect(page.locator(".pen-bubble")).toContainText(nudge);
    await expect(assist, "closing and reopening retains the genuine-attempt baseline").toBeHidden();

    const revised: Drawing = { strokes: original.strokes.map((s) => ({ ...s, points: s.points.map(([x, y]) => [x * 0.55 + 185, y * 0.55 + 15]) })) };
    await page.evaluate((d) => (window as unknown as { __ms: Api }).__ms.game.draw.inject(d), revised);
    const beforeRevision = await page.evaluate((p) => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith(p + ":")).length, prefix);
    await finish.click();
    await expect.poll(() => page.evaluate((p) => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith(p + ":")).length, prefix)).toBeGreaterThan(beforeRevision);
    await settleAttempt(revised);
    await expect(assist, "a second genuine miss with stencil help unlocks the explicit choice").toBeVisible();
    await expect(assist).toContainText("Finish with Help");
    const helpBounds = await assist.boundingBox();
    const finishBounds = await finish.boundingBox();
    expect(helpBounds).not.toBeNull();
    expect(finishBounds).not.toBeNull();
    expect(helpBounds!.y + helpBounds!.height).toBeLessThanOrEqual(finishBounds!.y);
    expect(finishBounds!.y + finishBounds!.height).toBeLessThanOrEqual(768);
    await page.screenshot({ path: test.info().outputPath(`finish-with-help-${writing ? "writing-12" : "desk"}.png`) });
    await assist.evaluate((button) => {
      (button as HTMLButtonElement).click();
      (document.querySelector("[data-test=draw-finish]") as HTMLButtonElement).click();
      (button as HTMLButtonElement).click();
    });
    await expect(page.locator(".draw-veil")).toBeHidden();
    await expect.poll(() => page.evaluate(({ writing, key }) => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      return writing ? g.save.school.glyphs[key as "n12"] : g.save.school.slots.desks?.arts?.[0];
    }, { writing, key }), { timeout: 15_000 }).toEqual(artFromDrawing(revised));
    expect(await page.evaluate((p) => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e === p + ":assist").length, prefix)).toBe(1);
    await expect.poll(async () => (await state(page)).dialogue, { timeout: 15_000 }).toContain(writing ? "12" : "Desks");
  });
}
