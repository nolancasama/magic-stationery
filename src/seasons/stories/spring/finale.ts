import { Vector3 } from "three";
import { audio } from "../../../audio/audio.ts";
import { h } from "../../../ui/dom.ts";
import type { View } from "../../../world/areas/room.ts";
import type { Pose } from "../../../world/characters.ts";
import { animate, ease, wait } from "../../../world/tween.ts";
import { monthName, summerCalendar } from "../../calendar.ts";
import type { XZ } from "../../spring/api.ts";
import type { SceneCamera, StoryContext } from "../types.ts";
import { REN, type SpringLife } from "./life.ts";
import { checkpoint } from "./progress.ts";
import { BlendedTimeOfDay } from "../../gen/timeOfDay.ts";
import { PICNIC_BLANKET_TOP_Y } from "../../spring/picnic.ts";
import { reachableSpot, walkTo } from "./world.ts";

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

/** Laughter pitch per picnic person (Emi, Ren, Haru, the child): adults lower, children higher. */
export const PICNIC_LAUGH = [1.05, 1.15, 0.72, 1.2] as const;
/** How long the "Picnic Complete!" beat lasts, card fade-out included (s). */
export const PICNIC_COMPLETE_SECONDS = 4.6;

/**
 * After the eating game (2026-12-15 §3), any score: everyone still seated on the blanket laughs in turn and claps
 * or cheers, a short jingle and one sparkle burst, and a card that fades by itself. Nobody stands up.
 */
export async function picnicComplete(ctx: StoryContext, life: SpringLife) {
  await ctx.scene(async (camera) => {
    life.sitForPicnic();
    camera.set(ctx.town.spring.finaleViews().orbit(0), true);
    camera.clean(true);
    const card = scenicCard("seasons-picnic-complete", bilingual("Picnic Complete!", "ピクニック かんせい！"));
    card.style.fontSize = "1.35em";
    ctx.g.ui.append(card);
    try {
      audio.fanfare();
      const b = ctx.town.spring.spots().picnicBlanket;
      ctx.g.effects.burst(new Vector3(b.x, 1.1, b.z), 46, { speed: 1.6, up: 1.4 });
      const showing = fade(card, true);
      life.picnicPeople.forEach((person, index) => {
        void wait(0.25 + index * 0.32).then(() => {
          audio.giggle(PICNIC_LAUGH[index] ?? 1);
          person.emote("laugh", 1.1);
          return wait(1.15);
        }).then(() => person.emote(index % 2 ? "cheer" : "wave", 1.1));
      });
      await showing;
      await wait(3.1);
      await fade(card, false);
    } finally { card.remove(); }
  });
}

