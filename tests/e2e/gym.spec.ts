/** Play Level 5 from an unlocked save, using the gym drawing fixtures and a fake browser recogniser. */
import { expect, test, type Page } from "@playwright/test";
import type { Game, NpcId } from "../../src/game/game.ts";
import { groundTopAt, type P2 } from "../../src/world/areas/townLayout.ts";
import {
  defaults, GLYPH_KEYS, MARKET_SLOT_KEYS, MARKET_STEPS, SCHOOL_STEPS, SLOT_KEYS,
  STORE_STEPS, ZOO_SLOT_KEYS, ZOO_STEPS
} from "../../src/game/save.ts";
import { WORDS, type WordId } from "../../src/recognition/vocab.ts";
import { FESTIVAL_COACH, FESTIVAL_GUESTS, FESTIVAL_STUDENTS } from "../../src/world/areas/gym.ts";

type Framing = ReturnType<Game["npcFraming"]>;
interface TestWindow {
  __ms: {
    game: Game;
    state(): { area: string | null; waiting: string; dialogue: string | null };
    clickPlace(id: "gym" | "market" | "school"): boolean;
    clickSlot(id: string): boolean;
    drawExample(word: WordId): boolean;
    timing(): { active: boolean; sport: string | null; pitchCount: number; swingCount: number };
    forceTimingOutcome(outcome: "perfect" | "weak" | "miss"): void;
  };
  gymSpeech: string;
  gymEntrances: { who: NpcId; line: string; framing: Framing }[];
}

const drawnWords = ["soccerBall", "basketball", "hoop", "racket", "bat"] as const;
const fixtures = new Map(drawnWords.map((word) => [WORDS[word].en, word]));
const answers = [
  ["hello", "Hello!"],
  ["letsYes", "Yes, let's!"],
  ["likeYes", "Yes, I do."],
  ["iLikeBasketball", "I like basketball."],
  ["letsYes", "Yes, let's!"],
  ["whatSport", "What sport do you like?"],
  ["letsPlay", "Let's play!"]
] as const;

const art = { w: 10, h: 10, lw: 9, strokes: [{ c: "#2f3a75", p: [0, 0, 5, 5] }] };
const slots = (keys: readonly string[]) => Object.fromEntries(keys.map((key) => [key, { tints: [null, null, null] }]));
const save = {
  ...defaults(),
  started: true,
  store: { steps: STORE_STEPS, slots: slots(SLOT_KEYS) },
  school: {
    steps: SCHOOL_STEPS,
    slots: slots(["desks", "chairs"]),
    glyphs: Object.fromEntries(GLYPH_KEYS.map((key) => [key, art]))
  },
  zoo: { steps: ZOO_STEPS, slots: slots(ZOO_SLOT_KEYS) },
  market: { steps: MARKET_STEPS, slots: slots(MARKET_SLOT_KEYS) }
};

