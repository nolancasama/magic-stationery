/**
 * The game's words and how a drawing counts as each of them.
 *
 * A game word is not always a Quick, Draw! category: "schoolbag" is drawn as
 * the dataset's "backpack", "notebook" as a "book", and "ruler" is not in the
 * dataset at all (a geometric rule recognises it). `accepts` weights say how
 * much each model label counts towards the word (1 = it is that thing).
 */
import { SPECIES } from "./species.ts";

/** Words that fill a display slot (each has a 3D model and a display fit). */
export type WordId =
  | "pen"
  | "pencil"
  | "eraser"
  | "scissors"
  | "notebook"
  | "book"
  | "crayon"
  | "ruler"
  | "schoolbag"
  | "desk"
  | "chair"
  | "elephant"
  | "monkey"
  | "panda"
  | "penguin"
  | "banana"
  | "bamboo"
  | "apple"
  | "orange"
  | "tomato"
  | "carrot"
  | "egg"
  | "milk"
  | "soccerBall"
  | "basketball"
  | "hoop"
  | "racket"
  | "bat";
/** Postgame drawing checks (2026-12-04): recognised, then shown as the child's own art only. */
export type PostgameWordId = "cat" | "rabbit" | "balloon" | "tree" | "bird" | "animal" | "dog" | "snake";
/** Anything a drawing can be checked against. */
export type TargetId = WordId | PostgameWordId | "sun" | "cloud" | "snowflake" | "lightning" | "rainbow" | "mountain" | "house" | "sandwich" | "strawberry" | "juice";

export interface Word {
  id: TargetId;
  en: string;
  plural: string;
  /** "a" / "an" for "a pencil", "an eraser". */
  article: "a" | "an";
  ja: string;
  /** Model label -> weight towards this word. */
  accepts: Record<string, number>;
  /** A geometric rule that also recognises the word (for words the dataset lacks). */
  rule?: ShapeRule;
}

/** longThin: ruler, bamboo. round: an orange or a tomato (the crayon tells them apart). oval: an egg. */
export type ShapeRule = "longThin" | "round" | "oval";

