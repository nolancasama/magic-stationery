import { shopMenu } from "../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../game/town/common.ts";
import type { Character } from "../../world/characters.ts";
import { animSpeed, wait } from "../../world/tween.ts";
import { clearStands, inBuildSite, type BuildSite } from "../buildSite.ts";
import type { HouseModel } from "../gen/house.ts";
import type { HouseLot } from "../lots.ts";
import { routeReaches } from "./spring/world.ts";
import type { HouseDesign } from "../save.ts";
import { HOUSE_STORY_IDS } from "./ids.ts";
import { atLeast, springStage } from "./spring/progress.ts";
import type { Story, StoryContext } from "./types.ts";
import { summerBorrowedResident } from "./summer/progress.ts";
import { winterBorrowedResident } from "./winter/progress.ts";
import { showCompleted } from "../ui/completed.ts";

const RESIDENTS = [
  { name: "Emi", hair: "#493229", shirt: "#da7666", hairStyle: "bob", pitch: 1.14 },
  { name: "Ren", hair: "#2d2a26", shirt: "#72a1cb", hairStyle: "short", pitch: 1.01 },
  { name: "Sora", hair: "#785040", shirt: "#cc9d51", hairStyle: "short", pitch: 1.11 },
  { name: "Yuna", hair: "#302c37", shirt: "#9c80c2", hairStyle: "bob", pitch: 1.18 }
] as const;

interface HomeLife {
  home: HouseLot["home"];
  moveIn: boolean;
  idle: number;
  finish?: () => void;
  storyExit?: () => void;
  detour?: { x: number; z: number };
  failures?: number;
  waitClose?: boolean;
}

const lives = new WeakMap<Character, HomeLife>();

/**
 * Finish the current doorway crossing before handing the resident to the spring story. Bounded: past `limit`
 * seconds (a door someone stands in) the resident is released where they are, and the story's next camera cut
 * places them (2026-12-13: nothing in a story may wait on a walk for ever).
 */
export async function leaveHouseForSpring(ctx: StoryContext, index: number, limit = 8): Promise<void> {
  const lot = ctx.town.lots.slots[index];
  const person = ctx.resident(lot.storyId);
  const life = lives.get(person);
  if (!lot.home || !life) return;
  if (lot.phase === "approaching" || lot.phase === "at-door" || lot.phase === "move-in") {
    person.stop();
    lot.phase = "outside";
    finishOutside(lot, person, life, false);
  }
  if (lot.phase !== "outside") {
    const exited = new Promise<void>((resolve) => { life.storyExit = resolve; });
    // timed-mechanic: an exit is about 2 s of door and steps.
    await Promise.race([exited, wait(limit)]);
    // The exit may have finished while we waited (the narrowing above does not survive the await).
    const phase = lot.phase as HouseLot["phase"];
    if (phase !== "outside" && lot.home) { person.stop(); finishOutside(lot, person, life, false); }
  }
  // Step round any open door leaf before the walk to the river (2026-12-15: an open leaf stopped Ren there).
  const target = ctx.town.spring?.spots().riverbank[index];
  if (!target) return;
  for (const other of ctx.town.lots.slots) {
    const point = ctx.town.lots.doorDetour?.(other, person, person.position, target);
    if (point) await Promise.race([person.go(point.x, point.z), wait(limit)]);
  }
}

export function nextHouse(ctx: StoryContext) {
  return ctx.town.lots.slots.slice(0, 2).findIndex((lot) => !lot.home);
}

function requesting(ctx: StoryContext, index: number) {
  const stage = springStage(ctx.save.stories.spring);
  return ctx.season === "spring" && (index < 2 ? stage === "houses" && index === nextHouse(ctx) : stage === "complete");
}

function houseWaitingSpot(lot: HouseLot) {
  return { x: lot.approach.x - 0.94, z: lot.approach.z + 0.42 };
}

function reached(character: Character, target: { x: number; z: number }) {
  return Math.hypot(character.position.x - target.x, character.position.z - target.z) < 0.12;
}

