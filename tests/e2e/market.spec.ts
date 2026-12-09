import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import {
  GLYPH_KEYS, SCHOOL_SLOT_KEYS, SCHOOL_STEPS, SLOT_KEYS, STORE_STEPS, ZOO_SLOT_KEYS, ZOO_STEPS
} from "../../src/game/save.ts";
import { PHRASES } from "../../src/speech/phrases.ts";
import { speechOptions } from "./englishHelpers.ts";

interface MarketApi {
  state(): { area: string | null; waiting: string; dialogue: string | null; model: number };
  say(text: string): boolean;
  clickSlot(id: string): boolean;
  clickPlace(id: string): boolean;
  drawExample(word: string, color?: string): boolean;
  game: Game;
}

const state = (page: Page) => page.evaluate(() => (window.__ms as unknown as MarketApi).state());
const art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 5, 5] }] };
const filled = (keys: string[]) => Object.fromEntries(keys.map((k) => [k, { tints: [null] }]));
const SAVE = {
  v: 1,
  started: true,
  store: { steps: STORE_STEPS, slots: filled(SLOT_KEYS) },
  school: { steps: SCHOOL_STEPS, slots: filled(SCHOOL_SLOT_KEYS), glyphs: Object.fromEntries(GLYPH_KEYS.map((k) => [k, art])) },
  zoo: { steps: ZOO_STEPS, slots: filled(ZOO_SLOT_KEYS) },
  settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: true, sfx: true, touchpadPen: false }
};
const COLORS: Record<string, string> = { orange: "#fb8c00", tomato: "#e53935" };

