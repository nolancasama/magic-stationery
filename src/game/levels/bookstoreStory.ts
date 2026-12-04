import type { BookstoreArea } from "../../world/areas/bookstore.ts";
import type { Game } from "../game.ts";

/** The picture-book activity plugs in here. */
export async function bookstoreActivity(_g: Game, _area: BookstoreArea): Promise<void> {}
