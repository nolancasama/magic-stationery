/**
 * The six magical flowerbeds (2026-12-04 postgame). The child draws any flower (no
 * recognition); several copies of that very drawing grow on stems in the bed, and only
 * that bed regains its colour. A drawing can be reused on another bed ("Use My Flower").
 */
import * as THREE from "three";
import { artFromDrawing, type Art } from "../../draw/art.ts";
import { BEDS } from "../../world/areas/townLayout.ts";
import { artSprite, artTexture, disposeSprites } from "../../world/town/artSprite.ts";
import { animate, wait } from "../../world/tween.ts";
import type { Game } from "../game.ts";
import { MAX_FLOWER_DESIGNS, type SpotId } from "../postgame.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { saveTown, townDrawSpot, townView } from "./common.ts";
import { flowerLayout } from "./flowerLayout.ts";

const SOIL_Y = 0.36;
const stemGeo = new THREE.CylinderGeometry(0.012, 0.016, 1, 5);
stemGeo.translate(0, 0.5, 0);
const stemMat = new THREE.MeshLambertMaterial({ color: "#4f9a46" });

interface Bed { group: THREE.Group; heads: THREE.Sprite[]; phases: number[]; art: Art }
const beds = new Map<number, Bed>();
let time = 0;

function bedId(i: number): SpotId { return `bed${i}` as SpotId; }

/** The bed at full size; `setGrowth` scales it from there. */
function buildBed(g: Game, i: number, art: Art): Bed {
  removeBed(i);
  const [x, z, w, d] = BEDS[i];
  const group = new THREE.Group();
  group.name = `flowers-bed${i}`;
  const heads: THREE.Sprite[] = [];
  const phases: number[] = [];
  for (const p of flowerLayout(x, z, w, d)) {
    const stem = new THREE.Mesh(stemGeo, stemMat);
    stem.position.set(p.x, SOIL_Y, p.z);
    stem.scale.set(1, p.height, 1);
    stem.userData.height = p.height;
    const head = artSprite(art, 0.26);
    head.position.set(p.x, SOIL_Y + p.height, p.z);
    head.userData.height = p.height;
    head.userData.scale = head.scale.clone();
    group.add(stem, head);
    heads.push(head);
    phases.push(p.phase);
  }
  g.town.scene.add(group);
  const bed = { group, heads, phases, art };
  beds.set(i, bed);
  return bed;
}

function removeBed(i: number) {
  const bed = beds.get(i);
  if (!bed) return;
  bed.group.removeFromParent();
  disposeSprites(bed.group);
  beds.delete(i);
}

/** Grow stems then open the child's flowers, 0..1. */
function setGrowth(bed: Bed, k: number) {
  const stemK = Math.min(1, k / 0.6), headK = Math.max(0, (k - 0.45) / 0.55);
  for (const o of bed.group.children) {
    const h = o.userData.height as number;
    if (o instanceof THREE.Sprite) {
      o.position.y = SOIL_Y + h * stemK;
      const s = o.userData.scale as THREE.Vector3;
      const pop = headK < 1 ? headK * (1 + 0.25 * Math.sin(headK * Math.PI)) : 1;
      o.scale.set(s.x * pop, s.y * pop, 1);
      o.visible = headK > 0;
    } else {
      o.scale.y = Math.max(0.001, h * stemK);
    }
  }
}

async function chooseArt(g: Game, i: number): Promise<Art | null> {
  const designs = g.save.postgame.flowers.designs;
  if (designs.length) {
    const pick = await shopMenu<"new" | "reuse">(g.ui, ["Make Flowers!", "おはなを つくろう！"], [
      { value: "new", test: "flower-new", label: ["Draw a New Flower", "あたらしい おはなを かく"] },
      { value: "reuse", test: "flower-reuse", label: ["Use My Flower", "わたしの おはなを つかう"], picture: preview(designs[designs.length - 1]) }
    ], { cancel: ["Not now", "またね"] });
    if (!pick) return null;
    if (pick === "reuse") {
      if (designs.length === 1) return designs[0];
      const which = await shopMenu<number>(g.ui, ["Which flower?", "どの おはな？"],
        designs.map((a, n) => ({ value: n, test: `flower-design-${n}`, label: [`Flower ${n + 1}`, `おはな ${n + 1}`], picture: preview(a) })),
        { cancel: ["Back", "もどる"] });
      return which === null ? null : designs[which];
    }
  }
  const [x, z] = BEDS[i];
  const out = await g.drawFree(townDrawSpot(`flowers${i}`, { x, z }), {
    title: "Draw a flower!", ja: "おはなを かこう！", say: "Draw a flower!",
    confirmCancel: async () => true
  });
  return out ? artFromDrawing(out.drawing) : null;
}

