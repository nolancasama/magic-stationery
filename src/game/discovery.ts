import { BED_SPOTS, SPOT_GEOMETRY, PLACES, type P2 } from "../world/areas/townLayout.ts";
import { bookstoreUnits, spotRestored } from "./postgame.ts";
import { newShops, POSTGAME_SHOPS, postGameOpen, type SaveData } from "./save.ts";
import { petsDrawn } from "./pets.ts";

export type DiscoveryState = "not-started" | "started" | "done";

export interface Discovery {
  id: "toys" | "graphics" | "pets" | "books" | "flowers" | "bus" | "bike";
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
  const unfinishedBed = BED_SPOTS.find((id) => !spotRestored(save, id));
  const [flowerX, flowerZ] = SPOT_GEOMETRY[unfinishedBed ?? BED_SPOTS[0]];
  const [bikeX, bikeZ] = SPOT_GEOMETRY.bike;
  return [
    ...POSTGAME_SHOPS.map(({ id, en, ja }) => {
      const started = id === "pets" ? petsDrawn(pg.pets).length > 0 :
        save[id].steps.length > 0 || Object.keys(save[id].designs).length > 0 ||
        Object.keys(save[id].slots).length > 0 || (id === "graphics" && !!save.graphics.sign);
      return { id, en, ja, state: status(!unfinishedShops.some((s) => s.id === id), started), at: PLACES[id].door };
    }),
    { id: "books", en: "Bookstore", ja: "ほんや", at: PLACES.books.door,
      count: `${bookstoreUnits(save).done}/${bookstoreUnits(save).total}`,
      state: status(spotRestored(save, "bookstore"), Object.values(pg.bookstore.stories).some((story) =>
        story.finished || Object.keys(story.art).length > 0 || story.pages.some((page) => page.done || page.items.length > 0 || !!page.deco))) },
    { id: "flowers", en: "Flowerbeds", ja: "かだん", at: { x: flowerX, z: flowerZ },
      state: status(!unfinishedBed, pg.flowers.designs.length > 0 || pg.flowers.beds.some((bed) => bed !== null)) },
    { id: "bus", en: "Bus Stop", ja: "バスてい", at: SPOT_GEOMETRY.busStop.bench,
      state: status(spotRestored(save, "busStop"), !!pg.bus.art) },
    { id: "bike", en: "Bicycle", ja: "じてんしゃ", at: { x: bikeX, z: bikeZ },
      state: status(spotRestored(save, "bike"), !!pg.bike.design) }
  ];
}
