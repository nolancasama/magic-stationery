/**
 * Optional conversations (2026-11-29): people in restored places and strolling in town can be
 * talked to. Each place's host has one English challenge that gives the *player* a cosmetic reward
 * the first time it is answered; afterwards (and for everyone else) short small talk rotates, with
 * an occasional comment on what the player is wearing. Pure content + choice; `game.ts` runs it.
 * Taro's town-guide talk is separate and unchanged.
 */
import type { PhraseId } from "../speech/phrases.ts";
import type { Extra } from "../world/characters.ts";
import type { NpcId, RoomPlace } from "./game.ts";

export type RewardSlot = "head" | "face" | "body" | "accessory";

/** Stable ids: they are saved. Only one item per slot is worn at a time. */
export const REWARDS = {
  pencilHat: { en: "Pencil hat", ja: "えんぴつ ぼうし", icon: "✏️", slot: "head" },
  starBadge: { en: "Gold star badge", ja: "きんの ほしバッジ", icon: "⭐", slot: "accessory" },
  animalEars: { en: "Animal ears", ja: "どうぶつの みみ", icon: "🐼", slot: "head" },
  shopApron: { en: "Shop apron", ja: "おみせの エプロン", icon: "🧑‍🍳", slot: "body" },
  sportsHeadband: { en: "Sports headband", ja: "はちまき", icon: "🎽", slot: "head" },
  toyCrown: { en: "Toy crown", ja: "おもちゃの かんむり", icon: "👑", slot: "head" },
  artistBeret: { en: "Artist beret", ja: "がかの ベレーぼう", icon: "🎨", slot: "head" }
} as const satisfies Record<string, { en: string; ja: string; icon: string; slot: RewardSlot }>;

export type RewardId = keyof typeof REWARDS;

/** How each reward is drawn on the player (character extras; the shop apron is green). */
export const REWARD_EXTRA: Record<RewardId, Extra> = {
  pencilHat: "pencilHat", starBadge: "starBadge", animalEars: "animalEars", shopApron: "apron", sportsHeadband: "sportsHeadband",
  toyCrown: "toyCrown", artistBeret: "artistBeret"
};
export const SHOP_APRON_COLOR = "#43a047";

export function rewardExtras(worn: readonly RewardId[]): Extra[] {
  return worn.map((id) => REWARD_EXTRA[id]);
}

/** Ids saved by the first version of this feature (same day), mapped to today's rewards. */
export const OLD_REWARD_IDS: Record<string, RewardId> = {
  pencilBadge: "pencilHat", yellowHat: "starBadge", pandaEars: "animalEars", apron: "shopApron"
};

export const PLACE_REWARD: Record<RoomPlace, RewardId> = {
  store: "pencilHat", school: "starBadge", zoo: "animalEars", market: "shopApron", gym: "sportsHeadband",
  toys: "toyCrown", graphics: "artistBeret"
};

export interface Line { en: string; ja: string }

export interface Question {
  line: Line;
  /** Right answers (a choice question accepts any of them). */
  options: [PhraseId, ...PhraseId[]];
  /** Wrong tap cards shown with a one-answer question. */
  distractors?: PhraseId[];
  help: string;
  /** Said after a right answer, per answer when it matters. */
  reply?: Partial<Record<PhraseId, Line>> & { default?: Line };
}

export interface Talk {
  /** Said first (a greeting, a comment on the outfit…). */
  lines: Line[];
  question?: Question;
  /** Unlocked by a right answer (only offered while not yet earned). */
  reward?: RewardId;
}

const HOSTS: Record<RoomPlace, NpcId> = { store: "penny", school: "mori", zoo: "oka", market: "green", gym: "kato", toys: "tomo", graphics: "iro" };

