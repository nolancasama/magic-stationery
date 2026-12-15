import { BED_SPOTS, SPOT_GEOMETRY, PLACES, type P2 } from "../world/areas/townLayout.ts";
import { bookstoreStories, spotRestored } from "./postgame.ts";
import { newShops, POSTGAME_SHOPS, postGameOpen, type SaveData } from "./save.ts";

export type DiscoveryState = "not-started" | "started" | "done";

export interface Discovery {
  id: "toys" | "graphics" | "books" | "flowers" | "bus" | "cat" | "bike";
  en: string;
  ja: string;
  state: DiscoveryState;
  at: P2;
  /** A short progress count shown beside the name (the Bookstore's finished stories). */
  count?: string;
}

const status = (done: boolean, started: boolean): DiscoveryState => done ? "done" : started ? "started" : "not-started";

/** Journal and markers are projections of existing progress. */
export function discoveries(save: SaveData): Discovery[] {
  if (!postGameOpen(save)) return [];
  const pg = save.postgame;
  const unfinishedShops = newShops(save);
  const unfinishedBed = BED_SPOTS.find((id) => !spotRestored(pg, id));
  const [flowerX, flowerZ] = SPOT_GEOMETRY[unfinishedBed ?? BED_SPOTS[0]];
  const [bikeX, bikeZ] = SPOT_GEOMETRY.bike;
  const [catX, catZ, , catDepth] = SPOT_GEOMETRY.catHouse;
  return [
    ...POSTGAME_SHOPS.map(({ id, en, ja }) => {
      const shop = save[id];
      const started = shop.steps.length > 0 || Object.keys(shop.designs).length > 0 ||
        Object.keys(shop.slots).length > 0 || (id === "graphics" && !!save.graphics.sign);
      return { id, en, ja, state: status(!unfinishedShops.some((s) => s.id === id), started), at: PLACES[id].door };
    }),
    { id: "books", en: "Bookstore", ja: "ほんや", at: PLACES.books.door,
      count: `${bookstoreStories(pg).done}/${bookstoreStories(pg).total}`,
      state: status(spotRestored(pg, "bookstore"), Object.values(pg.bookstore.stories).some((story) =>
        story.finished || Object.keys(story.art).length > 0 || story.pages.some((page) => page.done || page.items.length > 0 || !!page.deco))) },
    { id: "flowers", en: "Flowerbeds", ja: "かだん", at: { x: flowerX, z: flowerZ },
      state: status(!unfinishedBed, pg.flowers.designs.length > 0 || pg.flowers.beds.some((bed) => bed !== null)) },
    { id: "bus", en: "Bus Stop", ja: "バスてい", at: SPOT_GEOMETRY.busStop.bench,
      state: status(spotRestored(pg, "busStop"), !!pg.bus.art) },
    // 2026-12-15: her house is the Pet Shop from the start; the secret is the missing cat itself.
    { id: "cat", en: "Mrs. Neko’s Cat", ja: "ねこさんの ねこ", at: { x: catX, z: catZ + catDepth / 2 },
      state: status(spotRestored(pg, "catHouse"), !!pg.cat.art) },
    { id: "bike", en: "Bicycle", ja: "じてんしゃ", at: { x: bikeX, z: bikeZ },
      state: status(spotRestored(pg, "bike"), !!pg.bike.design) }
  ];
}
