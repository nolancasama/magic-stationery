import { artFromDrawing, type Art } from "../../../draw/art.ts";
import { townDrawSpot } from "../../../game/town/common.ts";
import { shopMenu } from "../../../game/toys/shopMenu.ts";
import { tts } from "../../../speech/tts.ts";
import { animate, wait } from "../../../world/tween.ts";
import { runEatingGame } from "../../minigame/index.ts";
import { monthName, seasonOfMonth, type Month } from "../../calendar.ts";
import { treeColourFits } from "../../tree.ts";
import { FARMER_START } from "../../layout.ts";
import { nextHouse } from "../houses.ts";
import { HOUSE_STORY_IDS } from "../ids.ts";
import type { View } from "../../../world/areas/room.ts";
import type { SceneCamera, Story, StoryContext } from "../types.ts";
import { hungryFood } from "./food.ts";
import { picnicComplete, springFinale } from "./finale.ts";
import { layPicnic } from "./picnicSetup.ts";
import { EMI, FARMER, REN, SpringLife } from "./life.ts";
import { springChat } from "./chat.ts";
import { checkpoint, nextSpringStage, springChatStage, savedStrawberryCount, springStage, strawberryAnswers, strawberryCount, type SpringStage } from "./progress.ts";
import { centre, directedArrival, doorwayView, plotsView, riversideView, stepWithin, walkWithin } from "./direct.ts";
import type { Character } from "../../../world/characters.ts";
import type { Seat } from "../../spring/api.ts";
import { frontPassed } from "../../spring/water.ts";
import { Vector3 } from "three";
import { foodForSpring, fraction, reachableSpot, walkTo } from "./world.ts";

const farmer = "guest:spring-farmer";
const emi = `guest:${EMI}` as const;
const ren = `guest:${REN}` as const;
const runtimes = new WeakMap<StoryContext, SpringLife>();

function advance(ctx: StoryContext, stage: SpringStage) {
  ctx.setStage(nextSpringStage(stage));
}

function saveArt(ctx: StoryContext, key: string, art: Art) {
  ctx.save.creations[key] = art;
  ctx.persist();
  ctx.g.markDrawingSaved();
}

async function arrival(ctx: StoryContext) {
  await ctx.say("player", "Wow!", "わあ！");
  await ctx.say("player", "There's hardly anything here!", "まだ ほとんど なにも ないね！");
  advance(ctx, "arrival");
}

async function river(ctx: StoryContext) {
  const world = ctx.town.spring;
  let art = ctx.save.creations["spring-river"];
  let params = ctx.save.geography.river;
  if (!art || !params) {
    await ctx.say(farmer, "Hello!", "こんにちは！");
    await ctx.say(farmer, "I'm a farmer.", "ぼくは のうかだよ。");
    await ctx.say(farmer, "My plants need water.", "しょくぶつに みずが ひつようだよ。");
    await ctx.say(farmer, "I want a river.", "かわが ほしいな。");
    await ctx.say(farmer, "Can you make a river?", "かわを つくって くれる？");
    await ctx.ask({ kind: "command", options: ["letsMakeARiver"], briefRetry: true,
      question: { who: farmer, en: "Can you make a river?", ja: "かわを つくって くれる？" } });
    // No line of Haru's stays behind the landscape drawing (§11).
    ctx.g.dialogue.hide();
    const result = await world.drawRiver();
    if (!result) return;
    ({ art, params } = result);
    ctx.save.geography.river = params;
    saveArt(ctx, "spring-river", art);
  }
  const riverArt = art, riverParams = params;
  await ctx.scene(async (camera) => {
    let building: Promise<void> | null = null;
    if (!world.riverBuilt) {
      // Shot 1: low over the child's own empty trench, looking upstream as the water rushes down it at the lens.
      building = world.buildRiver(riverArt, riverParams, true);
      const shots = world.riverShots();
      camera.set(shots?.rush ?? world.views.river, true);
      // 2026-12-15 second pass: hold until the front reaches the camera (it stands upstream of the two), then cut
      // to them as the same front comes on: one fill, never restarted between the shots. Third pass: the hold
      // covers the 1.4 s carve of the empty trench first (no front yet = keep waiting), and ends where the lens
      // actually stands. The limit is only a recovery bound (carve + fill to the lens is about 4.5 s).
      if (shots) await Promise.race([building, frontReaches(world, shots.rushLens - 0.3, 12)]);
      else await building;
    }
    await celebrateRiver(ctx, camera);
    // The fill and settle finish under the dialogue; the scene owns them until they do.
    if (building) await building;
  });
  advance(ctx, "river");
  // The bridge request was said in the celebration shot, with the farm across the water in view.
  checkpoint(ctx, { bridgeAsked: true });
}

/**
 * Resolves when the filling river's front passes arc length `s`, when filling is over, or after `limit` seconds
 * (recovery only). Carving the dry trench is "not started yet" and keeps waiting (`frontPassed`).
 */
function frontReaches(world: StoryContext["town"]["spring"], s: number, limit: number): Promise<void> {
  const job = animate(limit, () => {
    if (frontPassed(world.riverFillPhase, world.riverFront, s)) job.cancel();
  });
  return job;
}