/** Each host's challenge: the reward's English. */
const CHALLENGE: Record<RoomPlace, { lines: Line[]; question: Question }> = {
  store: {
    lines: [{ en: "Thank you for helping my **shop**!", ja: "おみせを たすけてくれて ありがとう！" }],
    question: {
      line: { en: "Do you have a **pencil**?", ja: "えんぴつを もっていますか？" },
      options: ["yesIDo"], distractors: ["noIDont", "thankYou"], help: "もっているなら「Yes, I do.」"
    }
  },
  school: {
    lines: [{ en: "Good morning! Look at the **clock**.", ja: "おはよう！ とけいを みてね。" }],
    question: {
      line: { en: "What **time** is it?", ja: "なんじですか？" },
      options: ["itsEightThirty"], distractors: ["itsEight", "itsSeven"], help: "とけいは 8じ30ぷん：「It's eight thirty.」"
    }
  },
  zoo: {
    lines: [{ en: "The animals are **happy** now!", ja: "どうぶつたちは もう げんき！" }],
    question: {
      line: { en: "What **animal** do you like?", ja: "どんな どうぶつが すきですか？" },
      options: ["iLikePandas", "iLikeElephants", "iLikeMonkeys", "iLikePenguins"], help: "すきな どうぶつ：「I like ___.」",
      reply: { default: { en: "Me too! I like **all** the animals!", ja: "ぼくも！ どうぶつ みんな すき！" } }
    }
  },
  market: {
    lines: [{ en: "Hello!", ja: "こんにちは！" }],
    question: {
      line: { en: "Do you like **apples**?", ja: "りんごは すきですか？" },
      options: ["likeYes", "likeNo"], help: "すきなら「Yes, I do.」 ／ すきじゃないなら「No, I don't.」",
      reply: {
        likeYes: { en: "Me too! Apples are **yummy**!", ja: "わたしも！ りんごは おいしいね！" },
        likeNo: { en: "OK! How about **oranges**?", ja: "そっか！ オレンジは どう？" }
      }
    }
  },
  gym: {
    lines: [{ en: "Great job today!", ja: "きょうは よく がんばったね！" }],
    question: {
      line: { en: "What **sport** do you like?", ja: "どんな スポーツが すきですか？" },
      options: ["iLikeSoccer", "iLikeBasketball", "iLikeBadminton", "iLikeBaseball"], help: "すきな スポーツ：「I like ___.」",
      reply: { default: { en: "Nice! Let's play **together**!", ja: "いいね！ いっしょに あそぼう！" } }
    }
  },
  toys: {
    lines: [{ en: "My shop is **full** of toys again!", ja: "おみせが また おもちゃで いっぱい！" }],
    question: {
      line: { en: "Do you like **toys**?", ja: "おもちゃは すきですか？" },
      options: ["yesIDo"], distractors: ["noIDont", "thankYou"], help: "すきなら「Yes, I do.」",
      reply: { default: { en: "Me too! Here is a **crown** for you!", ja: "わたしも！ かんむりを どうぞ！" } }
    }
  },
  graphics: {
    lines: [{ en: "Everyone loves your **designs**!", ja: "みんな あなたの デザインが だいすき！" }],
    question: {
      line: { en: "Do you like **drawing**?", ja: "えを かくのは すきですか？" },
      options: ["yesIDo"], distractors: ["noIDont", "thankYou"], help: "すきなら「Yes, I do.」",
      reply: { default: { en: "I knew it! You are an **artist**!", ja: "やっぱり！ あなたは アーティストだね！" } }
    }
  }
};

const thanks = (en: string, ja: string): Talk => ({ lines: [{ en, ja }] });
const ask = (line: Line, options: Question["options"], help: string, extra: Partial<Question> = {}): Talk =>
  ({ lines: [], question: { line, options, help, ...extra } });

