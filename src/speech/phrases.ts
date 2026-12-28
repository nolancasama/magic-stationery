/**
 * Every sentence the student says or taps. `keys`: one word from each group
 * must be heard (accent and recogniser variants included). Articles, "do you",
 * punctuation and word order are not judged: a false rejection teaches a child
 * that correct English was wrong (sibling-game lesson, esl-likes).
 * Adjacent words are also tried joined, so "have a pen" heard as "happen" and
 * "for you" heard as "foryou" still count.
 */
import type { travelMonthPhrase } from "../seasons/calendar.ts";
import { ALPHABET_LETTERS } from "../game/alphabet/letters.ts";

export type SummerFoodPhraseId = `summerFood:${string}`;
export type GoldfishPhraseId = `goldfish:${number}`;

/** Toy store phrase ids (2026-12-02): the toy-store work adds its ids here only. */
type ToyPhraseId =
  | "whatColourDoYouWant"
  | "whatPictureDoYouWant"
  | "whatAnimalDoYouWant"
  | "yesItCan"
  | "youreWelcome"
  | "whereDoYouWantToGo"
  | "jump"
  | "walk"
  | "turn"
  | "stop"
  | "comeHere";
/** Graphics shop phrase ids (2026-12-02): the graphics-shop work adds its ids here only. */
type GraphicsPhraseId = "whatColourDoYouWant" | "youreWelcome";
/** My Alphabet Book: one phrase per word choice ("apple"), whole words only. */
export type AlphabetPhraseId = `abc:${string}`;
export const alphabetPhraseId = (word: string): AlphabetPhraseId => `abc:${word}`;
/** Four Seasons Town phrases, used by the debug expansion. */
type SeasonsPhraseId =
  | ReturnType<typeof travelMonthPhrase>
  | SummerFoodPhraseId
  | GoldfishPhraseId
  | "letsGo"
  | "wantFourSeasonsTown"
  | "wantOriginalTown"
  | "wantStationeryStore"
  | "itsJanuary"
  | "itsFebruary"
  | "itsMarch"
  | "itsApril"
  | "itsMay"
  | "itsJune"
  | "itsJuly"
  | "itsAugust"
  | "itsSeptember"
  | "itsOctober"
  | "itsNovember"
  | "itsDecember"
  | "itsSpring"
  | "itsSummer"
  | "itsAutumn"
  | "itsWinter"
  | "itsSunny"
  | "itsCloudy"
  | "itsRainy"
  | "itsSnowy"
  | "itsStormy"
  | "iSeeARainbow"
  | "iWantASunnyDay"
  | "letsMakeItSunny"
  | "sunnyOkay"
  | "iWantRain"
  | "iWantAWindyDay"
  | "iWantSnow"
  | "iWantACloudyDay"
  | "iWantARainbow"
  | "iWantAStorm"
  | "youCanSkiInWinter"
  | "letsMakeARiver"
  | "letsMakeALake"
  | "itsALake"
  | "aWaterfall"
  | "letsMakeAWaterfall"
  | "letsMakeAScarf"
  | "iLikePizza"
  | "iLikeIceCream"
  | "iLikeHamburgers"
  | "iLikeHotDogs"
  | "iLikeDonuts"
  | "iLikeCake"
  | "iLikeCookies"
  | "iLikeWatermelon"
  | "iLikeStrawberries"
  | "iLikeBananas"
  | "summerMonths"
  | "letsMakeAHouse"
  | "iLikeDogs"
  | "iLikeCats"
  | "iLikeBirds"
  | "iLikeSnakes"
  // ---- Four Seasons winter (2026-12-28)
  | "itsCold"
  | "iLikeWinter"
  | "iLikeSpring"
  | "iLikeSummer"
  | "iLikeAutumn"
  | "letsMakeAMountain"
  | "letsMakeASkiLift"
  | "letsGoSkiing"
  | "imReady"
  | "letsGoSledding"
  | "letsMakeASnowman"
  | "letsLightTheLanterns"
  | "itsHot"
  | "iWantHotChocolate"
  | "iWantSoup"
  | "iWantCurryRice"
  | "iWantStew"
  | "iWantASweetPotato";

export interface Phrase {
  id: PhraseId;
  en: string;
  ja?: string;
  keys: string[][];
  /** Hearing any of these rules the phrase out ("no" in a "yes" answer). */
  forbid?: string[];
  /** Wrong-but-plausible sentences shown with it when taps are the rescue. */
  distractors?: PhraseId[];
  /**
   * A time sentence: judged by the time heard (hour, minutes), in any spoken or
   * written form, instead of by key words (speech/match.ts parseTime).
   */
  time?: [number, number];
}

export type PhraseId =
  | ToyPhraseId
  | GraphicsPhraseId
  | SeasonsPhraseId
  | AlphabetPhraseId
  | "doYouHavePen"
  | "doYouHavePencil"
  | "yesIDo"
  | "noIDont"
  | "thisIsForYou"
  | "doYouLikePens"
  | "whatTimeIsIt"
  | "thankYou"
  | "iLikeRed"
  | "hello"
  | "goodMorning"
  | "itsSeven"
  | "itsEight"
  | "itsEightThirty"
  | "likeYes"
  | "likeNo"
  | "whatAnimal"
  | "iLikeElephants"
  | "iLikeMonkeys"
  | "iLikePandas"
  | "iLikePenguins"
  | "whatDoYouWant"
  | "howMany"
  | "hereYouAre"
  | "wantApples"
  | "iLikeApples"
  | "wantOranges"
  | "wantTomatoes"
  | "wantCarrots"
  | "wantEggs"
  | "onePlease"
  | "twoPlease"
  | "threePlease"
  | "fourPlease"
  | "fivePlease"
  | "letsYes"
  | "whatSport"
  | "iLikeSoccer"
  | "iLikeBasketball"
  | "iLikeBadminton"
  | "iLikeBaseball"
  | "letsPlay"
  | "yesHereYouAre"
  | "iLikeEnglish"
  | "iLikeMath"
  | "iLikePE"
  | "yesICan"
  | "noICant";