/**
 * Shot 2 of the river cinematic (2026-12-14 fs10): a cut behind Haru and the child standing on the community bank
 * (placed at the cut), both cheering at the new water; then Haru notices his farm is across it and asks for a bridge.
 */
async function celebrateRiver(ctx: StoryContext, camera: SceneCamera) {
  const world = ctx.town.spring, haru = ctx.resident(FARMER), player = ctx.g.player;
  const shots = world.riverShots();
  // Still filling: the two watch it come down from upstream, then turn with it as it reaches them.
  const coming = !!shots && !frontPassed(world.riverFillPhase, world.riverFront, shots.at - 1);
  if (shots) {
    const look = coming ? shots.upstream : null;
    haru.stop();
    haru.standUp();
    haru.root.visible = true;
    haru.place(shots.haru.x, shots.haru.z);
    haru.faceTo(look?.x ?? shots.haru.look.x, look?.z ?? shots.haru.look.z);
    player.stop();
    player.drive.set(0, 0);
    player.place(shots.player.x, shots.player.z);
    player.faceTo(look?.x ?? shots.player.look.x, look?.z ?? shots.player.look.z);
    camera.set(shots.admire, true);
  } else camera.set(world.views.river, true);
  if (shots && coming) {
    haru.emote("point", 1.2);
    // The cheer lands as the rushing front comes past them (about a second after the cut).
    await frontReaches(world, shots.at - 1, 4);
    haru.faceTo(shots.haru.look.x, shots.haru.look.z);
    player.faceTo(shots.player.look.x, shots.player.look.z);
  } else await wait(0.5); // timed-mechanic: the cut reads before the cheer
  haru.emote("cheer", 1.8);
  player.emote("jump", 1.4);
  await ctx.say(farmer, "A river!", "かわだ！");
  haru.faceTo(player.position.x, player.position.z);
  player.faceTo(haru.position.x, haru.position.z);
  player.emote("laugh", 1.2);
  await ctx.say(farmer, "Thank you!", "ありがとう！");
  await wait(0.6); // timed-mechanic: a moment on the flowing river
  if (shots) haru.faceTo(shots.haru.look.x, shots.haru.look.z);
  haru.emote("surprised", 1.1);
  await ctx.say(farmer, "Oh no!", "あっ！");
  haru.emote("point", 1.6);
  await ctx.say(farmer, "My farm is over there.", "ぼくの はたけは あっちだよ。");
  haru.faceTo(player.position.x, player.position.z);
  await ctx.say(farmer, "I want a bridge.", "はしが ほしいな。");
  await ctx.say(farmer, "Can you make a bridge?", "はしを つくって くれる？");
}

async function bridge(ctx: StoryContext) {
  const world = ctx.town.spring;
  let art = ctx.save.creations["spring-bridge"];
  if (!art) {
    // Saves from before 2026-12-14 (or a cancelled drawing) hear the request again; a fresh river already asked it.
    if (!ctx.progress.data?.bridgeAsked) {
      await ctx.say(farmer, "Oh no!", "あっ！");
      await ctx.say(farmer, "My farm is over there.", "ぼくの はたけは あっちだよ。");
      await ctx.say(farmer, "I want a bridge.", "はしが ほしいな。");
      await ctx.say(farmer, "Can you make a bridge?", "はしを つくって くれる？");
    }
    // Haru's last line must not stay behind the drawing colours (§11).
    ctx.g.dialogue.hide();
    const out = await world.designBridge();
    if (!out) return;
    art = out.art;
    ctx.save.geography.bridge = out.params;
    saveArt(ctx, "spring-bridge", art);
  }
  const bridgeArt = art;
  const person = ctx.resident(FARMER);
  if (ctx.save.geography.bridge?.v === 3 && !ctx.save.geography.bridge.verified) {
    if (!world.bridgeBuilt) await ctx.cinematic([world.views.bridge], 0, () => world.buildBridge(bridgeArt, ctx.save.geography.bridge!, true));
    if (world.bridgeTest.phase === "idle") {
      await ctx.say(farmer, "Let's try it!", "わたって みよう！");
      world.startBridgeTest(person);
    }
    return;
  }
  // A verified bridge (v3 after the child's crossing; v1/v2 always): Haru's one crossing, never a retry.
  await haruCrossing(ctx);
}

const crossingRuns = new WeakMap<StoryContext, Promise<void>>();

/**
 * Haru shows the bridge reaches his farm, then the residents arrive (2026-12-14 fs10, DESIGN_DECISIONS "Plan review:
 * arrival, river creation and bridge refinements"). Structural verification is already saved and nothing here can
 * undo it: a failed NPC walk is finished behind a fade, never by asking the child to cross again. Idempotent like
 * `residentArrival`: a second call joins the running one; any stage but "bridge" does nothing.
 */
function haruCrossing(ctx: StoryContext, camera?: SceneCamera): Promise<void> {
  if (springStage(ctx.progress) !== "bridge") return Promise.resolve();
  const running = crossingRuns.get(ctx);
  if (running) return running;
  const run = (camera ? playCrossing(ctx, camera) : ctx.scene((own) => playCrossing(ctx, own)))
    .finally(() => crossingRuns.delete(ctx));
  crossingRuns.set(ctx, run);
  return run;
}

