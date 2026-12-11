/**
 * What a drawing means for the task at hand. Forgiving by design:
 * - ambiguous drawings that could be the target are accepted;
 * - a confident drawing of some other fun thing is a "surprise" (it appears
 *   and plays, but does not complete the task);
 * - scribbles, plain shapes and near-empty canvases are "unclear";
 * Explicit assistance is handled by the task loop, separately from recognition.
 */
import type { Recognition } from "./recognizer.ts";
import { longThinScore, ovalScore, roundScore } from "./shapeRules.ts";
import { SHAPE_LABELS, WORDS, type TargetId, type Word } from "./vocab.ts";
import { decideSpecies, speciesName, speciesPredictions } from "./species.ts";

export type Verdict =
  | { kind: "accept"; how: "model" | "rule"; score: number }
  | { kind: "surprise"; label: string; p: number }
  | { kind: "unclear"; reason: "tooLittle" | "shape" | "unsure"; best: string | null; countsAsMiss: boolean };

export const POLICY = {
  /** Below this much ink (canvas px) or this size, the drawing has not started: no miss. */
  minInk: 60,
  minSize: 26,
  /** Weighted target probability that accepts outright. */
  acceptScore: 0.2,
  /** A strong alias in the top three accepts from this lower score. */
  top3Score: 0.05,
  /** A confident other thing becomes a surprise from this probability. */
  surpriseP: 0.38,
  /** Shape rule score that accepts. */
  ruleAccept: 0.55
};

export interface JudgeOptions {
  /** Labels that can appear as a surprise (default: every non-shape label). */
  canSurprise?: (label: string) => boolean;
  /** Postgame checks (2026-12-04): never accept on misses alone; the outline hint helps instead. */
  strict?: boolean;
}

/** Sum of the model's probabilities for labels that count as the word. */
export function targetScore(rec: Recognition, target: TargetId): number {
  return weightedScore(rec, WORDS[target].accepts);
}

function weightedScore(rec: Recognition, accepts: Word["accepts"]): number {
  let s = 0;
  rec.labels.forEach((label, i) => {
    const w = accepts[label];
    if (w) s += w * rec.probs[i];
  });
  return s;
}

export function ruleScore(rec: Recognition, target: TargetId): number {
  return shapeScore(rec, WORDS[target].rule);
}

function shapeScore(rec: Recognition, rule: Word["rule"]): number {
  if (rule === "longThin") return longThinScore(rec.features);
  if (rule === "round") return roundScore(rec.features);
  if (rule === "oval") return ovalScore(rec.features);
  return 0;
}

export function judge(rec: Recognition, target: TargetId, opts: JudgeOptions = {}): Verdict {
  return judgeWord(rec, WORDS[target], opts);
}

export function judgeWord(rec: Recognition, word: Pick<Word, "accepts" | "rule">, opts: JudgeOptions = {}): Verdict {
  const best = rec.ranked[0] ?? null;
  if (rec.ink < POLICY.minInk || rec.size < POLICY.minSize) {
    return { kind: "unclear", reason: "tooLittle", best: null, countsAsMiss: false };
  }
  const { accepts } = word;
  const score = weightedScore(rec, accepts);
  const rule = shapeScore(rec, word.rule);
  if (rule >= POLICY.ruleAccept) return { kind: "accept", how: "rule", score: Math.max(rule, score) };
  const strongInTop3 = rec.ranked.slice(0, 3).some((r) => (accepts[r.label] ?? 0) >= 0.7);
  const topIsTarget = best !== null && (accepts[best.label] ?? 0) >= 0.7;
  if (topIsTarget || score >= POLICY.acceptScore || (strongInTop3 && score >= POLICY.top3Score)) {
    return { kind: "accept", how: "model", score };
  }
  const canSurprise = opts.canSurprise ?? (() => true);
  if (best && !SHAPE_LABELS.has(best.label) && best.p >= POLICY.surpriseP && canSurprise(best.label)) {
    return { kind: "surprise", label: best.label, p: best.p };
  }
  if (best && SHAPE_LABELS.has(best.label) && best.p >= 0.3) {
    return { kind: "unclear", reason: "shape", best: best.label, countsAsMiss: true };
  }
  return { kind: "unclear", reason: "unsure", best: best && best.p >= 0.2 ? best.label : null, countsAsMiss: true };
}

/** A live guess worth showing while the child draws (null = say nothing yet). */
export function liveGuess(rec: Recognition, target: TargetId | null): { label: string; isTarget: boolean } | null {
  if (rec.ink < POLICY.minInk * 0.8) return null;
  if (target === "animal") {
    const decision = decideSpecies(speciesPredictions(rec));
    // An uncertain name waits for the child's tap after the animal gate accepts.
    return decision.kind === "clear" ? { label: speciesName(decision.species)!.en, isTarget: false } : null;
  }
  if (target) {
    const score = targetScore(rec, target);
    if (score >= 0.35 || ruleScore(rec, target) >= POLICY.ruleAccept) return { label: target, isTarget: true };
  }
  const best = rec.ranked[0];
  if (!best || best.p < 0.3 || SHAPE_LABELS.has(best.label)) return null;
  return { label: best.label, isTarget: false };
}
