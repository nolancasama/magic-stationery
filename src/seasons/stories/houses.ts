import { shopMenu } from "../../game/toys/shopMenu.ts";
import { townDrawSpot } from "../../game/town/common.ts";
import type { Character } from "../../world/characters.ts";
import { animSpeed } from "../../world/tween.ts";
import { HOUSE_LOTS } from "../layout.ts";
import type { HouseLot } from "../lots.ts";
import type { HouseDesign } from "../save.ts";
import { HOUSE_STORY_IDS } from "./ids.ts";
import type { Story } from "./types.ts";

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
}

function reached(character: Character, target: { x: number; z: number }) {
  return Math.hypot(character.position.x - target.x, character.position.z - target.z) < 0.12;
}

function finishOutside(lot: HouseLot, character: Character, life: HomeLife) {
  const home = lot.home!;
  lot.phase = "outside";
  character.tuckArms = false;
  character.root.visible = true;
  home.residentDoor = false;
  life.idle = 0;
  life.moveIn = false;
  life.finish?.();
  life.finish = undefined;
  void character.go(home.idle.x, home.idle.z);
}

export const houseStories: readonly Story[] = HOUSE_STORY_IDS.map((id, index): Story => {
  const { name, hair, shirt, hairStyle, pitch } = RESIDENTS[index];
  const bounds = HOUSE_LOTS[index];
  const speaker = `guest:${id}` as const;
  const lives = new WeakMap<Character, HomeLife>();
  return {
    id,
    residents: [{ id, name, voice: { pitch, rate: 0.91 },
      look: { skin: "#efc4a0", hair, hairStyle, shirt, legs: "#566479", shoes: "#5d4742" },
      home: { x: (bounds.minX + bounds.maxX) / 2 - 0.9, z: bounds.maxZ + 0.1 },
      stroll: false, interactFromScenery: true }],
    available: () => true,
    marker: () => null,

    sync(ctx) {
      const lot = ctx.town.lots.slots[index], character = ctx.resident(id);
      const previous = lives.get(character);
      const home = lot.home;
      if (previous?.home === home) return;
      previous?.finish?.();
      character.stop();
      character.tuckArms = false;
      const moveIn = !!home && home.rise < 1;
      lives.set(character, { home, moveIn, idle: 0 });
      lot.phase = moveIn ? "move-in" : home ? "outside" : "waiting";
      character.root.visible = !!home;
      if (home && !moveIn) character.place(home.idle.x, home.idle.z, 0);
    },

    async run(ctx) {
      const { g, town } = ctx;
      const lot = town.lots.slots[index], character = ctx.resident(id);
      const oldHome = lot.home;
      try {
        if (oldHome) {
          const change = await shopMenu(g.ui, [`${name}'s house`, `${name}の いえ`], [
            { value: "change", test: "seasons-house-change", label: ["Change my house", "いえを かきなおす"] }
          ], { cancel: ["Cancel", "やめる"] });
          if (!change) return;
        } else {
          character.place(lot.x - 0.94, lot.signPosition.z - 0.1);
          character.faceTo(g.player.position.x, g.player.position.z);
          character.root.visible = true;
          await ctx.say(speaker, "I want a house.", "いえが ほしいな。");
          await ctx.ask({ kind: "command", options: ["letsBuildAHouse"], briefRetry: true,
            question: { who: speaker, en: "Can you build a house?", ja: "いえを たてて くれる？" } });
        }
        const result = await town.lots.designer.run(townDrawSpot(id, lot.approach), ctx.season,
          town.weather.snowCoverage, oldHome?.design.parts);
        if (!result) return;
        const { walls, roof, door, windows } = result.parts;
        if (!roof || !door || !windows || !result.model.doorClearance) { result.model.dispose(); return; }
        const design: HouseDesign = { parts: { walls, roof, door, windows }, params: {} };
        ctx.save.houses[index] = design;
        town.syncDrawings(ctx.save, { index, model: result.model });
        ctx.complete();
        const life = lives.get(character)!;
        if (life.moveIn) await new Promise<void>((resolve) => { life.finish = resolve; });
      } finally {
        if (!lot.home) character.root.visible = false;
      }
    },

    update(ctx, dt) {
      const lot = ctx.town.lots.slots[index], home = lot.home;
      if (!home) return;
      const character = ctx.resident(id), life = lives.get(character)!;
      const wet = ctx.weather === "rain" || ctx.weather === "lightning" || ctx.weather === "snowflake";
      character.speed = life.moveIn ? 1.55 : 1.2;
      switch (lot.phase) {
        case "move-in":
        case "outside":
          if (character.moving || home.rise < 1 || (ctx.busy && !life.moveIn)) break;
          life.idle += dt;
          if (!life.moveIn && !wet && life.idle < (ctx.season === "summer" ? 36 : 19)) break;
          lot.phase = "approaching";
          void character.go(home.front.x, home.front.z);
          break;
        case "approaching":
          if (character.moving) break;
          if (!reached(character, home.front)) { finishOutside(lot, character, life); break; }
          character.faceTo(home.inside.x, home.inside.z);
          home.residentDoor = true;
          lot.phase = "at-door";
          break;
        case "at-door":
          if (home.door < 1) break;
          lot.phase = "entering";
          character.tuckArms = true;
          void character.walkTo(home.inside.x, home.inside.z);
          break;
        case "entering":
          if (character.moving) break;
          if (!reached(character, home.inside)) { finishOutside(lot, character, life); break; }
          lot.entries++;
          lot.phase = "inside";
          character.root.visible = false;
          character.tuckArms = false;
          home.residentDoor = false;
          life.idle = 0;
          break;
        case "inside":
          if (!life.moveIn && (wet || ctx.busy)) break;
          life.idle += dt;
          if (life.idle < (life.moveIn ? 0.9 / animSpeed() : 5)) break;
          home.residentDoor = true;
          lot.phase = "exiting";
          break;
        case "exiting":
          if (home.door < 1 || character.moving) break;
          if (!character.root.visible) {
            character.root.visible = true;
            character.tuckArms = true;
            void character.walkTo(home.front.x, home.front.z);
          } else {
            if (reached(character, home.front)) lot.exits++;
            finishOutside(lot, character, life);
          }
          break;
      }
    },

    dispose(ctx) { lives.get(ctx.resident(id))?.finish?.(); }
  };
});
