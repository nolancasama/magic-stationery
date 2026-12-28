/**
 * The year finale's memory album (2026-12-28 winter): the child's own drawings from each season as instant photos
 * that slide in beside the camera tour. Only saved drawings are shown; a season with none shows its name alone.
 */
import { renderArt, type Art } from "../../../draw/art.ts";
import { h } from "../../../ui/dom.ts";
import { animate } from "../../../world/tween.ts";
import type { Season } from "../../calendar.ts";
import type { SeasonsSave } from "../../save.ts";
import { WINTER_ART } from "./progress.ts";

export interface Memory { art: Art; en: string; ja: string }

const PICKS: Record<Season, readonly [string, string, string][]> = {
  spring: [["spring-river", "The river", "かわ"], ["spring-bridge", "The bridge", "はし"], ["spring-sakura", "Cherry blossoms", "さくら"],
    ["spring-food", "The picnic", "ピクニック"]],
  summer: [["summer-lake", "The lake", "みずうみ"], ["summer-ring", "Swimming", "すいえい"], ["summer-goldfish", "The matsuri", "まつり"],
    ["summer-yukata", "My yukata", "ゆかた"]],
  autumn: [["autumn-waterfall", "Waterfall Valley", "たきの たに"], ["autumn-apple", "The harvest", "しゅうかく"],
    ["autumn-scarf", "My scarf", "マフラー"]],
  winter: [[WINTER_ART.mountain, "The mountain", "やま"], [WINTER_ART.liftChair, "The ski lift", "リフト"],
    [WINTER_ART.skis, "Skiing", "スキー"], [WINTER_ART.sculpture, "The snow festival", "ゆきまつり"]]
};

export const SEASON_TITLES: Record<Season, [string, string]> = {
  spring: ["Spring", "はる"], summer: ["Summer", "なつ"], autumn: ["Autumn", "あき"], winter: ["Winter", "ふゆ"]
};

/** Up to four of the child's drawings for a season, in story order (houses and fireworks fill gaps). */
export function seasonMemories(save: SeasonsSave, season: Season): Memory[] {
  const out: Memory[] = [];
  for (const [key, en, ja] of PICKS[season]) {
    const art = save.creations[key];
    if (art) out.push({ art, en, ja });
  }
  if (season === "spring") {
    const walls = save.houses.find((house) => house?.parts.walls)?.parts.walls;
    if (walls && out.length < 4) out.splice(2, 0, { art: walls, en: "Our houses", ja: "いえ" });
  }
  if (season === "summer" && save.fireworks[0] && out.length < 4) out.push({ art: save.fireworks[0], en: "Fireworks", ja: "はなび" });
  return out.slice(0, 4);
}

/** The album overlay: one season at a time, photos dealt in from the right with a slight tilt. */
export function memoryAlbum(parent: HTMLElement) {
  const title = h("div", { style: { font: "700 26px/1.2 var(--font, sans-serif)", color: "#5a3e2b", textShadow: "0 1px 0 #fff" } });
  const strip = h("div", { style: { display: "flex", gap: "14px", flexWrap: "wrap", justifyContent: "flex-end", maxWidth: "560px" } });
  const el = h("section", { class: "scenic-keep", "data-test": "winter-memories", style: {
    position: "absolute", right: "28px", top: "50%", transform: "translateY(-50%)", display: "flex", flexDirection: "column",
    alignItems: "flex-end", gap: "12px", pointerEvents: "none", zIndex: "12", opacity: "0"
  } }, title, strip);
  parent.append(el);
  return {
    async show(season: Season, memories: Memory[]) {
      const [en, ja] = SEASON_TITLES[season];
      title.textContent = `${en} · ${ja}`;
      strip.replaceChildren();
      el.dataset.season = season;
      el.dataset.count = String(memories.length);
      await animate(0.4, (t) => { el.style.opacity = String(t); });
      for (const [i, memory] of memories.entries()) {
        const picture = renderArt(memory.art, 150, { autoFill: true }).canvas;
        Object.assign(picture.style, { width: "120px", height: "120px", objectFit: "contain", background: "#fbf7ee", display: "block" });
        const photo = h("figure", { "data-test": "winter-memory", style: {
          margin: "0", padding: "8px 8px 6px", background: "#fffdf8", borderRadius: "4px", boxShadow: "0 6px 16px rgba(0,0,0,.25)",
          transform: `rotate(${(i % 2 ? 3 : -3) + (i - 1.5)}deg) translateX(40px)`, opacity: "0", textAlign: "center"
        } }, picture, h("figcaption", { style: { font: "600 13px/1.25 var(--font, sans-serif)", color: "#4a3b30", marginTop: "4px" } },
          memory.en, h("div", { lang: "ja", style: { fontSize: "11px", opacity: ".8" } }, memory.ja)));
        strip.append(photo);
        const tilt = (i % 2 ? 3 : -3) + (i - 1.5);
        await animate(0.45, (t) => {
          photo.style.opacity = String(t);
          photo.style.transform = `rotate(${tilt}deg) translateX(${(1 - t) * 40}px)`;
        });
      }
    },
    hide: () => animate(0.4, (t) => { el.style.opacity = String(1 - t); }),
    remove: () => el.remove()
  };
}
