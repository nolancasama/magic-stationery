import { STORY_ID, type Placement, type StoryArtId, type StoryPage, type StoryId } from "../postgame.ts";

export interface StoryScene {
  readonly sentence: string;
  readonly guidance: string;
  readonly draw: StoryArtId | null;
  /** The visible refs, in painting order, with their starting placements. */
  readonly items: readonly Readonly<Placement>[];
  readonly background: Readonly<{ sky: string; grass: string; horizon: number }>;
}

export interface Story {
  readonly id: StoryId;
  readonly coverColor?: string;
  readonly title: string;
  readonly titleJa: string;
  readonly pages: readonly StoryScene[];
}

export const lostBalloon: Story = {
  id: STORY_ID,
  title: "The Lost Balloon",
  titleJa: "なくした ふうせん",
  pages: [
    {
      sentence: "This is a rabbit.",
      guidance: "うさぎを かこう！",
      draw: "rabbit",
      items: [{ ref: "rabbit", x: 0.50, y: 0.59, s: 0.64 }],
      background: { sky: "#dceff8", grass: "#cce9bd", horizon: 0.69 }
    },
    {
      sentence: "The rabbit has a balloon.",
      guidance: "ふうせんを かこう！",
      draw: "balloon",
      items: [
        { ref: "rabbit", x: 0.35, y: 0.68, s: 0.51 },
        { ref: "balloon", x: 0.64, y: 0.41, s: 0.60 }
      ],
      background: { sky: "#f9e4d5", grass: "#dcf0bc", horizon: 0.73 }
    },
    {
      sentence: "Oh no! The balloon is in a tree!",
      guidance: "きを かこう！",
      draw: "tree",
      items: [
        { ref: "tree", x: 0.52, y: 0.53, s: 0.83 },
        { ref: "balloon", x: 0.68, y: 0.25, s: 0.36 }
      ],
      background: { sky: "#ebe3f5", grass: "#c5e5ce", horizon: 0.76 }
    },
    {
      sentence: "A bird can fly!",
      guidance: "とりを かこう！",
      draw: "bird",
      items: [{ ref: "bird", x: 0.51, y: 0.40, s: 0.54 }],
      background: { sky: "#d5edf3", grass: "#e4efba", horizon: 0.86 }
    },
    {
      sentence: "The bird helps the rabbit. Thank you!",
      guidance: "すきな かざりを くわえても いいよ！",
      draw: null,
      items: [
        { ref: "rabbit", x: 0.33, y: 0.68, s: 0.50 },
        { ref: "bird", x: 0.73, y: 0.59, s: 0.32 },
        { ref: "balloon", x: 0.53, y: 0.33, s: 0.45 }
      ],
      background: { sky: "#fae3e4", grass: "#d8ecc4", horizon: 0.72 }
    }
  ]
};

export function defaultPage(i: number, story: Story = lostBalloon): StoryPage {
  return { done: false, items: story.pages[i].items.map((item) => ({ ...item })), deco: null };
}
