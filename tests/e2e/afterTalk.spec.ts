import { expect, test, type Page } from "@playwright/test";
import type { Game } from "../../src/game/game.ts";
import { completePlace } from "../../src/game/debug.ts";
import { defaults } from "../../src/game/save.ts";
import type { PhraseId } from "../../src/speech/phrases.ts";
import { OWNER_STATIONS } from "../../src/world/areas/townLayout.ts";
import { answerSentence, sentenceOption } from "./englishHelpers.ts";

interface Api {
  game: Game;
  state(): { area: string | null; waiting: string };
  clickSlot(id: string): boolean;
  drawExample(word: string): boolean;
}
type Talk = Game["afterTalkState"];
type Who = keyof Game["cast"];

const api = (page: Page) => page.evaluate(() => (window as unknown as { __ms?: Api }).__ms?.state());
const talkState = (page: Page) => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.afterTalkState);
const rewardEvents = (page: Page) => page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.events.filter((e) => e.startsWith("reward:")));

const OWNERS = [
  { place: "store", who: "penny" }, { place: "school", who: "mori" }, { place: "zoo", who: "oka" },
  { place: "market", who: "green" }, { place: "gym", who: "kato" }
] as const;

async function roomReady(page: Page, place: typeof OWNERS[number]["place"]) {
  await expect.poll(() => page.evaluate((id) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    // Free roam, or a restored room's idle wait (the zoo keeps one so its gate exit stays scripted).
    return g.area === id && !g.scripting && (g.waitingFor === "" || g.waitingFor === "slot:");
  }, place), { timeout: 30_000 }).toBe(true);
}

/** Leave through the normal button, advancing the existing town completion announcement. */
async function leaveRoom(page: Page) {
  await page.locator("[data-test=town]").click();
  await expect.poll(async () => {
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await next.isVisible()) await next.click().catch(() => {});
    return page.evaluate(() => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      return g.area === "town" && g.waitingFor === "place" && !g.scripting;
    });
  }, { timeout: 30_000 }).toBe(true);
}

/** Play only Taro's last store step; the debug preset has restored the other displays. */
async function finishStore(page: Page) {
  let sawPennyFinalLine = false;
  let sawRestoredLine = false;
  await expect.poll(async () => {
    const s = await api(page);
    const line = await page.evaluate(() => document.querySelector(".dialogue:not(.hidden) .en")?.textContent ?? null);
    sawPennyFinalLine ||= !!line?.includes("My shop is back! Thank you!");
    sawRestoredLine ||= !!line?.includes("The Stationery Store is restored!");
    const status = await page.evaluate(() => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      return { complete: !!g.save.store.slots.schoolbags, inside: g.cast.penny.root.parent === g.store.scene,
        done: g.save.store.steps.includes("taro") && !g.scripting && g.waitingFor === "" };
    });
    if (status.complete) expect(status.inside, "Penny stays inside throughout the completed visit").toBe(true);
    if (status.done) return true;
    const complete = page.locator("[data-test=complete-next]");
    const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
    if (await complete.isVisible()) await complete.click();
    else if (s?.waiting === "ask") {
      const question = await page.locator(".ask .q").textContent() ?? "";
      const answer = /My schoolbag!/i.test(question) ? "hereYouAre"
        : /schoolbag/i.test(question) ? "noIDont" : "yesIDo";
      if (await sentenceOption(page, answer).isVisible()) await answerSentence(page, answer);
      else if (await sentenceOption(page).isVisible()) await answerSentence(page);
    } else if (s?.waiting.startsWith("slot:")) {
      expect(await page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.clickSlot(id), s.waiting.slice(5).split(",")[0])).toBe(true);
    } else if (s?.waiting === "draw") {
      expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.drawExample("schoolbag"))).toBe(true);
    } else if (await next.isVisible()) await next.click().catch(() => {});
    return false;
  }, { timeout: 90_000, intervals: [150, 250] }).toBe(true);
  expect(sawPennyFinalLine, "the real final Penny dialogue played").toBe(true);
  expect(sawRestoredLine, "the real restoration announcement played").toBe(true);
}

async function townReady(page: Page) {
  await expect.poll(async () => {
    const s = await api(page);
    return s?.area === "town" && s.waiting === "place" && !(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.scripting));
  }, { timeout: 30_000 }).toBe(true);
}

