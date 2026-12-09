/**
 * Plays Level 3 (the Zoo) end to end at Chromebook size from a save where the
 * shop and the classroom are finished. Animals and the banana are real
 * Quick, Draw! drawings judged by the real model; bamboo is the hand example
 * (a long thin shape); answers go through the speech matcher.
 */
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { PHRASES } from "../../src/speech/phrases.ts";
import { FRONT_FENCE_Z, GATE_GAP, type P2 } from "../../src/world/areas/zooLayout.ts";
import { speechOptions } from "./englishHelpers.ts";

type Strokes = number[][][];
const FIX = JSON.parse(fs.readFileSync(new URL("../fixtures/drawings.json", import.meta.url), "utf8")) as Record<string, Strokes>;

interface Api {
  state(): { area: string | null; waiting: string; dialogue: string | null; stats: { calls: number } };
  say(text: string): boolean;
  clickSlot(id: string): boolean;
  clickPlace(id?: string): boolean;
  drawExample(word: string): boolean;
  drawStrokes(d: { strokes: { color: string; points: [number, number][] }[] }): void;
  game: Game;
}
const state = (page: Page) => page.evaluate(() => {
  const api = (window as unknown as { __ms: Api }).__ms;
  return { ...api.state(), scripting: api.game.scripting };
});
const zoo = (page: Page) => page.evaluate(() => {
  const z = (window as unknown as { __ms: Api }).__ms.game.save.zoo;
  return { steps: z.steps.slice(), slots: Object.keys(z.slots) };
});

/** Check ownership before any movement can itself enable the follow camera. */
async function checkFollowWalk(page: Page) {
  await page.waitForFunction(() => {
    const { game } = (window as unknown as { __ms: Api }).__ms;
    return game.area === "zoo" && game.zoo.gatePassage === null && game.canWalk && game.waitingFor.startsWith("slot:");
  }, undefined, { timeout: 20_000 }).catch((cause: unknown) => {
    throw new Error("HARNESS_PRECONDITION_FAILED - zoo entry and greeting reached a walkable habitat choice", { cause });
  });
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.zooCameraMode)).toBe("follow");
  expect(await page.evaluate(() => {
    const { scene } = (window as unknown as { __ms: Api }).__ms.game.zoo;
    return {
      entrance: !!scene.getObjectByName("zooEntrance"),
      westLeaf: !!scene.getObjectByName("West zoo gate leaf"),
      eastLeaf: !!scene.getObjectByName("East zoo gate leaf")
    };
  })).toEqual({ entrance: true, westLeaf: false, eastLeaf: false });
  await page.waitForFunction(() => {
    const { engine } = (window as unknown as { __ms: Api }).__ms.game;
    return engine.camPos.distanceTo(engine.goalPos) < 0.1 && engine.camLook.distanceTo(engine.goalLook) < 0.1;
  }, undefined, { timeout: 10_000 }).catch((cause: unknown) => {
    throw new Error("HARNESS_PRECONDITION_FAILED - the zoo follow view settled before walking", { cause });
  });
  const walk = await page.evaluate(async () => {
    const { game } = (window as unknown as { __ms: Api }).__ms;
    const start = game.player.position.clone();
    const target = { x: start.x + 2.0, z: start.z };
    if (!game.zoo.nav.clearLine(start.x, start.z, target.x, target.z)) {
      throw new Error("HARNESS_PRECONDITION_FAILED - the promenade walk has a clear route");
    }
    let samples = 0, visible = true, following = true, active = true;
    const initialCameraX = game.engine.camPos.x;
    let cameraTravel = 0;
    const point = start.clone();
    const sample = () => {
      samples++;
      following &&= game.zooCameraMode === "follow";
      cameraTravel = Math.max(cameraTravel, Math.abs(game.engine.camPos.x - initialCameraX));
      for (const y of [0.05, 1.7]) {
        const p = game.engine.toScreen(point.copy(game.player.position).setY(y));
        visible &&= !!p && p.x >= 0 && p.x <= innerWidth && p.y >= 0 && p.y <= innerHeight;
      }
      if (active) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    // Direct walking deliberately bypasses click/key handlers that also start follow mode.
    const arrived = await game.player.go(target.x, target.z);
    const returned = await game.player.go(start.x, start.z);
    active = false;
    return { arrived, returned, samples, visible, following, cameraTravel };
  });
  expect(walk.samples, "HARNESS_PRECONDITION_FAILED - walking was sampled on rendered frames").toBeGreaterThan(2);
  expect(walk.arrived && walk.returned, "the player walks along the promenade and back").toBe(true);
  expect(walk.following).toBe(true);
  expect(walk.visible, "the whole player stays in the viewport while walking").toBe(true);
  expect(walk.cameraTravel, "the camera follows without a floor click").toBeGreaterThan(0.5);
}

