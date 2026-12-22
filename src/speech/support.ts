import type { PhraseId } from "./phrases.ts";
import { sentenceWords } from "./build.ts";

export type SupportUsed = "full" | "partial" | "none";
export type PhrasePractice = Record<SupportUsed, number>;
export type SpeakingLevel = "learn" | "practice" | "remember";

export interface SpeakingSupport {
  goal?: { en: string; ja: string };
  frame?: string;
}

const like = (word: string, ja: string): SpeakingSupport => ({
  goal: { en: `Say you like ${word}!`, ja: `${ja}が すきだと つたえよう！` }, frame: "I like ___."
});
const want = (word: string, ja: string): SpeakingSupport => ({
  goal: { en: `Ask for ${word}!`, ja: `${ja}が ほしいと つたえよう！` }, frame: "I want ___, please."
});
const give = (line: string, ja: string, frame: string): SpeakingSupport => ({
  goal: { en: `Say: ${line}`, ja }, frame
});
const tellTime = (frame: string): SpeakingSupport => ({
  goal: { en: "Look at the clock and tell the time!", ja: "とけいを みて、なんじか つたえよう！" }, frame
});

export const PHRASE_SUPPORT: Partial<Record<PhraseId, SpeakingSupport>> = {
  doYouHavePen: { goal: { en: "Ask for a pen!", ja: "ペンが あるか きいてみよう！" }, frame: "Do you have a ___?" },
  doYouHavePencil: { goal: { en: "Ask for a pencil!", ja: "えんぴつが あるか きいてみよう！" }, frame: "Do you have a ___?" },
  thisIsForYou: give("This is for you.", "これを どうぞ。", "This is for ___."),
  hereYouAre: give("Here you are!", "はい、どうぞ！", "Here you ___."),
  yesHereYouAre: give("Yes, I do. Here you are.", "はい、もっています。どうぞ。", "Yes, I do. Here you ___."),
  whatTimeIsIt: { goal: { en: "Ask what time it is!", ja: "なんじか きいてみよう！" }, frame: "What ___ is it?" },
  itsSeven: tellTime("It's ___ o'clock."),
  itsEight: tellTime("It's ___ o'clock."),
  itsEightThirty: tellTime("It's ___ ___."),
  wantApples: want("apples", "りんご"),
  wantOranges: want("oranges", "オレンジ"),
  wantTomatoes: want("tomatoes", "トマト"),
  wantCarrots: want("carrots", "にんじん"),
  wantEggs: want("eggs", "たまご"),
  iLikeRed: like("red", "あか"),
  iLikeElephants: like("elephants", "ぞう"),
  iLikeMonkeys: like("monkeys", "さる"),
  iLikePandas: like("pandas", "パンダ"),
  iLikePenguins: like("penguins", "ペンギン"),
  iLikeDogs: like("dogs", "いぬ"),
  iLikeCats: like("cats", "ねこ"),
  iLikeBirds: like("birds", "とり"),
  iLikeSnakes: like("snakes", "へび"),
  iLikeApples: like("apples", "りんご"),
  iLikeSoccer: like("soccer", "サッカー"),
  iLikeBasketball: like("basketball", "バスケットボール"),
  iLikeBadminton: like("badminton", "バドミントン"),
  iLikeBaseball: like("baseball", "やきゅう"),
  iLikeEnglish: like("English", "えいご"),
  iLikeMath: like("math", "さんすう"),
  iLikePE: like("P.E.", "たいいく")
};

export function speakingLevel(record: PhrasePractice | undefined, support: SpeakingSupport, model?: boolean): SpeakingLevel {
  const completions = record ? record.full + record.partial + record.none : 0;
  if (model || !completions) return "learn";
  return completions >= 2 && support.goal && support.frame ? "remember" : "practice";
}

export function starter(model: string, support: SpeakingSupport): string {
  if (support.frame) return support.frame;
  const words = sentenceWords(model);
  if (words.length === 1) return words[0][0] + "___";
  return words.slice(0, words.length > 3 ? 2 : 1).join(" ") + " ___";
}

/**
 * True when `shown` contains the whole of `sentence` (word for word, ignoring case and
 * punctuation): the rule for offering 🔊 beside text the child can read and then say.
 */
export function showsWholeSentence(shown: string | undefined, sentence: string): boolean {
  if (!shown) return false;
  const words = (text: string) => ` ${sentenceWords(text).join(" ").toLowerCase()} `;
  const target = words(sentence);
  return target.trim().length > 0 && words(shown).includes(target);
}
