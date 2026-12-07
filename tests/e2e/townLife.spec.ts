import { expect, test, type Page } from "@playwright/test";
import { completePlace } from "../../src/game/debug.ts";
import type { Game } from "../../src/game/game.ts";
import { sampleBikeDesign } from "../../src/game/bike/samples.ts";
import { defaults } from "../../src/game/save.ts";
import { meetPoint } from "../../src/game/town/ownerLife.ts";
import { BEDS, BIKES, BUS_STOP, OWNER_STATIONS } from "../../src/world/areas/townLayout.ts";
import { CAT_OWNER_STATION } from "../../src/game/townSpots.ts";

type Api = typeof window.__ms & { game: Game };
type Life = { states: Record<string, string>; chatting: string[]; seated: string[]; log: string[] };
const precondition = (m: string) => `HARNESS_PRECONDITION_FAILED - ${m}`;

async function start(page: Page) {
  const save = defaults();
  save.started = true;
  save.settings.mic = false;
  for (const p of ["store", "school", "zoo", "market", "gym"] as const) completePlace(save, p);
  if (!save.gym.steps.includes("festival")) save.gym.steps.push("festival");
  await page.addInitScript((save) => { if (!sessionStorage.getItem("seeded")) { localStorage.setItem("ms.save.v1", JSON.stringify(save)); sessionStorage.setItem("seeded", "1"); } }, save);
  await page.goto("/?e2e=1&speed=3");
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api | undefined;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("town ready") }).toBe(true);
  // Short waits for the test: the routine itself is unchanged.
  await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    g.ownerLifeScale = 0.12;
    // Only the outings each test asks for, until the free-running check at the end.
    g.ownerOutingsFree = false;
  });
  // The player out of the way of every shop (an owner walks home when the player is at their shop).
  await page.evaluate(() => { const p = (window.__ms as unknown as Api).game.player; p.stop(); p.place(-1.5, 1.5); });
}

const life = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.ownerLifeState() as unknown as Life);
const force = (page: Page, id: string, outing: unknown) =>
  page.evaluate(([id, outing]) => { (window.__ms as unknown as Api).game.ownerOutingNext = { id, outing } as never; }, [id, outing] as const);
const at = (page: Page, id: string) => page.evaluate((id) => {
  const c = (window.__ms as unknown as Api).game.cast[id as "penny"];
  return { x: c.position.x, z: c.position.z, contact: c.seatContactY, bench: c.benchSeat, inTown: !!c.root.parent };
}, id);

// On failure, the owners' recent transitions go into the report.
test.afterEach(async ({ page }, info) => {
  if (info.status !== info.expectedStatus) {
    const log = await life(page).then((l) => l.log).catch(() => ["(unavailable)"]);
    await info.attach("owner-log", { body: log.join("\n"), contentType: "text/plain" });
    console.log("owner log:\n" + log.join("\n"));
  }
});