/** Small talk in a restored place (anyone there, the host after the reward). */
const PLACE_TALK: Record<RoomPlace, Talk[]> = {
  store: [
    ask({ en: "Do you have a **pen**?", ja: "ペンを もっていますか？" }, ["yesIDo"], "「Yes, I do.」", { distractors: ["noIDont"] }),
    thanks("The shop is **colourful** again!", "おみせに いろが もどったね！"),
    ask({ en: "Do you like **pens**?", ja: "ペンは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」")
  ],
  school: [
    ask({ en: "What **subject** do you like?", ja: "どの きょうかが すきですか？" }, ["iLikeEnglish", "iLikeMath", "iLikePE"], "すきな きょうか：「I like ___.」"),
    ask({ en: "Good morning!", ja: "おはよう！" }, ["goodMorning"], "あいさつ：「Good morning!」"),
    thanks("Thank you for our **classroom**!", "きょうしつを ありがとう！")
  ],
  zoo: [
    ask({ en: "Do you like **pandas**?", ja: "パンダは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」"),
    ask({ en: "What **animal** do you like?", ja: "どんな どうぶつが すきですか？" }, ["iLikePandas", "iLikeElephants", "iLikeMonkeys", "iLikePenguins"], "「I like ___.」"),
    thanks("Look! The **penguins** are swimming!", "みて！ ペンギンが およいでる！")
  ],
  market: [
    ask({ en: "What do you **want**?", ja: "なにが ほしいですか？" }, ["wantApples", "wantOranges", "wantCarrots", "wantTomatoes", "wantEggs"], "「I want ___, please.」"),
    ask({ en: "How **many**?", ja: "いくつ？" }, ["onePlease", "twoPlease", "threePlease"], "かずを いおう：「Two, please.」"),
    thanks("The food is **back**! Thank you!", "たべものが もどった！ ありがとう！")
  ],
  gym: [
    ask({ en: "Let's play!", ja: "あそぼう！" }, ["letsYes"], "「Yes, let's!」", { distractors: ["hello", "thankYou"] }),
    ask({ en: "What **sport** do you like?", ja: "どんな スポーツが すきですか？" }, ["iLikeSoccer", "iLikeBasketball", "iLikeBadminton", "iLikeBaseball"], "「I like ___.」"),
    thanks("Thank you for playing with us!", "いっしょに あそんでくれて ありがとう！")
  ],
  toys: [
    ask({ en: "Do you like **kites**?", ja: "たこは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」"),
    ask({ en: "Let's play!", ja: "あそぼう！" }, ["letsYes"], "「Yes, let's!」", { distractors: ["hello", "thankYou"] }),
    thanks("Your toys make everyone **smile**!", "あなたの おもちゃで みんな にこにこ！")
  ],
  graphics: [
    ask({ en: "Do you like **colours**?", ja: "いろは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」"),
    ask({ en: "Do you have a **pencil**?", ja: "えんぴつを もっていますか？" }, ["yesIDo"], "「Yes, I do.」", { distractors: ["noIDont"] }),
    thanks("Look at the **sign**! It's beautiful!", "かんばんを みて！ きれいだね！")
  ]
};

/** People in town (Taro is the guide and keeps his own talk). */
export const TOWN_TALK: Partial<Record<NpcId, Talk[]>> = {
  penny: [
    ask({ en: "Do you like **pens**?", ja: "ペンは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」"),
    thanks("Come to my **shop** again!", "また おみせに きてね！")
  ],
  mori: [
    ask({ en: "What **subject** do you like?", ja: "どの きょうかが すきですか？" }, ["iLikeEnglish", "iLikeMath", "iLikePE"], "「I like ___.」"),
    thanks("Our **school** is lovely now!", "がっこうが すてきに なったね！")
  ],
  ken: [
    ask({ en: "What **subject** do you like?", ja: "どの きょうかが すきですか？" }, ["iLikePE", "iLikeEnglish", "iLikeMath"], "「I like ___.」",
      { reply: { iLikePE: { en: "Me too! I like **P.E.**!", ja: "ぼくも！ たいいくが すき！" }, default: { en: "Cool! I like **P.E.**!", ja: "いいね！ ぼくは たいいくが すき！" } } }),
    thanks("Hi! The school is **fun** now!", "やあ！ がっこう たのしいね！")
  ],
  yui: [
    ask({ en: "Do you like **pandas**?", ja: "パンダは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」",
      { reply: { likeYes: { en: "Me too! Pandas are **cute**!", ja: "わたしも！ パンダ かわいい！" } } }),
    thanks("Hello! Nice **day**!", "こんにちは！ いい てんきだね！")
  ],
  green: [
    ask({ en: "What **fruit** do you like?", ja: "どんな くだものが すきですか？" }, ["iLikeApples"], "「I like apples.」", { distractors: ["iLikeRed", "iLikePandas"] }),
    thanks("Come to my **supermarket**!", "わたしの スーパーに きてね！")
  ],
  kato: [
    ask({ en: "Can you play **soccer**?", ja: "サッカーは できますか？" }, ["yesICan", "noICant"], "「Yes, I can.」／「No, I can't.」",
      { reply: { yesICan: { en: "Great! Let's play!", ja: "すごい！ いっしょに やろう！" }, noICant: { en: "Let's **practise** together!", ja: "いっしょに れんしゅうしよう！" } } }),
    thanks("Let's be **healthy**!", "げんきに いこう！")
  ],
  oka: [
    ask({ en: "What **animal** do you like?", ja: "どんな どうぶつが すきですか？" }, ["iLikePandas", "iLikeElephants", "iLikeMonkeys", "iLikePenguins"], "「I like ___.」"),
    thanks("Visit the **zoo** again!", "また どうぶつえんに きてね！")
  ],
  tomo: [
    ask({ en: "Do you like **kites**?", ja: "たこは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」",
      { reply: { likeYes: { en: "Me too! Look at the **kite**!", ja: "わたしも！ たこを みて！" } } }),
    thanks("My toy store is **full** again!", "おもちゃやが また いっぱいに なったよ！")
  ],
  iro: [
    ask({ en: "Do you like **colours**?", ja: "いろは すきですか？" }, ["likeYes", "likeNo"], "「Yes, I do.」／「No, I don't.」"),
    thanks("Look at my **sign**! Thank you!", "かんばんを みて！ ありがとう！")
  ]
};

/** Comments on what the player is wearing. */
const REACTION: Record<RewardId, Line> = {
  pencilHat: { en: "Nice **hat**!", ja: "すてきな ぼうし！" },
  starBadge: { en: "A **gold star**! Great!", ja: "きんの ほし！ すごい！" },
  animalEars: { en: "I like your **ears**!", ja: "その みみ、かわいい！" },
  shopApron: { en: "Nice **apron**!", ja: "すてきな エプロン！" },
  sportsHeadband: { en: "Cool **headband**!", ja: "はちまき、かっこいい！" },
  toyCrown: { en: "Wow, a **crown**! Like a king!", ja: "わあ、かんむり！ おうさまみたい！" },
  artistBeret: { en: "What a cool **beret**!", ja: "ベレーぼう、かっこいい！" }
};

/** The place's host (the challenge giver). */
export function hostOf(place: RoomPlace): NpcId {
  return HOSTS[place];
}

/**
 * What a person says this time. `count`: how many times they were talked to before (rotates
 * the small talk so the same line does not come twice in a row). `completed` determines which
 * town owners may offer their own place's challenge; room talk already requires restoration.
 */
export function pickTalk(where: RoomPlace | "town", who: NpcId, count: number, earned: readonly RewardId[], worn: readonly RewardId[], completed: readonly RoomPlace[] = []): Talk {
  const ownerPlace = where === "town"
    ? completed.find((place) => who === HOSTS[place])
    : who === HOSTS[where] ? where : undefined;
  if (ownerPlace && !earned.includes(PLACE_REWARD[ownerPlace])) {
    const c = CHALLENGE[ownerPlace];
    return { lines: c.lines, question: c.question, reward: PLACE_REWARD[ownerPlace] };
  }
  const pool = where === "town" ? TOWN_TALK[who] ?? [thanks("Hello!", "こんにちは！")] : PLACE_TALK[where];
  // Hosts who already gave the reward still ask their challenge question now and then.
  const options = ownerPlace ? [...pool, { lines: CHALLENGE[ownerPlace].lines, question: CHALLENGE[ownerPlace].question }] : pool;
  const talk = options[count % options.length];
  // Every other talk, someone wearing a reward hears about it.
  const wearing = worn[count % Math.max(1, worn.length)];
  if (wearing && count % 2 === 1) return { ...talk, lines: [REACTION[wearing], ...talk.lines] };
  return talk;
}
