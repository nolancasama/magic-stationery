/**
 * The toy store's and graphics shop's things, rebuilt from the save (2026-12-02): their displays when
 * the room is entered, and their products out in town (the kite over the meadow, the poster on the
 * noticeboard, the banner on the gym, the balloon by the shop, Ken's T-shirt, Ms. Penny's tote bag),
 * plus the player's own T-shirt. Textures are rebuilt only when their design changes.
 */
import * as THREE from "three";
import { canvasTexture } from "../draw/artTexture.ts";
import { renderSign } from "../graphics/signArt.ts";
import { buildProduct, printCanvas, type Product } from "../objects/products.ts";
import { toyPicture } from "../toys/toyArt.ts";
import { carModel, plushModel } from "../toys/toy3d.ts";
import type { ClassroomArea } from "../world/areas/classroom.ts";
import type { GraphicsArea } from "../world/areas/graphics.ts";
import type { TownArea } from "../world/areas/town.ts";
import type { ToyStoreArea } from "../world/areas/toyStore.ts";
import type { Character } from "../world/characters.ts";
import { PRODUCT_KINDS, TOY_KINDS, type Design, type SaveData } from "./save.ts";

/** A kind's designs with the displayed one first (the rest keep their order). */
export function displayOrder(designs: Design[] | undefined, shown: number | undefined): Design[] {
  const list = designs ?? [];
  const i = shown !== undefined && shown < list.length ? shown : 0;
  return list.length ? [list[i], ...list.filter((_, k) => k !== i)] : [];
}

const cache = new Map<string, THREE.CanvasTexture>();
/** One texture per design content (the save's JSON is the key); the oldest go when there are many. */
function cached(key: string, make: () => HTMLCanvasElement): THREE.CanvasTexture {
  const hit = cache.get(key);
  if (hit) return hit;
  const t = canvasTexture(make());
  cache.set(key, t);
  if (cache.size > 24) {
    const [oldKey, old] = cache.entries().next().value as [string, THREE.CanvasTexture];
    cache.delete(oldKey);
    old.dispose();
  }
  return t;
}

/** The sign's texture (shared by the board outside and the copy inside), or null before it is made. */
export function signTextureOf(save: SaveData): THREE.CanvasTexture | null {
  const sign = save.graphics.sign;
  if (!sign) return null;
  return cached("sign:" + JSON.stringify(sign), () => renderSign(sign));
}

export function syncToyDisplays(area: ToyStoreArea, save: SaveData) {
  for (const kind of TOY_KINDS) {
    const list = displayOrder(save.toys.designs[kind], save.toys.shown[kind]);
    const pictures = list.map((d) => toyPicture(kind, d));
    // The car and the stuffed animal stand as 2.5D solids made from the same pictures.
    const models = kind === "car" ? list.map((d, i) => carModel(d, pictures[i]))
      : kind === "plush" ? list.map((d, i) => plushModel(d, pictures[i])) : [];
    area.setToys(kind, pictures, models);
  }
}

export function syncGraphicsDisplays(area: GraphicsArea, save: SaveData) {
  for (const kind of PRODUCT_KINDS) area.setProducts(kind, displayOrder(save.graphics.designs[kind], save.graphics.shown[kind]));
  area.setShopSign(signTextureOf(save));
}

/** Ms. Mori's commission goes in her classroom regardless of the shop's display choice. */
export function syncClassroomDecor(area: ClassroomArea, save: SaveData) {
  const poster = save.graphics.steps.includes("poster") ? save.graphics.designs.poster?.[0] : undefined;
  area.setPoster(poster ? cached("poster:" + JSON.stringify(poster), () => printCanvas("poster", poster)) : null);
}

const mainDesign = (save: SaveData, kind: (typeof PRODUCT_KINDS)[number]): Design | null =>
  displayOrder(save.graphics.designs[kind], save.graphics.shown[kind])[0] ?? null;

/** A shirt's print texture for a character. */
export function shirtTexture(d: Design): THREE.CanvasTexture {
  return cached("shirt:" + JSON.stringify(d), () => printCanvas("tshirt", d, 256));
}

/** Ken wears the T-shirt the child printed for him (everywhere, once it is made). */
export function dressCast(save: SaveData, cast: { ken: Character }) {
  const shirt = save.graphics.steps.includes("tshirt") ? save.graphics.designs.tshirt?.[0] ?? null : null;
  cast.ken.setShirt(shirt ? shirt.color : null, shirt ? shirtTexture(shirt) : null);
}

/** The player's own T-shirt (graphics shop free design), or their usual hoodie. */
export function dressPlayer(save: SaveData, player: Character) {
  const i = save.graphics.shirt;
  const d = i !== null ? save.graphics.designs.tshirt?.[i] ?? null : null;
  player.setShirt(d ? d.color : null, d ? shirtTexture(d) : null);
}

let tote: Product | null = null;

/** Things in town: from the save, on every town visit. */
export function syncTownDecor(town: TownArea, save: SaveData, penny: Character) {
  town.setGraphicsSign(signTextureOf(save));
  const kite = save.toys.steps.includes("kite") ? displayOrder(save.toys.designs.kite, save.toys.shown.kite)[0] : undefined;
  town.setShopDecor({
    kite: kite ? cached("kite:" + JSON.stringify(kite), () => toyPicture("kite", kite, 384)) : null,
    poster: save.graphics.steps.includes("poster") ? mainDesign(save, "poster") : null,
    banner: save.graphics.steps.includes("banner") ? mainDesign(save, "banner") : null,
    balloon: save.graphics.steps.includes("balloon") ? mainDesign(save, "balloon") : null
  });
  // Ms. Penny carries the tote bag the child printed for her.
  tote?.dispose();
  tote = null;
  const bag = save.graphics.steps.includes("tote") ? save.graphics.designs.tote?.[0] : undefined;
  if (bag) {
    tote = buildProduct("tote", bag);
    tote.root.name = "tote";
    penny.carry(tote.root, 0.02);
  } else if (penny.carried?.name === "tote") penny.carry(null);
}

/** Rooms: nobody carries the town tote indoors. */
export function clearTownCarry(penny: Character) {
  if (penny.carried?.name === "tote") penny.carry(null);
}
