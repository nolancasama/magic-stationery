/**
 * The Toy Store (2026-12-02; DESIGN_DECISIONS "Toy Store and Graphics Shop"). Placeholder until the
 * level script lands: the room is walkable and the owner greets the player.
 */
import type { Game } from "../game.ts";

export async function runToyStore(g: Game) {
  g.objective("The toy store is coming soon!", "おもちゃやは もうすぐ！");
}