async function playCrossing(ctx: StoryContext, camera: SceneCamera) {
  const world = ctx.town.spring;
  ctx.g.objective(null);
  if (!world.bridgeBuilt) {
    const art = ctx.save.creations["spring-bridge"];
    if (!art) return;
    camera.set(world.views.bridge);
    await wait(1.3); // timed-mechanic: camera smoothing before the build
    await world.buildBridge(art, ctx.save.geography.bridge ?? null, true);
  }
  await haruCrosses(ctx, camera);
  if (springStage(ctx.progress) !== "bridge") return;
  advance(ctx, "bridge");
  // Same lock: the bus comes straight after Haru's crossing, with no unlocked moment in between.
  await residentArrival(ctx, runtimes.get(ctx)!, camera);
}

/**
 * One cut to the bridge view: Haru a few steps back from the community end, the child beside the farm end (where a
 * test crossing left them). He crosses once along the supported route, in its own direction, then walks to his
 * field. Every step is bounded; tolerances come from his radius, not exact positions.
 */
async function haruCrosses(ctx: StoryContext, camera: SceneCamera) {
  const world = ctx.town.spring, nav = ctx.town.nav, player = ctx.g.player;
  const person = ctx.resident(FARMER);
  const route = world.bridgeRoute();
  const field = world.spots().farmField;
  ctx.g.dialogue.hide();
  camera.set(world.views.bridge, true);
  const held = person.holdPosition;
  person.holdPosition = true;
  person.speed = 2.2;
  let arrived = false;
  try {
    const onFarmBank = (() => {
      if (!route || route.length < 2) return false;
      const a = route[0], b = route[route.length - 1], dx = b.x - a.x, dz = b.z - a.z, l2 = dx * dx + dz * dz || 1;
      return ((person.position.x - a.x) * dx + (person.position.z - a.z) * dz) / l2 > 0.5;
    })();
    if (route && route.length > 1 && onFarmBank && person.root.visible) {
      // 2026-12-15 stabilization: after the child's test crossing Haru already waits on the farm bank (the test
      // places him there). He walks on to his field from where he stands; no teleport back for a second crossing.
      camera.set(world.views.farm, true);
      person.stop();
      person.standUp();
      person.faceTo(field.x, field.z);
      await wait(0.4); // timed-mechanic: the cut reads before he sets off
      arrived = await walkWithin(person, field, 9);
    } else if (route && route.length > 1) {
      const first = route[0], last = route[route.length - 1], beforeLast = route[route.length - 2];
      const ux = first.x - route[1].x, uz = first.z - route[1].z, ul = Math.hypot(ux, uz) || 1;
      const back = { x: first.x + ux / ul * 1.4, z: first.z + uz / ul * 1.4 };
      const start = nav.collides(back.x, back.z, person.radius) ? first : back;
      // The child steps aside on the farm bank so Haru's landing is clear (placed at this cut, not walked).
      const fx = last.x - beforeLast.x, fz = last.z - beforeLast.z, fl = Math.hypot(fx, fz) || 1;
      const aside = { x: last.x + fx / fl * 0.5 - fz / fl * 1.3, z: last.z + fz / fl * 0.5 + fx / fl * 1.3 };
      const p = player.position;
      if (Math.hypot(p.x - last.x, p.z - last.z) < 2.2 && !nav.collides(aside.x, aside.z, player.radius)) {
        player.stop();
        player.place(aside.x, aside.z);
      }
      person.stop();
      person.standUp();
      person.root.visible = true;
      person.place(start.x, start.z);
      person.faceTo(first.x, first.z);
      player.faceTo(first.x, first.z);
      await wait(0.6); // timed-mechanic: the cut reads before he sets off
      arrived = true;
      for (const point of start === first ? route.slice(1) : route) {
        if (!await stepWithin(person, point, 6)) { arrived = false; break; }
      }
      if (arrived) arrived = await walkWithin(person, field, 9);
    }
  } finally { person.holdPosition = held; }
  if (!arrived) {
    // A pathfinding miss in Haru's walk is not a failure of the child's bridge: finish it at his field.
    await ctx.g.fadeTo(() => {
      const spot = reachableSpot(nav, field, field, person.radius) ?? field;
      person.stop();
      person.standUp();
      person.place(spot.x, spot.z);
      person.faceTo(field.look.x, field.look.z);
    });
  }
  person.emote("cheer");
  await wait(1.2); // timed-mechanic: a beat on Haru at his farm
}

const bridgeHandling = new WeakSet<StoryContext>();

/**
 * Test input is ordinary play; only a fall or a completed crossing takes the story lock again. A bridge that is
 * already verified while the stage is still "bridge" (saves from before 2026-12-14, where Haru's walk failed after
 * the child's crossing) resumes Haru's crossing by itself as soon as the town is free.
 */
