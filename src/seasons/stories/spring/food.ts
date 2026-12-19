import { artVolume, foodVolumeCategory } from "../../../objects/drawnVolume.ts";
import { Sprite, SpriteMaterial, Vector3, type Camera, type Object3D } from "three";
import type { Art } from "../../../draw/art.ts";
import { artTexture } from "../../../draw/artTexture.ts";
import type { Character } from "../../../world/characters.ts";
import { animate, wait } from "../../../world/tween.ts";
import { getFood } from "../foodDrawing.ts";
import type { StoryContext } from "../types.ts";
import { checkpoint } from "./progress.ts";

export { foodAttempt, foodGuess } from "../foodDrawing.ts";

const FOOD_KEY = "spring-food";

/** The food's longest side in the hand (m): a hand-sized snack whatever the drawing's shape. */
export const FOOD_SIZE = 0.26;
/** How far the food sits towards the camera from its anchor, so the fist and face never cut through it. */
const TOWARDS_CAMERA = 0.11;

const smooth = (t: number) => t * t * (3 - 2 * t);

/** The fist's grip point: just past the knuckles, along the arm. */
function grip(person: Character, out: Vector3) {
  person.hand.updateWorldMatrix(true, false);
  return person.hand.localToWorld(out.set(0, -0.07, 0.03));
}

/**
 * The hand-over (2026-12-15, DESIGN_DECISIONS "Plan review: Pet Shop visibility and spring refinements" §11): the
 * food leaves the child's hand, arcs into the resident's, is held at the fist, lifted to the mouth with the arm
 * (the same reach as the picnic bites) and eaten in three bites, then disappears at the mouth. The picture is a
 * world sprite kept a little towards the camera from its anchor, so no hand, arm or face clips it.
 */
export async function handOverAndEat(giver: Character, resident: Character, art: Art, scene: Object3D, camera: Camera, label = "food") {
  const map = artTexture(art, art.w / art.h);
  const material = new SpriteMaterial({ map, alphaTest: 0.1 });
  const volume = artVolume(art, foodVolumeCategory(label), { w: FOOD_SIZE, h: FOOD_SIZE }, true);
  const food = volume?.mesh ?? new Sprite(material);
  const size = Math.max(art.w, art.h);
  food.name = FOOD_KEY;
  const full = volume ? new Vector3(1, 1, 1) : new Vector3(FOOD_SIZE * art.w / size, FOOD_SIZE * art.h / size, 1);
  food.scale.copy(full);
  food.renderOrder = 2;
  const from = new Vector3(), to = new Vector3(), anchor = new Vector3(), eye = new Vector3();
  const place = (at: Vector3) => {
    camera.getWorldPosition(eye);
    food.position.copy(at).addScaledVector(eye.sub(at).normalize(), TOWARDS_CAMERA);
  };
  const before = resident.reachTarget;
  const reach = new Vector3();
  try {
    giver.faceTo(resident.position.x, resident.position.z);
    resident.faceTo(giver.position.x, giver.position.z);
    giver.emote("give", 1.9);
    await wait(0.35); // timed-mechanic: the child's arm comes up before the food appears in it
    grip(giver, from);
    place(from);
    scene.add(food);
    resident.emote("give", 1.8);
    // Across to the resident's open hand in a small arc.
    await animate(0.9, (t) => {
      grip(giver, from);
      grip(resident, to);
      const k = smooth(t);
      anchor.lerpVectors(from, to, k);
      anchor.y += Math.sin(Math.PI * k) * 0.12;
      place(anchor);
    });
    // Held at the fist for a moment, following the arm.
    await animate(0.45, () => place(grip(resident, anchor)));
    // Up to the mouth with the arm (the arm follows the reach target).
    const start = grip(resident, new Vector3());
    resident.reachTarget = reach.copy(start);
    const mouth = () => {
      resident.head.updateWorldMatrix(true, false);
      return resident.head.localToWorld(to.set(0.04, 0.185, 0.31));
    };
    await animate(0.7, (t) => {
      reach.lerpVectors(start, mouth(), smooth(t));
      place(grip(resident, anchor));
    });
    // Three bites, smaller each time; the last one finishes it at the mouth.
    for (const left of [0.68, 0.36, 0]) {
      const was = food.scale.x / full.x;
      resident.emote("nod", 0.4);
      await animate(0.32, (t) => {
        reach.copy(mouth());
        food.scale.copy(full).multiplyScalar(was + (left - was) * smooth(t));
        place(grip(resident, anchor));
      });
      if (left > 0) await animate(0.28, () => { reach.copy(mouth()); place(grip(resident, anchor)); });
    }
    food.removeFromParent();
    // The hand comes back down.
    const end = reach.clone();
    await animate(0.45, (t) => reach.lerpVectors(end, start, smooth(t)));
    resident.emote("nod", 0.8);
  } finally {
    if (resident.reachTarget === reach) resident.reachTarget = before;
    food.removeFromParent();
    material.dispose();
    map.dispose();
    volume?.dispose();
  }
}

/** Returns false when a child stops drawing so the resident's request stays available. */
export async function hungryFood(ctx: StoryContext, residentId: string): Promise<boolean> {
  if (ctx.progress.data?.foodServed) return true;
  const speaker = `guest:${residentId}` as const;
  let art = ctx.save.creations[FOOD_KEY];
  if (!art) {
    if (!ctx.progress.data?.foodRequestStarted) {
      await ctx.say(speaker, "I'm hungry.", "おなかが すいた。");
      await ctx.say(speaker, "I want something to eat.", "なにか たべたいな。");
      await ctx.say(speaker, "Can you make some food?", "たべものを つくって くれる？");
      checkpoint(ctx, { foodRequestStarted: true });
    }
    const result = await getFood(ctx, residentId, FOOD_KEY);
    if (!result) return false;
    art = ctx.save.creations[FOOD_KEY] = result.art;
    checkpoint(ctx, { foodLabel: result.label });
    ctx.g.markDrawingSaved();
  }

  await handOverAndEat(ctx.g.player, ctx.resident(residentId), art, ctx.town.scene, ctx.g.engine.camera, String(ctx.progress.data?.foodLabel ?? "food"));
  await ctx.say(speaker, "Delicious!", "おいしい！");
  await ctx.say(speaker, "Thank you!", "ありがとう！");
  // 2026-12-15 second pass: no "Let's have a picnic!" here. Emi proposes the picnic once, by the sakura; the
  // strawberries and this food prepare it, and the picnic itself follows straight on.
  checkpoint(ctx, { foodServed: true });
  return true;
}