function preview(art: Art): HTMLCanvasElement {
  return artTexture(art).texture.image as HTMLCanvasElement;
}

/** Keep a new design for reuse: replace the oldest one no bed uses once the shelf is full. */
function storeDesign(g: Game, art: Art): number {
  const fl = g.save.postgame.flowers;
  const existing = fl.designs.indexOf(art);
  if (existing >= 0) return existing;
  if (fl.designs.length < MAX_FLOWER_DESIGNS) {
    fl.designs.push(art);
    return fl.designs.length - 1;
  }
  const free = fl.designs.findIndex((_, n) => !fl.beds.includes(n));
  if (free >= 0) {
    fl.designs[free] = art;
    return free;
  }
  // Every stored design is growing somewhere: replace the one this bed used (if any).
  return -1;
}

export async function run(g: Game, i: number): Promise<void> {
  const [x, z] = BEDS[i];
  g.townView = townView({ x, z }, { back: 4.2, up: 3.2, lookUp: 0.5 });
  const art = await chooseArt(g, i);
  if (!art) return;
  let index = storeDesign(g, art);
  if (index < 0) {
    const previous = g.save.postgame.flowers.beds[i];
    const fl = g.save.postgame.flowers;
    if (previous !== null && fl.beds.filter((b) => b === previous).length === 1) {
      fl.designs[previous] = art;
      index = previous;
    } else {
      // Nothing can be replaced safely: this bed shows the most recent design instead of a fifth copy.
      index = fl.designs.length - 1;
      g.hud.say("Your flower book is full! This bed uses your newest saved flower.", "おはなが いっぱい！ さいきんの おはなを つかうよ。", 3200);
    }
  }
  const shown = g.save.postgame.flowers.designs[index];
  g.save.postgame.flowers.beds[i] = index;
  saveTown(g);

  // Magic glow, stems grow, the child's flowers open, the bed regains its colour.
  g.effects.burst(new THREE.Vector3(x, 0.6, z), 36, { life: 1.1, speed: 1.1, colors: ["#fff59d", "#f8bbd0", "#b2ebf2"] });
  const bed = buildBed(g, i, shown);
  setGrowth(bed, 0);
  await wait(0.4);
  const restore = g.town.restoreSpot(bedId(i));
  await animate(1.8, (k) => {
    setGrowth(bed, k);
    if (Math.random() < 0.25) g.effects.twinkle(new THREE.Vector3(x + (Math.random() - 0.5) * BEDS[i][2], 0.7, z), 0.12);
  });
  await restore;
  g.hud.say("Beautiful flowers!", "きれいな おはな！", 1800);
  await wait(1.2);
}

export function enterTown(g: Game): void {
  const fl = g.save.postgame.flowers;
  for (let i = 0; i < BEDS.length; i++) {
    const index = fl.beds[i];
    const art = index === null ? undefined : fl.designs[index];
    if (art) {
      if (beds.get(i)?.art !== art || beds.get(i)?.group.parent !== g.town.scene) buildBed(g, i, art);
    } else removeBed(i);
  }
}

export function leaveTown(_g: Game): void {}

export function townUpdate(_g: Game, dt: number): void {
  if (!beds.size) return;
  time += dt;
  for (const bed of beds.values()) {
    for (let n = 0; n < bed.heads.length; n++) bed.heads[n].material.rotation = Math.sin(time * 1.5 + bed.phases[n]) * 0.09;
  }
}

/** Test/debug view of what grows where. */
export function flowerState() {
  return [...beds.entries()].map(([i, b]) => ({ bed: i, heads: b.heads.length, visible: b.heads.every((h) => h.visible), size: b.heads.map((h) => [h.scale.x, h.scale.y]) }));
}

export function townPickables(_g: Game): THREE.Object3D[] { return []; }
export async function townClick(_g: Game, _object: THREE.Object3D): Promise<void> {}
