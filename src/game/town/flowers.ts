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
import { FLOWER_BOOK_CAPACITY, removeFlowerDesign, type FlowerBook, type SpotId } from "../postgame.ts";
import { shopMenu, type ShopOption } from "../toys/shopMenu.ts";
import { townDrawSpot, townView } from "./common.ts";
import { flowerLayout } from "./flowerLayout.ts";
import { plantVolume, type PlantVolume } from "../../objects/plantVolume.ts";

const SOIL_Y = 0.36;
const stemGeo = new THREE.CylinderGeometry(0.012, 0.016, 1, 5);
stemGeo.translate(0, 0.5, 0);
const stemMat = new THREE.MeshLambertMaterial({ color: "#4f9a46" });

interface Bed {
  group: THREE.Group; heads: THREE.Object3D[]; phases: number[]; art: Art;
  volume: PlantVolume | null; mesh?: THREE.InstancedMesh;
}
const beds = new Map<number, Bed>();
let time = 0;

function bedId(i: number): SpotId { return `bed${i}` as SpotId; }

/** The bed at full size; `setGrowth` scales it from there. */
function buildBed(g: Game, i: number, art: Art): Bed {
  removeBed(i);
  const [x, z, w, d] = BEDS[i];
  const group = new THREE.Group();
  group.name = `flowers-bed${i}`;
  const heads: THREE.Object3D[] = [];
  const phases: number[] = [];
  const layout = flowerLayout(x, z, w, d);
  const volume = plantVolume(art, "flower");
  const mesh = volume ? new THREE.InstancedMesh(volume.geometry,
    new THREE.MeshLambertMaterial({ map: volume.map }), layout.length) : undefined;
  if (mesh) {
    mesh.name = `flowers-bed${i}-volumes`;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(mesh);
  }
  for (const p of layout) {
    // A narrow drawn stalk replaces the green stem; head-only drawings retain
    // the existing stems. Never place the child's whole plant on a second stem.
    if (!volume?.hasStem) {
      const stem = new THREE.Mesh(stemGeo, stemMat);
      stem.position.set(p.x, SOIL_Y, p.z);
      stem.scale.set(1, p.height, 1);
      stem.userData.height = p.height;
      group.add(stem);
    }
    const head = volume ? new THREE.Object3D() : artSprite(art, 0.26);
    if (volume) {
      const height = volume.hasStem ? p.height + 0.26 : 0.26;
      head.scale.set(height * volume.aspect, height, height * volume.aspect);
      head.rotation.set(-0.35, Math.sin(p.phase) * 0.2, 0);
    }
    head.position.set(p.x, SOIL_Y + (volume?.hasStem ? 0 : p.height), p.z);
    head.userData.height = p.height;
    head.userData.scale = head.scale.clone();
    head.userData.flowerHead = true;
    group.add(head);
    heads.push(head);
    phases.push(p.phase);
  }
  g.town.scene.add(group);
  const bed = { group, heads, phases, art, volume, mesh };
  beds.set(i, bed);
  updateInstances(bed);
  return bed;
}

function updateInstances(bed: Bed) {
  if (!bed.mesh) return;
  for (let n = 0; n < bed.heads.length; n++) {
    const head = bed.heads[n];
    head.updateMatrix();
    bed.mesh.setMatrixAt(n, head.matrix);
  }
  bed.mesh.visible = bed.heads.some(h => h.visible);
  bed.mesh.instanceMatrix.needsUpdate = true;
}

function removeBed(i: number) {
  const bed = beds.get(i);
  if (!bed) return;
  bed.group.removeFromParent();
  disposeSprites(bed.group);
  bed.mesh?.dispose();
  if (bed.mesh) (bed.mesh.material as THREE.Material).dispose();
  bed.volume?.dispose();
  beds.delete(i);
}

/** Grow stems then open the child's flowers, 0..1. */
function setGrowth(bed: Bed, k: number) {
  const stemK = Math.min(1, k / 0.6), headK = Math.max(0, (k - 0.45) / 0.55);
  for (const o of bed.group.children) {
    if (o === bed.mesh) continue;
    const h = o.userData.height as number;
    if (o.userData.flowerHead) {
      o.position.y = SOIL_Y + (bed.volume?.hasStem ? 0 : h * stemK);
      const s = o.userData.scale as THREE.Vector3;
      const pop = headK < 1 ? headK * (1 + 0.25 * Math.sin(headK * Math.PI)) : 1;
      o.scale.set(s.x * pop, s.y * pop, bed.volume ? s.z * pop : 1);
      o.visible = headK > 0;
    } else {
      o.scale.y = Math.max(0.001, h * stemK);
    }
  }
  updateInstances(bed);
}

async function drawFlower(g: Game, i: number): Promise<Art | null> {
  const [x, z] = BEDS[i];
  const out = await g.drawFree(townDrawSpot(`flowers${i}`, { x, z }), {
    title: "Draw a flower!", ja: "おはなを かこう！", say: "Draw a flower!",
    confirmCancel: async () => true
  }, { celebrate: false });
  g.markDrawingSaved();
  return out ? artFromDrawing(out.drawing) : null;
}

