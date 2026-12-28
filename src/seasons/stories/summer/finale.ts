import { Vector3 } from "three";
import { h } from "../../../ui/dom.ts";
import type { View } from "../../../world/areas/room.ts";
import type { Character, Pose } from "../../../world/characters.ts";
import { animate, ease } from "../../../world/tween.ts";
import type { SceneCamera, StoryContext } from "../types.ts";
import { offerAutumn } from "../autumn/scenes.ts";
import { fireworkArt } from "./progress.ts";

const LAUNCHES = [5.7, 8.1, 10.4, 13.3, 15, 18.3, 20.8, 23.8, 26.2, 28.7, 31.2, 35.3, 36.6, 38];
const REACTIONS: readonly Pose[] = ["cheer", "point", "laugh", "surprised"];

/** Sample the world curves once so the per-frame camera path reuses its vectors. */
function cameraPath(camera: SceneCamera, path: (t: number) => View) {
  const samples = Array.from({ length: 49 }, (_, i) => {
    const { pos, look } = path(i / 48);
    return { pos: pos.clone(), look: look.clone() };
  });
  const view = { pos: new Vector3(), look: new Vector3() };
  return (t: number) => {
    const index = 48 * ease.inOut(t);
    const left = Math.min(47, Math.floor(index)), right = left + 1;
    view.pos.lerpVectors(samples[left].pos, samples[right].pos, index - left);
    view.look.lerpVectors(samples[left].look, samples[right].look, index - left);
    camera.set(view, true);
  };
}

function fadeCover(ctx: StoryContext) {
  const cover = h("div", { class: "scenic-keep", "aria-hidden": "true", style: {
    position: "absolute", inset: "0", zIndex: "10", background: "#0a1023", opacity: "0", pointerEvents: "none"
  } });
  ctx.g.ui.append(cover);
  return {
    fade: (dark: boolean) => animate(0.55, (t) => { cover.style.opacity = String(dark ? t : 1 - t); }),
    remove: () => cover.remove()
  };
}

export async function summerFinale(ctx: StoryContext, gather: () => Promise<Character[]>, play = animate, cover = fadeCover(ctx),
  offer: (ctx: StoryContext) => Promise<boolean> = offerAutumn) {
  const world = ctx.town.summer;
  const art = fireworkArt(ctx.save);
  try {
    // A short fade covers everyone taking their places on the shore, so the show starts at once.
    await cover.fade(true);
    await ctx.scene(async (camera) => {
      camera.set(world.views.festival);
      const people = await gather();
      await cover.fade(false);
      const sky = world.fireworkSky;
      const look = new Vector3(sky.x, sky.y, sky.z);
      const actors = people.map((person, i) => {
        const previous = person.lookTarget;
        person.faceTo(sky.x, sky.z);
        person.lookTarget = look;
        return { person, previous, next: 6.7 + i * 0.22 + Math.random(), gesture: i };
      });
      const views = world.fireworkViews();
      const crowd = cameraPath(camera, views.crowd), pull = cameraPath(camera, views.pull);
      const active = new Set<Promise<void>>();
      let index = 0;
      let clean = false;
      let landed = false;
      let panorama = false;
      crowd(0);
      try {
        await play(43.5, (t) => {
          const time = 43.5 * t;
          if (time >= 3 && time < 6) crowd((time - 3) / 3);
          if (time >= 6 && !landed) { crowd(1); landed = true; }
          if (time >= 29 && !clean) { camera.clean(true); clean = true; }
          if (time >= 29 && !panorama) {
            const amount = Math.min(1, (time - 29) / 6);
            pull(amount);
            panorama = amount === 1;
          }
          for (const actor of actors) {
            if (time < actor.next) continue;
            actor.person.emote(REACTIONS[actor.gesture++ % REACTIONS.length], 1.25);
            actor.next = time + 2 + Math.random() * 4;
          }
          if (!art.length) return;
          while (active.size < 4 && index < LAUNCHES.length && time >= LAUNCHES[index]) {
            const shot = index++;
            const burst = world.launchFirework(art[shot % art.length], { index: (shot * 7 % 17) / 16, scale: 0.84 + (shot * 3 % 7) * 0.065 });
            active.add(burst);
            void burst.then(() => active.delete(burst), () => active.delete(burst));
          }
        });
        await Promise.all(active);
        await cover.fade(true);
      } finally {
        for (const { person, previous } of actors) person.lookTarget = previous;
      }
    });
    await cover.fade(false);
  } finally { cover.remove(); }
  ctx.complete();
  // Autumn follows the festival (2026-12-28): Ren offers it; yes plays a short lapse to October.
  await offer(ctx);
}
