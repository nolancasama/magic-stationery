import { h } from "../../../ui/dom.ts";
import type { View } from "../../../world/areas/room.ts";
import type { Pose } from "../../../world/characters.ts";
import { animate, ease, wait } from "../../../world/tween.ts";
import { monthName, summerCalendar } from "../../calendar.ts";
import type { XZ } from "../../spring/api.ts";
import type { SceneCamera, StoryContext } from "../types.ts";
import { REN, type SpringLife } from "./life.ts";
import { checkpoint } from "./progress.ts";
import { reachableSpot, routeReaches, walkTo } from "./world.ts";

const child = `guest:${REN}` as const;
const gestures: Pose[] = ["laugh", "nod", "point", "cheer", "talk", "wave"];
const summerQuestion = "Do you want to go to summer?";
/** Where the child's sun sits for the finale camera: upper left of the postcard, clear of the hills (2026-12-13 fs7, from frames). */
const FINALE_SUN = { x: -32, y: 24, z: -100 } as const;

function scenicCard(test: string, ...content: HTMLElement[]) {
  return h("section", {
    class: "scenic-keep", "data-test": test,
    style: {
      position: "absolute", left: "50%", bottom: "24px", transform: "translateX(-50%)",
      width: "max-content", maxWidth: "calc(100% - 32px)", boxSizing: "border-box",
      padding: "14px 20px", borderRadius: "18px", textAlign: "center",
      background: "rgba(255, 250, 231, .9)", color: "var(--ink)", boxShadow: "var(--shadow)",
      opacity: "0", zIndex: "12", pointerEvents: "auto"
    }
  }, ...content);
}

function fade(card: HTMLElement, show: boolean) {
  return animate(0.5, (t) => { card.style.opacity = String(show ? t : 1 - t); });
}

function bilingual(en: string, ja: string) {
  return h("div", {}, h("strong", {}, en), h("div", { lang: "ja" }, ja));
}

async function offerSummer(host: HTMLElement, commit: (yes: boolean) => void): Promise<boolean> {
  const yes = h("button", { type: "button", "data-test": "seasons-summer-yes", style: { minHeight: "44px" } },
    bilingual("Yes, please!", "はい！"));
  const no = h("button", { type: "button", "data-test": "seasons-summer-no", style: { minHeight: "44px" } },
    bilingual("Not yet.", "まだ あそぶ。"));
  const card = scenicCard("seasons-summer-offer", bilingual(summerQuestion, "なつへ いきたいですか？"),
    h("div", { style: { display: "flex", justifyContent: "center", gap: "12px", marginTop: "10px" } }, yes, no));
  card.setAttribute("aria-label", summerQuestion);
  const answer = new Promise<boolean>((resolve) => {
    const choose = (value: boolean) => {
      yes.disabled = no.disabled = true;
      commit(value);
      resolve(value);
    };
    yes.addEventListener("click", () => choose(true), { once: true });
    no.addEventListener("click", () => choose(false), { once: true });
  });
  try {
    host.append(card);
    await fade(card, true);
    const chosen = await answer;
    await fade(card, false);
    return chosen;
  } finally { card.remove(); }
}

/** Sample the world-owned view path once. Each frame writes into the same view. */
function cameraPath(camera: SceneCamera, path: (t: number) => View, seconds: number) {
  const segments = 64;
  const samples = Array.from({ length: segments + 1 }, (_, i) => {
    const view = path(i / segments);
    return { pos: view.pos.clone(), look: view.look.clone() };
  });
  const view = { pos: samples[0].pos.clone(), look: samples[0].look.clone() };
  return animate(seconds, (t) => {
    const index = ease.inOut(t) * segments;
    const left = Math.min(segments - 1, Math.floor(index));
    const right = left + 1;
    view.pos.lerpVectors(samples[left].pos, samples[right].pos, index - left);
    view.look.lerpVectors(samples[left].look, samples[right].look, index - left);
    camera.set(view, true);
  });
}