export const WORDS: Record<TargetId, Word> = {
  pen: { id: "pen", en: "pen", plural: "pens", article: "a", ja: "ペン", accepts: { marker: 1, pencil: 0.9, crayon: 0.7, paintbrush: 0.6 } },
  pencil: { id: "pencil", en: "pencil", plural: "pencils", article: "a", ja: "えんぴつ", accepts: { pencil: 1, crayon: 0.8, marker: 0.8, paintbrush: 0.5 } },
  eraser: { id: "eraser", en: "eraser", plural: "erasers", article: "an", ja: "けしゴム", accepts: { eraser: 1, square: 0.7, calendar: 0.3, book: 0.3 } },
  scissors: { id: "scissors", en: "scissors", plural: "scissors", article: "a", ja: "はさみ", accepts: { scissors: 1, eyeglasses: 0.5 } },
  notebook: { id: "notebook", en: "notebook", plural: "notebooks", article: "a", ja: "ノート", accepts: { book: 1, calendar: 0.7, square: 0.5, laptop: 0.3 } },
  book: { id: "book", en: "book", plural: "books", article: "a", ja: "ほん", accepts: { book: 1, calendar: 0.4, laptop: 0.4, square: 0.4 } },
  crayon: { id: "crayon", en: "crayon", plural: "crayons", article: "a", ja: "クレヨン", accepts: { crayon: 1, pencil: 0.9, marker: 0.9, paintbrush: 0.5 } },
  ruler: { id: "ruler", en: "ruler", plural: "rulers", article: "a", ja: "じょうぎ", accepts: { line: 0.8, pencil: 0.3, marker: 0.3 }, rule: "longThin" },
  schoolbag: { id: "schoolbag", en: "schoolbag", plural: "schoolbags", article: "a", ja: "ランドセル", accepts: { backpack: 1, basket: 0.3, square: 0.3 } },
  // The dataset has no "desk": a table is a desk; a chair drawn from the side often reads as a table too.
  desk: { id: "desk", en: "desk", plural: "desks", article: "a", ja: "つくえ", accepts: { table: 1, laptop: 0.4, computer: 0.3, square: 0.3, chair: 0.2 } },
  chair: { id: "chair", en: "chair", plural: "chairs", article: "a", ja: "いす", accepts: { chair: 1, table: 0.35 } },
  // Level 3, the Zoo. Children's animals are often read as a close relative: count those, partly.
  elephant: { id: "elephant", en: "elephant", plural: "elephants", article: "an", ja: "ぞう", accepts: { elephant: 1, rhinoceros: 0.5, pig: 0.3, mouse: 0.2 } },
  monkey: { id: "monkey", en: "monkey", plural: "monkeys", article: "a", ja: "さる", accepts: { monkey: 1, bear: 0.35, "teddy-bear": 0.35, mouse: 0.25, cat: 0.2 } },
  panda: { id: "panda", en: "panda", plural: "pandas", article: "a", ja: "パンダ", accepts: { panda: 1, bear: 0.6, "teddy-bear": 0.5, mouse: 0.2 } },
  penguin: { id: "penguin", en: "penguin", plural: "penguins", article: "a", ja: "ペンギン", accepts: { penguin: 1, bird: 0.35, duck: 0.35, owl: 0.3 } },
  banana: { id: "banana", en: "banana", plural: "bananas", article: "a", ja: "バナナ", accepts: { banana: 1, moon: 0.4, carrot: 0.2 } },
  // Not a Quick, Draw! category: a long thin shape (like the ruler) or what children draw instead.
  bamboo: { id: "bamboo", en: "bamboo", plural: "bamboo", article: "a", ja: "たけ", accepts: { line: 0.8, "palm tree": 0.4, tree: 0.3, pencil: 0.3, grass: 0.3 }, rule: "longThin" },
  // Level 4, the Supermarket. Apples and carrots are Quick, Draw! categories.
  apple: { id: "apple", en: "apple", plural: "apples", article: "an", ja: "りんご", accepts: { apple: 1, pear: 0.6, circle: 0.35, onion: 0.3, blueberry: 0.3, strawberry: 0.2 } },
  carrot: { id: "carrot", en: "carrot", plural: "carrots", article: "a", ja: "にんじん", accepts: { carrot: 1, pencil: 0.35, crayon: 0.3, triangle: 0.3, banana: 0.2, line: 0.2 } },
  // Not categories: any round drawing (the crayon decides orange or tomato, in the level script).
  orange: { id: "orange", en: "orange", plural: "oranges", article: "an", ja: "オレンジ", accepts: { circle: 0.7, apple: 0.6, blueberry: 0.5, onion: 0.4, sun: 0.4, cookie: 0.3, basketball: 0.3 }, rule: "round" },
  tomato: { id: "tomato", en: "tomato", plural: "tomatoes", article: "a", ja: "トマト", accepts: { circle: 0.7, apple: 0.6, blueberry: 0.5, onion: 0.4, strawberry: 0.3, cookie: 0.3 }, rule: "round" },
  egg: { id: "egg", en: "egg", plural: "eggs", article: "an", ja: "たまご", accepts: { circle: 0.7, potato: 0.5, pear: 0.3, cookie: 0.3, onion: 0.25 }, rule: "oval" },
  // A gable-top carton reads as a house; a glass or a bottle as a cup or a mug.
  milk: { id: "milk", en: "milk", plural: "milk", article: "a", ja: "ぎゅうにゅう", accepts: { house: 0.6, cup: 0.6, mug: 0.5, square: 0.5, calendar: 0.3, book: 0.3, "cell phone": 0.3 } },
  // Level 5, the Gym. Any round drawing is a ball; a long thin one is a bat.
  soccerBall: { id: "soccerBall", en: "soccer ball", plural: "soccer balls", article: "a", ja: "サッカーボール", accepts: { "soccer ball": 1, basketball: 0.5, baseball: 0.5, circle: 0.5, "smiley face": 0.2 }, rule: "round" },
  basketball: { id: "basketball", en: "basketball", plural: "basketballs", article: "a", ja: "バスケットボール", accepts: { basketball: 1, "soccer ball": 0.5, baseball: 0.5, circle: 0.5 }, rule: "round" },
  // A ring with a net hanging below reads as a basket (or an ice cream cone).
  hoop: { id: "hoop", en: "hoop", plural: "hoops", article: "a", ja: "ゴールの わ", accepts: { basket: 0.8, "ice cream": 0.5, circle: 0.5, cup: 0.4, basketball: 0.4, mug: 0.3 } },
  racket: { id: "racket", en: "racket", plural: "rackets", article: "a", ja: "ラケット", accepts: { "tennis racquet": 1, lollipop: 0.6, "light bulb": 0.3, key: 0.25, paintbrush: 0.25 } },
  bat: { id: "bat", en: "bat", plural: "bats", article: "a", ja: "バット", accepts: { "baseball bat": 1, "hockey stick": 0.5, "golf club": 0.4, line: 0.4, pencil: 0.3, crayon: 0.3, marker: 0.3 }, rule: "longThin" },
  // Postgame (2026-12-04). A child's cat is often read as another small furry animal.
  cat: { id: "cat", en: "cat", plural: "cats", article: "a", ja: "ねこ", accepts: { cat: 1, dog: 0.4, mouse: 0.4, tiger: 0.4, lion: 0.3, bear: 0.3, "teddy-bear": 0.3, rabbit: 0.25, pig: 0.2, owl: 0.2 } },
  rabbit: { id: "rabbit", en: "rabbit", plural: "rabbits", article: "a", ja: "うさぎ", accepts: { rabbit: 1, mouse: 0.4, cat: 0.35, kangaroo: 0.35, "teddy-bear": 0.3, bear: 0.25, dog: 0.2 } },
  // The model has no balloon: a round head on a string reads as a lollipop, a light bulb or a plain circle.
  balloon: { id: "balloon", en: "balloon", plural: "balloons", article: "a", ja: "ふうせん", accepts: { lollipop: 0.9, "light bulb": 0.7, circle: 0.5, apple: 0.35, "tennis racquet": 0.3, key: 0.2, blueberry: 0.2 } },
  tree: { id: "tree", en: "tree", plural: "trees", article: "a", ja: "き", accepts: { tree: 1, "palm tree": 0.7, bush: 0.6, broccoli: 0.5, mushroom: 0.3, leaf: 0.25, cactus: 0.2 } },
  bird: { id: "bird", en: "bird", plural: "birds", article: "a", ja: "とり", accepts: { bird: 1, duck: 0.7, owl: 0.6, parrot: 0.6, swan: 0.6, flamingo: 0.5, penguin: 0.4, airplane: 0.2 } },
  // Pet Shop pets (postgame). A child's dog is often read as another four-legged animal; a snake as a squiggle.
  dog: { id: "dog", en: "dog", plural: "dogs", article: "a", ja: "いぬ", accepts: { dog: 1, cat: 0.4, horse: 0.35, cow: 0.3, pig: 0.3, sheep: 0.3, bear: 0.3, "teddy-bear": 0.3, lion: 0.3, mouse: 0.25 } },
  snake: { id: "snake", en: "snake", plural: "snakes", article: "a", ja: "へび", accepts: { snake: 1, squiggle: 0.4, zigzag: 0.3, "hockey stick": 0.2 } },
  // The stuffed animal: any animal the model knows counts in full.
  animal: { id: "animal", en: "animal", plural: "animals", article: "an", ja: "どうぶつ", accepts: Object.fromEntries(SPECIES.flatMap((s) => s.labels.map((label) => [label, 1]))) },
  sun: { id: "sun", en: "sun", plural: "suns", article: "a", ja: "たいよう", accepts: { sun: 1 } },
  cloud: { id: "cloud", en: "cloud", plural: "clouds", article: "a", ja: "くも", accepts: { cloud: 1 } },
  snowflake: { id: "snowflake", en: "snowflake", plural: "snowflakes", article: "a", ja: "ゆきの けっしょう", accepts: { snowflake: 1 } },
  lightning: { id: "lightning", en: "lightning bolt", plural: "lightning bolts", article: "a", ja: "いなずま", accepts: { lightning: 1 } },
  rainbow: { id: "rainbow", en: "rainbow", plural: "rainbows", article: "a", ja: "にじ", accepts: { rainbow: 1 } },
  mountain: { id: "mountain", en: "mountain", plural: "mountains", article: "a", ja: "やま", accepts: { mountain: 1 } },
  house: { id: "house", en: "house", plural: "houses", article: "a", ja: "いえ", accepts: { house: 1 } },
  // Four Seasons picnic: juice is the child's glass or mug of juice.
  sandwich: { id: "sandwich", en: "sandwich", plural: "sandwiches", article: "a", ja: "サンドイッチ", accepts: { sandwich: 1 } },
  strawberry: { id: "strawberry", en: "strawberry", plural: "strawberries", article: "a", ja: "いちご", accepts: { strawberry: 1 } },
  juice: { id: "juice", en: "juice", plural: "juice", article: "a", ja: "ジュース", accepts: { cup: 1, mug: 0.8 } }
};

