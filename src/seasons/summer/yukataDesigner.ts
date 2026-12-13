/**
 * The yukata designer (2026-12-13; DESIGN_DECISIONS "Plan review: Four Seasons summer"): a 2D overlay on the fixed
 * front-view template (YUKATA_TEMPLATE). Frozen entry point: `designYukata`.
 *
 * INTERIM STUB: returns a simple default design at once. The designer slice replaces the body, not the signature.
 */
import type { Game } from "../../game/game.ts";
import { YUKATA_TEMPLATE, type YukataDesign } from "./api.ts";

export interface YukataDesignerOptions {
  /** A previous design to start from (revision). */
  initial?: YukataDesign | null;
}

/** Opens the designer; resolves with the child's design, or null when they close it. */
export async function designYukata(_g: Game, options: YukataDesignerOptions = {}): Promise<YukataDesign | null> {
  if (options.initial) return options.initial;
  const { body } = YUKATA_TEMPLATE;
  const dots: number[] = [];
  return {
    v: 1, base: "#3f5fa8", obi: "#e0a33a",
    art: { w: YUKATA_TEMPLATE.w, h: YUKATA_TEMPLATE.h, lw: 9, strokes: [
      { c: "#ffffff", p: [body.x + 40, body.y + 340, body.x + 60, body.y + 360, body.x + 40, body.y + 380, ...dots] }
    ] }
  };
}