function finishOutside(lot: HouseLot, character: Character, life: HomeLife, idle = true) {
  const home = lot.home!;
  lot.phase = "outside";
  character.tuckArms = false;
  character.root.visible = true;
  home.residentDoor = false;
  if (home.passage === character) home.passage = null;
  life.idle = 0;
  life.moveIn = false;
  life.finish?.();
  life.finish = undefined;
  life.storyExit?.();
  life.storyExit = undefined;
  if (idle) {
    const point = life.detour;
    life.detour = undefined;
    void (async () => {
      if (point) { await character.go(point.x, point.z); if (!reached(character, point)) return; }
      await character.go(home.idle.x, home.idle.z);
    })();
  }
}

/** Seconds of game time a move-in may hold the build's input lock. */
export const MOVE_IN_LIMIT = 14;

/**
 * Ends a move-in that cannot finish (a blocked door) without moving anyone in view: the resident stays where they
 * are, outside or inside, and normal house life (or the spring story's cut to the river) takes over from there.
 */
function abandonMoveIn(lot: HouseLot, character: Character, life: HomeLife) {
  const home = lot.home;
  character.stop();
  character.tuckArms = false;
  if (home) {
    home.residentDoor = false;
    if (home.passage === character) home.passage = null;
  }
  lot.phase = character.root.visible ? "outside" : "inside";
  life.moveIn = false;
  life.idle = 0;
  life.finish = undefined;
}

/** Walks the player off the ground the new house will take (its walls and door sweep), before it is placed. */
async function standClearOf(ctx: StoryContext, lot: HouseLot, model: HouseModel) {
  const { player } = ctx.g;
  const door = model.door?.clearanceGeometry;
  const site: BuildSite = { x: lot.x, z: lot.z, heading: lot.heading, w: model.size.w, d: model.size.d,
    doorFront: door?.front ?? model.size.d / 2, doorWidth: door?.width ?? 1 };
  if (!inBuildSite(site, player.position, player.radius)) return;
  const nav = ctx.town.nav;
  const stand = clearStands(site, player.radius).find((p) =>
    !nav.collides(p.x, p.z, player.radius) && routeReaches(nav, player.position, p, player.radius))
    ?? clearStands(site, player.radius).find((p) => !nav.collides(p.x, p.z, player.radius));
  if (!stand) return;
  const walk = player.go(stand.x, stand.z);
  // timed-mechanic: a few steps back; a blocked walk must not hold the build.
  const arrived = await Promise.race([walk, wait(3).then(() => false)]);
  if (!arrived || inBuildSite(site, player.position, player.radius)) {
    player.stop();
    player.place(stand.x, stand.z);
  }
  player.faceTo(lot.x, lot.z);
}