/** Picnic gestures use independent timers instead of cueing the whole group together. */
function picnicLife(ctx: StoryContext, life: SpringLife, play: boolean) {
  const spots = ctx.town.spring.spots();
  const performers = life.people.map((person, index) => ({
    person, next: 0.35 + 0.6 * index + Math.random(), gesture: index,
    play: play && index === 1 && spots.picnicPlay.length > 0, step: index, walking: false,
    finishBite: undefined as (() => void) | undefined
  }));
  const motion = animate(86400, (_t, dt) => {
    for (const actor of performers) {
      actor.next -= dt;
      if (actor.next > 0) continue;
      actor.next = 2.4 + Math.random() * 2.7;
      const action = actor.gesture++ % 7;
      if (actor.play && !actor.walking && action % 3 === 0) {
        const spot = spots.picnicPlay[actor.step++ % spots.picnicPlay.length];
        actor.walking = true;
        void walkTo(actor.person, spot).finally(() => { actor.walking = false; });
      } else if (!actor.walking) {
        actor.finishBite?.();
        actor.finishBite = undefined;
        if (action < 3) {
          actor.finishBite = life.picnicBite(actor.person, action === 0 ? "berry" : action === 1 ? "food" : "cup");
        } else actor.person.emote(gestures[(action + actor.step) % gestures.length], 1.4);
      }
    }
  });
  return () => {
    motion.cancel();
    for (const actor of performers) {
      actor.finishBite?.();
      if (actor.walking) actor.person.stop();
    }
    life.sitForPicnic();
  };
}

/** A small cast walks the scripted routes in stepped poses while the saved month stays put. */
function lapseActors(ctx: StoryContext, life: SpringLife) {
  const spots = ctx.town.spring.spots(), nav = ctx.town.nav;
  const acts: readonly Pose[] = ["walk", "walk", "point", "walk", "bow", "wave"];
  const routes = life.people.map((person, index) => {
    const start = { x: person.position.x, z: person.position.z };
    const house = ctx.town.lots.slots[index]?.home?.front ?? spots.farmerStart;
    const targets = index === 2
      ? [spots.farmField, spots.bridge?.farm, spots.bridge?.community, spots.riverbank[0], spots.picnic[index]]
      : [house, spots.riverbank[index], spots.bridge?.community, spots.picnic[index]];
    const points: XZ[] = [start];
    let from: XZ = start;
    for (const target of targets) {
      if (!target) continue;
      const next = reachableSpot(nav, target, from, person.radius);
      if (!next || !routeReaches(nav, from, next, person.radius)) continue;
      for (const [x, z] of nav.route(from.x, from.z, next.x, next.z)) points.push({ x, z });
      from = next;
    }
    const lengths = [0];
    for (let i = 1; i < points.length; i++) {
      lengths.push(lengths[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].z - points[i - 1].z));
    }
    person.standUp();
    person.holdPosition = true;
    return { person, points, lengths, before: start, heading: person.root.rotation.y };
  });
  let previous = -1;
  return {
    step(t: number) {
      const frame = Math.floor(t * 60);
      if (frame === previous) return;
      previous = frame;
      for (let i = 0; i < routes.length; i++) {
        const { person, points, lengths } = routes[i];
        if (points.length < 2) continue;
        const cycle = t === 1 ? 1 : (frame / 60 + i * 0.13) % 1;
        const target = cycle * lengths[lengths.length - 1];
        let j = 1;
        while (j < lengths.length - 1 && lengths[j] < target) j++;
        const a = points[j - 1], b = points[j];
        const k = (target - lengths[j - 1]) / (lengths[j] - lengths[j - 1] || 1);
        person.place(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, Math.atan2(b.x - a.x, b.z - a.z));
        person.emote(acts[(j + i) % acts.length], 0.3);
      }
    },
    restore() {
      for (const { person, before, heading } of routes) {
        person.holdPosition = false;
        person.place(before.x, before.z, heading);
      }
      life.sitForPicnic();
    }
  };
}

async function timeLapse(ctx: StoryContext, life: SpringLife, arrive: () => Promise<void>) {
  const days = summerCalendar(ctx.save.month);
  const pages = days.map(({ month, day }) => ({
    month: String(month), day: String(day), en: `${monthName(month)} ${day}`, ja: `${month}月${day}日`
  }));
  const en = h("strong", {}), ja = h("div", { lang: "ja" });
  const card = scenicCard("seasons-calendar-lapse", en, ja);
  const actors = lapseActors(ctx, life);
  let previous = -1;
  const showDay = (index: number) => {
    if (previous === index) return;
    previous = index;
    const page = pages[index];
    card.dataset.month = page.month;
    card.dataset.day = page.day;
    en.textContent = page.en;
    ja.textContent = page.ja;
  };
  try {
    ctx.g.ui.append(card);
    showDay(0);
    await fade(card, true);
    try {
      await animate(12, (t) => {
        const phase = (days.length - 1) * t;
        showDay(Math.floor(phase));
        ctx.town.blendSeason("spring", "summer", t);
        ctx.town.timeLapse(phase);
        actors.step(t);
      });
    } finally {
      actors.restore();
      ctx.town.timeLapse(null);
    }
    await arrive();
    en.textContent = "August · Summer";
    ja.textContent = "8月 · 夏";
    await wait(2);
    await fade(card, false);
  } finally { card.remove(); }
}