/** Picnic gestures use independent timers instead of cueing the whole group together. */
function picnicLife(ctx: StoryContext, life: SpringLife, play: boolean) {
  const spots = ctx.town.spring.spots();
  const performers = life.picnicPeople.map((person, index) => ({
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

/**
 * The seasonal time-lapse (2026-12-13 fs8, DESIGN_DECISIONS "Plan review: resident arrival fix, eating game…"):
 * three compressed days in LAPSE_SECONDS. The day clock starts where the finale's sun stands (mid-morning, x −32)
 * and ends three days on where the ordinary sun rests (x −37), both in plain daytime, so the sky hands back to the
 * ordinary day with nothing jumping.
 */
export const LAPSE_SECONDS = 20;
export const LAPSE_CLOCK = { start: 0.4056, end: 3.391 } as const;
/** Seconds between one resident's snapshots (stop-motion), drawn per snapshot. */
export const SNAPSHOT_SECONDS = [0.3, 0.6] as const;

/** Lapse progress with a gentle start and a slower settle into August (trapezoid speed, `a`/`b` ramp shares). */
export function lapseProgress(t: number, a = 0.06, b = 0.16) {
  const x = Math.max(0, Math.min(1, t));
  const total = 1 - a / 2 - b / 2;
  const done = x < a ? x * x / (2 * a) : x <= 1 - b ? a / 2 + (x - a) : total - (1 - x) * (1 - x) / (2 * b);
  return done / total;
}

export function lapseClock(t: number) {
  return LAPSE_CLOCK.start + (LAPSE_CLOCK.end - LAPSE_CLOCK.start) * lapseProgress(t);
}

/** Night share of a day-clock value, the same one the sky uses. */
const nightLook = new BlendedTimeOfDay();
function nightAt(clock: number) {
  return nightLook.at(clock).night;
}

// 2026-12-15 second pass: no "bench" (the grove has none; a natural hanami meadow).
type ActivityKind = "home" | "farm" | "field" | "river" | "bridge" | "picnic" | "play" | "stop" | "talk";
interface ActivitySpot { x: number; z: number; look: XZ; kind: ActivityKind }

/** Where the town's life happens: every spot is checked against the walkable map (no river, walls or trees). */
export function activitySpots(ctx: StoryContext, radius: number): ActivitySpot[] {
  const spots = ctx.town.spring.spots(), nav = ctx.town.nav;
  const out: ActivitySpot[] = [];
  const add = (p: XZ | undefined, kind: ActivityKind, look?: XZ) => {
    if (!p || nav.collides(p.x, p.z, radius)) return;
    out.push({ x: p.x, z: p.z, look: look ?? ("look" in p ? (p as { look: XZ }).look : { x: p.x, z: p.z - 1 }), kind });
  };
  spots.harvest.forEach((spot) => add(spot, "farm"));
  add(spots.farmField, "field");
  spots.riverbank.forEach((spot) => add(spot, "river"));
  spots.picnic.forEach((spot) => add(spot, "picnic"));
  spots.picnicPlay.forEach((spot) => add(spot, "play"));
  spots.arrivals.forEach((spot) => add(spot, "stop"));
  if (spots.bridge) {
    const { community: a, farm: b } = spots.bridge;
    add(a, "bridge", b);
    add(b, "bridge", a);
    add({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 }, "bridge", b);
  }
  return out;
}

/** What each person tends to do: Haru farms; the residents keep near home and the river. */
const WEIGHTS: Readonly<Record<"farmer" | "resident", Partial<Record<ActivityKind, number>>>> = {
  farmer: { farm: 6, field: 3, bridge: 2, river: 1, picnic: 1, stop: 1, talk: 1 },
  resident: { home: 3, river: 3, bridge: 2, picnic: 2, play: 2, talk: 2, stop: 1, farm: 1 }
};
const POSES: Readonly<Record<ActivityKind, readonly Pose[]>> = {
  home: ["wave", "idle", "nod"], farm: ["bow", "bow", "give"], field: ["point", "think"], river: ["point", "wave", "laugh"],
  bridge: ["walk"], picnic: ["sit"], play: ["jump", "cheer", "laugh"], stop: ["wave", "idle"],
  talk: ["talk", "laugh", "nod"]
};

/**
 * Stop-motion residents (2026-12-13 fs8): instead of fast walking, each person is shown at a new everyday place
 * every 0.3–0.6 s, staggered, so many ordinary moments seem to pass between frames. A snapshot may slide a walker a
 * few centimetres; nothing routes. At night most go indoors (hidden; their windows light) and come out at dawn.
 */
function lapseActors(ctx: StoryContext, life: SpringLife, random = Math.random) {
  const nav = ctx.town.nav;
  const pool = activitySpots(ctx, 0.3);
  const actors = life.people.map((person, index) => {
    const farmer = person === life.farmer;
    const lot = farmer ? undefined : ctx.town.lots.slots[index];
    const front = lot?.home?.front ?? lot?.approach;
    const homes: ActivitySpot[] = front && !nav.collides(front.x, front.z, person.radius)
      ? [{ x: front.x, z: front.z, look: { x: front.x, z: front.z + 2 }, kind: "home" }] : [];
    person.stop();
    person.standUp();
    person.holdPosition = true;
    return { person, farmer, homes, indoors: !!lot?.home, next: 0.15 + index * 0.17, at: null as ActivitySpot | null,
      slide: { x: 0, z: 0 } };
  });
  const free = (x: number, z: number, self: typeof actors[number]) => !nav.collides(x, z, self.person.radius)
    && actors.every((other) => other === self || !other.person.root.visible
      || Math.hypot(other.person.position.x - x, other.person.position.z - z) > 1.0);

  function snapshot(actor: typeof actors[number], night: number) {
    const { person } = actor;
    person.standUp();
    person.setBase("idle");
    actor.slide = { x: 0, z: 0 };
    // Night: indoors, now and then a moment by the door.
    if (night > 0.6 && actor.indoors && random() < 0.85) {
      person.root.visible = false;
      actor.at = null;
      return;
    }
    if (night > 0.6 && !actor.indoors && actor.farmer) {
      person.root.visible = false;
      actor.at = null;
      return;
    }
    const weights = WEIGHTS[actor.farmer ? "farmer" : "resident"];
    const choices: { spot: ActivitySpot; weight: number }[] = [];
    const options = night > 0.6 ? actor.homes : [...pool, ...actor.homes];
    for (const spot of options) {
      const weight = weights[spot.kind] ?? 0;
      if (weight > 0 && spot !== actor.at) choices.push({ spot, weight });
    }
    // Talking: beside someone who is out, facing them.
    const partner = actors.find((other) => other !== actor && other.person.root.visible && other.at);
    if (partner && night <= 0.6 && weights.talk) {
      const p = partner.person.position, angle = random() * Math.PI * 2;
      choices.push({ spot: { x: p.x + Math.cos(angle) * 1.05, z: p.z + Math.sin(angle) * 1.05, look: { x: p.x, z: p.z }, kind: "talk" },
        weight: weights.talk });
    }
    let total = choices.reduce((sum, choice) => sum + choice.weight, 0);
    for (let tries = 0; tries < 6 && total > 0; tries++) {
      let pick = random() * total, chosen = choices[0];
      for (const choice of choices) { pick -= choice.weight; if (pick <= 0) { chosen = choice; break; } }
      const spot = chosen.spot;
      const seated = spot.kind === "picnic";
      // A little variety around open spots, never into anything solid.
      const jitter = seated || spot.kind === "bridge" ? 0 : 0.35;
      const x = spot.x + (random() - 0.5) * 2 * jitter, z = spot.z + (random() - 0.5) * 2 * jitter;
      const at = free(x, z, actor) ? { x, z } : free(spot.x, spot.z, actor) ? spot : null;
      if (!at) {
        total -= chosen.weight;
        choices.splice(choices.indexOf(chosen), 1);
        continue;
      }
      person.root.visible = true;
      actor.at = spot;
      const poses = POSES[spot.kind];
      const pose = poses[Math.floor(random() * poses.length)];
      if (spot.kind === "picnic") person.sitAt(at.x, at.z, spot.look.x, spot.look.z, PICNIC_BLANKET_TOP_Y, "ground");
      else {
        person.place(at.x, at.z, Math.atan2(spot.look.x - at.x, spot.look.z - at.z));
        if (pose === "walk") {
          // A short stride within the snapshot, along the way it faces.
          person.setBase("walk");
          const heading = Math.atan2(spot.look.x - at.x, spot.look.z - at.z);
          actor.slide = { x: Math.sin(heading) * 0.9, z: Math.cos(heading) * 0.9 };
        } else if (pose !== "idle") person.emote(pose, 0.7);
      }
      return;
    }
  }

  return {
    step(dt: number, clock: number) {
      const night = nightAt(clock);
      for (const actor of actors) {
        if (actor.slide.x || actor.slide.z) {
          const p = actor.person.position;
          const x = p.x + actor.slide.x * dt, z = p.z + actor.slide.z * dt;
          if (!nav.collides(x, z, actor.person.radius)) { p.x = x; p.z = z; }
        }
        actor.next -= dt;
        if (actor.next > 0) continue;
        actor.next = SNAPSHOT_SECONDS[0] + random() * (SNAPSHOT_SECONDS[1] - SNAPSHOT_SECONDS[0]);
        snapshot(actor, night);
      }
    },
    /** August: everyone back outside in a sensible place, under ordinary control again. */
    restore() {
      const spots = ctx.town.spring.spots();
      for (const actor of actors) {
        const { person } = actor;
        person.stop();
        person.standUp();
        person.setBase("idle");
        person.root.visible = true;
        const index = life.people.indexOf(person);
        const spot = actor.farmer ? spots.farmField : actor.homes[0] ?? spots.riverbank[index] ?? spots.farmField;
        const safe = reachableSpot(nav, spot, spot, person.radius) ?? spot;
        person.place(safe.x, safe.z, "look" in spot ? Math.atan2(spot.look.x - safe.x, spot.look.z - safe.z) : 0);
        person.holdPosition = false;
      }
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
      await animate(LAPSE_SECONDS, (t, dt) => {
        // The calendar turns at an even pace; the sky runs three days; the land greens before the end.
        showDay(Math.floor((days.length - 1) * t));
        const green = Math.min(1, t / 0.85);
        ctx.town.blendSeason("spring", "summer", green * green * (3 - 2 * green));
        const clock = lapseClock(t);
        ctx.town.timeLapse(clock);
        actors.step(dt, clock);
      });
    } finally {
      actors.restore();
      ctx.town.timeLapse(null);
    }
    await arrive();
    // Hold the finished summer town, then name it.
    await wait(1.4);
    en.textContent = "August · Summer";
    ja.textContent = "8月 · 夏";
    card.dataset.arrived = "true";
    await wait(2.4);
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
    await life.arriveForPicnic(camera);
    if (!ctx.progress.data?.summerAccepted) {
      if (!ctx.progress.data?.sunshine) {
        camera.set(views.orbit(0));
        const stop = ui.picnicLife(ctx, life, false); // §3: nobody leaves the blanket before the rain
        try {
          await wait(3);
          await cameraPath(camera, views.orbit, 7);
        } finally { stop(); }
        await wait(0.65);
        // 2026-12-15 §13: everyone stays seated on the blanket through the shower: no umbrellas, no stand-up,
        // no walk back; ordinary rain and their reactions carry the beat.
        ctx.setWeather("rain");
        for (const person of life.picnicPeople) person.emote("surprised", 0.8);
        await wait(0.8);
        for (const person of life.picnicPeople) person.emote("sad", 2);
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
        // Seated people are only re-seated if something moved them (a reload, or a stray walk).
        life.keepPicnicSeats();
        for (const person of life.picnicPeople) person.emote("laugh", 1.2);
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
  }).finally(() => { ctx.town.weather.setFinaleSun(null); life.releasePlayer(); });
  // August now continues straight into the summer story (2026-12-13), so no "coming soon" line here.
}
