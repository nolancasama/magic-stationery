import type { Game } from "../game.ts";

export async function runPetShop(g: Game) {
  g.scripting = true;
  g.cast.neko.emote("wave", 1.5);
  g.focus(g.petShop.views.counter);
  await g.say("neko", "Welcome to the Pet Shop!", "ペットショップへ ようこそ！");
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(g.petShop.views.overview);
  // runVisit keeps the room open for free walking until the player leaves.
}