const HAVE = ["have", "has", "had", "half", "haf", "hab", "habu", "hav", "haven", "halve", "heave", "hove", "happen", "happened", "having", "havea", "of", "ever"];
const PEN = ["pen", "pens", "pen's", "penn", "pin", "pins", "pan", "pans", "ben", "pain", "pent", "penny", "happen", "happened", "apen", "upen", "pem", "pend", "pain", "spen"];
const YES = ["yes", "yeah", "yep", "yup", "yea", "yas", "yess", "yesh", "jess", "ies", "guess", "ido", "ya", "yah", "yees", "years", "yet"];
const NO = ["no", "nope", "nah", "know", "noh", "nou", "nor", "not", "don't", "dont", "idont", "doent", "noi", "now", "nobody", "known"];
const FOR = ["for", "four", "4", "fo", "foe", "fore", "fur", "far", "pour", "four", "forth", "foryou", "4you", "fall", "foa", "hoe", "ho"];
// Time answers (Level 2). Recognisers write "8:30" as digits: the colon splits it into "8" "30".
const SEVEN = ["seven", "7", "heaven", "sevens", "seben", "sven", "kevin"];
const EIGHT = ["eight", "8", "ate", "eighth", "eit", "eat", "hate", "eighty", "eights"];
const THIRTY = ["thirty", "30", "dirty", "thirsty", "therty", "thurty", "sirty", "shirty", "sardy", "sati", "turkey"];
const MORNING = ["morning", "mornin", "moaning", "mooning", "mourning", "morningu", "mooring", "warning", "goodmorning"];
// The Zoo (Level 3).
const LIKE = ["like", "likes", "lie", "light", "lake", "bike", "liked", "ilike", "lik"];
const ANIMAL = ["animal", "animals", "anymal", "animo", "animals", "enemy", "anima", "an animal"];
const ELEPHANT = ["elephant", "elephants", "elefant", "elephan", "elegant", "element", "relevant"];
const MONKEY = ["monkey", "monkeys", "monkee", "mankey", "manky", "funky", "monk"];
const PANDA = ["panda", "pandas", "banda", "fonda", "honda", "pander"];
const PENGUIN = ["penguin", "penguins", "pinguin", "pengwin", "penguine", "pen win", "pingu"];
const YOU = ["you", "u", "yu", "your", "you're", "youre", "ya", "yo", "yoo", "ewe", "yew", "foryou", "4you", "ewe", "hue", "q"];
// The Supermarket (Level 4). Answers are judged by the item or number word alone:
// "Apples, please." and "Three, please." are correct answers too.
const WHAT = ["what", "what's", "whats", "wat", "wot", "whatcha", "watch", "what'd", "but"];
const WANT = ["want", "wants", "wanna", "won't", "wont", "wan", "went", "wand", "wanted", "one", "won"];
const HOW = ["how", "hau", "hao", "who", "hows", "how's", "wow"];
const MANY = ["many", "money", "mini", "menu", "meny", "mani", "manny", "mommy", "mainly", "men", "manyu"];
const HERE = ["here", "hear", "hair", "hare", "heer", "here's", "heres", "hiya", "ear", "year", "hero", "near"];
const APPLE = ["apple", "apples", "appel", "aple", "apo", "happle", "abble", "app", "apps", "apples'"];
const ORANGE = ["orange", "oranges", "orenji", "orange's", "orangey", "arranged", "arrange", "range", "oran"];
const TOMATO = ["tomato", "tomatoes", "tomatos", "tomate", "tomahto", "tamato", "tomeito", "potato", "tomatoe"];
const CARROT = ["carrot", "carrots", "carat", "karat", "parrot", "carrot's", "kerrot", "karrot", "carry"];
const EGG = ["egg", "eggs", "ag", "aggs", "ex", "eck", "ek", "edge", "hegg", "egs", "eg"];
const ONE = ["one", "1", "won", "wan", "juan", "wun", "own"];
const TWO = ["two", "2", "to", "too", "tu", "toe", "tow", "tooth"];
const THREE = ["three", "3", "tree", "free", "sree", "trees", "thee", "sri", "threw", "through"];
const FOUR = ["four", "4", "for", "fore", "foe", "fo", "pour", "far", "floor"];
const FIVE = ["five", "5", "fife", "fight", "fine", "hive", "vibe", "fives", "faiv"];
// The Gym (Level 5). Sports answers are judged by the sport word alone ("Soccer." answers too).
const SPORT = ["sport", "sports", "spot", "spots", "support", "sporto", "supports", "spore"];
const SOCCER = ["soccer", "socker", "sakka", "sucker", "shocker", "sokka", "sacca", "soccer's"];
const BASKETBALL = ["basketball", "basketballs", "basket", "baskets", "basket ball"];
const BADMINTON = ["badminton", "badmington", "badmitton", "badmitten", "badminton's", "batminton", "batmitten", "bedminton", "badmin"];
const BASEBALL = ["baseball", "baseballs", "base", "based", "bass", "baseboard", "base ball"];
// Toy store / graphics shop.
const PICTURE = ["picture", "pictures", "picture's", "pitcher", "pitchers", "pikcha", "pickture", "pictur", "pictures'", "pic", "pics", "pick", "picked", "pitch", "fixture", "mixture"];
const JUMP = ["jump", "jumps", "jumped", "jumping", "jamp", "jomp", "dump", "chump", "champ", "jam", "junk", "jumbo", "jumpy"];
const WALK = ["walk", "walks", "walked", "walking", "wok", "work", "woke", "wak", "wall", "warp", "walker", "talk", "hawk"];
const TURN = ["turn", "turns", "turned", "turning", "tern", "torn", "term", "tan", "tarn", "ton", "tone", "town", "learn", "earn", "burn", "fern", "churn"];
const STOP = ["stop", "stops", "stopped", "stopping", "stap", "s top", "stomp", "stock", "stuff", "stab", "stub", "shop", "top", "spot"];
const PLAY = ["play","plays", "played", "pray", "pre", "plate", "blay", "player", "lets play", "let's play"];