async function observeGateEntries(page: Page) {
  return page.evaluateHandle((fenceZ) => {
    type Entry = { outside: P2 | null; crossingX: number | null };
    const entries: Record<"ken" | "taro", Entry> = {
      ken: { outside: null, crossingX: null }, taro: { outside: null, crossingX: null }
    };
    const { game } = (window as unknown as { __ms: Api }).__ms;
    const sample = () => {
      const id = game.entranceState?.id;
      if (game.area === "zoo" && (id === "ken" || id === "taro")) {
        const { x, z } = game.cast[id].position;
        const entry = entries[id];
        if (z > fenceZ) entry.outside = { x, z };
        else if (entry.outside && entry.crossingX === null) {
          const from = entry.outside;
          const fraction = (from.z - fenceZ) / (from.z - z);
          entry.crossingX = from.x + fraction * (x - from.x);
        }
      }
      if (entries.ken.crossingX === null || entries.taro.crossingX === null) requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
    return entries;
  }, FRONT_FENCE_Z);
}

const art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 5, 5] }] };
const SAVE = {
  v: 1,
  started: true,
  store: {
    steps: ["pen", "pencils", "shelf", "ken", "crayons", "books", "taro"],
    slots: Object.fromEntries(["pencilCup", "erasers", "scissors", "rulers", "crayons", "books", "notebooks", "schoolbags"].map((k) => [k, { tints: [null, null, null] }]))
  },
  school: {
    steps: ["arrive", "desks", "clock", "time", "letters", "bell"],
    slots: { desks: { tints: [null, null, null, null] }, chairs: { tints: [null, null, null, null] } },
    glyphs: Object.fromEntries(["n12", "n3", "n6", "n9", "ld", "lg", "lm", "lt"].map((k) => [k, art]))
  },
  settings: { mic: true, help: "normal", japanese: true, slowVoice: false, music: true, sfx: true, touchpadPen: false }
};

async function step(page: Page) {
  const s = await state(page);
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  if (await page.locator("[data-test=complete-next]").isVisible()) {
    await page.click("[data-test=complete-next]");
    return;
  }
  if (s.waiting === "ask") {
    const options = await speechOptions(page);
    const text = options.length === 1 ? PHRASES[options[0]].en : options.includes("likeYes") ? "yes I do" : "I like pandas";
    expect(await page.evaluate((t) => (window as unknown as { __ms: Api }).__ms.say(t), text), text).toBe(true);
    return;
  }
  if (s.waiting.startsWith("slot:")) {
    // 2026-11-29: the habitats go in any order; pick the last one offered (penguins first).
    const id = s.waiting.slice(5).split(",").at(-1)!;
    expect(await page.evaluate((i) => (window as unknown as { __ms: Api }).__ms.clickSlot(i), id)).toBe(true);
    return;
  }
  if (s.waiting === "draw") {
    const word = ((await page.locator(".draw-head .title .word").textContent()) ?? "").trim();
    if (FIX[word]) {
      const d = { strokes: FIX[word].map((st) => ({ color: "#2f3a75", points: st.map(([x, y]) => [x, y] as [number, number]) })) };
      await page.evaluate((dd) => (window as unknown as { __ms: Api }).__ms.drawStrokes(dd as never), d);
    } else expect(await page.evaluate((w) => (window as unknown as { __ms: Api }).__ms.drawExample(w), word), word).toBe(true);
    return;
  }
  if (await next.isVisible()) {
    await next.click({ timeout: 2000 }).catch(() => {});
    return;
  }
  await page.waitForFunction((previous) => {
    const { game } = (window as unknown as { __ms: Api }).__ms;
    const next = document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost), [data-test=complete-next]");
    return game.waitingFor !== previous || !!next?.getClientRects().length || !game.scripting;
  }, s.waiting, { timeout: 30_000 }).catch((cause: unknown) => {
    throw new Error("HARNESS_PRECONDITION_FAILED - the next zoo interaction did not become ready", { cause });
  });
}

