import { BED_COUNT, bookstoreUnits } from "./postgame.ts";
import { PET_IDS, petsDrawn } from "./pets.ts";
import { SLOT_KEYS, graphicsUnits, gymUnits, marketUnits, schoolUnits, toyUnits, zooUnits, type SaveData } from "./save.ts";

/** Unique persistent objectives; revisiting or redesigning an item does not add a unit. */
export function worldRestoration(save: SaveData): { done: number; total: number; percent: number } {
  const pg = save.postgame;
  const units = [
    { done: SLOT_KEYS.filter((key) => save.store.slots[key]).length, total: SLOT_KEYS.length },
    schoolUnits(save), zooUnits(save), marketUnits(save), gymUnits(save),
    toyUnits(save), graphicsUnits(save), bookstoreUnits(save),
    { done: petsDrawn(pg.pets).length, total: PET_IDS.length },
    { done: pg.flowers.beds.filter((bed) => bed !== null).length, total: BED_COUNT },
    { done: Number(pg.bus.restored) + Number(pg.bike.restored), total: 2 }
  ];
  const done = units.reduce((sum, unit) => sum + unit.done, 0);
  const total = units.reduce((sum, unit) => sum + unit.total, 0);
  return { done, total, percent: Math.round(done * 100 / total) };
}