test("restored owners go out (bench, chat, shrine) and come back to their shops", async ({ page }) => {
  test.setTimeout(240_000);
  await start(page);
  expect((await life(page)).states).toMatchObject({ penny: "atStore", oka: "atStore", green: "atStore" });
  // Real-time outings (a few seconds each), so each short state is seen.
  await page.evaluate(() => { (window.__ms as unknown as Api).game.ownerLifeScale = 1; });

  // A rest on a park bench: hips on the seat, one sitter, then home.
  await force(page, "penny", { kind: "bench", seat: "bench0" });
  // One read of state, seat and waist height together (the eased lift settles within ~0.5 s).
  await expect.poll(() => page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    const c = g.cast.penny;
    return { state: g.ownerStates.get("penny"), bench: c.benchSeat, contact: Math.round(c.seatContactY * 100) / 100 };
  }), { timeout: 60_000, intervals: [100], message: "Penny sits on the bench" }).toEqual({ state: "sitting", bench: 0.46, contact: 0.47 });
  if (process.env.MS_SHOTS) {
    // Stand beside the bench for a close look, then go back out of the way.
    const move = (x: number, z: number) => page.evaluate(([x, z]) => { const p = (window.__ms as unknown as Api).game.player; p.stop(); p.place(x, z); }, [x, z]);
    await move(-11.2, -2.4);
    await page.waitForTimeout(700); // timed: the follow camera settles
    await page.screenshot({ path: `${process.env.MS_SHOTS}/owner-bench.png` });
    await move(-1.5, 1.5);
  }
  await expect.poll(async () => (await life(page)).states.penny, { timeout: 60_000, message: "Penny is home again" }).toBe("atStore");
  const home = await at(page, "penny");
  expect(Math.hypot(home.x - OWNER_STATIONS.store.x, home.z - OWNER_STATIONS.store.z)).toBeLessThan(0.6);
  expect(home.bench).toBeNull();

  // Two owners meet and chat: the visitor stops at a conversational distance.
  await force(page, "oka", { kind: "meet", with: "mori", to: meetPoint(OWNER_STATIONS.zoo, OWNER_STATIONS.school) });
  await expect.poll(async () => (await life(page)).states.oka, { timeout: 60_000, intervals: [100], message: "Ms. Oka chats with Ms. Mori" }).toBe("talking");
  expect((await life(page)).chatting).toContain("mori");
  const oka = await at(page, "oka"), mori = await at(page, "mori");
  expect(Math.hypot(oka.x - mori.x, oka.z - mori.z)).toBeGreaterThan(0.7);
  expect(Math.hypot(oka.x - mori.x, oka.z - mori.z)).toBeLessThan(1.6);
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/owners-chat.png` });
  await expect.poll(async () => (await life(page)).states.oka, { timeout: 60_000 }).toBe("atStore");

  // A bow at the shrine.
  // The visit is short at the test's time scale: read it from the transition log.
  await force(page, "oka", { kind: "shrine" });
  await expect.poll(async () => (await life(page)).log.includes("oka:shrine"), { timeout: 60_000, intervals: [100], message: "Ms. Oka at the shrine" }).toBe(true);
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/owner-shrine.png` });
  await expect.poll(async () => (await life(page)).states.oka, { timeout: 60_000 }).toBe("atStore");

  // Never more than two away at once, over the free-running routines.
  await page.evaluate(() => { const g = (window.__ms as unknown as Api).game; g.ownerLifeScale = 0.12; g.ownerOutingsFree = true; });
  const away: number[] = [];
  for (let i = 0; i < 40; i++) {
    away.push(Object.values((await life(page)).states).filter((s) => s !== "atStore").length);
    await page.waitForTimeout(400); // timed: sampling the free-running routine
  }
  expect(Math.max(...away)).toBeLessThanOrEqual(2);
});

test("a click interrupts an outing: the owner talks, then walks home", async ({ page }) => {
  test.setTimeout(180_000);
  await start(page);
  // A longer rest so there is time to click her while she sits.
  await page.evaluate(() => { (window.__ms as unknown as Api).game.ownerLifeScale = 1; });
  await force(page, "penny", { kind: "bench", seat: "bench0" });
  await expect.poll(async () => (await life(page)).states.penny, { timeout: 60_000, intervals: [100], message: "Penny sits (log on failure below)" }).toBe("sitting");
  // Click her where she sits.
  const point = await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    const c = g.cast.penny;
    const p = c.position.clone();
    p.y = 0.9;
    return g.engine.toScreen(p);
  });
  if (!point) throw new Error(precondition("Penny is on screen"));
  await page.mouse.click(point.x, point.y);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.afterTalkState.npc), { timeout: 20_000, message: "the talk starts" }).toBe("penny");
  // She got up to talk (never turned round on the bench).
  expect((await at(page, "penny")).bench).toBeNull();
  const next = page.locator(".dialogue:not(.hidden) [data-test=next]:not(.ghost)");
  // Each question has one right answer card: try them in turn (a wrong tap just asks again).
  let pick = 0;
  await expect.poll(async () => {
    if (await page.evaluate(() => (window.__ms as unknown as Api).game.afterTalkState.npc === null)) return true;
    const cards = page.locator(".ask .say-card.tappable");
    const count = await cards.count();
    const card = cards.nth(count ? pick++ % count : 0);
    if (await card.isVisible()) await card.click({ timeout: 800 }).catch(() => {});
    else if (await next.isVisible()) await next.click({ timeout: 800 }).catch(() => {});
    return false;
  }, { timeout: 90_000, intervals: [200, 300] }).toBe(true);
  await expect.poll(async () => (await life(page)).states.penny, { timeout: 60_000, message: "home after the talk" }).toBe("atStore");
});

