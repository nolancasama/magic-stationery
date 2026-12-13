import { shopMenu } from "../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../game/town/common.ts";
import type { Character } from "../../world/characters.ts";
import { animSpeed } from "../../world/tween.ts";
import type { HouseLot } from "../lots.ts";
import type { HouseDesign } from "../save.ts";
import { HOUSE_STORY_IDS } from "./ids.ts";
import { atLeast, springStage } from "./spring/progress.ts";
import type { Story, StoryContext } from "./types.ts";
import { summerBorrowedResident } from "./summer/progress.ts";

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
}

const lives = new WeakMap<Character, HomeLife>();

/** Finish the current doorway crossing before handing the resident to the spring story. */
export function leaveHouseForSpring(ctx: StoryContext, index: number): Promise<void> {
  const lot = ctx.town.lots.slots[index];
  const person = ctx.resident(lot.storyId);
  const life = lives.get(person);
  if (!lot.home || !life || lot.phase === "outside") return Promise.resolve();
  if (lot.phase === "approaching" || lot.phase === "at-door" || lot.phase === "move-in") {
    person.stop();
    lot.phase = "outside";
    finishOutside(lot, person, life, false);
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    life.storyExit = resolve;
  });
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
  if (idle) void character.go(home.idle.x, home.idle.z);
}

export const houseStories: readonly Story[] = HOUSE_STORY_IDS.map((id, index): Story => {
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
      const borrowed = summerBorrowedResident(ctx.season, ctx.save, id);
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
        await ctx.ask({ kind: "command", options: ["letsBuildAHouse"], briefRetry: true,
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
      ctx.save.houses[index] = design;
      town.syncDrawings(ctx.save, { index, model: result.model });
      ctx.complete();
      const life = lives.get(character)!;
      if (life.moveIn) await new Promise<void>((resolve) => { life.finish = resolve; });
    },

    update(ctx, dt) {
      if (summerBorrowedResident(ctx.season, ctx.save, id)) return;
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
          life.idle += dt;
          if (!life.moveIn && !wet && life.idle < (ctx.season === "summer" ? 36 : 19)) break;
          lot.phase = "approaching";
          {
            const wait = ctx.town.lots.waitingSpot(lot, character);
            void character.go(wait.x, wait.z);
          }
          break;
        case "approaching":
          if (character.moving) break;
          if (!reached(character, ctx.town.lots.waitingSpot(lot, character))) { finishOutside(lot, character, life, !storyOwns); break; }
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