test("Level 3 can be completed: elephants, monkeys and bananas, pandas and bamboo, penguins, favourite animal", async ({ page }) => {
  // The playthrough takes ~5 min on SwiftShader; the loop below has its own 400 s stuck check.
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&speed=5");
  await page.evaluate((s) => localStorage.setItem("ms.save.v1", JSON.stringify(s)), SAVE);
  await page.reload();
  await page.click("[data-test=continue]");
  await expect.poll(async () => (await state(page)).waiting, {
    timeout: 20_000, message: "HARNESS_PRECONDITION_FAILED - the town is ready for a zoo visit"
  }).toBe("place");
  const gateEntries = await observeGateEntries(page);
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.clickPlace("zoo"))).toBe(true);
  await expect.poll(async () => (await state(page)).area, { timeout: 20_000 }).toBe("zoo");
  const t0 = Date.now();
  let checkedEntryFollow = false;
  for (;;) {
    const z = await zoo(page);
    const s = await state(page);
    if (!checkedEntryFollow && s.waiting.startsWith("slot:")) {
      await checkFollowWalk(page);
      checkedEntryFollow = true;
    }
    if (s.waiting.startsWith("slot:")) {
      expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.zooCameraMode),
        "each zoo activity returns to follow while the player chooses").toBe("follow");
    }
    // Finished: free roam, or the restored zoo's idle wait that keeps the gate exit scripted.
    if (z.steps.includes("favorite") && (s.waiting === "slot:" || (!s.scripting && s.waiting === "")) && !s.dialogue) break;
    if (Date.now() - t0 > 400_000) throw new Error("stuck: " + JSON.stringify(s) + JSON.stringify(z));
    await step(page);
  }
  const z = await zoo(page);
  expect(checkedEntryFollow, "HARNESS_PRECONDITION_FAILED - reached the first habitat choice").toBe(true);
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.zooCameraMode)).toBe("follow");
  // The save lists steps in canonical order; the order they were played is in the step events.
  expect(z.steps).toEqual(["welcome", "elephants", "monkeys", "pandas", "penguins", "favorite"]);
  expect(z.slots.sort()).toEqual(["bamboo", "bananas", "elephants", "monkeys", "pandas", "penguins"]);
  const events = await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.events);
  expect(events.filter((e) => e.startsWith("step:")).map((e) => e.slice(5)))
    .toEqual(["welcome", "penguins", "pandas", "monkeys", "elephants", "favorite"]);
  for (const w of ["elephant", "monkey", "panda", "penguin", "banana"]) expect(events, w).toContain(`verdict:${w}:accept`);
  const entries = await gateEntries.jsonValue();
  await gateEntries.dispose();
  for (const [id, entry] of Object.entries(entries)) {
    expect(entry.outside, `HARNESS_PRECONDITION_FAILED - ${id} starts outside the zoo gate`).not.toBeNull();
    expect(entry.crossingX, `${id} crosses the front fence line`).not.toBeNull();
    expect(entry.crossingX).toBeGreaterThan(GATE_GAP.minX);
    expect(entry.crossingX).toBeLessThan(GATE_GAP.maxX);
  }
  expect((await state(page)).stats.calls).toBeLessThan(140);
  expect(errors).toEqual([]);
});
