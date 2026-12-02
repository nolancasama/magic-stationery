/**
 * What the toy store's and graphics shop's customers say (2026-12-02 overhaul): a general request,
 * then one detail per question (see orderTalk.ts). Pure data, shared by the level scripts and tests.
 */
import type { OrderTalk } from "./orderTalk.ts";
import type { ProductKind, ToyKind } from "./save.ts";

export const TOY_TALKS: Record<ToyKind, OrderTalk> = {
  kite: {
    opening: ["I'm looking for a toy!", "おもちゃを さがしているんだ！"], opens: [],
    product: ["I want a kite!", "たこが ほしいな！"],
    picture: ["An elephant, please!", "ぞうの えに してね！"]
  },
  car: {
    opening: ["I want a toy!", "おもちゃが ほしいな！"], opens: [],
    product: ["I want a car!", "くるまが ほしいな！"],
    colour: ["Red, please!", "あかに してね！"],
    picture: ["An apple, please!", "りんごの えに してね！"]
  },
  top: {
    opening: ["Can you make a toy for me?", "わたしに おもちゃを つくって くれる？"], opens: [],
    product: ["A spinning top, please!", "こまを おねがい！"],
    colour: ["Yellow, please!", "きいろに してね！"],
    picture: ["A soccer ball, please!", "サッカーボールの えに してね！"]
  },
  kendama: {
    opening: ["I want a kendama!", "けんだまが ほしいです！"], opens: ["product"],
    product: ["A kendama, please!", "けんだまを ください！"],
    colour: ["Blue, please!", "あおで おねがいします！"],
    picture: ["A penguin, please!", "ペンギンの えで おねがいします！"]
  },
  plush: {
    opening: ["I want a stuffed animal!", "ぬいぐるみが ほしいな！"], opens: ["product"],
    product: ["A stuffed animal, please!", "ぬいぐるみを ください！"],
    picture: ["A panda, please!", "パンダに してね！"],
    pictureQuestion: "whatAnimalDoYouWant"
  }
};

export const GFX_TALKS: Record<ProductKind, OrderTalk> = {
  tshirt: {
    opening: ["I want a **T-shirt**!", "Tシャツが ほしいな！"], opens: ["product"],
    product: ["A T-shirt, please!", "Tシャツを ください！"],
    colour: ["**Blue**, please!", "あおに してね！"],
    picture: ["A **panda**, please!", "パンダの えに してね！"]
  },
  poster: {
    opening: ["I need something for my classroom wall.", "きょうしつの かべに かざるものが ほしいの。"], opens: [],
    product: ["I want a **poster**!", "ポスターが ほしいです！"],
    picture: ["An **apple**, please!", "りんごの えで おねがいします！"]
  },
  banner: {
    opening: ["I want a **banner** for the sports festival!", "うんどうかいの バナーが ほしい！"], opens: ["product"],
    product: ["A banner, please!", "バナーを たのむ！"],
    picture: ["A **soccer ball**, please!", "サッカーボールの えで たのむ！"]
  },
  balloon: {
    opening: ["It's my party today!", "きょうは わたしの パーティーなの！"], opens: [],
    product: ["I want a **balloon**!", "ふうせんが ほしいな！"],
    colour: ["**Orange**, please!", "オレンジに してね！"],
    picture: ["A **monkey**, please!", "さるの えに してね！"]
  },
  tote: {
    opening: ["Do you have a **bag**?", "バッグは ありますか？"], opens: ["product"],
    reply: { phrase: "yesIDo", help: "「Yes, I do.」と こたえよう。" },
    product: ["A bag, please!", "バッグを ください！"],
    picture: ["A **penguin**, please!", "ペンギンの えで おねがいします！"]
  }
};