function updateBridgeStage(ctx: StoryContext) {
  const world = ctx.town.spring;
  if (springStage(ctx.progress) !== "bridge" || ctx.season !== "spring" || ctx.busy || bridgeHandling.has(ctx)) return;
  const params = ctx.save.geography.bridge;
  if (!world.bridgeBuilt) return;
  if (params?.v !== 3 || params.verified) {
    bridgeHandling.add(ctx);
    void haruCrossing(ctx).finally(() => bridgeHandling.delete(ctx));
    return;
  }
  if (world.bridgeTest.phase === "idle") world.startBridgeTest(ctx.resident(FARMER));
  const phase = world.bridgeTest.phase;
  if (phase !== "fell" && phase !== "crossed") return;
  bridgeHandling.add(ctx);
  void (async () => {
    if (phase === "fell") {
      const fall = world.bridgeTest.fall!, kind = world.bridgeTest.kind;
      await ctx.scene(async () => {
        await world.floatFromBridge();
        await ctx.say(farmer, "Oh no!", "あっ！");
        if (kind === "short") {
          await ctx.say(farmer, "The bridge is too short!", "はしが みじかいよ！");
          await ctx.say(farmer, "Make it longer!", "もっと ながく かこう！");
        } else {
          await ctx.say(farmer, "There are gaps!", "すきまが あるよ！");
          await ctx.say(farmer, "We need more planks!", "もっと いたを かこう！");
        }
        // Haru's last line must not stay over the drawing toolbar.
        ctx.g.dialogue.hide();
        const out = await world.designBridge({ art: ctx.save.creations["spring-bridge"], fall });
        if (out) {
          ctx.save.geography.bridge = out.params;
          saveArt(ctx, "spring-bridge", out.art);
          await world.buildBridge(out.art, out.params, true);
        }
        world.startBridgeTest(ctx.resident(FARMER));
      });
      return;
    }
    await ctx.scene(async (camera) => {
      if (!world.verifyBridge().length) return;
      // Saved before anything else: Haru's walk can never take the child's verified crossing back.
      params.verified = true;
      ctx.persist();
      ctx.resident(FARMER).emote("cheer");
      await ctx.say(farmer, "You did it!", "できたね！");
      await haruCrossing(ctx, camera);
    });
  })().finally(() => bridgeHandling.delete(ctx));
}

/**
 * Seconds the residents are seen crossing the road and heading up the meadow before the cut to the riverside
 * (§4: 2–3 s; 3.2 s since 2026-12-15 second pass so the crossing itself is seen, the bus already gone).
 */
export const SET_OFF_SECONDS = 3.2;
/** How far from their riverside places the cut finds them, so the shot shows them walking up to the water. */
export const RIVER_APPROACH = 5.2;

/**
 * The residents leave the bus stop for the river on their own routes (bounded) while the camera stays where it is
 * and only turns to keep them in frame; the child is not moved. The riverside cut that follows places them.
 * Called only once the departing bus has cleared the road in front of them (`SpringBusDirector.cleared`).
 */
async function setOff(people: Character[], riverbank: Seat[], camera: SceneCamera, from: View | null) {
  const look = new Vector3();
  const follow = from ? animate(SET_OFF_SECONDS, () => {
    const c = centre(people.map((person) => person.position));
    look.set(c.x, from.look.y, c.z).lerp(from.look, 0.35);
    camera.set({ pos: from.pos, look });
  }) : null;
  await Promise.all(people.map(async (person, index) => {
    const seat = riverbank[index];
    if (!seat) return;
    await wait(index * 0.3); // timed-mechanic: staggered first step
    await walkWithin(person, seat, SET_OFF_SECONDS - index * 0.3);
  }));
  follow?.cancel();
}

const arrivalRuns = new WeakMap<StoryContext, Promise<void>>();

/**
 * The one entry point to Emi and Ren's arrival (2026-12-13 fs8, DESIGN_DECISIONS "Plan review: resident arrival
 * fix…"). Before this, the bridge test called the sequence outside the engine's interaction, and the last walk to
 * the plots ran unlocked while the stage was still "arrivals": Haru kept his star, and a tap replayed the bus.
 * Now a call while it runs joins the running sequence; a call at any other stage does nothing; and the whole
 * sequence holds one input lock (the caller's scene when given, else its own) up to the stage change.
 */
export function residentArrival(ctx: StoryContext, life: SpringLife, camera?: SceneCamera): Promise<void> {
  if (springStage(ctx.progress) !== "arrivals") return Promise.resolve();
  const running = arrivalRuns.get(ctx);
  if (running) return running;
  const run = (camera ? playArrival(ctx, life, camera) : ctx.scene((own) => playArrival(ctx, life, own)))
    .finally(() => arrivalRuns.delete(ctx));
  arrivalRuns.set(ctx, run);
  return run;
}

/**
 * Three shots instead of a walk across town (2026-12-13, DESIGN_DECISIONS "Plan review: spring arrival cinematic
 * and post-housing progression fix"): (1) the wide shot of the bus driving in from the right and stopping; (2) a
 * cut to the doorway, Emi and Ren stepping off to the pavement; the bus closes up and drives away, and once it has
 * cleared the road they cross it and head up the meadow, the camera turning to follow (2026-12-15 second pass:
 * before, they set off while the bus was still parked and walked through it); (3) when the bus has gone, a cut to
 * the riverside from the north, the two a few metres out, walking up to the water. After their lines, one more
 * cut to the plots instead of the long walk there. People are only placed at cuts; every walk is bounded.
 */
