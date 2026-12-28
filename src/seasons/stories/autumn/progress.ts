/**
 * Autumn story progress (2026-12-28, DESIGN_DECISIONS "Plan review: autumn expansion — Waterfall Valley"). Kept free
 * of three.js and story code: the save module (loaded by the browser specs in Node) sanitizes stages through it.
 *
 * arrival → Ren notices something missing in the mountains ("Let's go to the mountains!")
 * trail → up the trail from the lake's north shore into Waterfall Valley; Ren waits at the dry basin
 * waterfall → "What's missing?" "A waterfall!" — the child draws it on the cliff; the restoration cinematic
 * harvest → back in town, three residents ask for autumn produce: draw, grow, pick and hand it over
 * clothes → "It's cold!" Emi wants a scarf; the child designs it at the clothes stall and everyone wears one
 * finale → an autumn gathering in the restored valley, then winter is on its way
 * complete → free play: the valley, leaves, harvest and scarves stay
 */
import type { Season } from "../../calendar.ts";
import type { StoryProgress } from "../types.ts";

export const AUTUMN_STAGES = ["arrival", "trail", "waterfall", "harvest", "clothes", "finale", "complete"] as const;
export type AutumnStage = typeof AUTUMN_STAGES[number];

/** Residents borrowed from earlier seasons (house-lot ids and the farmer), and autumn's own clothes-stall keeper. */
export const EMI = "house-lot-1";
export const REN = "house-lot-2";
export const HARU = "spring-farmer";
export const MOMO = "autumn-momo";

/**
 * Autumn produce (2026-12-28): each is drawn once, saved as `autumn-<id>`, grown at the farm and picked by hand.
 * Chestnuts from the plan are valley scenery (burrs under the chestnut tree by the pavilion), not a fourth order.
 */
export const PRODUCE = ["apple", "sweetPotato", "pumpkin"] as const;
export type Produce = typeof PRODUCE[number];
export const produceKey = (id: Produce) => `autumn-${id === "sweetPotato" ? "sweet-potato" : id}`;
export const PRODUCE_WORDS: Record<Produce, { one: string; many: string; ja: string; draw: [string, string] }> = {
  apple: { one: "apple", many: "apples", ja: "りんご", draw: ["Draw an apple!", "りんごを かこう！"] },
  sweetPotato: { one: "sweet potato", many: "sweet potatoes", ja: "さつまいも", draw: ["Draw a sweet potato!", "さつまいもを かこう！"] },
  pumpkin: { one: "pumpkin", many: "pumpkins", ja: "かぼちゃ", draw: ["Draw a pumpkin!", "かぼちゃを かこう！"] }
};

/** The story's three harvest requests, in order: who asks, for what, and how many. */
export const HARVEST_ORDERS: readonly { who: string; produce: Produce; count: 1 | 2 | 3 | 4 | 5 }[] = [
  { who: EMI, produce: "apple", count: 3 },
  { who: REN, produce: "sweetPotato", count: 2 },
  { who: HARU, produce: "pumpkin", count: 1 }
];

export function autumnStage(progress?: StoryProgress): AutumnStage {
  return AUTUMN_STAGES.find((stage) => stage === progress?.stage) ?? "arrival";
}

export function atLeastAutumn(stage: AutumnStage, checkpoint: AutumnStage) {
  return AUTUMN_STAGES.indexOf(stage) >= AUTUMN_STAGES.indexOf(checkpoint);
}

export function nextAutumnStage(stage: AutumnStage): AutumnStage {
  return AUTUMN_STAGES[AUTUMN_STAGES.indexOf(stage) + 1] ?? "complete";
}

/** Autumn's story opens once the summer festival is over (its finale completes summer). */
export function autumnAvailable(season: Season, save: { stories: Record<string, StoryProgress | undefined> }) {
  return season === "autumn" && save.stories.summer?.done === true;
}

/** Spring's residents keep their autumn routines through this story while it is available. */
export function autumnBorrowedResident(season: Season, save: { stories: Record<string, StoryProgress | undefined>; houses: unknown[] }, id: string) {
  return autumnAvailable(season, save) && (id === HARU || id === EMI || id === REN
    || (id === "house-lot-3" && !!save.houses[2]) || (id === "house-lot-4" && !!save.houses[3]));
}

/** The valley trail is open in autumn once Ren has suggested the mountains (and stays open after the story). */
export function valleyOpen(season: Season, progress?: StoryProgress) {
  return season === "autumn" && atLeastAutumn(autumnStage(progress), "trail");
}

/** Harvest orders handed over so far (story data `delivered`: produce ids). */
export function delivered(progress?: StoryProgress): Produce[] {
  const raw = progress?.data?.delivered;
  return Array.isArray(raw) ? PRODUCE.filter((id) => raw.includes(id)) : [];
}
