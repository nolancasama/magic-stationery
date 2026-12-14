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
  /** Let out of its enclosure: from then on it lives in town. Needs `art`. */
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

/**
 * Pets let out during this visit that have not yet stepped out of the shop's street door.
 * Not saved: after a reload a released pet simply starts its town life at home.
 */
export const pendingExits = new Set<PetId>();