/** Click a person on screen (they may be strolling): poll until they are pickable, then click. */
async function clickPerson(page: Page, who: Who) {
  const point = () => page.evaluate((id) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast[id as Who];
    for (const y of [1.0, 0.7, 1.3]) {
      const p = g.engine.toScreen(c.position.clone().setY(y * (c.look.scale ?? 1)));
      if (!p || p.x < 60 || p.x > innerWidth - 60 || p.y < 110 || p.y > innerHeight - 110) continue;
      const hit = g.engine.pick(p.x, p.y, [c.root]);
      if (hit) return p;
    }
    return null;
  }, who);
  await expect.poll(point, { timeout: 15_000, message: `HARNESS_PRECONDITION_FAILED: ${who} is not on screen` }).not.toBeNull();
  const p = (await point())!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(async () => (await talkState(page)).npc, { timeout: 5_000 }).toBe(who);
}

/** Bring the player (and the follow camera) next to someone. */
async function standNear(page: Page, who: Who) {
  await page.evaluate((id) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast[id as Who];
    const nav = g.area === "town" ? g.town.nav : g.room.nav;
    const [x, z] = nav.nearestFree(c.position.x + 0.9, c.position.z + 1.3);
    g.player.stop();
    g.player.place(x, z);
  }, who);
  // Wait for the follow camera to stop gliding after the teleport, or the click lands where they were.
  let previous: { x: number; z: number } | null = null;
  await expect.poll(async () => {
    const current = await page.evaluate(() => {
      const p = (window as unknown as { __ms: Api }).__ms.game.engine.camPos;
      return { x: p.x, z: p.z };
    });
    const settled = previous !== null && Math.hypot(current.x - previous.x, current.z - previous.z) < 0.01;
    previous = current;
    return settled;
  }, { timeout: 10_000 }).toBe(true);
}

/** Advance lines and build `answer` when asked. Ends when the talk ends. */
async function finish(page: Page, answer?: PhraseId | readonly PhraseId[]) {
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  const answers = answer === undefined ? [] : typeof answer === "string" ? [answer] : answer;
  await expect.poll(async () => {
    const s: Talk = await talkState(page);
    if (s.phase === "idle") return true;
    let built = false;
    for (const id of answers) {
      if (!await sentenceOption(page, id).isVisible()) continue;
      await answerSentence(page, id);
      built = true;
      break;
    }
    if (!built && await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 25_000 }).toBe(true);
}

const bubbleShown = (page: Page) => page.locator("[data-test=approach-bubble]").isVisible();

/** Put the player a few metres from someone, on free ground, and wait for the camera. */
async function standAway(page: Page, who: Who, metres: number) {
  await page.evaluate(([id, d]) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast[id as Who];
    const [x, z] = g.town.nav.nearestFree(c.position.x + d * 0.4, c.position.z + d * 0.9);
    g.player.stop();
    g.player.place(x, z);
  }, [who, metres] as const);
  // timed-mechanic: follow-camera damping after the teleport.
  await page.waitForTimeout(1300);
}