async function playArrival(ctx: StoryContext, life: SpringLife, camera: SceneCamera) {
  const world = ctx.town.spring;
  const spots = world.spots();
  const nav = ctx.town.nav;
  const done = (key: string) => ctx.progress.data?.[key] === true;
  const settle = async (view: View) => { camera.set(view); await wait(1.3); }; // timed-mechanic: camera smoothing
  // The bridge request is done; no stale objective over the arrival (the town restores it after the lock).
  ctx.g.objective(null);
  const riverbank = spots.riverbank.slice(0, life.residents.length);
  // They come up the meadow from the road (south), towards the camera.
  const toRiver = () => {
    camera.set(riversideView(riverbank, spots.groveTrees), true);
    return directedArrival(nav, life.residents, riverbank, { x: 0, z: 1 }, 6, RIVER_APPROACH);
  };
  let walks: Promise<unknown> | null = null;
  if (!done("arrivalBus")) {
    await settle(world.views.panorama);
    let doorView: View | null = null;
    let crossing: Promise<void> | null = null;
    await ctx.g.seasons?.unloadSpringResidents(life.residents, spots.arrivals, {
      // 2026-12-15 §4: the child is never moved for the shot; the camera frames the doorway on its own.
      stopped: (door, heading) => camera.set(doorView = doorwayView(door, heading), true),
      // 2026-12-15 second pass: they wait on the pavement while the bus closes up and pulls away (setting off
      // while it was still parked walked them through it)...
      unloaded: () => wait(0.6), // timed-mechanic: a beat on the new residents beside the bus
      // ...and cross the road the moment it is clear, the camera turning to follow them up the meadow.
      cleared: () => { crossing = setOff(life.residents, riverbank, camera, doorView); }
    });
    // The bus has finished leaving and is out of the scene before the cut, so it is never behind them at the river.
    await crossing;
    checkpoint(ctx, { arrivalBus: true });
  }
  if (springStage(ctx.progress) !== "arrivals") return;
  // Resumed after a reload (the bus has been, once), or no bus could run: straight to the riverside.
  walks ??= toRiver();
  await walks;
  if (!done("arrivalAdmired")) {
    await ctx.say(emi, "It's beautiful!", "きれいだね！");
    await ctx.say(ren, "I like this river.", "この かわが すきだな。");
    await ctx.say(emi, "I want to live here!", "ここに すみたいな！");
    checkpoint(ctx, { arrivalAdmired: true });
  }
  ctx.g.dialogue.hide();
  await wait(0.4); // timed-mechanic: let the last line clear before the cut
  // Cut to the plots: each resident a few steps from their sale sign, coming from the river (east).
  const plots = life.residents.map((_, index) => {
    const { approach } = ctx.town.lots.slots[index];
    return { x: approach.x - 0.94, z: approach.z + 0.42, look: { x: approach.x, z: approach.z - 2 } };
  });
  camera.set(plotsView(plots), true);
  // The plots are what this shot is about: their sale signs go up at the cut (the houses stage keeps them).
  world.setSigns(true);
  await directedArrival(nav, life.residents, plots, { x: 0.8, z: 0.6 }, 4);
  await wait(0.9); // timed-mechanic: a beat on the plots before the stage changes
  // An outdated call must never move the story on twice.
  if (springStage(ctx.progress) !== "arrivals") return;
  checkpoint(ctx, { residentsArrived: true });
  advance(ctx, "arrivals");
}

/**
 * After the second house (2026-12-15 §6, replacing the 2026-12-13 cut to the riverside): the camera stays with the
 * child and the new house, control comes straight back, and Emi and Ren leave their houses and walk to the river
 * on their own. Emi's star and the objective appear once she is there (`SpringLife.gather`).
 */
export async function gatherAtRiver(ctx: StoryContext, life: SpringLife) {
  ctx.g.dialogue.hide();
  life.gather();
  advance(ctx, "gather");
}

/** Choices for "What season is April?": English only, so the child reads the season words (§8). */
export const SEASON_CHOICES = [
  { value: "spring", test: "spring-season-spring", label: ["Spring", ""] },
  { value: "summer", test: "spring-season-summer", label: ["Summer", ""] },
  { value: "autumn", test: "spring-season-autumn", label: ["Autumn", ""] },
  { value: "winter", test: "spring-season-winter", label: ["Winter", ""] }
] as const;

/**
 * Emi's season question (2026-12-15 §8): "It's April!" / "What season is April?", four English choices (a wrong one
 * only asks again), then the child says "It's spring." with the usual speech prompt. The choice is not the speaking
 * task; both are saved as one checkpoint so a reload never asks twice.
 */
async function seasonQuiz(ctx: StoryContext) {
  // April in the ordinary story; March or May when the teacher's calendar put the class there.
  const month = seasonOfMonth(ctx.save.month) === "spring" ? ctx.save.month : 4;
  const name = monthName(month as Month), question = `What season is ${name}?`, questionJa = `${month}がつは どの きせつ？`;
  ctx.resident(EMI).emote("wave", 1);
  await ctx.say(emi, `It's ${name}!`, `${month}がつだね！`);
  await ctx.say(emi, question, questionJa);
  ctx.g.dialogue.hide();
  let choice: string | null = null;
  while (choice !== "spring") {
    choice = await shopMenu(ctx.g.ui, [question, questionJa], SEASON_CHOICES, {
      cancel: false,
      wrong: (value) => value === "spring" ? null : ["Try again!", "もういちど えらんでね！"]
    });
  }
  ctx.resident(EMI).emote("cheer", 1.2);
  await ctx.say(emi, "That's right!", "そのとおり！");
  await ctx.ask({ kind: "command", options: ["itsSpring"], briefRetry: true,
    question: { who: emi, en: question, ja: questionJa } });
  ctx.resident(EMI).emote("laugh", 1.2);
  await ctx.say(emi, "Yes! It's spring!", "うん！ はるだね！");
  checkpoint(ctx, { seasonQuiz: true });
}

