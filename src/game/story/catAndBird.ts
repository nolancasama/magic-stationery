import type { Story } from "./lostBalloon.ts";

export const catAndBird: Story = {
  id: "catAndBird.v1",
  title: "The Cat and the Bird",
  titleJa: "ねこと とり",
  coverColor: "#655596",
  pages: [
    {
      sentence: "This is a cat.", guidance: "ねこを かこう！", draw: "cat",
      items: [{ ref: "cat", x: 0.50, y: 0.59, s: 0.64 }],
      background: { sky: "#dceff8", grass: "#cce9bd", horizon: 0.69 }
    },
    {
      sentence: "The cat sees a bird.", guidance: "とりを かこう！", draw: "bird",
      items: [{ ref: "cat", x: 0.32, y: 0.65, s: 0.55 }, { ref: "bird", x: 0.72, y: 0.44, s: 0.35 }],
      background: { sky: "#f9e4d5", grass: "#dcf0bc", horizon: 0.73 }
    },
    {
      sentence: "The bird is in a tree.", guidance: "きを かこう！", draw: "tree",
      items: [{ ref: "tree", x: 0.54, y: 0.53, s: 0.83 }, { ref: "bird", x: 0.65, y: 0.27, s: 0.30 }],
      background: { sky: "#ebe3f5", grass: "#c5e5ce", horizon: 0.76 }
    },
    {
      sentence: '"Can you fly?" asks the cat.', guidance: "ねこと とりを ならべよう！", draw: null,
      items: [{ ref: "tree", x: 0.70, y: 0.50, s: 0.77 }, { ref: "bird", x: 0.72, y: 0.27, s: 0.28 }, { ref: "cat", x: 0.25, y: 0.69, s: 0.48 }],
      background: { sky: "#d5edf3", grass: "#e4efba", horizon: 0.78 }
    },
    {
      sentence: '"Yes, I can!" The bird flies.', guidance: "すきな かざりを くわえても いいよ！", draw: null,
      items: [{ ref: "tree", x: 0.78, y: 0.57, s: 0.64 }, { ref: "cat", x: 0.28, y: 0.72, s: 0.44 }, { ref: "bird", x: 0.51, y: 0.33, s: 0.36 }],
      background: { sky: "#fae3e4", grass: "#d8ecc4", horizon: 0.76 }
    }
  ]
};