function finishSpring(ctx: StoryContext, data: Record<string, unknown>) {
  ctx.save.calendarUnlocked = true;
  ctx.setStage("complete", { ...ctx.progress.data, ...data, springCompleted: true, finaleBeat: "complete" });
  ctx.complete();
}

const presentation = { offerSummer, picnicLife, timeLapse };

export async function springFinale(ctx: StoryContext, life: SpringLife, ui = presentation) {
  const world = ctx.town.spring;
  const views = world.finaleViews();
  const ren = ctx.resident(REN);
  await ctx.scene(async (camera) => {
    life.sitForPicnic();
    if (!ctx.progress.data?.summerAccepted) {
      if (!ctx.progress.data?.sunshine) {
        camera.set(views.orbit(0));
        const stop = ui.picnicLife(ctx, life, true);
        try {
          await wait(3);
          await cameraPath(camera, views.orbit, 7);
        } finally { stop(); }
        await wait(0.65);
        ctx.setWeather("rain");
        for (const person of life.people) person.emote("surprised", 0.8);
        life.cover(true);
        await wait(0.8);
        for (const person of life.people) person.emote("sad", 2);
        await ctx.say(child, "Oh no!", "あっ！");
        await ctx.say(child, "It's rainy.", "あめだね。");
        await ctx.say(child, "I want a sunny day.", "はれて ほしいな。");
        await ctx.say(child, "Can you make it sunny?", "はれに してくれる？");
        camera.clean(false);
        const request = { who: child, en: "Can you make it sunny?", ja: "はれに してくれる？",
          deferChange: true, answer: "letsMakeItSunny" } as const;
        while (!await ctx.requestWeather("sun", request)) {
          // Reopen a cancelled drawing without leaving the compulsory finale or moving the camera.
        }
        ctx.town.weather.setFinaleSun(FINALE_SUN, 12);
        ctx.setWeather("sun");
        checkpoint(ctx, { sunshine: true });
        life.cover(false);
        await life.walk(life.people, world.spots().picnic);
        life.sitForPicnic();
        ren.emote("cheer");
        await ctx.say(child, "Thank you!", "ありがとう！");
      }
      ctx.town.weather.setFinaleSun(FINALE_SUN, 12);
      camera.set(views.pull(0));
      camera.clean(true);
      const stop = ui.picnicLife(ctx, life, true);
      let yes: boolean;
      try {
        checkpoint(ctx, { finaleBeat: "close" });
        await wait(3);
        checkpoint(ctx, { finaleBeat: "pull" });
        await cameraPath(camera, views.pull, 8);
        checkpoint(ctx, { finaleBeat: "hold" });
        await wait(6);
        checkpoint(ctx, { finaleBeat: "offer" });
        yes = await ui.offerSummer(ctx.g.ui, (accepted) => {
          if (accepted) {
            ctx.save.calendarUnlocked = true;
            checkpoint(ctx, { summerAccepted: true, springCompleted: true });
          } else finishSpring(ctx, { summerAccepted: false });
        });
      } finally { stop(); }
      if (!yes) return;
    } else {
      ctx.town.weather.setFinaleSun(FINALE_SUN, 12);
      camera.set(views.pull(1), true);
      camera.clean(true);
    }
    checkpoint(ctx, { finaleBeat: "time-lapse" });
    await ui.timeLapse(ctx, life, async () => {
      await ctx.g.seasons?.arriveInAugust(() => finishSpring(ctx, { augustArrived: true }));
    });
  }).finally(() => { ctx.town.weather.setFinaleSun(null); });
  if (ctx.progress.data?.augustArrived) {
    ctx.g.hud.say("Summer stories are coming soon!", "なつの おはなしは もうすぐだよ！", 3200);
  }
}