async function sakura(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  const riverbank = world.spots().riverbank;
  if (!ctx.progress.data?.seasonQuiz) await seasonQuiz(ctx);
  await ctx.cinematic([world.views.grove], 0, async () => {
    // 2026-12-15 sixth pass: Emi alone leads the sakura quest (Ren's lines moved to her; he comes with the blanket).
    life.placeMissingCast([EMI]);
    await ctx.say(emi, "I like cherry blossoms.", "さくらが すき。");
    await ctx.say(emi, "I want to see cherry blossoms.", "さくらが みたいな。");
    await ctx.say(emi, "Let's have a picnic!", "ピクニックを しよう！");
  });
  let art: Art | undefined = ctx.save.creations["spring-sakura"];
  const oldArt = ctx.save.creations["hanami-sakura"];
  if (!art && oldArt) {
    const choice = await shopMenu(ctx.g.ui, ["Draw a cherry tree!", "さくらを かこう！"], [
      { value: "reuse", test: "spring-sakura-reuse", label: ["Use my drawing", "じぶんの えを つかう"] },
      { value: "draw", test: "spring-sakura-redraw", label: ["Draw it again", "もういちど かく"] }
    ], { cancel: ["Not now", "またね"] });
    if (!choice) return;
    if (choice === "reuse") art = oldArt;
  }
  while (!art) {
    const out = await ctx.g.drawFor("tree", townDrawSpot("spring-sakura", riverbank[0], world.views.grove),
      { strict: true, allowCancel: true, color: "#e91e63" });
    if (!out) return;
    art = artFromDrawing(out.drawing);
    if (!treeColourFits(art, "spring")) {
      art = undefined;
      ctx.g.markDrawingSaved();
      await ctx.say(emi, "Use pink or white for the cherry blossoms!", "さくらは ピンクか しろで かこう！");
    }
  }
  saveArt(ctx, "spring-sakura", art);
  if (!world.groveBuilt) {
    const tree = art;
    await ctx.scene(async (camera) => {
      camera.set(world.views.grove, true);
      await world.plantGrove(tree, true);
      await wait(0.75); // Hold the completed planting shot before returning to the player.
    });
  }
  advance(ctx, "sakura");
}

async function strawberries(ctx: StoryContext, life: SpringLife) {
  const world = ctx.town.spring;
  const spots = world.spots();
  let art: Art | undefined = ctx.save.creations["spring-strawberry"];
  if (!art) {
    await ctx.say(farmer, "It's spring.", "はるだね。");
    await ctx.say(farmer, "I want strawberries.", "いちごが ほしいな。");
    await ctx.say(farmer, "Let's grow strawberries!", "いちごを そだてよう！");
    const out = await ctx.g.drawFor("strawberry", townDrawSpot("spring-strawberry", spots.farmField, world.views.farm),
      { allowCancel: true, strict: true });
    if (!out) return;
    art = artFromDrawing(out.drawing);
    saveArt(ctx, "spring-strawberry", art);
    checkpoint(ctx, { growth: 0.2, picked: 0 });
    life.setStrawberries(art, 0.2, 0);
  }
  const fruit = art;
  if (fraction(ctx.progress.data?.growth) < 1) {
    await ctx.cinematic([world.views.farm], 0, async () => {
      if (!ctx.progress.data?.irrigated) {
        await animate(3, (t) => world.setIrrigation(t));
        checkpoint(ctx, { irrigated: true });
      }
      const picked = fraction(ctx.progress.data?.picked);
      const initial = Math.max(0.2, fraction(ctx.progress.data?.growth));
      await animate(4, (t) => life.setStrawberries(fruit, initial + (1 - initial) * t, picked));
      checkpoint(ctx, { growth: 1, irrigated: true });
    });
  }
  if (!ctx.progress.data?.handedOver) {
    const rows = spots.harvest.length ? spots.harvest : [spots.farmField];
    let count = savedStrawberryCount(ctx.progress.data?.harvestCount);
    if (!count) {
      await ctx.say(farmer, "Let's pick strawberries!", "いちごを つもう！");
      await ctx.say(farmer, "How many strawberries?", "いちごは いくつ？");
      const answer = await ctx.ask({ kind: "choice", options: [...strawberryAnswers], briefRetry: true,
        question: { who: farmer, en: "How many strawberries?", ja: "いちごは いくつ？" } });
      count = strawberryCount(answer);
      if (!count) return;
      checkpoint(ctx, { harvestCount: count, handedOver: false });
    }
    const picked = Math.min(count, Math.round(count * fraction(ctx.progress.data?.picked)));
    life.setBasket("farmer", picked, fruit);
    await ctx.cinematic([world.views.farm], 0.5, async () => {
      for (let index = picked; index < count; index++) {
        await walkTo(life.farmer, rows[index % rows.length]);
        life.farmer.emote("bow", 0.85);
        await animate(0.8, (t) => life.setStrawberries(fruit, 1, (index + t) / count));
        life.setBasket("farmer", index + 1, fruit);
        checkpoint(ctx, { picked: (index + 1) / count });
      }
      const player = ctx.g.player;
      const p = player.position;
      const near = reachableSpot(ctx.town.nav, p, p, life.farmer.radius, life.farmer.position,
        (spot) => Math.hypot(p.x - spot.x, p.z - spot.z) >= 1.0);
      if (near) await walkTo(life.farmer, near);
      life.farmer.faceTo(p.x, p.z);
      player.faceTo(life.farmer.position.x, life.farmer.position.z);
      life.farmer.emote("give", 0);
      await ctx.say(farmer, "Here you are!", "はい、どうぞ！");
      player.emote("give", 1);
      life.setBasket("player", count, fruit);
      checkpoint(ctx, { handedOver: true });
      life.farmer.emote("nod");
      await wait(0.5);
    });
  }
  if (!ctx.progress.data?.handoverThanks) {
    // The child's "Thank you." follows Haru's "Here you are!" straight away, with no prompting line (§10).
    ctx.g.dialogue.hide();
    await ctx.ask({ kind: "command", options: ["thankYou"], briefRetry: true });
    ctx.g.player.emote("bow");
    await ctx.say(farmer, "You're welcome!", "どういたしまして！");
    checkpoint(ctx, { handoverThanks: true });
  }
  advance(ctx, "strawberries");
}