function alphabetPhrases(): Record<AlphabetPhraseId, Phrase> {
  const out: Record<AlphabetPhraseId, Phrase> = {};
  for (const letter of ALPHABET_LETTERS) {
    for (const choice of letter.choices) {
      const id = alphabetPhraseId(choice.word);
      const plain = choice.word.replace(/-/g, "");
      const forms = new Set([plain, `${plain}s`, `${plain}es`, plain.replace(/s$/, "")]);
      out[id] = { id, en: choice.word, ja: choice.ja, keys: [[...forms]] };
    }
  }
  return out;
}

function travelMonth(id: ReturnType<typeof travelMonthPhrase>, month: string, number: number, aliases: string[] = []): Phrase {
  return { id, en: `I want to go to ${month}.`, ja: `${number}がつに いきたいです。`, keys: [WANT, [month.toLowerCase(), ...aliases]] };
}

const SUMMER_FOOD_WORDS = {
  apple: ["りんご", "apples"], banana: ["バナナ", "bananas"], grapes: ["ぶどう", "grape"],
  strawberry: ["いちご", "strawberries"], carrot: ["にんじん", "carrots"], broccoli: ["ブロッコリー"],
  potato: ["じゃがいも", "potatoes"], bread: ["パン"], pear: ["なし", "pears"], pineapple: ["パイナップル", "pineapples"],
  watermelon: ["すいか", "watermelons"], onion: ["たまねぎ", "onions"], mushroom: ["きのこ", "mushrooms"],
  peas: ["グリーンピース", "pea"], blueberry: ["ブルーベリー", "blueberries"], cookie: ["クッキー", "cookies"],
  cake: ["ケーキ", "cakes"], donut: ["ドーナツ", "donuts", "doughnut", "doughnuts"], "ice cream": ["アイスクリーム", "ice creams"],
  pizza: ["ピザ", "pizzas"], hamburger: ["ハンバーガー", "hamburgers"], "hot dog": ["ホットドッグ", "hot dogs"],
  sandwich: ["サンドイッチ", "sandwiches"], lollipop: ["ペロペロキャンディー", "lollipops"], kakigori: ["かきごおり", "shaved ice"],
  orange: ["オレンジ", "oranges"], tomato: ["トマト", "tomatoes"], milk: ["ぎゅうにゅう"], egg: ["たまご", "eggs"], juice: ["ジュース"]
} as const;

export function summerFoodPhrase(label: string): SummerFoodPhraseId | undefined {
  if (Object.hasOwn(SUMMER_FOOD_WORDS, label)) return `summerFood:${label}`;
}

function summerFoodPhrases(): Record<SummerFoodPhraseId, Phrase> {
  const choices = Object.entries(SUMMER_FOOD_WORDS);
  const out: Record<SummerFoodPhraseId, Phrase> = {};
  for (const [index, [food, [ja, ...aliases]]] of choices.entries()) {
    const id = summerFoodPhrase(food)!;
    out[id] = { id, en: `${food[0].toUpperCase() + food.slice(1)}, please.`, ja: `${ja}を ください。`,
      keys: [[food, ...aliases], ["please", "pleas", "plz", "prease"]],
      distractors: [1, 2].map((offset) => summerFoodPhrase(choices[(index + offset) % choices.length][0])!) };
  }
  return out;
}

const GOLDFISH_NUMBERS = [
  ["one", "won"], ["two", "too"], ["three", "tree"], ["four", "fore"], ["five", "fife"],
  ["six"], ["seven"], ["eight", "ate"]
] as const;
export const goldfishPhrase = (count: number): GoldfishPhraseId => `goldfish:${count}`;

function goldfishPhrases(): Record<GoldfishPhraseId, Phrase> {
  const out: Record<GoldfishPhraseId, Phrase> = {};
  for (const [i, [word, ...aliases]] of GOLDFISH_NUMBERS.entries()) {
    const count = i + 1, id = goldfishPhrase(count);
    out[id] = { id, en: `${word[0].toUpperCase() + word.slice(1)} goldfish.`, ja: `きんぎょが ${count}ひき。`,
      keys: [[word, String(count), ...aliases], ["goldfish", "goldfishes"]],
      forbid: GOLDFISH_NUMBERS.flatMap(([other], index) => index === i ? [] : [other, String(index + 1)]),
      distractors: [goldfishPhrase(count === 1 ? 3 : count - 1), goldfishPhrase(count === 8 ? 6 : count + 1)] };
  }
  return out;
}

