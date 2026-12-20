/**
 * The Pet Shop's four pets (postgame, 2026-12-14). Frozen interface shared by the shop
 * interior (levels/petShop.ts), the town exterior and the pets living in town.
 *
 * Only the child's drawing and whether the pet has been let out are saved. A pet is
 * restored by drawing it (recognised); its look is always the child's own drawing.
 * Redrawing replaces the art of the same pet: there is never a second dog.
 */
import { sanitizeArt, type Art } from "../draw/art.ts";
import type { TargetId } from "../recognition/vocab.ts";
import type { PhraseId } from "../speech/phrases.ts";

export const PET_IDS = ["dog", "cat", "bird", "snake"] as const;
export type PetId = typeof PET_IDS[number];

export interface PetSave {
  /** The child's drawing; null = the enclosure is still empty. */
  art: Art | null;
  /** Outside its enclosure (including transient following). Needs `art`. */
  released: boolean;
}

export type PetsSave = Record<PetId, PetSave>;

export interface PetInfo {
  id: PetId;
  en: string;
  plural: string;
  ja: string;
  /** Recognition target for the drawing check. */
  word: TargetId;
  /** The child's answer to "What animal do you like?". */
  phrase: PhraseId;
}

export const PETS: Record<PetId, PetInfo> = {
  dog: { id: "dog", en: "dog", plural: "dogs", ja: "いぬ", word: "dog", phrase: "iLikeDogs" },
  cat: { id: "cat", en: "cat", plural: "cats", ja: "ねこ", word: "cat", phrase: "iLikeCats" },
  bird: { id: "bird", en: "bird", plural: "birds", ja: "とり", word: "bird", phrase: "iLikeBirds" },
  snake: { id: "snake", en: "snake", plural: "snakes", ja: "へび", word: "snake", phrase: "iLikeSnakes" }
};

export function petsDefaults(): PetsSave {
  return { dog: { art: null, released: false }, cat: { art: null, released: false }, bird: { art: null, released: false }, snake: { art: null, released: false } };
}

/** Missing or broken entries fall back to an empty enclosure; a pet without art is never released. */
export function sanitizePets(raw: unknown): PetsSave {
  const out = petsDefaults();
  const r = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!r) return out;
  for (const id of PET_IDS) {
    const p = r[id] && typeof r[id] === "object" ? (r[id] as Record<string, unknown>) : null;
    if (!p) continue;
    const art = p.art ? sanitizeArt(p.art) : null;
    out[id] = { art, released: !!art && p.released === true };
  }
  return out;
}

export const petsDrawn = (pets: PetsSave): PetId[] => PET_IDS.filter((id) => !!pets[id].art);
export const petsInTown = (pets: PetsSave): PetId[] => PET_IDS.filter((id) => pets[id].released && !!pets[id].art);

export type PetState = "EMPTY" | "IN_CAGE" | "IN_TOWN" | "FOLLOWING";

/** Following is visit state only; a newly loaded session restores released pets to town. */
export function petState(pets: PetsSave, following: PetId | null, id: PetId): PetState {
  if (!pets[id].art) return "EMPTY";
  if (!pets[id].released) return "IN_CAGE";
  return following === id ? "FOLLOWING" : "IN_TOWN";
}

export const PET_ACTIONS: Readonly<Record<PetState, { readonly en: string; readonly ja: string }>> = {
  EMPTY: { en: "Draw animal", ja: "どうぶつを かく" },
  IN_CAGE: { en: "Open cage", ja: "ケージを あける" },
  IN_TOWN: { en: "Find animal", ja: "どうぶつを さがす" },
  FOLLOWING: { en: "Return animal", ja: "どうぶつを もどす" }
};

export const cageAction = (pets: PetsSave, following: PetId | null, id: PetId) => PET_ACTIONS[petState(pets, following, id)];

/** Pure state transitions. Callers persist successful release/return/redraw immediately. */
export class PetSession {
  private follower: PetId | null = null;
  private finder: PetId | null = null;

  get following(): PetId | null { return this.follower; }
  get finding(): PetId | null { return this.finder; }

  state(pets: PetsSave, id: PetId): PetState { return petState(pets, this.follower, id); }

  release(pets: PetsSave, id: PetId): boolean {
    if (this.state(pets, id) !== "IN_CAGE") return false;
    pets[id].released = true;
    return true;
  }

  find(pets: PetsSave, id: PetId): boolean {
    if (this.state(pets, id) !== "IN_TOWN") return false;
    this.finder = id;
    return true;
  }

  /** Invoke only after the speech command succeeds; cancelling never changes this session. */
  call(pets: PetsSave, id: PetId): boolean {
    if (this.state(pets, id) !== "IN_TOWN" || this.follower !== null) return false;
    this.follower = id;
    if (this.finder === id) this.finder = null;
    return true;
  }

  /** Invoke after the pet has walked through its enclosure door. */
  returnPet(pets: PetsSave, id: PetId): boolean {
    if (this.state(pets, id) !== "FOLLOWING") return false;
    pets[id].released = false;
    this.follower = null;
    if (this.finder === id) this.finder = null;
    return true;
  }

  /** Bus, Four Seasons and title transitions stop following without changing the save. */
  endFollowing(): void { this.follower = null; this.finder = null; }
}

/** null is a cancelled canvas. Replacement preserves release status and session identity. */
export function replacePetArt(pets: PetsSave, id: PetId, art: Art | null): boolean {
  if (!art) return false;
  pets[id].art = art;
  return true;
}

/** Recovery checks use elapsed seconds and planar metres; no per-frame allocation. */
export const shouldRecoverPet = (distance: number, stuckSeconds: number): boolean => distance > 12 || stuckSeconds >= 3;

/** Count render owners, including a follower, rather than independent saved pet records. */
export function petInstanceInvariant(id: PetId, townCount: number, shopCount: number): boolean {
  const valid = townCount >= 0 && shopCount >= 0 && townCount + shopCount <= 1;
  if (import.meta.env.DEV) console.assert(valid, `Duplicate ${id}: town=${townCount}, shop=${shopCount}`);
  return valid;
}

/**
 * Pets let out during this visit that have not yet stepped out of the shop's street door.
 * Not saved: after a reload a released pet simply starts its town life at home.
 */
export const pendingExits = new Set<PetId>();
