import type { PlaceId } from "../world/areas/town.ts";
import { isBuilt, isOpen } from "./levels/index.ts";
import { festivalOpen, gymUnits, mainStoryDone, middleOpen, newShops, placeProgress, type SaveData } from "./save.ts";

export interface TownGuideLine {
  en: string;
  ja: string;
}

export interface TownGuide {
  stage: "START" | "MIDDLE" | "FESTIVAL" | "DONE";
  lines: TownGuideLine[];
  /** All eligible suggestions; the conversation can show at most three. */
  places: PlaceId[];
}

/** Optional directions, using the same stage order as Game.nextPlace(). */
export function townGuide(save: SaveData): TownGuide {
  if (!middleOpen(save)) {
    return {
      stage: "START",
      lines: [
        { en: "Hi! Let's go to the **stationery store**!", ja: "ぶんぼうぐやに いこう！" },
        { en: "You need a **magic pen**!", ja: "まほうの ペンが いるよ！" }
      ],
      places: []
    };
  }
  if (mainStoryDone(save)) {
    const shops = newShops(save);
    const lines: TownGuideLine[] = [{ en: "We did it! The town is back!", ja: "やったね！ まちが もどったよ！" }];
    if (shops.length) lines.push({
      en: `Let's visit the ${shops.map((s) => `**${s.en.toLowerCase()}**`).join(" and the ")}!`,
      ja: `${shops.map((s) => s.ja).join("と ")}に いってみよう！`
    });
    return { stage: "DONE", lines, places: [] };
  }
  if (festivalOpen(save)) {
    return {
      stage: "FESTIVAL",
      lines: [
        { en: "Great! Let's go to the **gym**!", ja: "すごい！ たいいくかんに いこう！" },
        { en: "It's time for the **festival**!", ja: "うんどうかいの じかんだよ！" }
      ],
      places: []
    };
  }
  const gym = gymUnits(save);
  const gymEquipmentDone = gym.done - (save.gym.steps.includes("festival") ? 1 : 0);
  const places = (["school", "zoo", "market", "gym"] as PlaceId[]).filter((place) =>
    isBuilt(place) && isOpen(place, save) &&
    (place === "gym" ? gymEquipmentDone < gym.total - 1 : placeProgress(save, place) < 1)
  );
  return { stage: "MIDDLE", lines: [{ en: "Where do you want to go?", ja: "どこに いく？" }], places };
}

/** A suggestion never changes a level's availability or progress. */
export function townGuideSuggestion(place: PlaceId): TownGuideLine {
  const names: Record<PlaceId, [string, string]> = {
    store: ["stationery store", "ぶんぼうぐや"],
    school: ["classroom", "きょうしつ"],
    zoo: ["zoo", "どうぶつえん"],
    market: ["supermarket", "スーパーマーケット"],
    gym: ["gym", "たいいくかん"],
    toys: ["toy store", "おもちゃや"],
    graphics: ["graphics shop", "グラフィックショップ"],
    books: ["bookstore", "ほんや"],
    pets: ["pet shop", "ペットショップ"]
  };
  const [en, ja] = names[place];
  return { en: `Let's help the **${en}**!`, ja: `${ja}を たすけよう！` };
}