function designOption(art: Art, index: number, current = false): ShopOption<number> {
  return {
    value: index, test: `flower-design-${index}`, label: [`Flower ${index + 1}`, `おはな ${index + 1}`],
    picture: artTexture(art).texture.image as HTMLCanvasElement, current
  };
}

type BookAction = "new" | "add" | "reuse" | "remove";

async function chooseFlower(g: Game, book: FlowerBook, i: number): Promise<{ index: number; designs: Art[] } | null> {
  if (!book.designs.length) {
    const art = await drawFlower(g, i);
    return art ? { index: 0, designs: [art] } : null;
  }

  for (;;) {
    const full = book.designs.length >= FLOWER_BOOK_CAPACITY;
    const uses = book.beds[i];
    const options: ShopOption<BookAction>[] = [];
    if (!full) {
      options.push(
        { value: "new", test: "flower-new", label: ["Draw a New Flower", "あたらしい おはなを かく"] },
        { value: "add", test: "flower-add", label: ["Add a Flower to the Book", "ほんに おはなを ふやす"] }
      );
    }
    options.push({ value: "reuse", test: "flower-reuse",
      label: uses === null ? ["Use My Flower", "わたしの おはなを つかう"] : ["Change This Bed", "この かだんの おはなを かえる"] });
    const unused = book.designs.flatMap((art, index) => book.beds.includes(index) ? [] : [{ art, index }]);
    if (unused.length) options.push({
      value: "remove", test: "flower-remove", label: ["Remove an Unused Flower", "つかっていない おはなを けす"]
    });

    const action = await shopMenu(g.ui, full
      ? ["Flower Book is full. Remove an unused flower or use one you have.", "おはなの ほんが いっぱい！ つかっていない おはなを けすか、ある おはなを つかってね。"]
      : ["Flower Book", "おはなの ほん"], options, { cancel: ["Not now", "またね"] });
    if (!action) return null;
    if (action === "reuse") {
      const index = book.designs.length === 1 ? 0 : await shopMenu(g.ui, ["Flower Book — Choose a Flower", "おはなの ほん — おはなを えらぶ"],
        book.designs.map((art, index) => designOption(art, index, index === uses)), { cancel: ["Back", "もどる"] });
      if (index === null) continue;
      return { index, designs: book.designs };
    }
    if (action === "remove") {
      const index = await shopMenu(g.ui, ["Remove which unused flower?", "どの おはなを けす？"],
        unused.map(({ art, index }) => designOption(art, index)), { cancel: ["Back", "もどる"] });
      if (index === null) continue;
      const removal = removeFlowerDesign(book, index);
      if (!removal) continue;
      if (!persistBook(g, removal)) return null;
      book = removal;
      continue;
    }

    const art = await drawFlower(g, i);
    if (!art) continue;
    const designs = [...book.designs, art];
    if (action === "new") return { index: book.designs.length, designs };
    if (persistBook(g, { beds: book.beds, designs })) {
      g.hud.say("Your flower is in the Flower Book!", "おはなの ほんに はいったよ！");
    }
    return null;
  }
}

function persistBook(g: Game, book: FlowerBook): boolean {
  if (g.persistFlowerBook(book)) return true;
  g.hud.say("Your flower could not be saved.", "おはなを ほぞん できなかったよ。");
  return false;
}

export async function run(g: Game, i: number): Promise<void> {
  const [x, z] = BEDS[i];
  g.townView = townView({ x, z }, { back: 4.2, up: 3.2, lookUp: 0.5 });
  const choice = await chooseFlower(g, g.save.postgame.flowers, i);
  if (!choice) return;
  const { index, designs } = choice;
  const assignments = g.save.postgame.flowers.beds.slice();
  if (assignments[i] === index) return;
  assignments[i] = index;
  if (!persistBook(g, { beds: assignments, designs })) return;

  // Magic glow, stems grow, the child's flowers open, the bed regains its colour.
  g.effects.burst(new THREE.Vector3(x, 0.6, z), 36, { life: 1.1, speed: 1.1, colors: ["#fff59d", "#f8bbd0", "#b2ebf2"] });
  const bed = buildBed(g, i, designs[index]);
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
    for (let n = 0; n < bed.heads.length; n++) {
      const head = bed.heads[n];
      const sway = Math.sin(time * 1.5 + bed.phases[n]) * 0.09;
      if (head instanceof THREE.Sprite) head.material.rotation = sway;
      else head.rotation.z = sway;
    }
    updateInstances(bed);
  }
}

/** Test/debug view of what grows where. */
export function flowerState() {
  return [...beds.entries()].map(([i, b]) => ({ bed: i, heads: b.heads.length, visible: b.heads.every((h) => h.visible), size: b.heads.map((h) => [h.scale.x, h.scale.y]) }));
}

export function townPickables(_g: Game): THREE.Object3D[] { return []; }
export async function townClick(_g: Game, _object: THREE.Object3D): Promise<void> {}
