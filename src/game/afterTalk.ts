import type { PhraseId } from "../speech/phrases.ts";
import type { RoomPlace } from "./game.ts";

export const REWARDS = {
  pencilBadge: { en: "Pencil badge", ja: "えんぴつバッジ", icon: "✏️", head: false },
  yellowHat: { en: "Yellow school hat", ja: "きいろい つうがくぼう", icon: "👒", head: true },
  pandaEars: { en: "Panda-ears headband", ja: "パンダの みみカチューシャ", icon: "🐼", head: true },
  apron: { en: "Apron", ja: "エプロン", icon: "🧑‍🍳", head: false },
  sportsHeadband: { en: "Sports headband", ja: "はちまき", icon: "🎽", head: true }
} as const;

export type RewardId = keyof typeof REWARDS;

export const PLACE_REWARD: Record<RoomPlace, RewardId> = {
  store: "pencilBadge", school: "yellowHat", zoo: "pandaEars", market: "apron", gym: "sportsHeadband"
};

interface Line { en: string; ja: string }
interface Exchange {
  line: Line;
  answer?: {
    options: [PhraseId, ...PhraseId[]];
    distractors?: PhraseId[];
    help: string;
  };
}

export const AFTER_TALK: Record<RoomPlace, readonly Exchange[]> = {
  store: [
    { line: { en: "Do you have a pencil?", ja: "えんぴつを もっていますか？" }, answer: { options: ["yesHereYouAre"], distractors: ["noIDont", "thankYou"], help: "えんぴつを わたそう！" } },
    { line: { en: "Do you have a pen?", ja: "ペンを もっていますか？" }, answer: { options: ["yesIDo"], distractors: ["noIDont", "thankYou"], help: "ペンを もっていると つたえよう！" } },
    { line: { en: "Thank you for helping the shop!", ja: "おみせを てつだってくれて ありがとう！" } }
  ],
  school: [
    { line: { en: "What time is it?", ja: "なんじですか？" }, answer: { options: ["itsEightThirty"], distractors: ["itsEight", "itsSeven"], help: "とけいは 8じ30ぷんだよ。" } },
    { line: { en: "Good morning!", ja: "おはよう！" }, answer: { options: ["goodMorning"], help: "おはようの あいさつを しよう！" } },
    { line: { en: "What subject do you like?", ja: "どの きょうかが すきですか？" }, answer: { options: ["iLikeEnglish", "iLikeMath"], help: "すきな きょうかを いってみよう！" } },
    { line: { en: "Thank you for helping our class!", ja: "きょうしつを なおしてくれて ありがとう！" } }
  ],
  zoo: [
    { line: { en: "What animal do you like?", ja: "どんな どうぶつが すきですか？" }, answer: { options: ["iLikePandas", "iLikeElephants", "iLikeMonkeys", "iLikePenguins"], help: "すきな どうぶつを いってみよう！" } },
    { line: { en: "Do you like pandas?", ja: "パンダは すきですか？" }, answer: { options: ["likeYes", "likeNo"], help: "パンダが すきか おしえてね。" } },
    { line: { en: "Thank you for helping the animals!", ja: "どうぶつたちを たすけてくれて ありがとう！" } }
  ],
  market: [
    { line: { en: "What do you want?", ja: "なにが ほしいですか？" }, answer: { options: ["wantApples", "wantOranges", "wantCarrots"], help: "ほしい たべものを いってみよう！" } },
    { line: { en: "How many?", ja: "いくつ？" }, answer: { options: ["onePlease", "twoPlease", "threePlease"], help: "ほしい かずを いってみよう！" } },
    { line: { en: "I want apples, please.", ja: "りんごを ください。" }, answer: { options: ["hereYouAre"], help: "りんごを わたそう！" } },
    { line: { en: "Thank you for helping with the food!", ja: "たべものを もどしてくれて ありがとう！" } }
  ],
  gym: [
    { line: { en: "What sport do you like?", ja: "どんな スポーツが すきですか？" }, answer: { options: ["iLikeSoccer", "iLikeBasketball", "iLikeBadminton", "iLikeBaseball"], help: "すきな スポーツを いってみよう！" } },
    { line: { en: "Let's play!", ja: "あそぼう！" }, answer: { options: ["letsYes"], distractors: ["hello", "thankYou"], help: "いっしょに あそぼう！" } },
    { line: { en: "Thank you for playing with us!", ja: "いっしょに あそんでくれて ありがとう！" } }
  ]
};

export function nextExchange(place: RoomPlace, previous = -1) {
  const exchanges = AFTER_TALK[place];
  const index = (previous + 1) % exchanges.length;
  return { index, exchange: exchanges[index] };
}