export const PHRASES: Record<PhraseId, Phrase> = {
  ...summerFoodPhrases(),
  ...goldfishPhrases(),
  letsGo: { id: "letsGo", en: "Let's go!", ja: "いこう！", keys: [["let's", "lets", "let us"], ["go"]],
    distractors: ["letsPlay", "thankYou"] },
  doYouHavePen: {
    id: "doYouHavePen",
    en: "Do you have a pen?",
    ja: "ペンを もっていますか？",
    keys: [HAVE, PEN],
    distractors: ["doYouLikePens", "whatTimeIsIt"]
  },
  doYouHavePencil: {
    id: "doYouHavePencil",
    en: "Do you have a pencil?",
    ja: "えんぴつを もっていますか？",
    keys: [HAVE, ["pencil", "pencils", "pensil", "pensils", "pencel", "pen cil"]],
    distractors: ["doYouHavePen", "whatTimeIsIt"]
  },
  yesIDo: { id: "yesIDo", en: "Yes, I do.", ja: "はい、もっています。", keys: [YES], forbid: NO },
  noIDont: { id: "noIDont", en: "No, I don't.", ja: "いいえ、もっていません。", keys: [NO], forbid: ["yes", "yeah", "yep", "yup"] },
  thisIsForYou: {
    id: "thisIsForYou",
    en: "This is for you.",
    ja: "これを どうぞ。",
    keys: [FOR, YOU],
    distractors: ["thankYou", "doYouHavePen"]
  },
  doYouLikePens: { id: "doYouLikePens", en: "Do you like pens?", keys: [["like", "likes"], PEN] },
  whatTimeIsIt: { id: "whatTimeIsIt", en: "What time is it?", keys: [["time", "times"]] },
  thankYou: { id: "thankYou", en: "Thank you.", keys: [["thank", "thanks", "sank", "tank"]] },
  iLikeRed: { id: "iLikeRed", en: "I like red.", keys: [["like"], ["red"]] },
  hello: { id: "hello", en: "Hello!", keys: [["hello", "hi", "hallo", "hullo"]] },
  goodMorning: { id: "goodMorning", en: "Good morning!", ja: "おはようございます！", keys: [MORNING], distractors: ["hello", "thankYou"] },
  // Times are judged by value (match.ts parseTime); keys document the words only.
  itsSeven: { id: "itsSeven", en: "It's seven o'clock.", ja: "7じです。", keys: [SEVEN], time: [7, 0] },
  itsEight: { id: "itsEight", en: "It's eight o'clock.", ja: "8じです。", keys: [EIGHT], time: [8, 0] },
  itsEightThirty: { id: "itsEightThirty", en: "It's eight thirty.", ja: "8じ30ぷんです。", keys: [EIGHT, THIRTY], time: [8, 30] },
  // "Do you like elephants?" — the child's own preference: both answers are right.
  likeYes: { id: "likeYes", en: "Yes, I do.", ja: "はい、すきです。", keys: [YES], forbid: NO },
  likeNo: { id: "likeNo", en: "No, I don't.", ja: "いいえ、すきでは ありません。", keys: [NO], forbid: ["yes", "yeah", "yep", "yup"] },
  whatAnimal: { id: "whatAnimal", en: "What animal do you like?", ja: "どんな どうぶつが すきですか？", keys: [ANIMAL, LIKE], distractors: ["doYouLikePens", "whatTimeIsIt"] },
  iLikeElephants: { id: "iLikeElephants", en: "I like elephants.", ja: "ぞうが すきです。", keys: [LIKE, ELEPHANT] },
  iLikeMonkeys: { id: "iLikeMonkeys", en: "I like monkeys.", ja: "さるが すきです。", keys: [LIKE, MONKEY] },
  iLikePandas: { id: "iLikePandas", en: "I like pandas.", ja: "パンダが すきです。", keys: [LIKE, PANDA] },
  iLikePenguins: { id: "iLikePenguins", en: "I like penguins.", ja: "ペンギンが すきです。", keys: [LIKE, PENGUIN] },
  // The Supermarket: the child serves customers, then shops.
  whatDoYouWant: { id: "whatDoYouWant", en: "What do you want?", ja: "なにが ほしいですか？", keys: [WHAT, WANT], distractors: ["howMany", "whatAnimal"] },
  howMany: { id: "howMany", en: "How many?", ja: "いくつ？", keys: [HOW, MANY], distractors: ["whatDoYouWant", "hereYouAre"] },
  hereYouAre: { id: "hereYouAre", en: "Here you are.", ja: "はい、どうぞ。", keys: [HERE, YOU, ["are", "ar", "r", "go"]], distractors: ["thankYou", "howMany"] },
  wantApples: { id: "wantApples", en: "I want apples, please.", ja: "りんごを ください。", keys: [APPLE] },
  iLikeApples: { id: "iLikeApples", en: "I like apples.", ja: "りんごが すきです。", keys: [LIKE, APPLE] },
  wantOranges: { id: "wantOranges", en: "I want oranges, please.", ja: "オレンジを ください。", keys: [ORANGE] },
  wantTomatoes: { id: "wantTomatoes", en: "I want tomatoes, please.", ja: "トマトを ください。", keys: [TOMATO] },
  wantCarrots: { id: "wantCarrots", en: "I want carrots, please.", ja: "にんじんを ください。", keys: [CARROT] },
  wantEggs: { id: "wantEggs", en: "I want eggs, please.", ja: "たまごを ください。", keys: [EGG] },
  onePlease: { id: "onePlease", en: "One, please.", ja: "ひとつ ください。", keys: [ONE] },
  twoPlease: { id: "twoPlease", en: "Two, please.", ja: "ふたつ ください。", keys: [TWO] },
  threePlease: { id: "threePlease", en: "Three, please.", ja: "みっつ ください。", keys: [THREE] },
  fourPlease: { id: "fourPlease", en: "Four, please.", ja: "よっつ ください。", keys: [FOUR] },
  fivePlease: { id: "fivePlease", en: "Five, please.", ja: "いつつ ください。", keys: [FIVE] },
  // The Gym.
  letsYes: { id: "letsYes", en: "Yes, let's!", ja: "うん、しよう！", keys: [YES], forbid: NO },
  whatSport: { id: "whatSport", en: "What sport do you like?", ja: "どんな スポーツが すきですか？", keys: [SPORT, LIKE], distractors: ["whatAnimal", "whatDoYouWant"] },
  iLikeSoccer: { id: "iLikeSoccer", en: "I like soccer.", ja: "サッカーが すきです。", keys: [SOCCER] },
  iLikeBasketball: { id: "iLikeBasketball", en: "I like basketball.", ja: "バスケットボールが すきです。", keys: [BASKETBALL] },
  iLikeBadminton: { id: "iLikeBadminton", en: "I like badminton.", ja: "バドミントンが すきです。", keys: [BADMINTON] },
  iLikeBaseball: { id: "iLikeBaseball", en: "I like baseball.", ja: "やきゅうが すきです。", keys: [BASEBALL] },
  letsPlay: { id: "letsPlay", en: "Let's play!", ja: "あそぼう！", keys: [PLAY], distractors: ["thankYou", "hello"] },
  // Restored-room conversations. A short "yes" also works for the pencil handoff.
  yesHereYouAre: { id: "yesHereYouAre", en: "Yes, I do. Here you are.", ja: "はい、もっています。どうぞ。", keys: [YES], forbid: NO },
  iLikeEnglish: { id: "iLikeEnglish", en: "I like English.", ja: "えいごが すきです。", keys: [["english", "inglish", "england"]] },
  iLikeMath: { id: "iLikeMath", en: "I like math.", ja: "さんすうが すきです。", keys: [["math", "maths", "mathematics", "mass"]] },
  iLikePE: { id: "iLikePE", en: "I like P.E.", ja: "たいいくが すきです。", keys: [["pe", "p.e.", "p.e", "pee", "pea", "pei", "pie", "gym", "pe."]] },
  yesICan: { id: "yesICan", en: "Yes, I can.", ja: "はい、できます。", keys: [YES], forbid: ["can't", "cant", "cannot", "no"] },
  noICant: { id: "noICant", en: "No, I can't.", ja: "いいえ、できません。", keys: [NO.concat(["can't", "cant", "cannot", "kent"])], forbid: ["yes", "yeah", "yep", "yup"] },
  // ---- Toy store (2026-12-02): add toy-store phrases below this line only.
  // Shared with the graphics shop (both shops ask it): "what" and a colour word; "want" may be lost.
  whatColourDoYouWant: {
    id: "whatColourDoYouWant", en: "What colour do you want?", ja: "なにいろが ほしいですか？",
    keys: [WHAT, ["colour", "color", "colours", "colors", "collar", "caller", "kala", "karā"]],
    distractors: ["whatDoYouWant", "howMany"]
  },
  yesItCan: {
    id: "yesItCan", en: "Yes, it can!", ja: "うん、できるよ！",
    keys: [YES], forbid: [...NO, "can't", "cant", "cannot"]
  },
  // Shared with the graphics shop: "you" and "welcome" (so "Welcome to the shop!" is not it).
  youreWelcome: {
    id: "youreWelcome", en: "You're welcome!", ja: "どういたしまして！",
    keys: [[...YOU, "yourewelcome", "you'rewelcome"], ["welcome", "welcomed", "wellcome", "well come", "welcom", "welkum", "yourewelcome", "you'rewelcome"]],
    distractors: ["thankYou", "hello"]
  },
  // Postgame town talks (2026-12-04): the bus passenger.
  whereDoYouWantToGo: {
    id: "whereDoYouWantToGo", en: "Where do you want to go?", ja: "どこに いきたいですか？",
    keys: [["where", "wear", "were", "ware", "wheres", "where's"], ["go", "going", "goal"]], distractors: ["hello", "thankYou"]
  },
  // Order questions (2026-12-02 overhaul): each one asks for a detail the customer has not given yet.
  whatPictureDoYouWant: {
    id: "whatPictureDoYouWant", en: "What picture do you want?", ja: "どんな えが ほしいですか？",
    keys: [WHAT, PICTURE], distractors: ["whatColourDoYouWant", "howMany"]
  },
  whatAnimalDoYouWant: {
    id: "whatAnimalDoYouWant", en: "What animal do you want?", ja: "どの どうぶつが ほしいですか？",
    keys: [WHAT, ANIMAL], distractors: ["whatColourDoYouWant", "howMany"]
  },
  // Plush commands: one short word, said alone by a child, is where recognisers mishear most
  // (2026-12-02 speech investigation). Variants are what Chrome writes for these words; none of
  // them is another command, so the four stay distinguishable when all four are on offer.
  jump: { id: "jump", en: "Jump!", ja: "ジャンプ！", keys: [JUMP], distractors: ["walk", "stop"] },
  walk: { id: "walk", en: "Walk!", ja: "あるいて！", keys: [WALK], distractors: ["jump", "turn"] },
  turn: { id: "turn", en: "Turn!", ja: "まわって！", keys: [TURN], distractors: ["walk", "stop"] },
  stop: { id: "stop", en: "Stop!", ja: "とまって！", keys: [STOP], distractors: ["jump", "turn"] },
  comeHere: { id: "comeHere", en: "Come here!", ja: "ここに おいで！", keys: [["come", "kom", "cum"], ["here", "hear"]], distractors: ["stop", "walk"] },
  // ---- end toy store
  // ---- Graphics shop (2026-12-02): add graphics-shop phrases below this line only.
  // (whatColourDoYouWant and youreWelcome are shared: defined in the toy-store block.)
  // ---- end graphics shop
  // ---- Four Seasons Town
  letsMakeARiver: {
    id: "letsMakeARiver", en: "Let's make a river!", ja: "かわを つくろう！",
    keys: [["make", "made", "build", "draw"], ["river", "rivers", "riva"]]
  },
  letsMakeALake: { id: "letsMakeALake", en: "Let's make a lake!", ja: "みずうみを つくろう！",
    keys: [["make", "build", "draw"], ["lake", "lakes"]], distractors: ["letsMakeARiver", "letsMakeAHouse"] },
  itsALake: { id: "itsALake", en: "It's a lake.", ja: "みずうみです。",
    keys: [["lake", "lakes"]], distractors: ["itsSunny", "itsSummer"] },
  // Autumn (2026-12-28): the waterfall in Waterfall Valley and Emi's scarf.
  aWaterfall: { id: "aWaterfall", en: "A waterfall!", ja: "たき！",
    keys: [["waterfall", "waterfalls", "water fall", "water falls", "waterfoll"]], distractors: ["itsALake", "letsMakeAWaterfall"] },
  letsMakeAWaterfall: { id: "letsMakeAWaterfall", en: "Let's make a waterfall!", ja: "たきを つくろう！",
    keys: [["make", "made", "build", "draw"], ["waterfall", "waterfalls", "water fall", "water falls"]],
    distractors: ["letsMakeALake", "letsMakeARiver"] },
  letsMakeAScarf: { id: "letsMakeAScarf", en: "Let's make a scarf!", ja: "マフラーを つくろう！",
    keys: [["make", "made", "build", "draw"], ["scarf", "scarves", "scarfs", "scar", "scarp"]],
    distractors: ["letsMakeALake", "letsMakeAWaterfall"] },
  iLikePizza: { id: "iLikePizza", en: "I like pizza.", ja: "ピザが すきです。", keys: [LIKE, ["pizza", "pizzas"]] },
  iLikeIceCream: { id: "iLikeIceCream", en: "I like ice cream.", ja: "アイスクリームが すきです。", keys: [LIKE, ["ice cream", "icecream"]] },
  iLikeHamburgers: { id: "iLikeHamburgers", en: "I like hamburgers.", ja: "ハンバーガーが すきです。", keys: [LIKE, ["hamburger", "hamburgers", "burger", "burgers"]] },
  iLikeHotDogs: { id: "iLikeHotDogs", en: "I like hot dogs.", ja: "ホットドッグが すきです。", keys: [LIKE, ["hot dog", "hot dogs", "hotdog", "hotdogs"]] },
  iLikeDonuts: { id: "iLikeDonuts", en: "I like donuts.", ja: "ドーナツが すきです。", keys: [LIKE, ["donut", "donuts", "doughnut", "doughnuts"]] },
  iLikeCake: { id: "iLikeCake", en: "I like cake.", ja: "ケーキが すきです。", keys: [LIKE, ["cake", "cakes"]] },
  iLikeCookies: { id: "iLikeCookies", en: "I like cookies.", ja: "クッキーが すきです。", keys: [LIKE, ["cookie", "cookies"]] },
  iLikeWatermelon: { id: "iLikeWatermelon", en: "I like watermelon.", ja: "すいかが すきです。", keys: [LIKE, ["watermelon", "watermelons"]] },
  iLikeStrawberries: { id: "iLikeStrawberries", en: "I like strawberries.", ja: "いちごが すきです。", keys: [LIKE, ["strawberry", "strawberries"]] },
  iLikeBananas: { id: "iLikeBananas", en: "I like bananas.", ja: "バナナが すきです。", keys: [LIKE, ["banana", "bananas"]] },
  summerMonths: {
    id: "summerMonths", en: "June, July and August.", ja: "6がつ、7がつ、8がつです。",
    keys: [["june", "jun"], ["july", "jul"], ["august", "aug"]]
  },
  letsMakeAHouse: {
    id: "letsMakeAHouse", en: "Let's make a house!", ja: "いえを つくろう！",
    keys: [["make", "made", "build", "built"], ["house", "houses", "home"]]
  },
  wantFourSeasonsTown: {
    id: "wantFourSeasonsTown", en: "I want to go to Four Seasons Town.", ja: "しきの まちに いきたいです。",
    keys: [WANT, ["season", "seasons", "season's"], ["town"]], distractors: ["wantOriginalTown", "wantStationeryStore"]
  },
  wantOriginalTown: { id: "wantOriginalTown", en: "I want to go home.", ja: "いえに かえりたいです。", keys: [WANT, ["home"]] },
  wantStationeryStore: {
    id: "wantStationeryStore", en: "I want to go to the Stationery Store.", ja: "ぶんぼうぐやに いきたいです。",
    keys: [WANT, ["stationery", "stationary"], ["store", "shop"]]
  },
  // One calendar word answers the question too. Keep aliases distinct across answers.
  itsJanuary: { id: "itsJanuary", en: "It's January.", ja: "1がつです。", keys: [["january", "jan"]], distractors: ["itsFebruary", "itsDecember"] },
  itsFebruary: { id: "itsFebruary", en: "It's February.", ja: "2がつです。", keys: [["february", "feb", "febuary"]], distractors: ["itsJanuary", "itsMarch"] },
  itsMarch: { id: "itsMarch", en: "It's March.", ja: "3がつです。", keys: [["march", "mar"]], distractors: ["itsFebruary", "itsApril"] },
  itsApril: { id: "itsApril", en: "It's April.", ja: "4がつです。", keys: [["april", "apr"]], distractors: ["itsMarch", "itsMay"] },
  itsMay: { id: "itsMay", en: "It's May.", ja: "5がつです。", keys: [["may"]], distractors: ["itsApril", "itsJune"] },
  itsJune: { id: "itsJune", en: "It's June.", ja: "6がつです。", keys: [["june", "jun"]], distractors: ["itsMay", "itsJuly"] },
  itsJuly: { id: "itsJuly", en: "It's July.", ja: "7がつです。", keys: [["july", "jul"]], distractors: ["itsJune", "itsAugust"] },
  itsAugust: { id: "itsAugust", en: "It's August.", ja: "8がつです。", keys: [["august", "aug"]], distractors: ["itsJuly", "itsSeptember"] },
  itsSeptember: { id: "itsSeptember", en: "It's September.", ja: "9がつです。", keys: [["september", "sep", "sept"]], distractors: ["itsAugust", "itsOctober"] },
  itsOctober: { id: "itsOctober", en: "It's October.", ja: "10がつです。", keys: [["october", "oct"]], distractors: ["itsSeptember", "itsNovember"] },
  itsNovember: { id: "itsNovember", en: "It's November.", ja: "11がつです。", keys: [["november", "nov"]], distractors: ["itsOctober", "itsDecember"] },
  itsDecember: { id: "itsDecember", en: "It's December.", ja: "12がつです。", keys: [["december", "dec"]], distractors: ["itsNovember", "itsJanuary"] },
  wantToGoToJanuary: travelMonth("wantToGoToJanuary", "January", 1, ["jan"]),
  wantToGoToFebruary: travelMonth("wantToGoToFebruary", "February", 2, ["feb", "febuary"]),
  wantToGoToMarch: travelMonth("wantToGoToMarch", "March", 3, ["mar"]),
  wantToGoToApril: travelMonth("wantToGoToApril", "April", 4, ["apr"]),
  wantToGoToMay: travelMonth("wantToGoToMay", "May", 5),
  wantToGoToJune: travelMonth("wantToGoToJune", "June", 6, ["jun"]),
  wantToGoToJuly: travelMonth("wantToGoToJuly", "July", 7, ["jul"]),
  wantToGoToAugust: travelMonth("wantToGoToAugust", "August", 8, ["aug"]),
  wantToGoToSeptember: travelMonth("wantToGoToSeptember", "September", 9, ["sep", "sept"]),
  wantToGoToOctober: travelMonth("wantToGoToOctober", "October", 10, ["oct"]),
  wantToGoToNovember: travelMonth("wantToGoToNovember", "November", 11, ["nov"]),
  wantToGoToDecember: travelMonth("wantToGoToDecember", "December", 12, ["dec"]),
  itsSpring: { id: "itsSpring", en: "It's spring.", ja: "はるです。", keys: [["spring", "springtime"]], distractors: ["itsSummer", "itsWinter"] },
  itsSummer: { id: "itsSummer", en: "It's summer.", ja: "なつです。", keys: [["summer", "summertime", "sumer"]], distractors: ["itsSpring", "itsAutumn"] },
  itsAutumn: { id: "itsAutumn", en: "It's autumn.", ja: "あきです。", keys: [["autumn", "autum", "fall"]], distractors: ["itsSummer", "itsWinter"] },
  itsWinter: { id: "itsWinter", en: "It's winter.", ja: "ふゆです。", keys: [["winter", "wintertime"]], distractors: ["itsAutumn", "itsSpring"] },
  itsSunny: { id: "itsSunny", en: "It's sunny.", ja: "はれです。", keys: [["sunny", "sunnie", "sonny", "sun"]], distractors: ["itsCloudy", "itsRainy"] },
  itsCloudy: { id: "itsCloudy", en: "It's cloudy.", ja: "くもりです。", keys: [["cloudy", "cloudie", "clouds", "cloud"]], distractors: ["itsSunny", "itsSnowy"] },
  itsRainy: { id: "itsRainy", en: "It's rainy.", ja: "あめです。", keys: [["rainy", "raining", "rain", "rainey"]], distractors: ["itsSunny", "itsSnowy"] },
  itsSnowy: { id: "itsSnowy", en: "It's snowy.", ja: "ゆきです。", keys: [["snowy", "snowing", "snow", "snowie"]], distractors: ["itsRainy", "itsSunny"] },
  itsStormy: { id: "itsStormy", en: "It's stormy.", ja: "あらしです。", keys: [["stormy", "storm", "thunder", "lightning"]], distractors: ["itsSunny", "itsCloudy"] },
  iSeeARainbow: { id: "iSeeARainbow", en: "I see a rainbow!", ja: "にじが みえるよ！", keys: [["rainbow", "rain bow"]], distractors: ["itsCloudy", "itsSnowy"] },
  // Request the weather with a drawing; keep the weather word essential.
  iWantASunnyDay: { id: "iWantASunnyDay", en: "I want a sunny day.", ja: "はれの ひに してほしいです。", keys: [WANT, ["sunny", "sunnie", "sonny", "sun"]], distractors: ["iWantACloudyDay", "iWantRain"] },
  letsMakeItSunny: { id: "letsMakeItSunny", en: "Let's make it sunny!", ja: "はれに しよう！",
    keys: [["make", "makes"], ["sunny", "sunnie", "sonny", "sun"]] },
  sunnyOkay: { id: "sunnyOkay", en: "OK!", ja: "いいよ！", keys: [["ok", "okay", "o k"]], forbid: ["make", "sunny"] },
  iWantRain: { id: "iWantRain", en: "I want rain.", ja: "あめを ふらせてほしいです。", keys: [WANT, ["rain", "rainy", "raining", "rainey"]], distractors: ["iWantASunnyDay", "iWantSnow"] },
  iWantAWindyDay: { id: "iWantAWindyDay", en: "I want a windy day.", ja: "かぜの ふく ひに してほしいです。", keys: [WANT, ["windy", "wind", "windie", "windi"]], distractors: ["iWantASunnyDay", "iWantRain"] },
  iWantSnow: { id: "iWantSnow", en: "I want snow.", ja: "ゆきを ふらせてほしいです。", keys: [WANT, ["snow", "snowy", "snowing", "snowie"]], distractors: ["iWantRain", "iWantASunnyDay"] },
  iWantACloudyDay: { id: "iWantACloudyDay", en: "I want a cloudy day.", ja: "くもりの ひに してほしいです。", keys: [WANT, ["cloudy", "cloudie", "clouds", "cloud"]], distractors: ["iWantASunnyDay", "iWantSnow"] },
  iWantARainbow: { id: "iWantARainbow", en: "I want a rainbow.", ja: "にじを だしてほしいです。", keys: [WANT, ["rainbow", "rain bow"]], distractors: ["iWantACloudyDay", "iWantSnow"] },
  iWantAStorm: { id: "iWantAStorm", en: "I want a storm.", ja: "あらしに してほしいです。", keys: [WANT, ["storm", "stormy", "thunder", "lightning"]], distractors: ["iWantASunnyDay", "iWantACloudyDay"] },
  youCanSkiInWinter: {
    id: "youCanSkiInWinter", en: "You can ski in winter.", ja: "ふゆに スキーが できるよ。",
    keys: [YOU, ["can", "kan"], ["ski", "skiing", "skis", "skee", "sky"], ["winter", "wintertime"]],
    forbid: ["can't", "cant", "cannot", "not", "summer", "spring", "autumn", "fall"],
    distractors: ["itsWinter", "iWantSnow"]
  },
  // ---- Four Seasons winter (2026-12-28, DESIGN_DECISIONS "Plan review: Four Seasons winter")
  itsCold: { id: "itsCold", en: "It's cold!", ja: "さむい！", keys: [["cold", "colds", "coal", "code", "called", "cool", "freezing", "chilly"]],
    forbid: ["hot", "warm"], distractors: ["itsHot", "itsWinter"] },
  iLikeWinter: { id: "iLikeWinter", en: "I like winter.", ja: "ふゆが すきです。", keys: [LIKE, ["winter", "wintertime", "winner", "winters"]],
    distractors: ["iLikeSummer", "iLikeSpring"] },
  iLikeSpring: { id: "iLikeSpring", en: "I like spring.", ja: "はるが すきです。", keys: [LIKE, ["spring", "springtime", "springs"]],
    distractors: ["iLikeWinter", "iLikeAutumn"] },
  iLikeSummer: { id: "iLikeSummer", en: "I like summer.", ja: "なつが すきです。", keys: [LIKE, ["summer", "summertime", "sumer", "summers"]],
    distractors: ["iLikeWinter", "iLikeAutumn"] },
  iLikeAutumn: { id: "iLikeAutumn", en: "I like autumn.", ja: "あきが すきです。", keys: [LIKE, ["autumn", "autum", "fall", "autumns"]],
    distractors: ["iLikeSpring", "iLikeSummer"] },
  letsMakeAMountain: { id: "letsMakeAMountain", en: "Let's make a mountain!", ja: "やまを つくろう！",
    keys: [["make", "made", "build", "draw"], ["mountain", "mountains", "mountin", "mounten", "mount"]],
    distractors: ["letsMakeARiver", "letsMakeASnowman"] },
  letsMakeASkiLift: { id: "letsMakeASkiLift", en: "Let's make a ski lift!", ja: "リフトを つくろう！",
    keys: [["make", "made", "build", "draw"], ["lift", "lifts", "left", "lif", "ski lift", "chair"]],
    distractors: ["letsGoSkiing", "letsMakeAMountain"] },
  letsGoSkiing: { id: "letsGoSkiing", en: "Let's go skiing!", ja: "スキーに いこう！",
    keys: [["go", "goes", "going"], ["skiing", "ski", "skis", "skee", "skiing.", "sky", "skiin"]],
    forbid: ["sled", "sledding"], distractors: ["letsGoSledding", "letsMakeASnowman"] },
  imReady: { id: "imReady", en: "Yes! I'm ready!", ja: "うん！ じゅんび できたよ！",
    keys: [[...YES, "ready", "reddy", "redy", "already", "i'm ready", "im ready"]], forbid: NO, distractors: ["itsCold", "letsGo"] },
  letsGoSledding: { id: "letsGoSledding", en: "Let's go sledding!", ja: "そりに いこう！",
    keys: [["go", "goes", "going"], ["sledding", "sled", "sleds", "sledging", "sledge", "slide", "sliding", "sleigh"]],
    forbid: ["ski", "skiing"], distractors: ["letsGoSkiing", "letsMakeASnowman"] },
  letsMakeASnowman: { id: "letsMakeASnowman", en: "Let's make a snowman!", ja: "ゆきだるまを つくろう！",
    keys: [["make", "made", "build", "draw", "roll"], ["snowman", "snowmen", "snow man", "snow men", "snowmans", "snoman"]],
    distractors: ["letsGoSledding", "letsMakeAMountain"] },
  letsLightTheLanterns: { id: "letsLightTheLanterns", en: "Let's light the lanterns!", ja: "とうろうに ひを つけよう！",
    keys: [["light", "lights", "lite", "turn on"], ["lantern", "lanterns", "lanton", "lantan", "lamp", "lamps"]],
    distractors: ["letsMakeASnowman", "letsGo"] },
  itsHot: { id: "itsHot", en: "It's hot!", ja: "あつい！", keys: [["hot", "hut", "hat", "hots", "warm"]], forbid: ["cold"],
    distractors: ["itsCold", "thankYou"] },
  iWantHotChocolate: { id: "iWantHotChocolate", en: "I want hot chocolate, please.", ja: "ホットチョコレートが ほしいです。",
    keys: [WANT, ["chocolate", "chocolates", "choco", "cocoa", "coco", "chocolat"]], distractors: ["iWantSoup", "iWantStew"] },
  iWantSoup: { id: "iWantSoup", en: "I want soup, please.", ja: "スープが ほしいです。", keys: [WANT, ["soup", "soups", "soop", "super", "sup"]],
    distractors: ["iWantStew", "iWantHotChocolate"] },
  iWantCurryRice: { id: "iWantCurryRice", en: "I want curry rice, please.", ja: "カレーライスが ほしいです。",
    keys: [WANT, ["curry", "curry rice", "kare", "carry", "kari", "currie", "curries"]], distractors: ["iWantStew", "iWantSoup"] },
  iWantStew: { id: "iWantStew", en: "I want stew, please.", ja: "シチューが ほしいです。", keys: [WANT, ["stew", "stews", "stu", "stool", "shichu", "stu."]],
    distractors: ["iWantSoup", "iWantCurryRice"] },
  iWantASweetPotato: { id: "iWantASweetPotato", en: "I want a sweet potato, please.", ja: "やきいもが ほしいです。",
    keys: [WANT, ["potato", "potatoes", "sweet potato", "yakiimo", "potata", "tomato"]], distractors: ["iWantSoup", "iWantHotChocolate"] },
  // ---- Pet Shop (postgame): "What animal do you like?" answered with one of its four pets.
  iLikeDogs: { id: "iLikeDogs", en: "I like dogs.", ja: "いぬが すきです。", keys: [LIKE, ["dog", "dogs", "doggy", "doggie", "dug", "doug", "dock", "dawg"]], distractors: ["iLikeCats", "iLikeBirds"] },
  iLikeCats: { id: "iLikeCats", en: "I like cats.", ja: "ねこが すきです。", keys: [LIKE, ["cat", "cats", "kat", "kats", "kitty", "kitten", "kittens", "cut"]], distractors: ["iLikeDogs", "iLikeSnakes"] },
  iLikeBirds: { id: "iLikeBirds", en: "I like birds.", ja: "とりが すきです。", keys: [LIKE, ["bird", "birds", "burd", "burds", "berd", "bert", "bud"]], distractors: ["iLikeSnakes", "iLikeDogs"] },
  iLikeSnakes: { id: "iLikeSnakes", en: "I like snakes.", ja: "へびが すきです。", keys: [LIKE, ["snake", "snakes", "snak", "snack", "snacks", "sneak", "snaik"]], distractors: ["iLikeBirds", "iLikeCats"] },
  // ---- end Four Seasons Town
  ...alphabetPhrases()
};
