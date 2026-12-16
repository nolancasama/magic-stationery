/**
 * Goldfish scooping (kingyo sukui), 2026-12-16 (DESIGN_DECISIONS "Plan review: summer expansion"). Frozen entry
 * point; this interim version ends at once with no catch. The real game replaces the body, never the signature.
 */
import type { Game } from "../../game/game.ts";
import type { GoldfishOptions, GoldfishResult } from "./api.ts";

export async function playGoldfish(_g: Game, _options: GoldfishOptions): Promise<GoldfishResult | null> {
  return { caught: 0, broke: true };
}
