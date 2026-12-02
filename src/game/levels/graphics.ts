/**
 * The Graphics Shop (2026-12-02; DESIGN_DECISIONS "Toy Store and Graphics Shop"). Placeholder until the
 * level script lands: the room is walkable and the owner greets the player.
 */
import type { Game } from "../game.ts";

export async function runGraphics(g: Game) {
  g.objective("The graphics shop is coming soon!", "グラフィックショップは もうすぐ！");
}
