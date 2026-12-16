/**
 * The fireworks launch panel, 2026-12-16 (DESIGN_DECISIONS "Plan review: summer expansion"). Frozen entry point;
 * this interim version launches the first design once and closes. The real panel replaces the body, never the
 * signature.
 */
import type { Game } from "../../game/game.ts";
import type { LaunchPanelOptions, LaunchPanelResult } from "./api.ts";

export async function openLaunchPanel(_g: Game, options: LaunchPanelOptions): Promise<LaunchPanelResult> {
  if (!options.designs.length) return { launches: 0 };
  options.launch(0);
  return { launches: 1 };
}
