/** Word-picture book definitions contain no browser or game dependencies. */
export type PictureTarget = "free"
  | { kind: "model"; id: string; aliases?: readonly string[] }
  | { kind: "vocab" | "glyph"; id: string };

export interface WordPictureChoice {
  word: string;
  ja: string;
  /** Half-open index range in the displayed word. */
  highlight: readonly [start: number, end: number];
  target: PictureTarget;
  sentence: string;
  drawPrompt: string;
  drawPromptJa: string;
  /** Offline illustration when there is no recognition example. */
  picture: string;
}

export interface WordPicturePage {
  id: string;
  prompt: string;
  nameAudio: string;
  soundAudio?: string;
  choices: readonly WordPictureChoice[];
}

export interface WordPictureBook<Page extends WordPicturePage = WordPicturePage> {
  id: string;
  title: string;
  titleJa: string;
  range: string;
  coverColor: string;
  pages: readonly Page[];
}

const UPPER = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M", "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z"] as const;
export type LetterId = typeof UPPER[number];

type Three<T> = readonly [T, T, T];
type ChoiceSpec = {
  word: string;
  ja: string;
  picture: string;
  target: PictureTarget;
  article: "a" | "an" | "";
  drawing?: readonly [en: string, ja: string];
};

function word(word: string, ja: string, picture: string, target: PictureTarget = { kind: "model", id: word }, article: ChoiceSpec["article"] = "a", drawing?: ChoiceSpec["drawing"]): ChoiceSpec {
  return { word, ja, picture, target, article, drawing };
}

const model = (id: string, ...aliases: string[]): PictureTarget => ({ kind: "model", id, ...(aliases.length ? { aliases } : {}) });
const vocab = (id: string): PictureTarget => ({ kind: "vocab", id });
const glyph = (id: string): PictureTarget => ({ kind: "glyph", id });

const WORDS: Record<LetterId, Three<ChoiceSpec>> = {
  A: [word("apple", "りんご", "🍎", undefined, "an"), word("alligator", "ワニ", "🐊", model("crocodile"), "an"), word("ant", "あり", "🐜", "free", "an")],
  B: [word("ball", "ボール", "⚽", model("soccer ball", "basketball", "baseball")), word("bear", "くま", "🐻", model("bear", "teddy-bear")), word("banana", "バナナ", "🍌")],
  C: [word("cat", "ねこ", "🐱"), word("car", "くるま", "🚗"), word("cake", "ケーキ", "🍰")],
  D: [word("dog", "いぬ", "🐶"), word("duck", "あひる", "🦆"), word("donut", "ドーナツ", "🍩")],
  E: [word("egg", "たまご", "🥚", vocab("egg"), "an"), word("elephant", "ぞう", "🐘", undefined, "an"), word("envelope", "ふうとう", "✉️", "free", "an")],
  F: [word("fish", "さかな", "🐟"), word("frog", "かえる", "🐸"), word("flower", "はな", "🌼")],
  G: [word("grapes", "ぶどう", "🍇", undefined, ""), word("guitar", "ギター", "🎸"), word("goat", "やぎ", "🐐", "free")],
  H: [word("hat", "ぼうし", "👒"), word("house", "いえ", "🏠"), word("horse", "うま", "🐴")],
  I: [word("insect", "むし", "🐝", model("bee", "butterfly"), "an"), word("igloo", "ゆきの いえ", "🛖", "free", "an"), word("ink", "インク", "🖋️", "free", "")],
  J: [word("juice", "ジュース", "🧃", vocab("juice"), ""), word("jet", "ジェットき", "✈️", model("airplane")), word("jellyfish", "くらげ", "🪼", "free")],
  K: [word("kangaroo", "カンガルー", "🦘"), word("key", "かぎ", "🔑"), word("kite", "たこ", "🪁", "free")],
  L: [word("lion", "ライオン", "🦁"), word("leaf", "はっぱ", "🍃"), word("lollipop", "ぼうつき あめ", "🍭")],
  M: [word("monkey", "さる", "🐒"), word("moon", "つき", "🌙"), word("mouse", "ねずみ", "🐭")],
  N: [word("nest", "とりの す", "🪺", "free"), word("nose", "はな", "👃", "free"), word("nine", "きゅう", "9", glyph("9"), "", ["Draw the number 9!", "すうじの ９を かこう！"])],
  O: [word("octopus", "たこ", "🐙", undefined, "an"), word("ostrich", "ダチョウ", "🐦", "free", "an"), word("ox", "うし", "🐂", "free", "an")],
  P: [word("pig", "ぶた", "🐷"), word("pen", "ペン", "🖊️", vocab("pen")), word("penguin", "ペンギン", "🐧")],
  Q: [word("queen", "じょおう", "👸", "free"), word("quilt", "ぬのの かけぶとん", "🟪", "free"), word("quail", "うずら", "🐦", "free")],
  R: [word("rabbit", "うさぎ", "🐰"), word("rainbow", "にじ", "🌈"), word("robot", "ロボット", "🤖", "free")],
  S: [word("sun", "たいよう", "☀️"), word("snake", "へび", "🐍"), word("sandwich", "サンドイッチ", "🥪")],
  T: [word("tiger", "とら", "🐯"), word("turtle", "かめ", "🐢", model("sea turtle")), word("table", "テーブル", "🪑")],
  U: [word("umbrella", "かさ", "☂️", undefined, "an"), word("up", "うえ", "⬆️", "free", "", ["Draw an arrow pointing up!", "うえむきの やじるしを かこう！"]), word("underwear", "したぎ", "🩲", "free", "")],
  V: [word("van", "バン", "🚐", model("car", "bus")), word("violin", "バイオリン", "🎻", model("guitar")), word("vase", "かびん", "🏺", "free")],
  W: [word("watermelon", "すいか", "🍉"), word("whale", "くじら", "🐋"), word("window", "まど", "🪟", "free")],
  X: [word("box", "はこ", "📦", model("square")), word("fox", "きつね", "🦊", "free"), word("six", "ろく", "6", glyph("6"), "", ["Draw the number 6!", "すうじの ６を かこう！"])],
  Y: [word("yo-yo", "ヨーヨー", "🪀", model("circle")), word("yacht", "ヨット", "⛵", model("sailboat")), word("yak", "ヤク", "🐂", "free")],
  Z: [word("zebra", "しまうま", "🦓"), word("zipper", "ファスナー", "🤐", "free"), word("zoo", "どうぶつえん", "🦁", "free")]
};