test("Level 4 restores the market and accepts each handoff on the first answer", async ({ page }) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&speed=5");
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), SAVE);
  await page.reload();
  await page.click("[data-test=continue]");
  await expect.poll(async () => (await state(page)).model, { timeout: 20000 }).toBeGreaterThan(100);
  await expect.poll(async () => (await state(page)).waiting, { timeout: 20000 }).toBe("place");
  expect(await page.evaluate(() => (window.__ms as unknown as MarketApi).clickPlace("market"))).toBe(true);
  await expect.poll(async () => (await state(page)).area).toBe("market");

  const picks = new Map<string, number>();
  const counts: number[] = [];
  const stock: { id: string; shown: number; expected: number }[] = [];
  const orderQuestions = ["What do you want?", "How many?", "Here you are."];
  const answers = [
    "Hello!", ...orderQuestions, ...orderQuestions, ...orderQuestions, ...orderQuestions,
    "I want eggs, please.", "One, please.", "Thank you."
  ];
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const objective = page.locator("[data-test=objective]:not(.hidden)");
  const say = (s: string) => page.evaluate((text) => (window.__ms as unknown as MarketApi).say(text), s);
  const album = page.locator("[data-test=complete-next]");
  const deadline = Date.now() + 400_000;
  const entranceShots = new Set<string>();
  let chooserCaptured = false;
  while (!(await album.isVisible())) {
    const s = await state(page);
    if (Date.now() > deadline) throw new Error("Stuck at " + JSON.stringify(s));
    if (process.env.MS_SHOTS && entranceShots.size < 2) {
      const id = await page.evaluate(() => {
        const g = (window.__ms as unknown as MarketApi).game;
        const entrance = g.entranceState;
        if (entrance?.phase !== "follow") return null;
        const actor = g.cast[entrance.id];
        return actor.moving && actor.position.x < g.room.door.x - 0.85 ? entrance.id : null;
      });
      if (id && !entranceShots.has(id)) {
        await page.screenshot({ path: `${process.env.MS_SHOTS}/entrance-${id}.png` });
        entranceShots.add(id);
      }
    }
    if (s.waiting === "ask") {
      const cards = (await speechOptions(page)).map((id) => PHRASES[id].en);
      const text = answers.shift();
      if (!text) throw new Error("Unexpected prompt with cards " + cards.join(", "));
      expect(cards).toContain(text);
      // 2026-11-29: what went into the basket left the display (no duplicates on show).
      if (text === "Here you are." || text === "Thank you.") {
        const food = text === "Thank you." ? "eggs" : [...picks.keys()].at(-1)!;
        const taken = text === "Thank you." ? 1 : picks.get(food)!;
        stock.push(await page.evaluate(([id, n]) => {
          const g = (window.__ms as unknown as MarketApi).game;
          const slot = g.room.slots[id as string];
          return { id: id as string, shown: g.slotStock(slot), expected: slot.anchors.length - (n as number) };
        }, [food, taken] as const));
      }
      expect(await say(text)).toBe(true);
      if (text === "Here you are.") {
        expect(await say(text)).toBe(false);
        counts.push(picks.size);
      }
    } else if (s.waiting.startsWith("slot:")) {
      const id = s.waiting.slice(5).split(",")[0];
      // The objective can hide between the check and the read (the prompt opening): never wait on it.
      const goal = (await objective.first().isVisible()) ? ((await objective.first().textContent({ timeout: 500 }).catch(() => "")) ?? "") : "";
      if (s.waiting === "slot:apples,oranges,carrots,milk") {
        await expect(objective, "HARNESS_PRECONDITION_FAILED - first market chooser must be visible").toContainText("Which display next? You choose!");
        await expect.poll(() => page.evaluate(() => {
          const { engine } = (window.__ms as unknown as MarketApi).game;
          return engine.camPos.distanceTo(engine.goalPos);
        }), { message: "HARNESS_PRECONDITION_FAILED - market chooser camera must settle" }).toBeLessThan(0.1);
        await page.screenshot({ path: ".tmp/shots-d/market-chooser.png" });
        chooserCaptured = true;
      }
      const count = goal.match(/(\d+) \/ (\d+)/);
      if (count) {
        const alreadyPicked = picks.get(id) ?? 0;
        if (alreadyPicked === 0) {
          expect(count[1]).toBe("0");
          expect(await say("Here you are.")).toBe(false);
          await expect(page.locator(".ask")).toBeHidden();
        }
        if (alreadyPicked >= Number(count[2])) {
          await page.waitForFunction((waiting) => (window.__ms as unknown as MarketApi).game.waitingFor !== waiting, s.waiting);
          continue;
        }
        if (id === "apples" && alreadyPicked === 0) {
          const blocker = await page.evaluate(() => {
            const g = (window.__ms as unknown as MarketApi).game;
            const { player, room } = g;
            const anchor = room.slots.apples.anchors[1].p;
            const camera = g.engine.camPos;
            const point = [0.26, 0.30, 0.34].map((fraction) => anchor.clone().lerp(camera, fraction))
              .find((point) => point.y < 1.35 && !room.nav.collides(point.x, point.z, player.radius));
            if (!point) return null;
            const saved = player.root.position.toArray();
            player.stop();
            player.place(point.x, point.z, player.root.rotation.y);
            return saved;
          });
          expect(blocker, "HARNESS_PRECONDITION_FAILED: no walkable point on the apple sightline").not.toBeNull();
          await expect.poll(() => page.evaluate(() => {
            const g = (window.__ms as unknown as MarketApi).game;
            return g.pickOpacity(g.player);
          }), { timeout: 1000 }).toBeLessThan(0.4);
          if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/count-obstruction.png` });
          await page.evaluate((saved) => {
            const g = (window.__ms as unknown as MarketApi).game;
            g.player.place(saved![0], saved![2], g.player.root.rotation.y);
          }, blocker);
        }
        if (id === "apples" && alreadyPicked < 2) {
          const pick = await page.evaluate((alreadyPicked) => {
            const { game } = window.__ms as unknown as MarketApi;
            const slot = game.room.slots.apples;
            const before = slot.items.map((item) => item.root.visible);
            const expected = alreadyPicked === 0 ? 4 : 3;
            if (game.waitingFor !== "slot:apples" || before[4] !== (alreadyPicked === 0) || !before[expected]) return null;
            return { before, expected, clicked: game.clickSlot("apples", 4) };
          }, alreadyPicked);
          expect(pick, "HARNESS_PRECONDITION_FAILED: apples must be in the correct pick and stock state").not.toBeNull();
          expect(pick!.clicked).toBe(true);
          const result = await page.evaluate(() => {
            const { game } = window.__ms as unknown as MarketApi;
            return { visible: game.room.slots.apples.items.map((item) => item.root.visible), event: game.events.filter((event) => event.startsWith("took:apples:")).at(-1) };
          });
          expect(result.event).toBe(`took:apples:${pick!.expected}`);
          expect(result.visible).toEqual(pick!.before.map((visible, index) => visible && index !== pick!.expected));
        } else if (!(await page.evaluate((key) => window.__ms.clickSlot(key), id))) continue;
        picks.set(id, alreadyPicked + 1);
        continue;
      }
      // A wait that ended under us (the end of counting) is re-read; a click that never lands stalls to the deadline.
      await page.evaluate((key) => window.__ms.clickSlot(key), id);
    } else if (s.waiting === "draw") {
      const word = ((await page.locator(".draw-head .title .word").textContent()) ?? "").trim();
      expect(await page.evaluate(([w, color]) => window.__ms.drawExample(w, color), [word, COLORS[word]])).toBe(true);
    } else if (await next.isVisible()) {
      await next.click({ timeout: 2000 }).catch(() => {});
    } else {
      await page.waitForFunction(({ previous, captured }) => {
        const game = (window.__ms as unknown as MarketApi).game;
        const next = document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost), [data-test=complete-next]");
        const id = game.entranceState?.phase === "follow" ? game.entranceState.id : undefined;
        const takingShot = captured && id && !captured.includes(id) && game.cast[id].moving && game.cast[id].position.x < game.room.door.x - 0.85;
        return game.waitingFor !== previous || !!next?.getClientRects().length || takingShot;
      }, { previous: s.waiting, captured: process.env.MS_SHOTS && entranceShots.size < 2 ? [...entranceShots] : null });
    }
  }
  await album.click();
  await expect(objective).toContainText("The supermarket is open!");
  expect(answers).toEqual([]);
  expect(counts).toEqual([1, 2, 3, 4]);
  expect(Object.fromEntries(picks)).toEqual({ apples: 3, oranges: 2, tomatoes: 4, eggs: 5 });
  const progress = await page.evaluate(() => {
    const { save, events } = (window.__ms as unknown as MarketApi).game;
    return {
      steps: save.market.steps,
      drawn: Object.entries(save.market.slots).filter(([, slot]) => slot.arts?.length).map(([id]) => id).sort(),
      handoffs: events.filter((event) => event === "said:hereYouAre").length,
      fallback: events.filter((event) => event.startsWith("enter:fallback:")),
      full: Object.entries((window.__ms as unknown as MarketApi).game.market.slots).map(([id, slot]) =>
        [id, (window.__ms as unknown as MarketApi).game.slotStock(slot), slot.anchors.length])
    };
  });
  // Ken 3 apples, Yui 2 oranges, Taro 4 tomatoes, Penny 5 eggs, the player 1 egg.
  expect(stock.map((s) => [s.id, s.expected])).toEqual([["apples", 2], ["oranges", 3], ["tomatoes", 1], ["eggs", 1], ["eggs", 5]]);
  for (const s of stock) expect(s.shown, s.id).toBe(s.expected);
  // Mr. Green restocks after each customer: the finished supermarket is full.
  for (const [id, shown, places] of progress.full) expect(shown, id as string).toBe(places);
  expect(progress.steps).toEqual(["greet", "apples", "oranges", "vegetables", "fridge", "shopping"]);
  expect(progress.drawn).toEqual(["apples", "carrots", "eggs", "milk", "oranges", "tomatoes"]);
  expect(progress.handoffs).toBe(4);
  expect(progress.fallback).toEqual([]);
  expect(chooserCaptured, "HARNESS_PRECONDITION_FAILED - first market chooser must be reached").toBe(true);
  if (process.env.MS_SHOTS) expect(entranceShots.size, "HARNESS_PRECONDITION_FAILED: two mid-walk entrances captured").toBe(2);
  expect(errors).toEqual([]);
});
