/**
 * The five places of the town and their level scripts. A level = an area scene
 * (world/areas/*) + a script built from the shared Game helpers. Places without
 * a script are shown in the town as "Coming soon" (SPEC.md §5 has their design).
 * Order: the shop (mandatory start) → the classroom, zoo, supermarket and gym in
 * any order → the sports festival at the gym (mandatory ending) → the optional shops.
 */
import type { PlaceId } from "../../world/areas/town.ts";
import type { Game } from "../game.ts";
import { middleOpen, petShopOpen, postGameOpen, type SaveData } from "../save.ts";
import { runGym } from "./gym.ts";
import { runMarket } from "./market.ts";
import { runSchool } from "./school.ts";
import { runZoo } from "./zoo.ts";
import { runStore } from "./store.ts";
import { runToyStore } from "./toyStore.ts";
import { runGraphics } from "./graphics.ts";
import { runBookstore } from "./bookstore.ts";
import { runPetShop } from "./petShop.ts";

export interface LevelDef {
  place: PlaceId;
  /** MEXT Let's Try! 2 focus. */
  focus: string;
  run?: (g: Game) => Promise<void>;
  /** Open once this is true. Level 1 comes first (the magic pen); then the four main places are
   *  open, in any order. The gym's last step, the sports festival, waits for them (`festivalOpen`); it opens the
   *  optional shops (`postGameOpen`). */
  open?: (s: SaveData) => boolean;
}

export const LEVELS: Record<PlaceId, LevelDef> = {
  store: { place: "store", focus: "Do you have a ...? Yes, I do. / No, I don't. Stationery, colours.", run: runStore },
  school: {
    place: "school",
    focus: "Good morning. What time is it? It's eight o'clock. Numbers, lowercase letters.",
    run: runSchool,
    open: middleOpen
  },
  zoo: {
    place: "zoo",
    focus: "Hello. Do you like ...? Yes, I do. / No, I don't. What animal do you like? I like ...",
    run: runZoo,
    open: middleOpen
  },
  market: {
    place: "market",
    focus: "What do you want? I want ___, please. How many? ___, please. Here you are. Fruit, vegetables, numbers, colours.",
    run: runMarket,
    open: middleOpen
  },
  gym: {
    place: "gym",
    focus: "Let's play soccer! Yes, let's! Do you like soccer? What sport do you like? I like ___. Sports equipment, physics.",
    run: runGym,
    open: middleOpen
  },
  toys: {
    place: "toys",
    focus: "I want a ... with a ... What colour do you want? Can it fly? Yes, it can. Let's play! Here you are.",
    run: runToyStore,
    open: postGameOpen
  },
  graphics: {
    place: "graphics",
    focus: "What is your shop's name? I want a ... with a ... Do you have a ...? What colour? Letters A-Z. Here you are.",
    run: runGraphics,
    open: postGameOpen
  },
  books: {
    place: "books",
    focus: "Welcome to the Bookstore! Let's make a picture book!",
    run: runBookstore,
    open: postGameOpen
  },
  pets: {
    place: "pets",
    focus: "What animal do you like? I like dogs. Can you draw a dog? Yes, I can.",
    run: runPetShop,
    open: petShopOpen
  }
};

export function isBuilt(id: PlaceId): boolean {
  return !!LEVELS[id].run;
}

export function isOpen(id: PlaceId, s: SaveData): boolean {
  return isBuilt(id) && (LEVELS[id].open?.(s) ?? true);
}
