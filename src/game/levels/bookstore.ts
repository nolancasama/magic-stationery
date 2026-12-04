import type { Game } from "../game.ts";
import { bookstoreActivity } from "./bookstoreStory.ts";

export async function runBookstore(g: Game) {
  const area = g.bookstore;
  g.scripting = true;
  g.cast.shiori.emote("wave", 1.5);
  g.focus(area.views.counter);
  await g.say("shiori", "Welcome to the Bookstore!", "ほんやへ ようこそ！");
  await g.say("shiori", "Let's make a picture book!", "えほんを つくろう！");
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(area.views.overview);
  await bookstoreActivity(g, area);
  // runVisit keeps the room open for free walking until the player leaves.
}