export async function picnic(ctx: StoryContext, life: SpringLife) {
  await ctx.scene(async (camera) => {
    // §2: the blanket is brought and laid out once; a reload before `picnicLaid` replays it from the empty lawn.
    if (!life.picnicLaid()) await layPicnic(ctx, life, camera);
    await life.arriveForPicnic(camera);
    life.sitForPicnic();
    // The picnic was proposed once, by the sakura (Ren); it is not proposed again here (2026-12-15 second pass).
    await ctx.say(ren, "Look at the cherry blossoms!", "さくらを みて！");
    life.picnicPeople.forEach((person) => person.emote("nod", 1.1));
    await ctx.say(farmer, "I like strawberries!", "いちごが すきだよ！");
    await ctx.say(ren, "It's delicious!", "おいしい！");
    await ctx.say(emi, "Do you like cherry blossoms?", "さくらは すき？");
    await ctx.ask({ kind: "command", options: ["likeYes"], briefRetry: true,
      question: { who: emi, en: "Do you like cherry blossoms?", ja: "さくらは すき？" } });
    await ctx.say(emi, "Me too!", "わたしも！");
    await ctx.say(ren, "Thank you!", "ありがとう！");
  });
  advance(ctx, "picnic");
}

async function minigame(ctx: StoryContext, life: SpringLife) {
  await ctx.say(ren, "Let's play a game!", "ゲームを しよう！");
  // §3: the child stays seated on the blanket under the game overlay (was a stand-up and a re-seat).
  const score = await playEatingGame(ctx);
  ctx.setStage("finale", { ...ctx.progress.data, ...score, minigameCompleted: true });
  await picnicComplete(ctx, life);
}

const picnicRuns = new WeakMap<StoryContext, Promise<void>>();

/** One activity from the food request through the game; old saves resume at their saved stage. */
export function picnicSequence(ctx: StoryContext, life: SpringLife): Promise<void> {
  const running = picnicRuns.get(ctx);
  if (running) return running;
  if (!["hungry", "picnic", "minigame"].includes(springStage(ctx.progress))) return Promise.resolve();
  const run = (async () => {
    ctx.g.objective(null);
    if (springStage(ctx.progress) === "hungry") {
      if (!await hungryFood(ctx, EMI) || springStage(ctx.progress) !== "hungry") return;
      advance(ctx, "hungry");
    }
    if (springStage(ctx.progress) === "picnic") await picnic(ctx, life);
    if (springStage(ctx.progress) === "minigame") {
      await minigame(ctx, life);
      life.sitForPicnic();
    }
  })().finally(() => picnicRuns.delete(ctx));
  picnicRuns.set(ctx, run);
  return run;
}

async function playEatingGame(ctx: StoryContext) {
  ctx.g.dialogue.hide();
  const previous = ctx.progress.data?.best;
  const best = typeof previous === "number" ? previous : 0;
  const result = await runEatingGame(ctx.g.ui, {
    items: foodForSpring(ctx.save, ctx.g.storage ?? undefined).game, player: ctx.g.player.look, best,
    speak: (en) => tts.speak(en)
  });
  return { best: Math.max(best, result.best), lastScore: result.score };
}

function requiredResident(ctx: StoryContext) {
  switch (springStage(ctx.progress)) {
    case "arrival": case "river": case "bridge": case "arrivals": case "strawberries": return FARMER;
    case "houses": return HOUSE_STORY_IDS[nextHouse(ctx)] ?? null;
    case "sakura": case "hungry": case "picnic": case "minigame": return EMI;
    default: return null;
  }
}