test("a click on someone far away is acknowledged at once: a waiting bubble until the talk starts", async ({ page }) => {
  test.setTimeout(120_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=1");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.locator(".dbg-head").click();
  await page.evaluate(() => { (window as unknown as { __ms: Api }).__ms.game.save.settings.mic = false; });
  await townReady(page);
  expect(await bubbleShown(page)).toBe(false);

  const available = (await talkState(page)).available as Who[];
  const who = available.includes("yui") ? "yui" : available[0];
  expect(who, "HARNESS_PRECONDITION_FAILED: a stroller to talk to").toBeTruthy();
  await standAway(page, who, 4.5);
  const far = await page.evaluate((id) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return g.player.position.distanceTo(g.cast[id as Who].position);
  }, who);
  expect(far, "HARNESS_PRECONDITION_FAILED: the player starts away from them").toBeGreaterThan(2.5);
  await clickPerson(page, who);
  // Immediately: the talk is pending, the bubble is up, the dialogue box is not.
  expect((await talkState(page)).phase).toBe("approaching");
  await expect.poll(() => bubbleShown(page), { timeout: 1_000 }).toBe(true);
  expect(await page.locator(".dialogue:not(.hidden)").count()).toBe(0);
  // They wait for the player rather than walking off.
  expect(await page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.game.cast[id as Who].moving, who)).toBe(false);
  await expect.poll(async () => (await talkState(page)).phase, { timeout: 15_000 }).not.toBe("approaching");
  expect(await bubbleShown(page)).toBe(false);
  await finish(page, who === "yui" ? "likeYes" : undefined);
  expect(await bubbleShown(page)).toBe(false);

  // Taro's guide talk uses the same acknowledgment.
  await standAway(page, "taro", 4.5);
  const taroPoint = () => page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const c = g.cast.taro;
    const p = g.engine.toScreen(c.position.clone().setY(1.0));
    return p && p.x > 60 && p.x < innerWidth - 60 && p.y > 110 && p.y < innerHeight - 110 && g.engine.pick(p.x, p.y, [c.root]) ? p : null;
  });
  await expect.poll(taroPoint, { timeout: 15_000, message: "HARNESS_PRECONDITION_FAILED: Taro on screen" }).not.toBeNull();
  const p = (await taroPoint())!;
  await page.mouse.click(p.x, p.y);
  await expect.poll(() => bubbleShown(page), { timeout: 1_000 }).toBe(true);
  await expect(page.locator(".dialogue:not(.hidden)")).toBeVisible({ timeout: 15_000 });
  expect(await bubbleShown(page)).toBe(false);
  expect(errors).toEqual([]);
});

