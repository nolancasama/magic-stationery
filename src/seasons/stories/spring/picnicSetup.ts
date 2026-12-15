import { Vector3 } from "three";
import type { Character } from "../../../world/characters.ts";
import type { View } from "../../../world/areas/room.ts";
import { animate, wait } from "../../../world/tween.ts";
import { onBlanket, picnicLayout, PICNIC_BASKET, PICNIC_BLANKET, PICNIC_BLANKET_TOP_Y, PICNIC_SLOTS, PICNIC_UNFOLD_EDGE, unfoldScale } from "../../spring/picnic.ts";
import type { XZ } from "../../spring/api.ts";
import type { SceneCamera, StoryContext } from "../types.ts";
import { goWithin } from "./direct.ts";
import { checkpoint, savedStrawberryCount } from "./progress.ts";
import type { SpringLife } from "./life.ts";
import { moveTo, reachableSpot } from "./world.ts";

type Local = readonly [number, number];
/**
 * Blanket-local marks for the setup (2026-12-15 §2; x along the bank, z away from the water). Each walker comes in
 * from off the blanket to a mark at its edge: the child and Haru from the land side, Ren and Emi along the bank.
 */
export const SETUP_MARKS = {
  player: { from: [-0.9, PICNIC_BLANKET.d / 2 + 2.8], to: [-0.95, PICNIC_BLANKET.d / 2 + 0.45] },
  haru: { from: [0.65, PICNIC_BLANKET.d / 2 + 3.1], to: [0.65, PICNIC_BLANKET.d / 2 + 0.5] },
  ren: { from: [PICNIC_UNFOLD_EDGE + 2.5, 1], to: [PICNIC_UNFOLD_EDGE + 0.3, 0.05] },
  emi: { from: [-PICNIC_BLANKET.w / 2 - 2.5, 1.1], to: [-PICNIC_BLANKET.w / 2 - 0.4, 0.65] },
  /** Emi steps onto the cloth's edge to put her plate down within reach. */
  emiPlate: [PICNIC_SLOTS[1][0] + 0.4, PICNIC_SLOTS[1][1] + 0.15]
} as const satisfies Record<string, unknown>;

/** Cameras from the river side (the clearing's open side), all looking in under the blossoms. */
export const SETUP_SHOTS: Record<"arrive" | "ren" | "emi" | "lay", { pos: Local; y: number; look: Local; lookY: number }> = {
  arrive: { pos: [0, -6.8], y: 3.8, look: [0, 1.4], lookY: 0.65 },
  ren: { pos: [-0.7, -6.2], y: 3.4, look: [0.7, 0.6], lookY: 0.6 },
  emi: { pos: [0.7, -6.2], y: 3.4, look: [-0.7, 0.6], lookY: 0.6 },
  lay: { pos: [0, -5.8], y: 4.7, look: [0, 0.35], lookY: 0.25 }
};

/** Nominal shot budget (s); the larger layout also includes bounded walks to the props and seats. */
export const SETUP_SECONDS = 3.4 + 2.8 + 2.8 + 5.4 + 2.4;

