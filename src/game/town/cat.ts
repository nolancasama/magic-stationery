/**
 * The missing cat (2026-12-04 postgame). Mrs. Neko misses her black cat; the child draws a
 * cat (recognised, strict: never accepted on misses alone, the outline hint helps). Their
 * very drawing comes to life, jumps onto the roof and the building regains its colour.
 * 2026-12-15: that building is her Pet Shop, standing (closed, grey) from the start; she waits outside it
 * during the quest, then goes in and it opens. The cat stays on the shop roof for good; asking
 * "Where is my cat?" never makes a second one.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import { PET_CAT_REST, RoofCat, roofY } from "../../world/town/roofCat.ts";
import { animate, ease, wait } from "../../world/tween.ts";
import type { Game } from "../game.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { CAT_OWNER_STATION } from "../townSpots.ts";
import { saveTown, townDrawSpot, townView } from "./common.ts";
import { petShopOpen } from "../save.ts";

let cat: RoofCat | null = null;

const houseView = () => townView({ x: PET_CAT_REST.x + 0.4, z: 3.6 }, { back: 6.8, up: 5.2, lookUp: 2.2 });

async function playerSays(g: Game, phrase: PhraseId, question: { en: string; ja: string }) {
  for (let tries = 0; ; tries++) {
    const id = await g.ask({ kind: "choice", options: [phrase], question: { who: "neko", ...question }, briefRetry: true });
    if (id === phrase || tries >= 2) return;
    await g.say("neko", "Hmm?", "うん？");
  }
}

function showCat(g: Game) {
  const art = g.save.postgame.cat.art;
  if (!art) return;
  if (cat && cat.art === art && cat.root.parent === g.town.scene) {
    cat.setPetShop(true);
    return;
  }
  cat?.dispose();
  cat = new RoofCat(art);
  // The Pet Shop is the only roof there is (2026-12-15).
  cat.setPetShop(true);
  g.town.scene.add(cat.root);
}

export async function run(g: Game, _index: number): Promise<void> {
  if (petShopOpen(g.save)) return;
  const pg = g.save.postgame.cat;
  g.townView = houseView();
  if (pg.restored) {
    await playerSays(g, "itsOnTheRoof", { en: "Where is my cat?", ja: "わたしの ねこは どこ？" });
    cat?.react();
    audio.animal("cat");
    await g.say("neko", "Oh! There it is! Thank you!", "あっ！ いた！ ありがとう！");
    return;
  }
  await g.say("neko", "I miss my cat!", "ねこに あいたいな…");
  await playerSays(g, "whatDoesItLookLike", { en: "I miss my cat!", ja: "ねこに あいたいな…" });
  await g.say("neko", "It's a black cat!", "くろい ねこだよ！");
  const spot = townDrawSpot("cat", CAT_OWNER_STATION, houseView());
  const out = await g.drawFor("cat", spot, { strict: true, allowCancel: true, color: "#212121" });
  if (!out) {
    await g.say("neko", "Come back any time!", "また きてね！");
    return;
  }
  pg.art = artFromDrawing(out.drawing);
  saveTown(g);

  // The drawing glows, comes to life beside its owner and jumps onto her roof.
  showCat(g);
  const c = cat!;
  const from = new THREE.Vector3(CAT_OWNER_STATION.x + 0.7, 0, CAT_OWNER_STATION.z - 0.2);
  const to = c.root.position.clone();
  c.root.position.copy(from);
  c.root.scale.setScalar(0.01);
  g.effects.burst(from.clone().setY(0.4), 30, { life: 1, speed: 1.2, colors: ["#fff59d", "#ffffff", "#b39ddb"] });
  audio.magic();
  await animate(0.6, (k) => c.root.scale.setScalar(Math.max(0.01, ease.out(k))));
  audio.animal("cat");
  await wait(0.5);
  await animate(1.1, (k) => {
    c.root.position.lerpVectors(from, to, k);
    c.root.position.y += Math.sin(k * Math.PI) * 1.4;
    if (Math.random() < 0.3) g.effects.twinkle(c.root.position.clone().setY(c.root.position.y + 0.3), 0.1);
  });
  c.place(PET_CAT_REST.x);
  audio.bounce(1.2);
  await g.town.restoreSpot("catHouse");
  pg.restored = true;
  saveTown(g);
  await g.say("neko", "My cat! It's on the roof! Thank you!", "わたしの ねこ！ やねの うえに いるわ！ ありがとう！");
  await g.say("neko", "Come to my Pet Shop!", "わたしの ペットショップに きてね！");
  await g.openPetShop();
}

export function enterTown(g: Game): void {
  if (g.save.postgame.cat.art) showCat(g);
  else { cat?.dispose(); cat = null; }
}

export function leaveTown(_g: Game): void {}

export function townUpdate(_g: Game, dt: number): void {
  cat?.update(dt);
}

export function townPickables(g: Game): THREE.Object3D[] {
  return cat && g.save.postgame.cat.restored ? [cat.card] : [];
}

export async function townClick(_g: Game, _object: THREE.Object3D): Promise<void> {
  cat?.react();
  audio.animal("cat");
  await wait(0.4);
}

/** Debug/test view. */
export function catState() {
  return cat ? { ...cat.state, roof: roofY(cat.state.z, cat.state.petShop) } : null;
}
