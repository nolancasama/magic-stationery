import { audio } from "../../audio/audio.ts";
import { h } from "../../ui/dom.ts";
import { animate, wait } from "../../world/tween.ts";

/**
 * "Completed! / かんせい！" over a finished house (2026-12-15, DESIGN_DECISIONS "Plan review: Pet Shop visibility and
 * spring refinements" §5). No button: it rises in with a sparkle burst and a sound, holds while the child looks at
 * the house, and fades on its own. `big` (the second house, which finishes the street) is larger, holds longer and
 * plays the fanfare. Sounds go through the SFX bus, so the sound setting applies.
 */
export async function showCompleted(host: HTMLElement, big: boolean) {
  const sparks = Array.from({ length: big ? 14 : 8 }, (_, i) => {
    const angle = (i / (big ? 14 : 8)) * Math.PI * 2 + 0.3;
    return h("span", { "aria-hidden": "true", "data-dx": Math.cos(angle), "data-dy": Math.sin(angle), style: {
      position: "absolute", left: "50%", top: "50%", width: big ? "14px" : "10px", height: big ? "14px" : "10px",
      marginLeft: "-6px", marginTop: "-6px", borderRadius: "50%", pointerEvents: "none",
      background: i % 2 ? "#ffd54f" : "#ff8fb1", boxShadow: "0 0 8px rgba(255, 220, 120, .9)"
    } });
  });
  const card = h("section", {
    class: "seasons-completed", "data-test": "seasons-house-completed", role: "status", "aria-live": "polite",
    style: {
      position: "absolute", left: "50%", top: big ? "26%" : "22%", transform: "translate(-50%, -50%) scale(.6)",
      padding: big ? "18px 42px" : "12px 30px", borderRadius: "22px", textAlign: "center", pointerEvents: "none",
      background: "rgba(255, 250, 231, .94)", color: "var(--ink)", boxShadow: "var(--shadow)",
      border: big ? "4px solid #ffd54f" : "3px solid #f6c3d3", opacity: "0", zIndex: "14"
    }
  },
  h("strong", { style: { display: "block", fontSize: big ? "44px" : "32px", letterSpacing: ".02em" } }, "Completed!"),
  h("div", { lang: "ja", style: { fontSize: big ? "24px" : "19px", marginTop: "2px" } }, "かんせい！"),
  ...sparks);
  card.dataset.big = String(big);
  host.append(card);
  try {
    if (big) audio.fanfare();
    else audio.sparkle(6, 880);
    await animate(0.45, (t) => {
      const pop = t < 0.7 ? t / 0.7 * 1.08 : 1.08 - (t - 0.7) / 0.3 * 0.08;
      card.style.opacity = String(Math.min(1, t * 2));
      card.style.transform = `translate(-50%, -50%) scale(${0.6 + 0.4 * pop})`;
    });
    if (big) audio.sparkle(7, 1046);
    // The sparkles fly out once and fade while the words stay.
    const reach = big ? 150 : 110;
    await animate(0.9, (t) => {
      const e = 1 - (1 - t) * (1 - t);
      for (const spark of sparks) {
        const dx = Number(spark.dataset.dx), dy = Number(spark.dataset.dy);
        spark.style.transform = `translate(${dx * reach * e}px, ${dy * reach * 0.6 * e}px) scale(${1 - t * 0.6})`;
        spark.style.opacity = String(1 - t);
      }
    });
    await wait(big ? 2.4 : 1.5); // timed-mechanic: time to look at the finished house
    await animate(0.6, (t) => { card.style.opacity = String(1 - t); });
  } finally { card.remove(); }
}
