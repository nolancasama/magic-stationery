import type { Game } from "../../../game/game.ts";
import type { Character } from "../../../world/characters.ts";
import type { SeasonsSave } from "../../save.ts";
import { savedScarfLook } from "../../town.ts";
import type { SlopeKind, SlopeLevel, SlopeRunOptions } from "../../winter/api.ts";
import { playSlopeRun } from "../../winter/slope/index.ts";
import { EMI, KAI, REN, WINTER_ART } from "./progress.ts";

/** The story, replay menu and debug camera all use the same gear and companions. */
export async function winterRun(g: Game, save: SeasonsSave, resident: (id: string) => Character,
  kind: SlopeKind, level: SlopeLevel, beforeStart?: SlopeRunOptions["beforeStart"]) {
  const seasons = g.seasons!;
  const ski = kind === "ski";
  const riders = ski ? [[KAI, "Kai"]] : [[EMI, "Emi"], [REN, "Ren"]];
  const companions = riders.map(([id, name]) => ({ id, name, look: resident(id).look }));
  const art = save.creations;
  const wasActive = seasons.cutawayActive;
  seasons.cutawayActive = true;
  g.dialogue.hide();
  g.engine.setLensShift(0);
  try {
    return await playSlopeRun(g, {
      kind, level, lift: ski, companions, beforeStart, player: g.player.look,
      mountain: art[WINTER_ART.mountain] ?? null, liftChair: art[WINTER_ART.liftChair] ?? null,
      gear: art[ski ? WINTER_ART.skis : WINTER_ART.sled] ?? null, scarf: savedScarfLook(save)
    });
  } finally {
    seasons.cutawayActive = wasActive;
  }
}