async function installFakeSpeech(page: Page) {
  await page.addInitScript(() => {
    class FakeRecognition {
      onresult?: (event: unknown) => void;
      onend?: () => void;
      private timer = 0;

      start() {
        const transcript = (window as unknown as TestWindow).gymSpeech;
        this.timer = window.setTimeout(() => {
          const result = Object.assign([{ transcript }], { isFinal: true });
          this.onresult?.({ resultIndex: 0, results: [result] });
        }, 50);
      }

      stop() {
        this.abort();
        this.onend?.();
      }

      abort() {
        window.clearTimeout(this.timer);
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
}

const state = (page: Page) => page.evaluate(() => (window as unknown as TestWindow).__ms.state());

async function townReady(page: Page) {
  await expect.poll(async () => {
    const more = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await more.isVisible()) await more.click();
    // After the festival a card announces the two new shops.
    const shops = page.locator("[data-test=unlock-next]");
    if (await shops.isVisible()) await shops.click();
    return (await state(page)).waiting;
  }, { timeout: 30_000, message: "HARNESS_PRECONDITION_FAILED - town must be ready for travel" }).toBe("place");
}

async function shot(page: Page, name: string) {
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/gym-${name}.png` });
}

async function townShot(page: Page, name: string, pos: P2 & { y: number }, look: typeof pos) {
  if (!process.env.MS_SHOTS) return;
  await page.evaluate(({ pos, look }) => {
    const { game } = (window as unknown as TestWindow).__ms;
    game.townMap = true;
    game.engine.focus(pos, look, true);
  }, { pos, look });
  await shot(page, name);
  await page.evaluate(() => { (window as unknown as TestWindow).__ms.game.townMap = false; });
}

const gymGrounding = (page: Page) => page.evaluate(() => {
  const { game } = (window as unknown as TestWindow).__ms;
  return Object.fromEntries(Object.entries(game.cast).filter(([, character]) => character.root.parent === game.gym.scene)
    .map(([id, character]) => [id, { y: character.position.y, seated: character.seated }]));
});

function expectGrounded(cast: Awaited<ReturnType<typeof gymGrounding>>, required: string[]) {
  expect(Object.keys(cast), "HARNESS_PRECONDITION_FAILED - expected cast must be in the gym").toEqual(expect.arrayContaining(required));
  for (const [id, character] of Object.entries(cast)) expect(character, id).toEqual({ y: 0, seated: false });
}

async function expectAssembly(page: Page) {
  await expect.poll(() => page.evaluate(() => {
    const { game } = (window as unknown as TestWindow).__ms;
    return game.events.includes("stage:assemble:gym") && game.events.includes("stage:assembled:gym");
  }), { message: "HARNESS_PRECONDITION_FAILED - the festival assembly must finish before the start prompt" }).toBe(true);
  const expected = [...FESTIVAL_STUDENTS, ...FESTIVAL_GUESTS, { id: "kato", ...FESTIVAL_COACH }] as const;
  const assembly = await page.evaluate((spots) => {
    const { game } = (window as unknown as TestWindow).__ms;
    return {
      fallback: game.events.slice(game.events.indexOf("stage:assemble:gym")).filter((e) => /^(stage|enter):fallback:/.test(e)),
      lineup: spots.map(({ id, x, z }) => {
        const character = id === "player" ? game.player : game.cast[id];
        return {
          id,
          arrived: character.root.parent === game.gym.scene && character.root.visible && character.model.visible && !character.moving,
          distance: Math.hypot(character.position.x - x, character.position.z - z)
        };
      })
    };
  }, expected);
  expect(assembly.fallback).toEqual([]);
  for (const { id, arrived, distance } of assembly.lineup) {
    expect(arrived, id).toBe(true);
    expect(distance, id).toBeLessThanOrEqual(0.25);
  }
  await page.screenshot({ path: ".tmp/shots-d/gym-assembly.png" });
}

test("Level 5 restores the gym and starts the sports festival", async ({ page }) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await installFakeSpeech(page);
  await page.goto("/?e2e=1&speed=5");
  await page.evaluate((data) => localStorage.setItem("ms.save.v1", JSON.stringify(data)), save);
  await page.reload();
  await page.click("[data-test=continue]");
  await townReady(page);
  // Watch the cutaways: the broken window shows in them, its puzzled onlooker never does.
  await page.evaluate(() => {
    const w = window as unknown as TestWindow & { cutawaySeen?: { broken: boolean; onlooker: boolean } };
    const seen: { broken: boolean; onlooker: boolean } = (w.cutawaySeen = { broken: false, onlooker: false });
    const sample = () => {
      const g = w.__ms.game;
      if (g.cutaway) {
        seen.broken ||= g.town.windowBroken;
        seen.onlooker ||= g.town.windowOnlookerVisible;
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  // Capture the ball immediately before the input handler and at the swing
  // emote, as well as its closest approach during the incoming flight.
  await page.evaluate(() => {
    const w = window as unknown as TestWindow & { baseballContact?: number[]; baseballJumps?: number[] };
    const g = w.__ms.game;
    w.baseballContact = [];
    w.baseballJumps = [];
    let beforeSwing: { x: number; y: number; z: number } | null = null;
    window.addEventListener("keydown", (event) => {
      if (event.code !== "Space") return;
      const ball = g.town.scene.getObjectByName("pitch-ball");
      beforeSwing = g.cutaway && ball?.userData.pitchPhase === "flight" ? ball.position.clone() : null;
    }, true);
    const emote = g.player.emote.bind(g.player);
    g.player.emote = (...args: Parameters<typeof emote>) => {
      const ball = g.town.scene.getObjectByName("pitch-ball");
      if (g.cutaway && ball?.userData.pitchPhase === "flight" && args[0] === "give" && beforeSwing) {
        w.baseballJumps!.push(Math.hypot(ball.position.x - beforeSwing.x, ball.position.y - beforeSwing.y, ball.position.z - beforeSwing.z));
        beforeSwing = null;
      }
      return emote(...args);
    };
    const sample = () => {
      const ball = g.town.scene.getObjectByName("pitch-ball");
      if (g.cutaway && ball?.userData.pitchPhase === "flight") {
        const p = g.player.position;
        w.baseballContact!.push(Math.hypot(ball.position.x - p.x - 0.3, ball.position.y - p.y - 0.8, ball.position.z - p.z + 0.3));
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  // 2026-12-19: the drawn soccer ball's lowest vertex, every frame of the schoolyard cutaway
  // (pass, shot, bounce and rest), to compare with the ground there afterwards.
  await page.evaluate(() => {
    const w = window as unknown as TestWindow & { ballSamples?: { x: number; z: number; low: number }[] };
    const samples: { x: number; z: number; low: number }[] = (w.ballSamples = []);
    const sample = () => {
      const g = w.__ms.game;
      if (g.cutaway) {
        for (const holder of g.town.scene.children) {
          let sphere: import("three").Mesh | null = null;
          holder.traverse((o) => { if (o.userData.drawnVolume === "sphere") sphere = o as import("three").Mesh; });
          if (!sphere || !holder.visible) continue;
          const mesh = sphere as import("three").Mesh;
          mesh.updateWorldMatrix(true, false);
          const pos = mesh.geometry.getAttribute("position");
          const p = g.engine.camera.position.clone();
          let low = Infinity;
          for (let i = 0; i < pos.count; i++) low = Math.min(low, p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).y);
          samples.push({ x: holder.position.x, z: holder.position.z, low });
        }
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.clickPlace("school")),
    "HARNESS_PRECONDITION_FAILED - completed school must be open").toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const { game } = (window as unknown as TestWindow).__ms;
    return game.area === "school" && !game.scripting && (["ken", "yui", "taro"] as const).every((id) => game.cast[id].pose === "sit");
  }), { timeout: 20_000, message: "HARNESS_PRECONDITION_FAILED - school cast must have sat" }).toBe(true);
  await page.click("[data-test=town]");
  await townReady(page);
  // The reported bug: Taro shops in the supermarket first, and the route he was walking there came back
  // in the gym doorway. Visit the market while the shoppers wander, then leave mid-route.
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.clickPlace("market"))).toBe(true);
  await expect.poll(async () => (await state(page)).area, { timeout: 20_000 }).toBe("market");
  await expect.poll(() => page.evaluate(() => {
    const g = (window as unknown as TestWindow).__ms.game;
    return !g.scripting && g.cast.taro.moving;
  }), { timeout: 30_000 }).toBe(true);
  await page.click("[data-test=town]");
  await townReady(page);
  await townShot(page, "goal-yard", { x: 12.4, y: 1.7, z: -3.6 }, { x: 16.0, y: 0.7, z: -5.4 });
  expect(await page.evaluate(() => {
    const w = window as unknown as TestWindow;
    const g = w.__ms.game;
    const onSpeaking = g.dialogue.onSpeaking;
    w.gymEntrances = [];
    g.dialogue.onSpeaking = (who, speaking) => {
      onSpeaking?.(who, speaking);
      if (!speaking) return;
      const line = g.dialogue.el.querySelector(".en")?.textContent ?? "";
      if (who === "ken" || who === "yui" || who === "taro") {
        w.gymEntrances.push({ who, line, framing: g.npcFraming(who) });
      }
    };
    return w.__ms.clickPlace("gym");
  })).toBe(true);
  await expect.poll(async () => (await state(page)).area, { timeout: 20_000 }).toBe("gym");

  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const complete = page.locator("[data-test=complete-next]");
  const submitted = new Set<WordId>();
  const SHOT_LINES: Record<string, string> = {
    "Goal! Yay!": "soccer-goal", "Ready? Here it comes!": "baseball-ready", "Home run! Yay!": "baseball-window",
    "That was fun! Thank you!": "badminton", "Let's play badminton!": "badminton-invite",
    "Two hoops! Wonderful!": "hoops-basketball", "Look, no rackets! Please draw a racket!": "rackets-erased",
    "Rackets! Let's play badminton!": "rackets-restored", "Hi! A soccer ball!": "npc-idle",
    "Today is the sports festival… but look! Everything is erased!": "hoops-overview",
    "Baseball! Let's play outside!": "back-before-baseball", "Do you like soccer?": "back-in-gym"
  };
  const shotsTaken = new Set<string>();
  const deadline = Date.now() + 400_000;
  let answered = 0;
  let swungBall = "";
  let spamChecked = false;
  for (;;) {
    const s = await state(page);
    if (Date.now() > deadline) throw new Error("HARNESS_PRECONDITION_FAILED - gym playthrough did not reach completion: " + JSON.stringify(s));
    if (!shotsTaken.has("npc-walk") && await page.evaluate(() => {
      const { game } = (window as unknown as TestWindow).__ms;
      const ken = game.cast.ken;
      return !game.cutaway && ken.root.parent === game.gym.scene && ken.moving && ken.position.x < game.gym.door.x;
    })) {
      expectGrounded(await gymGrounding(page), ["ken", "kato"]);
      shotsTaken.add("npc-walk");
      await shot(page, "npc-walk");
    }
    if (await complete.isVisible()) {
      await complete.click();
      break;
    }
    const timing = await page.evaluate(() => (window as unknown as TestWindow).__ms.timing());
    const ball = `${timing.sport}:${timing.pitchCount}`;
    if (timing.active && ball !== swungBall) {
      if (process.env.MS_SHOTS && timing.pitchCount <= 1) await shot(page, `meter-${timing.sport}-${timing.pitchCount}`);
      await page.evaluate(() => (window as unknown as TestWindow).__ms.forceTimingOutcome("perfect"));
      if (!spamChecked) {
        // Ten real key presses in the same incoming shot must only count one swing.
        for (let i = 0; i < 10; i++) await page.keyboard.press("Space");
        const after = await page.evaluate(() => (window as unknown as TestWindow).__ms.timing());
        expect(after.pitchCount, "HARNESS_PRECONDITION_FAILED - spam must occur during one shot").toBe(timing.pitchCount);
        expect(after.swingCount - timing.swingCount).toBe(1);
        spamChecked = true;
      } else await page.keyboard.press("Space");
      swungBall = ball;
    } else if (s.waiting === "ask") {
      const answer = answers[answered++];
      expect(answer).toBeDefined();
      const [id, transcript] = answer;
      await expect(page.locator(`.ask:not(.hidden) [data-phrase="${id}"]`)).toBeVisible();
      if (id === "likeYes") {
        expect(await page.evaluate(() => {
          const { game } = (window as unknown as TestWindow).__ms;
          return !game.cutaway && game.events.includes("cutaway:end") && game.engine.scene === game.gym.scene;
        }), "HARNESS_PRECONDITION_FAILED - soccer cutaway must have returned to the gym").toBe(true);
        expectGrounded(await gymGrounding(page), ["ken", "kato"]);
        await shot(page, "back-in-gym");
      }
      if (id === "letsPlay") await expectAssembly(page);
      await page.evaluate((text) => { (window as unknown as TestWindow).gymSpeech = text; }, transcript);
      await page.locator(".ask:not(.hidden) [data-test=mic]").click();
      await expect(page.locator(".ask")).toBeHidden({ timeout: 15_000 });
    } else if (s.waiting.startsWith("slot:")) {
      const ids = s.waiting.slice(5).split(",");
      if (!shotsTaken.has("chooser")) {
        expect(ids, "HARNESS_PRECONDITION_FAILED - the first gym chooser must offer four sports").toEqual([
          "soccerBalls", "basketballs", "rackets", "bats"
        ]);
        await expect(page.locator("[data-test=objective] .en")).toHaveText("Which sport next? You choose!");
        await page.screenshot({ path: ".tmp/shots-d/gym-chooser.png" });
        shotsTaken.add("chooser");
      }
      const [id] = ids;
      expect(await page.evaluate((slot) => (window as unknown as TestWindow).__ms.clickSlot(slot), id), id).toBe(true);
    } else if (s.waiting === "draw") {
      const title = (await page.locator(".draw-head .title .word").textContent())?.trim() ?? "";
      const word = fixtures.get(title);
      if (!word) throw new Error("Missing gym drawing fixture for " + title);
      if (!submitted.has(word)) {
        expect(await page.evaluate((id) => (window as unknown as TestWindow).__ms.drawExample(id), word),
          `HARNESS_PRECONDITION_FAILED - missing gym drawing fixture for ${word}`).toBe(true);
        submitted.add(word);
        await expect.poll(() => page.evaluate((id) => {
          const events = (window as unknown as TestWindow).__ms.game.events;
          return events.find((event) => event.startsWith(`verdict:${id}:`));
        }, word), { timeout: 15_000 }).toBe(`verdict:${word}:accept`);
      } else await expect.poll(async () => (await state(page)).waiting, {
        timeout: 15_000, message: "HARNESS_PRECONDITION_FAILED - accepted gym drawing must close"
      }).not.toBe("draw");
    } else if (await next.isVisible()) {
      // MS_SHOTS=<dir>: evidence for a visual pass (both cutaways, the window, the badminton rally).
      const line = (await page.locator(".dialogue:not(.hidden) .en").textContent())?.trim() ?? "";
      const shot = SHOT_LINES[line];
      if (process.env.MS_SHOTS && shot && !shotsTaken.has(shot)) {
        shotsTaken.add(shot);
        const view = shot.startsWith("rackets-") ? "wall" : shot === "hoops-basketball" ? "hoops" : shot === "hoops-overview" ? "overview" : null;
        if (view) {
          await page.evaluate((view) => {
            const { game } = (window as unknown as TestWindow).__ms;
            game.focus(game.gym.views[view], true);
          }, view);
        }
        await page.screenshot({ path: `${process.env.MS_SHOTS}/gym-${shot}.png` });
      }
      await next.click();
    } else {
      await page.waitForFunction(({ previous, observeKen, swungBall }) => {
        const { game } = (window as unknown as TestWindow).__ms;
        const timing = (window as unknown as TestWindow).__ms.timing();
        const ken = game.cast.ken;
        return game.waitingFor !== previous ||
          (timing.active && `${timing.sport}:${timing.pitchCount}` !== swungBall) ||
          !!document.querySelector(".dialogue:not(.hidden) [data-test=next]:not(.ghost), [data-test=complete-next]") ||
          (observeKen && !game.cutaway && ken.root.parent === game.gym.scene && ken.moving && ken.position.x < game.gym.door.x);
      }, { previous: s.waiting, observeKen: !shotsTaken.has("npc-walk"), swungBall }, { timeout: 25_000 })
        .catch((cause: unknown) => { throw new Error("HARNESS_PRECONDITION_FAILED - the next gym interaction was not ready", { cause }); });
    }
  }

  expect(shotsTaken.has("npc-walk"), "HARNESS_PRECONDITION_FAILED - Ken must be observed walking into the gym").toBe(true);
  expect(spamChecked, "HARNESS_PRECONDITION_FAILED - a timing shot must be observed").toBe(true);
  const contacts = await page.evaluate(() => (window as unknown as { baseballContact: number[] }).baseballContact);
  expect(contacts.length, "HARNESS_PRECONDITION_FAILED - the incoming baseball must be sampled").toBeGreaterThan(0);
  expect(Math.min(...contacts), "the pitch passes through the contact point").toBeLessThan(0.15);
  const jumps = await page.evaluate(() => (window as unknown as { baseballJumps: number[] }).baseballJumps);
  expect(jumps.length, "HARNESS_PRECONDITION_FAILED - a baseball swing must be sampled").toBeGreaterThan(0);
  expect(Math.max(...jumps), "the swing input must not teleport the ball").toBeLessThan(0.001);
  await expect.poll(() => page.evaluate(() => (window as unknown as TestWindow).__ms.game.scripting)).toBe(false);
  const result = await page.evaluate(() => {
    const w = window as unknown as TestWindow;
    const g = w.__ms.game;
    return {
      steps: g.save.gym.steps,
      slots: Object.keys(g.save.gym.slots).sort(),
      modelReady: g.events.includes("model:ok"),
      speech: g.events.filter((event) => event.startsWith("said:")),
      entrances: w.gymEntrances,
      // 2026-11-29: soccer/baseball cutaways, the window gag, badminton, equipment taken and returned.
      beats: g.events.filter((event) => /^(cutaway:|soccer:|baseball:|badminton:|took:)/.test(event)),
      stock: Object.fromEntries(Object.entries(g.gym.slots).map(([id, slot]) => [id, [g.slotStock(slot), slot.anchors.length]])),
      windowBroken: g.town.windowBroken,
      playerInGym: g.player.root.parent === g.gym.scene,
      scene: g.engine.scene === g.gym.scene
    };
  });
  expect(result.steps).toEqual(["coach", "soccer", "basketball", "tennis", "baseball", "festival"]);
  expect(result.slots).toEqual(["basketballs", "bats", "hoops", "rackets", "soccerBalls"]);
  expect(result.beats).toEqual([
    "took:soccerBalls:0", "cutaway:start", "soccer:goal", "cutaway:end",
    "took:basketballs:0",
    "took:rackets:0", "took:rackets:1", "badminton:rally",
    "took:bats:0", "cutaway:start", "baseball:window", "cutaway:end"
  ]);
  for (const [id, [shown, places]] of Object.entries(result.stock)) expect(shown, id).toBe(places);
  expect(result.windowBroken).toBe(true);
  expect(result.playerInGym).toBe(true);
  expect(result.scene).toBe(true);
  expect(result.modelReady).toBe(true);
  expect([...submitted]).toEqual(drawnWords);
  expect(answered).toBe(answers.length);
  expect(result.speech).toEqual(answers.map(([id]) => `said:${id}`));
  for (const [who, line, x, z] of [
    ["ken", "Hi! A soccer ball!", -1.2, 1.0],
    ["yui", "Hello! Can I shoot?", -1.8, -0.6],
    ["taro", "Hello! I want to play badminton!", -1.6, 0.4]
  ] as const) {
    const framing = result.entrances.find((entry) => entry.who === who && entry.line === line)?.framing;
    expect(framing, line).toMatchObject({
      inGymScene: true, inRoomBounds: true, visible: true, inFrame: true, moving: false, facingPlayer: true
    });
    expect(framing?.x).toBeCloseTo(x, 1);
    expect(framing?.z).toBeCloseTo(z, 1);
  }
  const taroLines = result.entrances.filter(({ who }) => who === "taro");
  expect(taroLines.map(({ line }) => line)).toEqual([
    "Hello! I want to play badminton!", "Let's play badminton!", "That was fun! Thank you!"
  ]);
  for (const { line, framing } of taroLines) {
    expect(framing, line).toMatchObject({ inGymScene: true, inRoomBounds: true, visible: true, inFrame: true });
  }
  expectGrounded(await gymGrounding(page), ["ken", "yui", "taro", "kato", "mori", "penny", "oka", "green"]);
  await page.click("[data-test=town]");
  await townReady(page);
  const windowState = () => page.evaluate(() => {
    const { game } = (window as unknown as TestWindow).__ms;
    return { broken: game.town.windowBroken, onlooker: game.town.windowOnlookerVisible };
  });
  const windowView = { pos: { x: 11.3, y: 1.9, z: -6.2 }, look: { x: 8.9, y: 1.05, z: -8.5 } };
  expect(await page.evaluate(() => (window as unknown as { cutawaySeen: unknown }).cutawaySeen),
    "the window breaks in the baseball cutaway; the onlooker stays out of it").toEqual({ broken: true, onlooker: false });
  // The soccer ball never sinks into the schoolyard or the goal mat, and it does come down onto them.
  const balls = await page.evaluate(() => (window as unknown as { ballSamples: { x: number; z: number; low: number }[] }).ballSamples);
  expect(balls.length, "HARNESS_PRECONDITION_FAILED - the drawn 3D soccer ball must be sampled in the cutaway").toBeGreaterThan(20);
  const gaps = balls.map(({ x, z, low }) => low - groundTopAt(x, z));
  expect(Math.min(...gaps), "soccer ball sinks into the ground").toBeGreaterThan(-0.004);
  expect(gaps.filter((gap) => gap < 0.004).length, "soccer ball rests on the ground").toBeGreaterThan(5);
  expect(await windowState()).toEqual({ broken: true, onlooker: true });
  await townShot(page, "window-town", windowView.pos, windowView.look);
  await page.reload();
  await page.click("[data-test=continue]");
  await townReady(page);
  expect(await page.evaluate(() => (window as unknown as TestWindow).__ms.game.save.gym.steps.includes("baseball")),
    "HARNESS_PRECONDITION_FAILED - baseball completion must reload from the save").toBe(true);
  expect(await windowState()).toEqual({ broken: true, onlooker: true });
  await townShot(page, "window-reloaded", windowView.pos, windowView.look);
  expect(errors).toEqual([]);
});