test("Penny stays through the store finale, moves outside after leaving, and gives her reward once; reload and New Game preserve the right state", async ({ page }) => {
  test.setTimeout(210_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=5");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.locator(".dbg-head").click();
  // Keep just Taro's last step unfinished so completion happens during a real visit.
  await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    g.save.settings.mic = false;
    g.save.store.steps = g.save.store.steps.filter((s) => s !== "taro");
    delete g.save.store.slots.schoolbags;
    g.persist();
  });
  await page.reload();
  await page.locator(".dbg-head").click();
  await townReady(page);

  // Town: a stroller stops, talks, then strolls on.
  const strollers = (await talkState(page)).available as Who[];
  expect(strollers.length, "HARNESS_PRECONDITION_FAILED: restored town has strollers to talk to").toBeGreaterThan(0);
  expect(strollers).not.toContain("taro");
  const who = strollers.includes("yui") ? "yui" : strollers[0];
  await standNear(page, who);
  await clickPerson(page, who);
  await finish(page, who === "yui" ? "likeYes" : undefined);
  expect(await rewardEvents(page)).toEqual([]);
  await expect.poll(() => page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.game.cast[id as Who].moving, who),
    { timeout: 20_000, message: "the stroller walks on after the talk" }).toBe(true);

  // Finishing the store keeps Penny in the scene after 100%, the final lines and free exploration.
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.travelTo("store"))).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return g.area === "store" && g.cast.penny.root.parent === g.store.scene;
  }), { timeout: 30_000 }).toBe(true);
  await finishStore(page);
  await expect.poll(async () => (await talkState(page)).available.includes("penny"), { timeout: 30_000 }).toBe(true);
  await leaveRoom(page);
  expect(await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const door = g.town.places.store.door;
    return { outside: g.cast.penny.root.parent === g.town.scene,
      distance: Math.hypot(g.cast.penny.position.x - door.x, g.cast.penny.position.z - door.z) };
  })).toMatchObject({ outside: true, distance: expect.any(Number) });
  expect(await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    const door = g.town.places.store.door;
    return Math.hypot(g.cast.penny.position.x - door.x, g.cast.penny.position.z - door.z);
  })).toBeLessThan(4);

  // The completed store has its shoppers and displays, but Penny stays outside on revisits.
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.travelTo("store"))).toBe(true);
  await roomReady(page, "store");
  expect(await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return { pennyInside: g.cast.penny.root.parent === g.store.scene,
      restored: Object.values(g.store.slots).every((s) => s.items.length > 0) };
  })).toEqual({ pennyInside: false, restored: true });
  expect((await talkState(page)).available).not.toContain("penny");
  expect((await talkState(page)).available).toContain("ken");
  await standNear(page, "ken");
  await clickPerson(page, "ken");
  await finish(page, "yesIDo");
  await leaveRoom(page);

  // Outdoor owners use the same immediate approach acknowledgment and reward challenge.
  await standAway(page, "penny", 4.5);
  await clickPerson(page, "penny");
  await expect.poll(() => bubbleShown(page), { timeout: 1_000 }).toBe(true);
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  await expect.poll(async () => {
    if ((await talkState(page)).phase === "answer") return true;
    if (await next.isVisible()) await next.click().catch(() => {});
    return false;
  }, { timeout: 20_000 }).toBe(true);
  await expect(page.locator(".ask .q")).toContainText("Do you have a pencil?");
  await finish(page, "yesIDo");
  expect((await talkState(page)).earned).toEqual(["pencilHat"]);
  expect(await rewardEvents(page)).toEqual(["reward:pencilHat"]);
  await expect.poll(async () => (await talkState(page)).available.includes("penny"), { timeout: 10_000 }).toBe(true);
  await clickPerson(page, "penny");
  await finish(page, "yesIDo");
  expect(await rewardEvents(page)).toEqual(["reward:pencilHat"]);

  // Wardrobe: wear it; it is saved.
  await page.locator("[data-test=wardrobe]").click();
  await page.locator("[data-reward=pencilHat]").click();
  await expect(page.locator("[data-reward=pencilHat]")).toHaveAttribute("aria-pressed", "true");
  await page.reload(); // go=1 resumes the save straight into town
  await townReady(page);
  expect(await talkState(page)).toMatchObject({ earned: ["pencilHat"], worn: ["pencilHat"] });
  expect(await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return g.cast.penny.root.parent === g.town.scene;
  })).toBe(true);

  // New Game: everything from the old save goes, settings stay.
  await page.goto("/?e2e=1&speed=3");
  // One click: the page reloads straight into the new game (no title, no second Start).
  await Promise.all([page.waitForEvent("domcontentloaded"), page.dblclick("[data-test=start]")]);
  await expect.poll(() => page.evaluate(() => !!(window as unknown as { __ms?: Api }).__ms?.game.save.started), { timeout: 30_000 }).toBe(true);
  await expect(page.locator("[data-test=start]")).toHaveCount(0);
  await expect(page.locator("[data-test=continue]")).toHaveCount(0);
  const fresh = await page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return { rewards: g.save.rewards, gym: g.save.gym.steps, store: g.save.store.steps, started: g.save.started, mic: g.save.settings.mic,
      window: g.town.windowBroken, onlooker: g.town.windowOnlookerVisible, autoStart: sessionStorage.getItem("ms-auto-start") };
  });
  expect(fresh).toMatchObject({ rewards: { earned: [], worn: [] }, gym: [], store: [], started: true, mic: false, window: false, onlooker: false, autoStart: null });
  await expect.poll(async () => {
    if (await next.isVisible()) await next.click().catch(() => {});
    return (await api(page))?.waiting === "place";
  }, { timeout: 30_000 }).toBe(true);
  expect((await talkState(page)).available).not.toContain("penny");
  expect(await page.evaluate(() => (window as unknown as { __ms: Api }).__ms.game.travelTo("store"))).toBe(true);
  await expect.poll(() => page.evaluate(() => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return g.area === "store" && g.cast.penny.root.parent === g.store.scene;
  }), { timeout: 30_000 }).toBe(true);
  expect(errors).toEqual([]);
});

test("a completed preset puts all five owners in town and omits each host on room revisits", async ({ page }) => {
  test.setTimeout(150_000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/?e2e=1&debug=1&go=1&speed=5");
  await page.locator("[data-test=debug]").getByRole("button", { name: "Game finished", exact: true }).click();
  await page.locator(".dbg-head").click();
  await townReady(page);
  expect(await page.evaluate((owners) => {
    const g = (window as unknown as { __ms: Api }).__ms.game;
    return owners.map(({ who }) => g.cast[who].root.parent === g.town.scene);
  }, OWNERS)).toEqual([true, true, true, true, true]);
  expect((await talkState(page)).available).toEqual(expect.arrayContaining(OWNERS.map(({ who }) => who)));

  for (const { place, who } of OWNERS) {
    expect(await page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.game.travelTo(id), place)).toBe(true);
    await roomReady(page, place);
    expect(await page.evaluate((id) => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      return g.cast[id].root.parent === g.room.scene;
    }, who), `${who} is absent from the completed ${place}`).toBe(false);
    expect((await talkState(page)).available).not.toContain(who);
    await expect.poll(async () => {
      // A revisit can end its entry walk beside the door; dismiss its normal exit prompt to talk.
      const no = page.locator("[data-test=door-exit-no]");
      if (await no.isVisible()) await no.click();
      return (await talkState(page)).available.length;
    }, { timeout: 10_000, message: `${place} retains ambient talkers` }).toBeGreaterThan(0);
    await leaveRoom(page);
    expect(await page.evaluate((id) => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      return g.cast[id].root.parent === g.town.scene;
    }, who)).toBe(true);
  }
  expect(errors).toEqual([]);
});

