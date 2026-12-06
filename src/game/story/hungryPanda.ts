import type { Story } from "./lostBalloon.ts";

/** Monkey is drawn on page 2, ready for its first appearance on page 3 with the banana. */
export const hungryPanda: Story = {
  id: "hungryPanda.v1",
  title: "The Hungry Panda",
  titleJa: "はらぺこ パンダ",
  coverColor: "#b47c35",
  pages: [
    {
      sentence: "This is a panda.", guidance: "パンダを かこう！", draw: "panda",
      items: [{ ref: "panda", x: 0.50, y: 0.59, s: 0.64 }],
      background: { sky: "#dceff8", grass: "#cce9bd", horizon: 0.69 }
    },
    {
      sentence: "The panda is hungry.", guidance: "つぎの ページの おさるさんを かこう！", draw: "monkey",
      items: [{ ref: "panda", x: 0.43, y: 0.64, s: 0.58 }],
      background: { sky: "#f9e4d5", grass: "#dcf0bc", horizon: 0.73 }
    },
    {
      sentence: "A monkey has a banana.", guidance: "バナナを かこう！", draw: "banana",
      items: [{ ref: "monkey", x: 0.41, y: 0.58, s: 0.68 }, { ref: "banana", x: 0.69, y: 0.54, s: 0.33 }],
      background: { sky: "#ebe3f5", grass: "#c5e5ce", horizon: 0.76 }
    },
    {
      sentence: "Here you are!", guidance: "バナナを パンダに あげよう！", draw: null,
      items: [{ ref: "panda", x: 0.27, y: 0.64, s: 0.53 }, { ref: "monkey", x: 0.73, y: 0.61, s: 0.57 }, { ref: "banana", x: 0.50, y: 0.59, s: 0.26 }],
      background: { sky: "#d5edf3", grass: "#e4efba", horizon: 0.75 }
    },
    {
      sentence: "Thank you! It's yummy!", guidance: "すきな かざりを くわえても いいよ！", draw: null,
      items: [{ ref: "panda", x: 0.35, y: 0.62, s: 0.59 }, { ref: "banana", x: 0.52, y: 0.57, s: 0.24 }, { ref: "monkey", x: 0.76, y: 0.64, s: 0.47 }],
      background: { sky: "#fae3e4", grass: "#d8ecc4", horizon: 0.72 }
    }
  ]
};
