/** Debug checkpoint storage. Backups encode null too, so a previously absent save restores as absent. */
import type { Storage } from "../game/save.ts";
import { SEASONS_DEBUG_KEY } from "../game/debug.ts";
import { SEASONS_SAVE_KEY, loadSeasonsSave, sanitizeSeasonsSave, type SeasonsSave } from "./save.ts";
import { CHECKPOINTS, createCheckpointSave } from "./debugCheckpoints.ts";

export const SANDBOX_KEY = "ms.debug.sandbox";
export const CHECKPOINT_ENTRY_KEY = "ms.debug.checkpoint.enter";
export const BACKUP_SEASONS_KEY = "ms.debug.backup.seasons";
export const BACKUP_SAVE_KEY = "ms.debug.backup.save";
const SAVE_KEY = "ms.save.v1";

export function sandboxActive(storage: Storage): boolean {
  return storage.getItem(SANDBOX_KEY) === "1";
}

function readBackup(storage: Storage, key: string): string | null {
  const encoded = storage.getItem(key);
  if (encoded === null) throw new Error("The debug save backup is missing.");
  const value: unknown = JSON.parse(encoded);
  if (value !== null && typeof value !== "string") throw new Error("The debug save backup is invalid.");
  return value;
}

/** Keep the original art available even after visiting an earlier checkpoint, and prefer sandbox edits. */
function artSource(storage: Storage): SeasonsSave {
  const current = loadSeasonsSave(storage);
  const raw = storage.getItem(BACKUP_SEASONS_KEY);
  if (raw === null) return current;
  const originalText = readBackup(storage, BACKUP_SEASONS_KEY);
  if (originalText === null) return current;
  const original = sanitizeSeasonsSave(JSON.parse(originalText));
  return {
    ...current,
    creations: { ...original.creations, ...current.creations },
    geography: { ...original.geography, ...current.geography },
    houses: current.houses.map((house, i) => house ?? original.houses[i]),
    weatherDrawings: { ...original.weatherDrawings, ...current.weatherDrawings },
    stories: Object.fromEntries([...new Set([...Object.keys(original.stories), ...Object.keys(current.stories)])].map((id) => [id, {
      ...original.stories[id], ...current.stories[id],
      data: { ...original.stories[id]?.data, ...current.stories[id]?.data }
    }]))
  };
}

/** All backup writes must succeed before either live save is changed. Errors leave recoverable backups. */
export function applyCheckpoint(storage: Storage, id: string): void {
  const checkpoint = CHECKPOINTS.find((entry) => entry.id === id);
  if (!checkpoint) throw new Error(`Unknown seasonal checkpoint: ${id}`);
  const save = createCheckpointSave(checkpoint, artSource(storage));
  for (const [key, backup] of [[SEASONS_SAVE_KEY, BACKUP_SEASONS_KEY], [SAVE_KEY, BACKUP_SAVE_KEY]]) {
    if (storage.getItem(backup) === null) storage.setItem(backup, JSON.stringify(storage.getItem(key)));
  }
  // Flag first: even a later storage failure must visibly retain the restore path.
  storage.setItem(SANDBOX_KEY, "1");
  storage.setItem(SEASONS_DEBUG_KEY, "1");
  storage.setItem(SEASONS_SAVE_KEY, JSON.stringify(save));
}

export function restoreCheckpointSave(storage: Storage): void {
  if (!sandboxActive(storage)) return;
  // Validate both before touching either live key.
  const seasons = readBackup(storage, BACKUP_SEASONS_KEY);
  const save = readBackup(storage, BACKUP_SAVE_KEY);
  const entries: [string, string | null][] = [[SEASONS_SAVE_KEY, seasons], [SAVE_KEY, save]];
  for (const [key, value] of entries) {
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
  }
  clearBackups(storage);
}

export function keepCheckpointSave(storage: Storage, confirm: (message: string) => boolean): boolean {
  if (!sandboxActive(storage)) return false;
  if (!confirm("Keep this sandbox save? Your original Magic Stationery and Four Seasons progress will be permanently replaced. This cannot be undone.")) return false;
  clearBackups(storage);
  return true;
}

function clearBackups(storage: Storage) {
  storage.removeItem(SANDBOX_KEY);
  storage.removeItem(BACKUP_SEASONS_KEY);
  storage.removeItem(BACKUP_SAVE_KEY);
}

/** Shared by the panel and hooks; never persist the old in-memory world after applying a checkpoint. */
export function jumpToCheckpoint(id: string): void {
  if (new URLSearchParams(window.location.search).get("debug") !== "1") return;
  applyCheckpoint(window.localStorage, id);
  window.sessionStorage.setItem(CHECKPOINT_ENTRY_KEY, "1");
  const url = new URL(window.location.href);
  url.searchParams.delete("scene");
  url.searchParams.set("go", "1");
  window.location.href = url.toString();
}

export function takeCheckpointEntry(): boolean {
  if (new URLSearchParams(window.location.search).get("debug") !== "1") return false;
  const enter = window.sessionStorage.getItem(CHECKPOINT_ENTRY_KEY) === "1";
  window.sessionStorage.removeItem(CHECKPOINT_ENTRY_KEY);
  return enter;
}
