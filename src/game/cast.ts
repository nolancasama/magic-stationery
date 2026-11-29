/** The people of the levels and the player. Voices are browser TTS pitch/rate. */
import * as THREE from "three";
import { artFromDrawing } from "../draw/art.ts";
import { INK } from "../draw/drawing.ts";
import { buildDrawnSchoolbag, buildSchoolbag, type Schoolbag } from "../objects/drawnBag.ts";
import { exampleFor } from "../recognition/examples.ts";
import type { Look } from "../world/characters.ts";
import type { Voice } from "../speech/tts.ts";
import type { SaveData } from "./save.ts";

export type CastId = "penny" | "mori" | "oka" | "green" | "kato" | "ken" | "yui" | "taro" | "player" | "pen";

export interface CastMember {
  id: CastId;
  name: string;
  look: Look;
  voice: Voice;
}

export const CAST: Record<Exclude<CastId, "pen">, CastMember> = {
  penny: {
    id: "penny",
    name: "Ms. Penny",
    voice: { pitch: 1.05, rate: 0.88 },
    look: { skin: "#f6d3b8", hair: "#7a4a2e", hairStyle: "bun", shirt: "#7fb3e6", legs: "#5c6bc0", skirt: true, shoes: "#6d4c41", extras: ["apron", "glasses"], extraColor: "#f28fb0", scale: 1.38 }
  },
  mori: {
    id: "mori",
    name: "Ms. Mori",
    voice: { pitch: 1.12, rate: 0.86 },
    look: { skin: "#f3d0b4", hair: "#2a1d17", hairStyle: "bob", shirt: "#f6a5c0", legs: "#455a64", skirt: true, shoes: "#5d4037", extras: ["glasses"], scale: 1.36 }
  },
  oka: {
    id: "oka",
    name: "Mr. Oka",
    voice: { pitch: 0.92, rate: 0.88 },
    look: { skin: "#e8bd96", hair: "#3b2a20", hairStyle: "short", shirt: "#8a9a5b", legs: "#5d4e37", shoes: "#4e342e", extras: ["cap"], extraColor: "#4e7d3a", scale: 1.4 }
  },
  green: {
    id: "green",
    name: "Mr. Green",
    voice: { pitch: 0.86, rate: 0.9 },
    look: { skin: "#f0c8a4", hair: "#9e9e9e", hairStyle: "short", shirt: "#fafafa", legs: "#37474f", shoes: "#3e2723", extras: ["apron", "glasses"], extraColor: "#43a047", scale: 1.42 }
  },
  kato: {
    id: "kato",
    name: "Coach Kato",
    voice: { pitch: 1.08, rate: 0.92 },
    look: { skin: "#f1c9a5", hair: "#3b2a20", hairStyle: "bob", shirt: "#e53935", legs: "#1a237e", shoes: "#fafafa", extras: ["cap"], extraColor: "#1a237e", scale: 1.36 }
  },
  ken: {
    id: "ken",
    name: "Ken",
    voice: { pitch: 1.3, rate: 0.95 },
    look: { skin: "#f1c9a5", hair: "#2b2b2b", hairStyle: "spiky", shirt: "#4caf50", legs: "#3949ab", shoes: "#37474f", extras: ["cap"], extraColor: "#ff7043", scale: 1 }
  },
  yui: {
    id: "yui",
    name: "Yui",
    voice: { pitch: 1.45, rate: 0.95 },
    look: { skin: "#f6d5bd", hair: "#3a2416", hairStyle: "pigtails", shirt: "#ffb74d", legs: "#ec407a", skirt: true, shoes: "#d81b60", extras: ["bows"], extraColor: "#e91e63", scale: 0.98 }
  },
  taro: {
    id: "taro",
    name: "Taro",
    voice: { pitch: 1.55, rate: 0.92 },
    look: { skin: "#f3cfb0", hair: "#1f1f1f", hairStyle: "short", shirt: "#90caf9", legs: "#455a64", shorts: true, shoes: "#1e88e5", extras: ["yellowHat"], scale: 0.88 }
  },
  player: {
    id: "player",
    name: "You",
    voice: { pitch: 1.3, rate: 0.95 },
    look: { skin: "#f4cfae", hair: "#4a2c1d", hairStyle: "short", shirt: "#5c6bc0", legs: "#37474f", shoes: "#ef5350", extras: ["hoodie"], scale: 1 }
  }
};

/** The magic pen talks too (its guesses while you draw). */
export const PEN_VOICE: Voice = { pitch: 1.6, rate: 0.98 };
export const NARRATOR_VOICE: Voice = { pitch: 1.15, rate: 0.9 };

export const TARO_BAG = "taro-schoolbag";

/** In back-anchor coordinates, place the rear panel behind the shirt and the straps against it. */
export function taroBagPose(bag: Schoolbag) {
  const scale = Math.min(0.78, 0.31 / bag.width);
  return { scale, offset: new THREE.Vector3(0, 0.13 - bag.height * scale, 0.012 - bag.depth * scale / 2) };
}

/** The same back anchor follows Taro through scene changes and every pose. */
export function syncTaroBag(back: THREE.Group, store: SaveData["store"], drawingMode: boolean, packed?: Schoolbag) {
  const slot = store.slots.schoolbags;
  const key = slot && store.steps.includes("taro")
    ? JSON.stringify([drawingMode, slot.tints[0], slot.arts?.[slot.src?.[0] ?? 0] ?? slot.arts?.[0] ?? slot.drawing])
    : null;
  // The classroom used to attach its own unmarked copy before Taro entered.
  const copies = back.children.filter((child) => child.name === TARO_BAG || child.name === "schoolbag");
  const current = key ? copies.find((child) => child.name === TARO_BAG && child.userData.artKey === key) : undefined;
  for (const child of copies) if (child !== current) child.removeFromParent();
  if (current || !key || !slot) return current;

  const tint = slot.tints[0] ? new THREE.Color(slot.tints[0]) : null;
  let bag = packed;
  if (!bag && drawingMode) {
    let art = slot.arts?.[slot.src?.[0] ?? 0] ?? slot.arts?.[0];
    if (!art) {
      const drawing = slot.drawing?.length
        ? { strokes: slot.drawing.map((line) => ({ color: INK.hex, points: line.map(([x, y]) => [x, y] as [number, number]) })) }
        : exampleFor("schoolbag");
      if (drawing) art = artFromDrawing(drawing);
    }
    if (art) bag = buildDrawnSchoolbag(art, tint);
  }
  bag ??= buildSchoolbag(tint);
  const { scale, offset } = taroBagPose(bag);
  bag.root.name = TARO_BAG;
  bag.root.userData.artKey = key;
  bag.root.position.copy(offset);
  bag.root.rotation.set(0, Math.PI, 0);
  bag.root.scale.setScalar(scale);
  back.add(bag.root);
  return bag.root;
}