export interface AlphabetLetter extends WordPicturePage {
  id: LetterId;
  upper: LetterId;
  lower: string;
  soundAudio: string;
  choices: Three<WordPictureChoice>;
}

export const ALPHABET_LETTERS: readonly AlphabetLetter[] = UPPER.map((upper) => {
  const lower = upper.toLowerCase();
  const spelling = upper === "Q" ? "qu" : lower;
  const makeChoice = ({ word, ja, picture, target, article, drawing }: ChoiceSpec): WordPictureChoice => {
    const start = word.indexOf(spelling);
    return {
      word, ja, picture, target,
      highlight: [start, start + spelling.length],
      sentence: `${upper} is ${upper === "X" ? "in" : "for"} ${word}.`,
      drawPrompt: drawing?.[0] ?? `Draw ${article ? `${article} ` : ""}${word}!`,
      drawPromptJa: drawing?.[1] ?? `${ja}を かこう！`
    };
  };
  const [first, second, third] = WORDS[upper];
  return { id: upper, upper, lower, prompt: `${upper} ${lower}`, nameAudio: upper, soundAudio: lower, choices: [makeChoice(first), makeChoice(second), makeChoice(third)] };
});

export function alphabetLetter(id: string): AlphabetLetter | undefined {
  return ALPHABET_LETTERS.find((page) => page.id === id);
}

export type AlphabetVolumeId = "a-g" | "h-n" | "o-t" | "u-z" | "a-z";
export interface AlphabetVolume extends WordPictureBook<AlphabetLetter> { id: AlphabetVolumeId }

function volume(id: AlphabetVolumeId, range: string, coverColor: string, start: number, end: number): AlphabetVolume {
  return { id, title: "My Alphabet Book", titleJa: "わたしの ABCの本", range, coverColor, pages: ALPHABET_LETTERS.slice(start, end) };
}

export const ALPHABET_VOLUMES: readonly AlphabetVolume[] = [
  volume("a-g", "A–G", "#b84463", 0, 7),
  volume("h-n", "H–N", "#286398", 7, 14),
  volume("o-t", "O–T", "#a8472b", 14, 20),
  volume("u-z", "U–Z", "#477a37", 20, 26)
];

export const COMPLETE_ALPHABET: AlphabetVolume = {
  id: "a-z", title: "My Complete Alphabet Book", titleJa: "ぼくの・わたしの ABCの本",
  range: "A–Z", coverColor: "#bd871d", pages: ALPHABET_LETTERS
};
