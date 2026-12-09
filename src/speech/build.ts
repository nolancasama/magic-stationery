import { matchesPhrase } from "./match.ts";
import { PHRASES, type Phrase } from "./phrases.ts";

/** Keep contractions and abbreviations together. The model supplies the punctuation. */
export function sentenceWords(text: string): string[] {
  return text.replace(/[’‘`]/g, "'").match(/\d{1,2}:\d{2}|[a-z0-9]+(?:[.'][a-z0-9]+)*/gi) ?? [];
}

function normalized(text: string): string {
  return sentenceWords(text).join(" ").toLowerCase().replace(/\b(?:[a-z]\.)+[a-z]\b/g, (word) => word.replaceAll(".", ""));
}

function shuffle<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

export function sentenceTiles(phrase: Phrase): string[] {
  const words = sentenceWords(phrase.en);
  const limit = words.length + 2;
  const used = new Set(words.map(normalized));
  for (const id of phrase.distractors ?? []) {
    const extra = shuffle(sentenceWords(PHRASES[id].en)).find((word) => !used.has(normalized(word)));
    if (extra) {
      words.push(extra);
      used.add(normalized(extra));
    }
    if (words.length === limit) break;
  }
  return shuffle(words);
}

export function choiceLabels(options: readonly Phrase[]): string[] {
  const sentences = options.map(({ en }) => sentenceWords(en));
  if (options.length === 1) return sentences.map((words) => words.join(" "));
  if (options.every(({ time }) => time)) return sentences.map(([, ...time]) => time.join(" "));
  return sentences.map((words, i) => {
    const others = sentences.filter((_, j) => i !== j);
    const short = words.find((word) => !others.some((other) => other.some((w) => normalized(w) === normalized(word))));
    if (short) return short;
    return words.filter((word, j) => others.some((other) => normalized(other[j] ?? "") !== normalized(word))).join(" ")
      || words.join(" ");
  });
}

const contractions: Readonly<Record<string, string>> = {
  "i'm": "i am", "it's": "it is", "you're": "you are", "don't": "do not", "can't": "cannot"
};

function timeAnswers(phrase: Phrase, model: string): string[] {
  if (!phrase.time) return [];
  const [hour, minute] = phrase.time;
  const written = `${hour}:${String(minute).padStart(2, "0")}`;
  const spoken = model.replace(/^it's /, "");
  const answers = [spoken, written];
  if (minute === 0) answers.push(spoken.replace(/ o'clock$/, ""), String(hour), `${hour} o'clock`);
  return answers.flatMap((answer) => [answer, `it's ${answer}`, `it is ${answer}`]);
}

/** Whole written answers. The speech matcher's recognition variants never become spelling rules. */
function acceptedAnswers(target: Phrase): string[] {
  const model = normalized(target.en);
  const variants = [model, ...timeAnswers(target, model)];
  const expanded = model.split(" ").map((word) => contractions[word] ?? word).join(" ");
  if (expanded !== model) variants.push(expanded);
  if (model === "here you are") variants.push("here you go");
  if (model.startsWith("i want ")) {
    const item = model.slice("i want ".length);
    variants.push(`i'd like ${item}`, `i would like ${item}`, item);
  }
  if (model.startsWith("i like ") && target.keys.length === 1) variants.push(model.slice("i like ".length));
  if (model.includes("colour")) variants.push(model.replace("colour", "color"));
  const [first, second, third] = model.split(" ");
  if (second === "please" && !third && numberValue(first) > 0) variants.push(`${numberValue(first)} please`);
  for (const answer of variants.slice()) {
    if (answer.endsWith(" please")) variants.push(answer.slice(0, -" please".length));
  }
  return variants.filter((answer) => answer === model || matchesPhrase(answer, target)
    || (expanded === answer && matchesPhrase(model, target)));
}

export interface BuildContext {
  question?: string;
  /** Other complete answers that describe the wrong thing in this scene. */
  sceneAlternatives?: readonly Phrase[];
  countNoun?: { singular: string; plural: string };
}

function countAnswer(target: Phrase, attempt: string, noun?: BuildContext["countNoun"]): boolean {
  if (!noun) return false;
  const [count] = sentenceWords(target.en).map(normalized);
  const number = numberValue(count);
  const word = number === 1 ? noun.singular : noun.plural;
  return number > 0 && [count, String(number)].some((prefix) =>
    attempt === `${prefix} ${word}` || attempt === `${prefix} ${word} please`);
}

export function judgeBuild(target: Phrase, attempt: string, context: BuildContext = {}): boolean {
  const answer = normalized(attempt);
  return acceptedAnswers(target).includes(answer) || countAnswer(target, answer, context.countNoun);
}

export type CorrectionCategory = "word-order" | "wrong-word" | "plural" | "answer-pattern" | "wrong-time" | "scene-fact" | "fallback";

export interface Correction {
  category: CorrectionCategory;
  en: string;
  ja: string;
  example: string;
  highlight: number;
}

const numbers = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const numberValue = (word: string) => /^\d+$/.test(word) ? Number(word) : numbers.indexOf(word);

function sameWords(left: string[], right: string[]): boolean {
  return left.length === right.length && left.slice().sort().join(" ") === right.slice().sort().join(" ");
}

export function diagnose(target: Phrase, attempt: string, context: BuildContext = {}): Correction {
  const example = target.en;
  const words = sentenceWords(example);
  const expected = words.map(normalized);
  const heard = sentenceWords(attempt).map(normalized);
  const correction = (category: CorrectionCategory, en: string, ja: string, highlight = 0): Correction =>
    ({ category, en, ja, example, highlight });

  for (const answer of acceptedAnswers(target)) {
    const correct = answer.split(" ");
    if (answer !== heard.join(" ") && sameWords(correct, heard)) {
      const phrase = correct.map((word, i) => word === expected[i] ? words[i] : word).join(" ");
      return { ...correction("word-order", `In English, say “${phrase}” in this order.`, "えいごでは、この じゅんばんで いうよ！"), example: phrase };
    }
  }

  for (let i = 1; i < heard.length; i++) {
    const count = numberValue(heard[i - 1]);
    if (count < 2) continue;
    const plural = context.countNoun?.singular === heard[i] ? context.countNoun.plural
      : expected.find((word) => word === heard[i] + "s" || word === heard[i] + "es"
        || (heard[i].endsWith("y") && word === heard[i].slice(0, -1) + "ies"));
    if (plural) {
      const number = numbers[count] ?? String(count);
      return {
        ...correction("plural", `After ${number}, use “${plural}”.`, `2つ いじょうの ときは ${plural} と いおう！`, 1),
        example: `${heard[i - 1]} ${plural}`
      };
    }
  }

  const question = normalized(context.question ?? "");
  if (question.startsWith("do you have ") && /^(yes|no) i (can|cannot|can't|am|am not)\b/.test(heard.join(" "))) {
    return correction("answer-pattern", "“Do you have…?” asks if you have something. Say “Yes, I do” or “No, I don't”.",
      "もっているか きかれたら、Yes, I do か No, I don't と いおう！", 2);
  }

  if (target.time) {
    const [hour, minutes] = target.time;
    const mark = minutes ? minutes / 5 : 12;
    const short = minutes ? `between ${hour} and ${hour % 12 + 1}` : `to ${hour}`;
    const shortJa = minutes ? `${hour} と ${hour % 12 + 1} の あいだ` : String(hour);
    const time = minutes ? `${minutes === 30 ? "thirty" : minutes} minutes` : "o'clock";
    return correction("wrong-time",
      `The short hand points ${short}. The long hand points to ${mark}. That means ${time}.`,
      `みじかい はりは ${shortJa}。ながい はりは ${mark}。だから ${hour}じ${minutes ? ` ${minutes}ぷん` : ""} だよ！`,
      normalized(words[1] ?? "") === heard[1] ? words.length - 1 : 1);
  }

  const oppositePossession = question.startsWith("do you have ") && (
    target.id === "yesIDo" && judgeBuild(PHRASES.noIDont, attempt)
    || target.id === "noIDont" && judgeBuild(PHRASES.yesIDo, attempt)
  );
  if (oppositePossession || context.sceneAlternatives?.some((phrase) => judgeBuild(phrase, attempt))) {
    const highlight = Math.max(0, expected.findIndex((word) => !heard.includes(word)));
    return correction("scene-fact", `Look here. In this scene, say “${example}”`, `ここを みて。「${example}」と いおう！`, highlight);
  }

  const changed = expected.flatMap((word, index) => word === heard[index] ? [] : [index]);
  if (expected.length === heard.length && changed.length === 1) {
    const [highlight] = changed;
    return correction("wrong-word", `Try “${words[highlight]}” here.`, `ここは ${words[highlight]} と いおう！`, highlight);
  }
  return correction("fallback", "Look again!", "もういちど みてみよう！");
}