export async function layPicnic(ctx: StoryContext, life: SpringLife, camera: SceneCamera) {
  const world = ctx.town.spring, spots = world.spots(), b = spots.picnicBlanket;
  const layout = picnicLayout(b);
  const player = ctx.g.player, haru = life.farmer, [emi, ren] = life.residents;
  const at = (p: Local) => onBlanket(b, p);
  const view = (s: (typeof SETUP_SHOTS)[keyof typeof SETUP_SHOTS]): View => {
    const offset = at([s.pos[0], s.pos[1] + 7]), l = at(s.look);
    return { pos: new Vector3(layout.cameras.wide.x + offset.x - b.x, s.y, layout.cameras.wide.z + offset.z - b.z),
      look: new Vector3(l.x, s.lookY, l.z) };
  };
  // A start off the blanket from which the walker's own mark can be reached (trees and water vary per save).
  const start = (person: Character, from: Local, to: Local) =>
    reachableSpot(ctx.town.nav, at(from), at(to), person.radius, undefined, (p) => {
      const localZ = (p.x - b.x) * Math.sin(b.angle) + (p.z - b.z) * Math.cos(b.angle);
      return localZ >= 0;
    }) ?? at(to);
  const centre = { x: b.x, z: b.z };
  const stand = (person: Character, p: XZ, face: XZ) => {
    moveTo(person, { x: p.x, z: p.z, look: face });
    person.root.visible = true;
    person.setBase("idle");
  };
  const stroll = async (person: Character, to: Local, seconds: number) => {
    const held = person.holdPosition;
    person.holdPosition = true;
    person.speed = 1.7;
    try { await goWithin(person, at(to), seconds); }
    finally { person.holdPosition = held; person.faceTo(centre.x, centre.z); }
  };
  const art = ctx.save.creations["spring-strawberry"] ?? null;
  const count = savedStrawberryCount(ctx.progress.data?.harvestCount);
  const blanket = world.picnicProp("blanket");
  const plate = world.picnicProp(1);
  try {
    // Shot 1 — the opening cut places everyone unseen: the child with the basket and Haru on the land side, Ren
    // with the folded blanket and Emi with the food along the bank. The lawn is empty.
    world.setPicnicSetup({ unfold: 0, dishes: 0 });
    life.setBasket("player", count, art);
    stand(player, start(player, SETUP_MARKS.player.from, SETUP_MARKS.player.to), centre);
    stand(haru, start(haru, SETUP_MARKS.haru.from, SETUP_MARKS.haru.to), centre);
    stand(ren, start(ren, SETUP_MARKS.ren.from, SETUP_MARKS.ren.to), centre);
    stand(emi, start(emi, SETUP_MARKS.emi.from, SETUP_MARKS.emi.to), centre);
    ren.carryPoster(blanket);
    emi.carryPoster(plate);
    camera.set(view(SETUP_SHOTS.arrive), true);
    await wait(0.3);
    await Promise.all([stroll(player, SETUP_MARKS.player.to, 2.8), stroll(haru, SETUP_MARKS.haru.to, 2.8)]);
    await wait(0.3);

    // Shot 2 — Ren arrives with the folded blanket.
    camera.set(view(SETUP_SHOTS.ren), true);
    await stroll(ren, SETUP_MARKS.ren.to, 2.4);
    await wait(0.3);

    // Shot 3 — Emi arrives with the child's food on a plate.
    camera.set(view(SETUP_SHOTS.emi), true);
    await stroll(emi, SETUP_MARKS.emi.to, 2.4);
    await wait(0.3);

    // Shot 4 — Ren kneels where he stands and opens the blanket in two folds; the basket, the strawberries and
    // Emi's plate go down from hands.
    camera.set(view(SETUP_SHOTS.lay), true);
    const kneel = ren.position;
    ren.sitAt(kneel.x, kneel.z, centre.x, centre.z, 0, "ground");
    await wait(0.35);
    ren.carryPoster(null);
    const edge = new Vector3();
    await animate(2.2, (t) => {
      world.setPicnicSetup({ unfold: Math.max(0.01, t), dishes: 0 });
      // Follow a near-edge point of the actual unfolding cloth, without stretching an arm across the blanket.
      const scale = unfoldScale(Math.max(0.01, t));
      const offset = at([-0.18 * scale.x, 0.12 * scale.z]);
      const reach = { x: layout.unfoldEdge.x + offset.x - b.x, z: layout.unfoldEdge.z + offset.z - b.z };
      ren.reachTarget = edge.set(reach.x, PICNIC_BLANKET_TOP_Y + 0.05, reach.z);
    });
    ren.reachTarget = null;
    ren.standUp();
    world.setPicnicSetup({ unfold: 1, dishes: 0 });

    const basketApproach: Local = [PICNIC_BASKET[0] - 0.4, PICNIC_BASKET[1] + 0.25];
    await stroll(player, basketApproach, 1.6);
    const basketSpot = layout.basket;
    player.faceTo(basketSpot.x, basketSpot.z);
    player.reachTarget = new Vector3(basketSpot.x, 0.25, basketSpot.z);
    await world.lowerOntoBlanket("basket", PICNIC_BASKET, 0.8);
    life.setBasket("picnic", count, art);
    player.reachTarget = null;
    await stroll(player, [PICNIC_SLOTS[0][0] - 0.35, PICNIC_SLOTS[0][1] + 0.2], 1.2);
    const berries = layout.slots[0];
    player.reachTarget = new Vector3(berries.x, 0.15, berries.z);
    await animate(0.45, (t) => world.setPicnicSetup({ unfold: 1, dishes: 1, drop: t }));
    player.reachTarget = null;

    await stroll(emi, SETUP_MARKS.emiPlate, 1.2);
    const slot = layout.slots[1];
    emi.faceTo(slot.x, slot.z);
    if (plate) {
      const lowering = world.lowerOntoBlanket(plate, PICNIC_SLOTS[1], 0.75);
      emi.carryPoster(null);
      emi.reachTarget = new Vector3(slot.x, 0.2, slot.z);
      await lowering;
      plate.removeFromParent();
    }
    world.setPicnicSetup({ unfold: 1, dishes: 2 });
    emi.reachTarget = null;
    await wait(0.35);

    // Shot 5 — everyone walks to their own place before sitting under the trees.
    world.setPicnicSetup(null);
    camera.set(world.finaleViews().orbit(0), true);
    await Promise.all(life.picnicPeople.map(async (person, index) => {
      const seat = layout.seats[index];
      if (!seat) return;
      const held = person.holdPosition;
      person.holdPosition = true;
      person.speed = 1.7;
      try { await goWithin(person, seat, 3.2); }
      finally { person.holdPosition = held; person.faceTo(seat.look.x, seat.look.z); }
    }));
    life.sitForPicnic();
    await wait(1.9);
    checkpoint(ctx, { picnicLaid: true });
  } finally {
    for (const person of [ren, emi, player]) person.reachTarget = null;
    if (ren.carried === blanket) ren.carryPoster(null);
    if (emi.carried === plate) emi.carryPoster(null);
    blanket?.removeFromParent();
    plate?.removeFromParent();
    if (!ctx.progress.data?.picnicLaid) {
      // Interrupted (another season, leaving): the setup replays from the empty lawn next time.
      world.setPicnicSetup({ unfold: 0, dishes: 0 });
      life.setBasket("player", count, art);
    }
  }
}
