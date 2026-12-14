import type { Game } from "../game.ts";

export async function runPetShop(g: Game) {
  g.scripting = true;
  await g.petShopActivity.welcome();
  // runVisit keeps the room open for free walking until the player leaves.
}