test("sparkles mark unfinished outdoor activities; tapping the sparkled bike opens it; a finished one has none", async ({ page }) => {
  test.setTimeout(120_000);
  await start(page);
  const shown = () => page.evaluate(() => (window.__ms as unknown as Api).game.sparkles.shown);
  await expect.poll(shown, { timeout: 10_000 }).toEqual(expect.arrayContaining(["bike", "bus", "cat", "flowers0"]));
  expect((await shown()).filter((id) => id.startsWith("flowers"))).toEqual(["flowers0"]);
  // Walk close: the bike's star is clearer.
  await page.evaluate(([x, z]) => { const p = (window.__ms as unknown as Api).game.player; p.stop(); p.place(x + 0.4, z + 2.2); }, [BIKES[0][0], BIKES[0][1]]);
  await page.waitForTimeout(500); // timed: the follow camera settles
  if (process.env.MS_SHOTS) await page.screenshot({ path: `${process.env.MS_SHOTS}/sparkle-bike.png` });
  const star = await page.evaluate(() => {
    const g = (window.__ms as unknown as Api).game;
    const s = g.sparkles.group.getObjectByName("sparkle-bike")!;
    return { opacity: (s as unknown as { material: { opacity: number } }).material.opacity, screen: g.engine.toScreen(s.position.clone()) };
  });
  expect(star.opacity).toBeGreaterThan(0.8);
  // Tap the bicycle itself.
  const bike = await page.evaluate(([x, z]) => {
    const g = (window.__ms as unknown as Api).game;
    return g.engine.toScreen(g.player.position.clone().set(x, 0.5, z));
  }, [BIKES[0][0], BIKES[0][1]]);
  if (!bike) throw new Error(precondition("the bike is on screen"));
  await page.mouse.click(bike.x, bike.y);
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active), { timeout: 20_000, message: "tapping the bike opens it" }).toBe("bike");
  // The tapped spot's star stays while the player walks there; once the activity runs, no stars.
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.townStarState.approach), { timeout: 20_000, message: "arrived" }).toBeNull();
  expect((await page.evaluate(() => (window.__ms as unknown as Api).game.townSpotState.active))).toBe("bike");
  expect(await shown()).toEqual([]);
  // A finished bike has no star.
  await page.reload();
  await page.evaluate((d) => {
    const g = (window.__ms as unknown as Api).game;
    g.save.postgame.bike = { design: d, restored: true };
  }, sampleBikeDesign("circle"));
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).state().area === "town"), { timeout: 30_000 }).toBe(true);
  await expect.poll(shown, { timeout: 10_000 }).toEqual(expect.arrayContaining(["bus"]));
  expect(await shown()).not.toContain("bike");
});

// ------------------------------------------------------------ tappable stars (2026-12-08)
type SpotState = { active: string | null; approach: string | null; starts: number };
const spotState = (page: Page) => page.evaluate(() => (window.__ms as unknown as Api).game.townStarState as SpotState);
/** A star's projected screen position now (null when hidden or off screen). */
const starAt = (page: Page, id: string) => page.evaluate((id) => {
  const g = (window.__ms as unknown as Api).game;
  const s = g.sparkles.group.getObjectByName(`sparkle-${id}`);
  if (!s || !s.visible) return null;
  const p = g.engine.toScreen(s.position.clone());
  return p && p.x > 0 && p.y > 0 && p.x < innerWidth && p.y < innerHeight ? p : null;
}, id);
const placePlayer = async (page: Page, x: number, z: number) => {
  await page.evaluate(([x, z]) => { const p = (window.__ms as unknown as Api).game.player; p.stop(); p.place(x, z); }, [x, z]);
  await page.waitForTimeout(700); // timed: the follow camera settles
};
const distanceTo = (page: Page, x: number, z: number) => page.evaluate(([x, z]) => {
  const p = (window.__ms as unknown as Api).game.player.position;
  return Math.hypot(p.x - x, p.z - z);
}, [x, z]);
const backToTown = async (page: Page) => {
  await page.reload();
  await page.locator("[data-test=continue]").click();
  await expect.poll(() => page.evaluate(() => {
    const a = window.__ms as unknown as Api;
    return a?.state().area === "town" && a.state().waiting === "place" && !a.game.scripting;
  }), { timeout: 30_000, message: precondition("town ready again") }).toBe(true);
  await page.evaluate(() => { const g = (window.__ms as unknown as Api).game; g.ownerLifeScale = 0.12; g.ownerOutingsFree = false; });
};

