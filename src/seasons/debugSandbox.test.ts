import { describe, expect, it } from "vitest";
import type { Storage } from "../game/save.ts";
import { seasonsDefaults, SEASONS_SAVE_KEY } from "./save.ts";
import { applyCheckpoint, BACKUP_SAVE_KEY, BACKUP_SEASONS_KEY, keepCheckpointSave, restoreCheckpointSave, sandboxActive } from "./debugSandbox.ts";
import { CHECKPOINTS } from "./debugCheckpoints.ts";

function fixture() {
  const items = new Map<string, string>();
  const storage: Storage = {
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => { items.set(key, value); },
    removeItem: (key) => { items.delete(key); }
  };
  return { items, storage };
}

describe("checkpoint sandbox backups", () => {
  it("backs up both raw saves once across jumps and restores them exactly", () => {
    const { storage } = fixture();
    const original = JSON.stringify(seasonsDefaults(1));
    storage.setItem(SEASONS_SAVE_KEY, original);
    storage.setItem("ms.save.v1", "original game save");
    applyCheckpoint(storage, CHECKPOINTS[0].id);
    expect(sandboxActive(storage)).toBe(true);
    storage.setItem("ms.save.v1", "sandbox game save");
    applyCheckpoint(storage, CHECKPOINTS.at(-1)!.id);
    expect(JSON.parse(storage.getItem(BACKUP_SEASONS_KEY)!)).toBe(original);
    expect(JSON.parse(storage.getItem(BACKUP_SAVE_KEY)!)).toBe("original game save");
    restoreCheckpointSave(storage);
    expect(storage.getItem(SEASONS_SAVE_KEY)).toBe(original);
    expect(storage.getItem("ms.save.v1")).toBe("original game save");
    expect(sandboxActive(storage)).toBe(false);
    expect(storage.getItem(BACKUP_SEASONS_KEY)).toBeNull();
  });

  it("restores a fresh player's absent saves as absent", () => {
    const { storage } = fixture();
    applyCheckpoint(storage, CHECKPOINTS[0].id);
    storage.setItem("ms.save.v1", "sandbox");
    restoreCheckpointSave(storage);
    expect(storage.getItem(SEASONS_SAVE_KEY)).toBeNull();
    expect(storage.getItem("ms.save.v1")).toBeNull();
  });

  it("keeps backups on cancelled confirmation and only discards them after explicit confirmation", () => {
    const { storage } = fixture();
    applyCheckpoint(storage, CHECKPOINTS[0].id);
    const live = storage.getItem(SEASONS_SAVE_KEY);
    expect(keepCheckpointSave(storage, (message) => {
      expect(message).toContain("permanently replaced");
      return false;
    })).toBe(false);
    expect(sandboxActive(storage)).toBe(true);
    expect(storage.getItem(BACKUP_SAVE_KEY)).not.toBeNull();
    expect(keepCheckpointSave(storage, () => true)).toBe(true);
    expect(sandboxActive(storage)).toBe(false);
    expect(storage.getItem(BACKUP_SAVE_KEY)).toBeNull();
    expect(storage.getItem(SEASONS_SAVE_KEY)).toBe(live);
  });

  it("does not mutate live saves when a backup cannot be written", () => {
    const { storage } = fixture();
    storage.setItem(SEASONS_SAVE_KEY, JSON.stringify(seasonsDefaults(1)));
    const live = storage.getItem(SEASONS_SAVE_KEY);
    const failing: Storage = { ...storage, setItem(key, value) {
      if (key === BACKUP_SAVE_KEY) throw new Error("storage full");
      storage.setItem(key, value);
    } };
    expect(() => applyCheckpoint(failing, CHECKPOINTS[0].id)).toThrow("storage full");
    expect(storage.getItem(SEASONS_SAVE_KEY)).toBe(live);
    expect(sandboxActive(storage)).toBe(false);
  });

  it("rejects unknown checkpoints before backing up or changing anything", () => {
    const { storage, items } = fixture();
    expect(() => applyCheckpoint(storage, "missing")).toThrow("Unknown seasonal checkpoint");
    expect(items.size).toBe(0);
  });
});
