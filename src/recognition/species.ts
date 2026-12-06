import type { Ranked, Recognition } from "./recognizer.ts";

/** Only classes in the shipped sketch model. Bears share one child-facing name. */
export const SPECIES = [
  { id: "cat", en: "cat", ja: "ねこ", labels: ["cat"] },
  { id: "dog", en: "dog", ja: "いぬ", labels: ["dog"] },
  { id: "rabbit", en: "rabbit", ja: "うさぎ", labels: ["rabbit"] },
  { id: "bear", en: "bear", ja: "くま", labels: ["bear", "teddy-bear"] },
  { id: "elephant", en: "elephant", ja: "ぞう", labels: ["elephant"] },
  { id: "monkey", en: "monkey", ja: "さる", labels: ["monkey"] },
  { id: "panda", en: "panda", ja: "パンダ", labels: ["panda"] },
  { id: "penguin", en: "penguin", ja: "ペンギン", labels: ["penguin"] },
  { id: "mouse", en: "mouse", ja: "ねずみ", labels: ["mouse"] },
  { id: "pig", en: "pig", ja: "ぶた", labels: ["pig"] },
  { id: "lion", en: "lion", ja: "ライオン", labels: ["lion"] },
  { id: "tiger", en: "tiger", ja: "とら", labels: ["tiger"] },
  { id: "giraffe", en: "giraffe", ja: "きりん", labels: ["giraffe"] },
  { id: "horse", en: "horse", ja: "うま", labels: ["horse"] },
  { id: "cow", en: "cow", ja: "うし", labels: ["cow"] },
  { id: "sheep", en: "sheep", ja: "ひつじ", labels: ["sheep"] },
  { id: "frog", en: "frog", ja: "かえる", labels: ["frog"] },
  { id: "duck", en: "duck", ja: "あひる", labels: ["duck"] },
  { id: "bird", en: "bird", ja: "とり", labels: ["bird"] },
  { id: "fish", en: "fish", ja: "さかな", labels: ["fish"] },
  { id: "owl", en: "owl", ja: "ふくろう", labels: ["owl"] },
  { id: "snake", en: "snake", ja: "へび", labels: ["snake"] },
  { id: "zebra", en: "zebra", ja: "しまうま", labels: ["zebra"] },
  { id: "kangaroo", en: "kangaroo", ja: "カンガルー", labels: ["kangaroo"] },
  { id: "camel", en: "camel", ja: "らくだ", labels: ["camel"] },
  { id: "crocodile", en: "crocodile", ja: "わに", labels: ["crocodile"] },
  { id: "flamingo", en: "flamingo", ja: "フラミンゴ", labels: ["flamingo"] },
  { id: "parrot", en: "parrot", ja: "オウム", labels: ["parrot"] },
  { id: "swan", en: "swan", ja: "はくちょう", labels: ["swan"] },
  { id: "rhinoceros", en: "rhinoceros", ja: "さい", labels: ["rhinoceros"] },
  { id: "octopus", en: "octopus", ja: "たこ", labels: ["octopus"] },
  { id: "whale", en: "whale", ja: "くじら", labels: ["whale"] },
  { id: "dolphin", en: "dolphin", ja: "いるか", labels: ["dolphin"] },
  { id: "shark", en: "shark", ja: "さめ", labels: ["shark"] },
  { id: "sea-turtle", en: "sea turtle", ja: "うみがめ", labels: ["sea turtle"] },
  { id: "crab", en: "crab", ja: "かに", labels: ["crab"] },
  { id: "snail", en: "snail", ja: "かたつむり", labels: ["snail"] },
  { id: "butterfly", en: "butterfly", ja: "ちょう", labels: ["butterfly"] },
  { id: "bee", en: "bee", ja: "はち", labels: ["bee"] },
  { id: "spider", en: "spider", ja: "くも", labels: ["spider"] },
  { id: "dragon", en: "dragon", ja: "ドラゴン", labels: ["dragon"] }
] as const;

export type Species = (typeof SPECIES)[number];
export type SpeciesId = Species["id"];

const byLabel = new Map<string, SpeciesId>(SPECIES.flatMap((s) => s.labels.map((label) => [label, s.id] as const)));
const byId = new Map<string, Species>(SPECIES.map((s) => [s.id, s]));

/** Unknown/older saved ids have no invented name. */
export function speciesName(id: string | undefined): Species | undefined {
  return id === undefined ? undefined : byId.get(id);
}

export const SPECIES_POLICY = {
  // The shipped T=0.7 model's parity rabbit is .658 vs cat .219, duck .903,
  // elephant .899. Require both substantial absolute mass and a clear lead;
  // unlike the .20 animal gate, this threshold permits an unqualified name.
  clearP: 0.60,
  clearMargin: 0.25,
  // The existing forgiving policy accepts top-three animal evidence from .05.
  // Here that evidence only proposes a tap-confirmed name, never asserts it.
  confirmP: 0.05,
  animalMass: 0.20,
  maxAlternatives: 3
} as const;

export type SpeciesDecision =
  | { kind: "clear" | "confirm"; species: SpeciesId; alternatives: SpeciesId[] }
  | { kind: "none"; species: null; alternatives: SpeciesId[] };

/** Preserve the full distribution, rather than truncating to the top eight. */
export function speciesPredictions(rec: Pick<Recognition, "labels" | "probs">): Ranked[] {
  return rec.labels.map((label, i) => ({ label, p: rec.probs[i] }));
}

/** Naming only: this never changes whether the existing animal gate accepts. */
export function decideSpecies(predictions: readonly Ranked[]): SpeciesDecision {
  const mass = new Map<SpeciesId, number>();
  let nonAnimal = 0;
  for (const { label, p } of predictions) {
    if (!Number.isFinite(p) || p <= 0) continue;
    const id = byLabel.get(label);
    if (id) mass.set(id, (mass.get(id) ?? 0) + p);
    else nonAnimal = Math.max(nonAnimal, p);
  }
  const ranked = [...mass].sort((a, b) => b[1] - a[1]);
  const top = ranked[0];
  const animalMass = [...mass.values()].reduce((sum, p) => sum + p, 0);
  if (!top || top[1] < SPECIES_POLICY.confirmP ||
      (animalMass < SPECIES_POLICY.animalMass && top[1] <= nonAnimal) ||
      (nonAnimal >= 0.5 && nonAnimal >= animalMass)) {
    return { kind: "none", species: null, alternatives: [] };
  }
  const alternatives = ranked.slice(1).filter(([, p]) => p >= SPECIES_POLICY.confirmP)
    .slice(0, SPECIES_POLICY.maxAlternatives).map(([id]) => id);
  const runnerUp = Math.max(ranked[1]?.[1] ?? 0, nonAnimal);
  const kind = top[1] >= SPECIES_POLICY.clearP && top[1] - runnerUp >= SPECIES_POLICY.clearMargin ? "clear" : "confirm";
  return { kind, species: top[0], alternatives };
}