test.describe("tappable stars", () => {
  test.use({ hasTouch: true });

  // From the south pavement, 5-6 m away: the star is on screen, the spot out of reach.
  const STARS = [
    { id: "bike", at: { x: BIKES[0][0], z: BIKES[0][1] }, radius: 1.55, from: [BIKES[0][0], 9.5], input: "mouse" },
    { id: "bus", at: BUS_STOP, radius: 2.0, from: [BUS_STOP.x - 5, 9.5], input: "touch" },
    { id: "flowers0", at: { x: BEDS[0][0], z: BEDS[0][1] }, radius: 1.65, from: [BEDS[0][0] + 3, 9.5], input: "mouse" },
    { id: "cat", at: CAT_OWNER_STATION, radius: 1.65, from: [CAT_OWNER_STATION.x + 4, 9.5], input: "touch" }
  ] as const;

  test("one tap on a far star walks there and opens its activity, once", async ({ page }) => {
    test.setTimeout(300_000);
    await start(page);
    for (const [n, s] of STARS.entries()) {
      if (n) await backToTown(page);
      await expect.poll(() => page.evaluate(() => (window.__ms as unknown as Api).game.sparkles.shown), { timeout: 10_000 })
        .toContain(s.id);
      await placePlayer(page, s.from[0], s.from[1]);
      expect(await distanceTo(page, s.at.x, s.at.z), precondition(`${s.id}: out of reach`)).toBeGreaterThan(s.radius + 1);
      const star = await starAt(page, s.id);
      if (!star) throw new Error(precondition(`${s.id} star on screen`));
      // Another star's spot, to tap while this one runs.
      const other = (await page.evaluate(() => (window.__ms as unknown as Api).game.sparkles.shown)).find((id) => id !== s.id);
      const otherAt = other ? await starAt(page, other) : null;
      const before = (await spotState(page)).starts;
      const tap = (x: number, y: number) => s.input === "touch" ? page.touchscreen.tap(x, y) : page.mouse.click(x, y);
      // Several quick taps on the star (a child taps again), then one on another star.
      for (let i = 0; i < 4; i++) await tap(star.x, star.y);
      if (otherAt) await tap(otherAt.x, otherAt.y);
      const walking = await spotState(page);
      expect(walking.active, `${s.id}: the tap starts its activity`).toBe(s.id);
      expect(walking.approach, `${s.id}: the player walks there`).toBe(s.id);
      // While walking, only the tapped star is shown.
      expect(await page.evaluate(() => (window.__ms as unknown as Api).game.sparkles.shown)).toEqual([s.id]);
      // Arrival: the approach ends within reach and the activity runs (no second tap).
      let arrived = Infinity;
      await expect.poll(async () => {
        const st = await spotState(page);
        if (st.approach !== null) return false;
        arrived = await distanceTo(page, s.at.x, s.at.z);
        return st.active;
      }, { timeout: 30_000, intervals: [50], message: `${s.id}: arrives` }).toBe(s.id);
      expect(arrived, `${s.id}: within reach on arrival`).toBeLessThanOrEqual(s.radius + 0.05);
      expect((await spotState(page)).starts, `${s.id}: one start for all the taps`).toBe(before + 1);
      await page.waitForTimeout(400); // timed: the activity has opened
      expect((await spotState(page)).active).toBe(s.id);
      expect(await page.evaluate(() => (window.__ms as unknown as Api).game.sparkles.shown), "no stars while it runs").toEqual([]);
      expect((await spotState(page)).starts).toBe(before + 1);
    }
  });

  test("the star's target follows the camera; elsewhere, taps reach the ground", async ({ page }) => {
    test.setTimeout(120_000);
    await start(page);
    await placePlayer(page, BIKES[0][0], 9.5);
    const a = await starAt(page, "bike");
    if (!a) throw new Error(precondition("bike star on screen"));
    // The camera follows the player 3 m east: the star moves on screen.
    await placePlayer(page, BIKES[0][0] + 3, 9.5);
    const b = await starAt(page, "bike");
    if (!b) throw new Error(precondition("bike star still on screen"));
    expect(Math.hypot(a.x - b.x, a.y - b.y), precondition("the camera moved")).toBeGreaterThan(80);
    // A tap on the ground beside the star walks there, starting nothing.
    const before = (await spotState(page)).starts;
    const ground = await page.evaluate(([x, z]) => {
      const g = (window.__ms as unknown as Api).game;
      return g.engine.toScreen(g.player.position.clone().set(x, 0, z));
    }, [BIKES[0][0] + 4.5, 9.5]);
    if (!ground) throw new Error(precondition("the pavement is on screen"));
    await page.touchscreen.tap(ground.x, ground.y);
    await expect.poll(() => distanceTo(page, BIKES[0][0] + 4.5, 9.5), { timeout: 10_000, message: "a ground tap walks there" }).toBeLessThan(0.4);
    expect((await spotState(page)).starts).toBe(before);
    // The target is where the star is now (projected at tap time), with the pointer cursor over it.
    await placePlayer(page, BIKES[0][0] + 3, 9.5);
    const now = await starAt(page, "bike");
    if (!now) throw new Error(precondition("bike star on screen"));
    await page.mouse.move(now.x, now.y);
    expect(await page.evaluate(() => (window.__ms as unknown as Api).game.engine.canvas.style.cursor), "pointer over a star").toBe("pointer");
    await page.touchscreen.tap(now.x, now.y);
    await expect.poll(async () => (await spotState(page)).active, { timeout: 5_000 }).toBe("bike");
    expect(Math.hypot(a.x - now.x, a.y - now.y)).toBeGreaterThan(80);
  });
});