test("restored Toy Store and Graphics Shop owners talk and give their reward once in town", async ({ page }) => {
  test.setTimeout(90_000);
  const save = defaults();
  save.started = true;
  save.settings.mic = false;
  for (const place of ["store", "toys", "graphics"] as const) completePlace(save, place);
  save.gym.steps = ["festival"]; // Both shops open after the sports festival.
  await page.addInitScript((save) => localStorage.setItem("ms.save.v1", JSON.stringify(save)), save);
  await page.goto("/?e2e=1&debug=1&go=1&speed=3");
  await expect.poll(() => api(page), { message: "HARNESS_PRECONDITION_FAILED - saved game started" }).toMatchObject({
    area: "town", waiting: "place"
  });
  // Owners' outings (townLife.spec) are off here: this test is about the talk and the reward.
  await page.evaluate(() => { (window as unknown as { __ms: Api }).__ms.game.ownerOutingsFree = false; });
  // The debug panel would cover the sentence builder's word tiles.
  await page.locator("[data-test=debug] .dbg-head").click();

  for (const { place, who, reward, first, later } of [
    { place: "toys", who: "tomo", reward: "toyCrown", first: "My shop is full of toys again!", later: "My toy store is full again!" },
    { place: "graphics", who: "iro", reward: "artistBeret", first: "Everyone loves your designs!", later: "Look at my sign! Thank you!" }
  ] as const) {
    const station = () => page.evaluate((id) => {
      const g = (window as unknown as { __ms: Api }).__ms.game;
      const c = g.cast[id];
      return { x: c.position.x, z: c.position.z, outside: c.root.parent === g.town.scene };
    }, who);
    // An outing already under way when the test began ends with a walk home.
    await expect.poll(async () => {
      const s = await station();
      return s.outside && Math.hypot(s.x - OWNER_STATIONS[place].x, s.z - OWNER_STATIONS[place].z) < 0.6 &&
        await page.evaluate((id) => (window as unknown as { __ms: Api }).__ms.game.ownerLifeState().states[id as "tomo"] === "atStore", who);
    }, { timeout: 45_000, message: `${who} is at the shop` }).toBe(true);
    expect((await talkState(page)).available).toContain(who);
    expect((await talkState(page)).earned).not.toContain(reward);
    await standNear(page, who);
    await clickPerson(page, who);
    const line = page.locator(".dialogue:not(.hidden) .en");
    await expect(line).toHaveText(first);
    await page.screenshot({ path: `.ai/s2-shots/nav/${who}-talking.png` });
    // "Do you like toys?" (likeYes) or "Do you have…?" (yesIDo): both are "Yes, I do."
    await finish(page, ["yesIDo", "likeYes"]);
    expect((await talkState(page)).earned.filter((id) => id === reward)).toEqual([reward]);
    expect((await rewardEvents(page)).filter((event) => event === `reward:${reward}`)).toHaveLength(1);

    await expect.poll(async () => (await talkState(page)).available, {
      message: `HARNESS_PRECONDITION_FAILED - ${who} is ready for a second click`
    }).toContain(who);
    await clickPerson(page, who);
    await expect(line).toHaveText(later);
    await finish(page);
    expect((await talkState(page)).earned.filter((id) => id === reward)).toEqual([reward]);
    expect((await rewardEvents(page)).filter((event) => event === `reward:${reward}`)).toHaveLength(1);
    expect(await station()).toEqual({ ...OWNER_STATIONS[place], outside: true });
  }
});
