/** Small cinematic helpers for the winter story (the same caption card and camera paths as autumn's scenes). */
import { Vector3 } from "three";
import { h } from "../../../ui/dom.ts";
import type { View } from "../../../world/areas/room.ts";
import { animate, ease } from "../../../world/tween.ts";
import type { SceneCamera, StoryContext } from "../types.ts";

export const v3 = (p: readonly number[]) => new Vector3(p[0], p[1], p[2]);
export const view = (pos: readonly number[], look: readonly number[]): View => ({ pos: v3(pos), look: v3(look) });
export const viewOf = (v: { pos: readonly number[]; look: readonly number[] }): View => view(v.pos, v.look);

/** A caption card at the bottom of the screen, kept through scenic mode. */
export function card(ctx: StoryContext, test: string) {
  const en = h("strong", {}), ja = h("div", { lang: "ja" });
  const el = h("section", { class: "scenic-keep", "data-test": test, style: {
    position: "absolute", left: "50%", bottom: "24px", transform: "translateX(-50%)", width: "max-content",
    maxWidth: "calc(100% - 32px)", padding: "14px 22px", borderRadius: "18px", textAlign: "center",
    background: "rgba(255, 250, 231, .9)", color: "var(--ink)", boxShadow: "var(--shadow)", opacity: "0", zIndex: "12",
    // A caption: never in the way of a choice or Next under it (an invisible card blocked the finale's season answer).
    pointerEvents: "none"
  } }, en, ja);
  ctx.g.ui.append(el);
  return {
    show: async (e: string, j: string) => {
      en.textContent = e; ja.textContent = j;
      await animate(0.5, (t) => { el.style.opacity = String(t); });
    },
    hide: () => animate(0.5, (t) => { el.style.opacity = String(1 - t); }),
    remove: () => el.remove()
  };
}

/** A camera path sampled once (per-frame `set` with snap). */
export function along(camera: SceneCamera, points: View[]) {
  const out = { pos: new Vector3(), look: new Vector3() };
  return (t: number) => {
    const k = ease.inOut(Math.min(1, Math.max(0, t))) * (points.length - 1);
    const i = Math.min(points.length - 2, Math.floor(k)), f = k - i;
    out.pos.lerpVectors(points[i].pos, points[i + 1].pos, f);
    out.look.lerpVectors(points[i].look, points[i + 1].look, f);
    camera.set(out, true);
  };
}