function marker(ctx: StoryContext) {
  if (picnicRuns.has(ctx)) return null;
  if (springStage(ctx.progress) === "sakura") return runtimes.get(ctx)?.castReady([EMI]) ? EMI : null;
  if (springStage(ctx.progress) === "bridge" && ctx.save.geography.bridge?.v === 3 && !ctx.save.geography.bridge.verified) return FARMER;
  // A built, verified bridge at this stage plays Haru's crossing by itself: no star to tap meanwhile.
  if (springStage(ctx.progress) === "bridge" && (crossingRuns.has(ctx) || ctx.town.spring.bridgeBuilt)) return null;
  const id = requiredResident(ctx);
  return id && runtimes.get(ctx)?.ready(id) ? id : null;
}

export const spring: Story = {
  id: "spring",
  residents: [{
    id: FARMER, name: "Haru", voice: { pitch: 0.92, rate: 0.91 },
    home: FARMER_START,
    look: { skin: "#bf8c65", hair: "#4e392b", hairStyle: "short", shirt: "#789557", legs: "#5b6277", shoes: "#593c2a",
      extras: ["yellowHat"] },
    stroll: false
  }],
  available: (ctx) => ctx.season === "spring",
  marker,
  request(ctx) {
    if (springStage(ctx.progress) === "bridge" && ctx.save.geography.bridge?.v === 3 && !ctx.save.geography.bridge.verified) {
      return { en: "Cross your bridge!", ja: "はしを わたって みよう！" };
    }
    if (springStage(ctx.progress) === "sakura") {
      return { en: "Talk to Emi by the river!", ja: "かわの そばに いる エミと はなそう！" };
    }
    const current = marker(ctx);
    if (current === FARMER) return { en: "Talk to Haru!", ja: "ハルと はなそう！" };
    if (current === REN) return { en: "Talk to Ren!", ja: "レンと はなそう！" };
    return { en: "Talk to Emi!", ja: "エミと はなそう！" };
  },
  hint(ctx) {
    // 2026-12-15 stabilization §5/§6: never a silent wait. Shown only while nobody has a star.
    if (springStage(ctx.progress) === "sakura") return { en: "Meet Emi by the river!", ja: "かわの そばで エミに あおう！" };
    const id = requiredResident(ctx);
    const name = id === FARMER ? ["Haru", "ハル"] : id === EMI ? ["Emi", "エミ"] : id === REN ? ["Ren", "レン"] : null;
    return name ? { en: `Find ${name[0]}!`, ja: `${name[1]}を さがそう！` } : null;
  },
  sync(ctx) {
    let life = runtimes.get(ctx);
    if (!life) { life = new SpringLife(ctx); runtimes.set(ctx, life); }
    if (ctx.progress.stage === "start") ctx.progress.stage = "arrival";
    if (ctx.season === "spring" && springStage(ctx.progress) === "houses" && nextHouse(ctx) === -1) advance(ctx, "houses");
    life.sync(requiredResident(ctx));
  },
  async run(ctx, residentId) {
    const stage = springStage(ctx.progress);
    const life = runtimes.get(ctx)!;
    // Emi and Ren chat when they hold no request (§9); Emi's replay offer at the end follows her line.
    if ((residentId === EMI || residentId === REN) && residentId !== marker(ctx) && springChatStage(ctx.progress)) {
      await springChat(ctx, residentId);
      if (!(stage === "complete" && residentId === EMI)) return;
    }
    if (stage !== "gather" && stage !== "finale" && stage !== "complete" && residentId !== marker(ctx)) return;
    switch (stage) {
      case "arrival": await arrival(ctx); break;
      case "river":
        await river(ctx);
        // The bridge request follows the river celebration in the same activity, with no second tap (§10).
        if (springStage(ctx.progress) === "bridge") {
          await bridge(ctx);
          await residentArrival(ctx, life);
        }
        break;
      case "bridge":
        await bridge(ctx);
        await residentArrival(ctx, life);
        break;
      case "arrivals": await residentArrival(ctx, life); break;
      case "gather": await gatherAtRiver(ctx, life); break;
      case "sakura": await sakura(ctx, life); break;
      case "strawberries": await strawberries(ctx, life); break;
      case "hungry":
      case "picnic":
      case "minigame": await picnicSequence(ctx, life); break;
      case "finale": await springFinale(ctx, life); break;
      case "complete":
        if (residentId === EMI) {
          const choice = await shopMenu(ctx.g.ui, ["Play again?", "もういちど あそぶ？"], [
            { value: "play", test: "spring-replay", label: ["Play the picnic game", "ピクニックの ゲームで あそぶ"] }
          ], { cancel: ["Not now", "またね"] });
          if (choice) checkpoint(ctx, await playEatingGame(ctx));
        }
        else await ctx.say(farmer, "I like strawberries!", "いちごが すきだよ！");
        break;
    }
  },
  update: (ctx, dt) => {
    const atBridge = springStage(ctx.progress) === "bridge";
    if (atBridge) updateBridgeStage(ctx);
    // A v3 bridge stage owns Haru's bank position, including when he is unreachable across the water.
    if (!(atBridge && ctx.save.geography.bridge?.v === 3)) runtimes.get(ctx)?.update(dt);
  },
  dispose: (ctx) => runtimes.get(ctx)?.dispose()
};
