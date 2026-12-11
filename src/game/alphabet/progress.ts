import { sanitizeArt, type Art } from "../../draw/art.ts";
import { ALPHABET_LETTERS, COMPLETE_ALPHABET, type AlphabetVolume, type LetterId } from "./letters.ts";

export interface AlphabetProgress {
  pages: Partial<Record<LetterId, { word: string; art: Art }>>;
  completeCelebrated: boolean;
}

export function alphabetDefaults(): AlphabetProgress {
  return { pages: {}, completeCelebrated: false };
}

export function alphabetVolumeProgress(save: AlphabetProgress, volume: AlphabetVolume) {
  const done = volume.pages.filter((page) => save.pages[page.id]).length;
  const total = volume.pages.length;
  return { done, total, finished: done === total };
}

export function alphabetCompleteUnlocked(save: AlphabetProgress): boolean {
  return alphabetVolumeProgress(save, COMPLETE_ALPHABET).finished;
}

function object(raw: unknown): Record<string, unknown> | undefined {
  if (raw && typeof raw === "object") return raw as Record<string, unknown>;
}

export function sanitizeAlphabet(raw: unknown): AlphabetProgress {
  const source = object(raw);
  const saved = object(source?.pages);
  const progress = alphabetDefaults();
  progress.completeCelebrated = source?.completeCelebrated === true;
  for (const letter of ALPHABET_LETTERS) {
    const page = object(saved?.[letter.id]);
    const word = page?.word;
    if (typeof word !== "string" || !letter.choices.some((choice) => choice.word === word)) continue;
    const art = sanitizeArt(page?.art);
    if (art) progress.pages[letter.id] = { word, art };
  }
  return progress;
}