/** Model labels that mean "not a real thing yet": plain shapes and scribbles. */
export const SHAPE_LABELS = new Set(["circle", "square", "triangle", "line", "squiggle", "zigzag"]);

/** How a model label reads in English ("teddy-bear" -> "teddy bear"). */
const DISPLAY: Record<string, string> = {
  "teddy-bear": "teddy bear",
  "t-shirt": "T-shirt",
  "cell phone": "phone",
  "alarm clock": "clock",
  "baseball bat": "bat",
  "tennis racquet": "tennis racket",
  "eyeglasses": "glasses",
  "light bulb": "light bulb",
  "smiley face": "smiley face",
  "palm tree": "palm tree",
  "sea turtle": "sea turtle",
  "hot dog": "hot dog",
  "ice cream": "ice cream",
  "soccer ball": "soccer ball",
  "paper clip": "paper clip",
  backpack: "schoolbag"
};

const PLURAL_LABELS = new Set(["scissors", "grapes", "peas", "eyeglasses", "grass"]);

export function labelWord(label: string): string {
  return DISPLAY[label] ?? label;
}

/** "a rabbit", "an elephant", "scissors". */
export function withArticle(label: string): string {
  const w = labelWord(label);
  if (PLURAL_LABELS.has(label)) return w;
  return (/^[aeiou]/i.test(w) && !/^uni/i.test(w) ? "an " : "a ") + w;
}

export function wordWithArticle(id: TargetId): string {
  const w = WORDS[id];
  return id === "scissors" || id === "bamboo" || id === "milk" || id === "juice" ? w.en : `${w.article} ${w.en}`;
}
