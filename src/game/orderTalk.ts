/**
 * Customer orders as structured information (2026-12-02 overhaul). A customer opens with a
 * general request, or names the product; the child asks only about what is still missing, and each
 * answer gives exactly that detail. No line repeats the whole order ("I want a red car with an
 * apple!" followed by "What do you want?" and the same sentence again was the bug this replaces).
 *
 * The questions come from the order, not from a script: `exchanges()` walks the details in a fixed,
 * natural order (product, colour, picture) and skips any the customer already gave.
 */
import type { PhraseId } from "../speech/phrases.ts";
import type { Game, NpcId } from "./game.ts";

export type Line = readonly [en: string, ja: string];
export type Detail = "product" | "colour" | "picture";
export const DETAIL_ORDER: readonly Detail[] = ["product", "colour", "picture"];

export interface OrderTalk {
  /** The customer's first line after "Hello!". */
  opening: Line;
  /** Details the opening already gives (never asked for). */
  opens: readonly Detail[];
  /** The opening is a question the child answers first ("Do you have a bag?" → "Yes, I do."). */
  reply?: { phrase: PhraseId; help: string };
  product: Line;
  colour?: Line;
  picture: Line;
  /** The picture question, when "What picture…?" is not the natural one (a stuffed animal). */
  pictureQuestion?: PhraseId;
}

export interface Exchange {
  detail: Detail;
  question: PhraseId;
  answer: Line;
  help: string;
}

const QUESTION: Record<Detail, PhraseId> = {
  product: "whatDoYouWant", colour: "whatColourDoYouWant", picture: "whatPictureDoYouWant"
};

const HELP: Partial<Record<PhraseId, string>> = {
  whatDoYouWant: "なにが ほしいか きこう：「What do you want?」",
  whatColourDoYouWant: "いろを きこう：「What colour do you want?」",
  whatPictureDoYouWant: "どんな えか きこう：「What picture do you want?」",
  whatAnimalDoYouWant: "どの どうぶつか きこう：「What animal do you want?」"
};

/** The next detail still unknown, or null when the order is complete. */
export function nextDetail(talk: OrderTalk, known: ReadonlySet<Detail>): Detail | null {
  for (const detail of DETAIL_ORDER) {
    if (detail === "colour" && !talk.colour) continue;
    if (!known.has(detail)) return detail;
  }
  return null;
}

/** The questions the child asks, in order, each with the answer that reveals that one detail. */
export function exchanges(talk: OrderTalk): Exchange[] {
  const known = new Set<Detail>(talk.opens);
  const out: Exchange[] = [];
  for (let detail = nextDetail(talk, known); detail; detail = nextDetail(talk, known)) {
    const question = detail === "picture" ? talk.pictureQuestion ?? QUESTION.picture : QUESTION[detail];
    out.push({ detail, question, answer: talk[detail]!, help: HELP[question] ?? "" });
    known.add(detail);
  }
  return out;
}

/**
 * Play the conversation: the customer's opening, then each question the child asks (speech, or
 * the tap cards when the mic is off) and the customer's answer. `onDetail` runs after an answer
 * (the toy store opens its colour chooser after "Red, please!").
 */
export async function talkOrder(g: Game, who: NpcId, talk: OrderTalk) {
  await g.say(who, "Hello!", "こんにちは！");
  await g.say(who, ...talk.opening);
  let last = talk.opening;
  if (talk.reply) {
    await g.ask({ kind: "command", options: [talk.reply.phrase], question: { who, en: last[0], ja: last[1] }, help: talk.reply.help });
  }
  for (const step of exchanges(talk)) {
    await g.ask({ kind: "command", options: [step.question], question: { who, en: last[0], ja: last[1] }, help: step.help });
    await g.say(who, ...step.answer);
    last = step.answer;
  }
}