export const houseStories: readonly Story[] =HOUSE_STORY_IDS.map((id, index): Story => {
  const { name, hair, shirt, hairStyle, pitch } = RESIDENTS[index];
  const speaker = `guest:${id}` as const;
  return {
    id,
    residents: [{ id, name, voice: { pitch, rate: 0.91 },
      look: { skin: "#efc4a0", hair, hairStyle, shirt, legs: "#566479", shoes: "#5d4742" },
      home: { x: 0, z: 0 },
      stroll: false, interactFromScenery: index >= 2 }],
    available: () => true,
    residentActive: (ctx) => !!ctx.town.lots.slots[index].home || (ctx.season === "spring" && (index < 2
      ? atLeast(springStage(ctx.save.stories.spring), "arrivals")
      : requesting(ctx, index))),
    marker: () => null,

    sync(ctx) {
      ctx.town.lots.trackResidents(() => ctx.town.scene.children
        .filter((root) => root.name.startsWith("seasons-resident-"))
        .map((root) => ctx.resident(root.name.slice("seasons-resident-".length))));
      const lot = ctx.town.lots.slots[index], character = ctx.resident(id);
      const previous = lives.get(character);
      const home = lot.home;
      const stage = springStage(ctx.save.stories.spring);
      const borrowed = summerBorrowedResident(ctx.season, ctx.save, id) || winterBorrowedResident(ctx.season, ctx.save, id);
      if (home && previous && winterBorrowedResident(ctx.season, ctx.save, id) && lot.phase !== "outside") {
        abandonMoveIn(lot, character, previous);
        lot.phase = "outside";
        character.root.visible = true;
        character.place(home.idle.x, home.idle.z);
      }
      if (!home && stage !== "arrivals" && !borrowed) {
        const visible = index < 2 ? stage === "houses" : requesting(ctx, index);
        if (visible && (!previous || !character.root.visible)) {
          const spot = houseWaitingSpot(lot);
          character.place(spot.x, spot.z);
        }
        character.root.visible = visible;
      }
      if (previous?.home === home) {
        if (borrowed && previous) { previous.moveIn = false; previous.idle = 0; }
        return;
      }
      previous?.finish?.();
      previous?.storyExit?.();
      character.stop();
      character.tuckArms = false;
      const moveIn = !!home && home.rise < 1 && !borrowed;
      lives.set(character, { home, moveIn, idle: 0 });
      lot.phase = moveIn ? "move-in" : home ? "outside" : "waiting";
      if (borrowed) return;
      if (home || stage === "arrivals") character.root.visible = !!home;
      if (home && !moveIn) character.place(home.idle.x, home.idle.z, 0);
    },

    async run(ctx) {
      const { g, town } = ctx;
      const lot = town.lots.slots[index], character = ctx.resident(id);
      const oldHome = lot.home;
      if (!oldHome && !requesting(ctx, index)) return;
      let saved = oldHome?.design.parts;
      let savedFloors = oldHome?.design.floors ?? 1;
      if (oldHome) {
        const change = await shopMenu(g.ui, [`${name}'s house`, `${name}の いえ`], [
          { value: "change", test: "seasons-house-change", label: ["Change my house", "いえを かきなおす"] }
        ], { cancel: ["Cancel", "やめる"] });
        if (!change) return;
      } else {
        character.faceTo(g.player.position.x, g.player.position.z);
        await ctx.say(speaker, "I want a house.", "いえが ほしいな。");
        await ctx.say(speaker, "I want to live here.", "ここに すみたいな。");
        await ctx.say(speaker, "Can you make a house?", "いえを つくって くれる？");
        await ctx.ask({ kind: "command", options: ["letsMakeAHouse"], briefRetry: true,
          question: { who: speaker, en: "Can you make a house?", ja: "いえを つくって くれる？" } });
        const legacy = ctx.save.legacyHouses?.[index];
        if (legacy) {
          const choice = await shopMenu(g.ui, ["Use your house drawing?", "いえの えを つかう？"], [
            { value: "reuse", test: "spring-house-reuse", label: ["Use my drawing", "じぶんの えを つかう"] },
            { value: "draw", test: "spring-house-redraw", label: ["Draw a new house", "あたらしい いえを かく"] }
          ], { cancel: ["Not now", "またね"] });
          if (!choice) return;
          if (choice === "reuse") { saved = legacy.parts; savedFloors = legacy.floors; }
        }
      }
      const result = await town.lots.designer.run(townDrawSpot(id, lot.approach), ctx.season,
        town.weather.snowCoverage, saved, savedFloors);
      if (!result) return;
      const { walls, roof, door, windows } = result.parts;
      if (!roof || !door || !windows || !result.model.doorClearance) { result.model.dispose(); return; }
      const design: HouseDesign = { parts: { walls, roof, door, windows }, params: {}, floors: result.floors };
      // Step back from the plot before the walls exist: a child standing on it was shut in, or held the door
      // shut so the move-in below never finished under the input lock (2026-12-13 second-house freeze).
      await standClearOf(ctx, lot, result.model);
      ctx.save.houses[index] = design;
      town.syncDrawings(ctx.save, { index, model: result.model });
      ctx.complete();
      // "Completed!" as the walls finish rising (§5); the second house, which completes the street, is the bigger one.
      const big = !oldHome && index < 2 && town.lots.slots.slice(0, 2).every((slot) => !!slot.home);
      // timed-mechanic: the house rises for 0.85 s before the banner.
      const banner = wait(0.9 / animSpeed()).then(() => showCompleted(g.ui, big));
      const life = lives.get(character)!;
      if (life.moveIn) {
        const finished = new Promise<boolean>((resolve) => { life.finish = () => resolve(true); });
        // timed-mechanic: a move-in is a ~6 s walk in and out; past this something blocks the door.
        if (!await Promise.race([finished, wait(MOVE_IN_LIMIT).then(() => false)])) abandonMoveIn(lot, character, life);
      }
      await banner;
    },

    update(ctx, dt) {
      if (summerBorrowedResident(ctx.season, ctx.save, id) || winterBorrowedResident(ctx.season, ctx.save, id)) return;
      const lot = ctx.town.lots.slots[index], home = lot.home;
      if (!home) return;
      const character = ctx.resident(id), life = lives.get(character)!;
      const stage = springStage(ctx.save.stories.spring);
      const storyOwns = index < 2 && ctx.season === "spring" && atLeast(stage, "gather");
      if (storyOwns && !life.moveIn && !life.storyExit) return;
      const wet = ctx.weather === "rain" || ctx.weather === "lightning" || ctx.weather === "snowflake";
      character.speed = life.moveIn ? 1.55 : 1.2;
      switch (lot.phase) {
        case "move-in":
        case "outside":
          if (character.moving || home.rise < 1 || (ctx.busy && !life.moveIn)) break;
          if (life.waitClose) {
            if (home.door > 0 || home.nearDoor) break;
            life.waitClose = false; life.failures = 0;
          }
          life.idle += dt;
          if (!life.moveIn && !wet && life.idle < (ctx.season === "summer" ? 36 : 19)) break;
          lot.phase = "approaching";
          {
            const wait = ctx.town.lots.waitingSpot(lot, character);
            life.detour = ctx.town.lots.doorDetour?.(lot, character, character.position, wait) ?? undefined;
            const target = life.detour ?? wait;
            void character.go(target.x, target.z);
          }
          break;
        case "approaching":
          if (character.moving) break;
          if (life.detour && reached(character, life.detour)) {
            life.detour = undefined;
            const wait = ctx.town.lots.waitingSpot(lot, character);
            void character.go(wait.x, wait.z);
            break;
          }
          if (!reached(character, ctx.town.lots.waitingSpot(lot, character))) {
            life.detour = undefined;
            life.failures = (life.failures ?? 0) + 1;
            life.waitClose = life.failures >= 2;
            finishOutside(lot, character, life, false); break;
          }
          life.failures = 0;
          character.faceTo(home.inside.x, home.inside.z);
          home.residentDoor = true;
          lot.phase = "at-door";
          break;
        case "at-door":
          if (!ctx.town.lots.beginPassage(lot, character)) break;
          lot.phase = "entering";
          character.tuckArms = true;
          void character.walkTo(home.inside.x, home.inside.z);
          break;
        case "entering":
          if (character.moving) break;
          if (!reached(character, home.inside)) { finishOutside(lot, character, life, !storyOwns); break; }
          lot.entries++;
          lot.phase = "inside";
          character.root.visible = false;
          character.tuckArms = false;
          home.residentDoor = false;
          ctx.town.lots.endPassage(lot, character);
          life.idle = 0;
          break;
        case "inside":
          if (life.storyExit) {
            home.residentDoor = true;
            lot.phase = "exiting";
            break;
          }
          if (!life.moveIn && (wet || ctx.busy)) break;
          life.idle += dt;
          if (life.idle < (life.moveIn ? 0.9 / animSpeed() : 5)) break;
          home.residentDoor = true;
          lot.phase = "exiting";
          break;
        case "exiting":
          if (character.moving) break;
          if (!character.root.visible) {
            if (!ctx.town.lots.beginPassage(lot, character)) break;
            character.root.visible = true;
            character.tuckArms = true;
            const wait = ctx.town.lots.waitingSpot(lot, character);
            void character.walkTo(wait.x, wait.z);
          } else {
            if (reached(character, ctx.town.lots.waitingSpot(lot, character))) lot.exits++;
            life.detour = ctx.town.lots.doorDetour?.(lot, character, character.position, home.idle) ?? undefined;
            finishOutside(lot, character, life, !storyOwns);
          }
          break;
      }
    },

    dispose(ctx) {
      const life = lives.get(ctx.resident(id));
      life?.finish?.();
      life?.storyExit?.();
    }
  };
});
