/**
 * Level 5 — Coach Kato's Gym (SPEC.md §9). Content and order only.
 *
 * 1. "Hello!" — sports-festival day, and everything is erased.
 * 2. Soccer: draw a soccer ball. Ken: "Let's play soccer!" — "Yes, let's!" —
 *    he kicks it into the goal. "Do you like soccer?" (both answers right).
 * 3. Basketball: draw a basketball and trace the hoop. Yui shoots: swish!
 *    "What sport do you like?" — "I like ___."
 * 4. Badminton (2026-11-29, was tennis; the save step keeps the id "tennis"):
 *    draw a racket. Taro: "Let's play badminton!" — "Yes, let's!" — he and the
 *    player rally a shuttlecock over a net with the child's rackets.
 * 5. Baseball: draw a bat. The player asks Coach Kato "What sport do you
 *    like?" — "I like baseball!" — outside in front of the school Ken pitches,
 *    the player hits, and the ball goes through a school window. Nobody says a
 *    word about it.
 * Soccer and baseball are outdoor sports: they cut to the schoolyard and back
 * (`cutaway.ts`). Equipment people use leaves its cart, rack, board or bucket
 * while it is in use.
 * 6. The sports festival: everyone from the town comes; the player says
 *    "Let's play!" The whole town is restored. This is the game's ending: it
 *    waits until the classroom, zoo and supermarket are restored too
 *    (`festivalOpen`); before that Coach Kato asks the player to come back.
 * The child's drawings are the equipment people play with.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { music } from "../../audio/music.ts";
import { artToDrawing } from "../../draw/art.ts";
import { buildPlayBall, buildShuttlecock } from "../../objects/gym.ts";
import type { Living } from "../../objects/living.ts";
import type { Made } from "../../objects/made.ts";
import type { WordId } from "../../recognition/vocab.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { completionCard, type AlbumItem } from "../../ui/screens.ts";
import { TimingMeter, ballFlightProgress, timingLayout, type TimingBallOptions, type TimingOutcome } from "../../ui/timingMeter.ts";
import { FESTIVAL_AISLE, FESTIVAL_COACH, FESTIVAL_GUESTS, FESTIVAL_STUDENTS, KATO_SPOT, RINGS, VIEWS, type GymSlotId } from "../../world/areas/gym.ts";
import { CUTAWAY, GOAL as TOWN_GOAL, groundTopAt } from "../../world/areas/townLayout.ts";
import type { Character } from "../../world/characters.ts";
import { Parts } from "../../world/parts.ts";
import { vividMat } from "../../world/materials.ts";
import { animate, arc, ease, wait } from "../../world/tween.ts";
import { cutaway } from "../cutaway.ts";
import { festivalOpen, GYM_SLOT_KEYS, placeProgress } from "../save.ts";
import { stageWalk } from "../staging.ts";
import type { Game, NpcId } from "../game.ts";
import { choosePlace, placeNext } from "./placeOrder.ts";

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export const GYM_SPORTS = [
  { step: "soccer", slots: ["soccerBalls"] },
  { step: "basketball", slots: ["basketballs", "hoops"] },
  { step: "tennis", slots: ["rackets"] },
  { step: "baseball", slots: ["bats"] }
] as const satisfies readonly { step: string; slots: readonly GymSlotId[] }[];

type SportStep = (typeof GYM_SPORTS)[number]["step"];
const SPORT_DISPLAY: Record<SportStep, [string, string]> = {
  soccer: ["Click the soccer ball cart!", "サッカーボールの カートを クリック！"],
  basketball: ["Click the basketball rack!", "バスケットボールの たなを クリック！"],
  tennis: ["Click the badminton racket board!", "バドミントンの ボードを クリック！"],
  baseball: ["Click the baseball bat bucket!", "やきゅうの バットの バケツを クリック！"]
};

export async function runGym(g: Game) {
  g.scripting = true;
  // Friends who have already played come back to the gym.
  if (g.stepDone("soccer") || g.stepDone("baseball")) player(g, "ken", -1.4, 1.2);
  if (g.stepDone("basketball")) player(g, "yui", -0.4, 1.6);
  if (g.stepDone("tennis")) player(g, "taro", 1.2, 1.3); // "tennis" = the badminton step
  await g.player.go(2.9, 1.9);
  g.player.faceTo(KATO_SPOT.x, KATO_SPOT.z);
  if (!g.stepDone("coach")) await stepCoach(g);
  const steps: Record<SportStep, (g: Game, clicked: boolean) => Promise<void>> = {
    soccer: stepSoccer, basketball: stepBasketball, tennis: stepBadminton, baseball: stepBaseball
  };
  for (;;) {
    const next = placeNext(GYM_SPORTS, (id) => g.stepDone(id), (id) => g.slotDone(id));
    if (next.resume) await steps[next.resume](g, false);
    else if (next.choose.length) {
      const picked = await choosePlace(g, next.choose, {
        view: VIEWS.overview,
        prompt: ["Which sport next? You choose!", "つぎは どの スポーツ？ えらんでね！"],
        single: (step) => SPORT_DISPLAY[step]
      });
      await steps[picked](g, true);
    } else break;
  }
  const waiting = !g.stepDone("festival") && !festivalOpen(g.save);
  if (waiting) await festivalLater(g);
  else if (!g.stepDone("festival")) {
    await stepFestival(g);
    await g.hold(() => finale(g));
  }
  g.scripting = false;
  g.focus(VIEWS.overview);
  g.engine.setLensShift(0);
  g.dialogue.hide();
  if (waiting) g.objective("Help the other places! Then come back. 🏠", "ほかの ばしょも たすけてね！ 🏠");
  else g.objective("The gym is ready! Click the 🏠 to go to town.", "たいいくかんが もどった！ 🏠 で まちに もどれるよ。");
}

/** The gym is ready but the town is not: the festival is the game's ending, so it waits. */
async function festivalLater(g: Game) {
  const kato = g.cast.kato;
  g.player.faceTo(kato.position.x, kato.position.z);
  g.focus(g.talkView(g.player, kato), true);
  kato.emote("wave", 1.2);
  await g.say("kato", "Thank you! The gym is **ready**!", "ありがとう！ たいいくかんの じゅんびが できた！");
  await g.say("kato", "When the **whole town** is back, let's have the **sports festival** here!", "まちが ぜんぶ もどったら、ここで うんどうかいを しよう！");
}

function player(g: Game, id: NpcId, x: number, z: number) {
  const c = g.cast[id];
  c.stop();
  g.inRoom(c);
  c.place(x, z, Math.PI);
  g.startAmbient(id);
}

// ---------------------------------------------------------------- shared helpers
async function drawSlot(g: Game, id: GymSlotId, objective: [string, string], opts: { help?: number; clicked?: boolean } = {}) {
  const slot = g.gym.slots[id];
  if (!opts.clicked) {
    g.objective(objective[0], objective[1], slot.marker);
    await g.waitSlot([id]);
  }
  const out = await g.drawFor(slot.word, slot, opts);
  await g.restore(id, out);
}

async function visit(g: Game, id: NpcId, x: number, z: number) {
  const c = g.cast[id];
  // Reach the meeting spot before the visitor arrives. From the ball cart,
  // the player's route crosses Ken's standing space and would push him aside.
  await g.player.go(x + 0.9, z + 0.3);
  await walkIn(g, id, x, z);
  c.faceTo(g.player.position.x, g.player.position.z);
  g.player.faceTo(c.position.x, c.position.z);
  const view = g.talkView(g.player, c);
  // Keep the visitor's feet in the shot when the dialogue panel comes up.
  view.pos.lerp(view.look, -0.2);
  g.focus(view, true);
  await wait(0.35);
  c.emote("wave", 1.2);
}

async function walkIn(g: Game, id: NpcId, x: number, z: number) {
  g.markUnsaved();
  const c = g.cast[id];
  if (c.root.parent === g.gym.scene) {
    // Ken may already be here from the other outdoor sport.
    g.stopAmbient(id);
    c.stop();
    g.clearStage([c], [c.position.clone(), { x, z }, g.player.position.clone()]);
    g.focus(VIEWS.overview);
    await stageWalk(g, c, { x, z });
  } else {
    g.focus(VIEWS.door, true);
    await g.npcEnter(id, x, z, { frame: false, walkView: VIEWS.overview });
  }
}

/** "Let's play ___!" — "Yes, let's!" */
async function letsPlay(g: Game, who: NpcId, sport: string, ja: string) {
  await g.say(who, `Let's play **${sport}**!`, `${ja}を しよう！`);
  await g.ask({ kind: "command", options: ["letsYes"], question: { who, en: `Let's play ${sport}!` }, help: "さそわれたら「Yes, let's!」" });
  g.player.emote("cheer", 1.0);
}

/** "Do you like ___?" — the child's preference: both answers are right, and the asker answers back. */
async function doYouLike(g: Game, who: NpcId, sport: string, ja: string) {
  const c = g.cast[who];
  await g.say(who, `Do you like **${sport}**?`, `${ja}は すき？`);
  const id = await g.ask({ kind: "choice", options: ["likeYes", "likeNo"], question: { who, en: `Do you like ${sport}?` }, help: "すきなら Yes, I do. ／ すきじゃないなら No, I don't." });
  if (id === "likeYes") {
    g.player.emote("nod", 0.8);
    c.emote("cheer", 1.4);
    await g.say(who, "**Me too!**", "ぼくも！");
  } else {
    g.player.emote("shake", 0.8);
    c.emote("surprised", 1.2);
    await g.say(who, `Oh! I **like** ${sport}!`, `そうなんだ！ ぼくは ${ja}が すき！`);
  }
}

const SPORT_OPTIONS: PhraseId[] = ["iLikeSoccer", "iLikeBasketball", "iLikeBadminton", "iLikeBaseball"];
const SPORTS: Partial<Record<PhraseId, [string, string]>> = {
  iLikeSoccer: ["soccer", "サッカー"],
  iLikeBasketball: ["basketball", "バスケットボール"],
  iLikeBadminton: ["badminton", "バドミントン"],
  iLikeBaseball: ["baseball", "やきゅう"]
};

// ---------------------------------------------------------------- balls in flight
/** A copy of the child's drawing (or the model) as a ball that spins about its own centre. */
function makeBall(g: Game, word: WordId, scale = 1): { obj: THREE.Group; rad: number } {
  const m = g.makeItem(word, 0, g.artFor(word), null);
  const h = (m as Living).art ? (m as Living).h : m.height;
  const holder = new THREE.Group();
  m.root.position.set(0, -h / 2, 0);
  holder.add(m.root);
  holder.scale.setScalar(scale);
  g.room.scene.add(holder);
  return { obj: holder, rad: (h / 2) * scale };
}

/**
 * Take a piece of equipment off its display (2026-11-29: the cart, rack, board or bucket then
 * shows one fewer) for someone to use. `put()` hangs it back. A fresh copy if it is empty.
 */
function takeGear(g: Game, id: GymSlotId): { m: Made; put: () => void } {
  const slot = g.gym.slots[id];
  const taken = g.takeFromSlot(slot);
  if (!taken) return { m: g.makeItem(slot.word, 0, g.artFor(slot.word), null), put: () => {} };
  const m = taken.item;
  m.root.removeFromParent();
  m.root.position.set(0, 0, 0);
  m.root.rotation.set(0, 0, 0);
  m.root.scale.setScalar(1);
  return {
    m,
    put: () => {
      m.root.removeFromParent();
      g.returnToSlot(slot, taken.index);
    }
  };
}

/** A ball taken off its display, as a ball that spins about its own centre (see makeBall). */
function takeBall(g: Game, id: GymSlotId, scale = 1): { obj: THREE.Group; rad: number; put: () => void } {
  const { m, put } = takeGear(g, id);
  const h = (m as Living).art ? (m as Living).h : m.height;
  const holder = new THREE.Group();
  m.root.position.set(0, -h / 2, 0);
  holder.add(m.root);
  holder.scale.setScalar(scale);
  g.room.scene.add(g.prop(holder));
  return {
    obj: holder,
    rad: (h / 2) * scale,
    put: () => {
      holder.removeFromParent();
      put();
    }
  };
}

/** The player puts the magic pen away to hold something (it comes back with `ensurePen`). */
function freeHand(g: Game) {
  g.player.emptyHand();
}

/** Fly from `from` to `to` in `dur` seconds, rising `apex` above the straight line, spinning. */
async function flight(ball: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3, apex: number, dur: number, spin = 10) {
  await animate(dur, (k, dt) => {
    ball.position.lerpVectors(from, to, k);
    ball.position.y += 4 * apex * k * (1 - k);
    ball.rotation.z -= spin * dt;
  });
  ball.position.copy(to);
}

/** Incoming flight and meter share a clock. A hit waits for contact; a miss continues past it. */
async function incoming(g: Game, meter: TimingMeter, object: THREE.Object3D, from: THREE.Vector3, to: THREE.Vector3,
  past: THREE.Vector3, apex: number, options: Omit<TimingBallOptions, "signal" | "onSwing" | "onStart">) {
  const controller = new AbortController();
  let started = 0;
  const duration = timingLayout(options.nonPerfect, options.sport, options.attempt).sweepMs;
  let frame = 0;
  let target = Infinity;
  let finishFlight!: () => void;
  const flightDone = new Promise<void>((resolve) => { finishFlight = resolve; });
  const tick = () => {
    if (g.leavingRoom) { controller.abort(); finishFlight(); return; }
    const elapsed = Math.min(performance.now() - started, target, duration);
    const progress = ballFlightProgress(elapsed, duration);
    meter.setFlight("incoming", progress);
    if (progress <= 1) {
      object.position.lerpVectors(from, to, progress);
      object.position.y += arc(progress) * apex;
    } else object.position.lerpVectors(to, past, progress - 1);
    if (elapsed >= target) { finishFlight(); return; }
    frame = requestAnimationFrame(tick);
  };
  const result = meter.beginBall({ ...options, signal: controller.signal, onStart: (time) => { started = time; }, onSwing: (outcome) => {
    g.player.emote(outcome === "miss" ? "shake" : "give", 0.5);
    swingSound(outcome);
  } });
  frame = requestAnimationFrame(tick);
  try {
    const value = await result;
    g.checkVisit();
    if (!value) throw new Error("Timing meter cancelled unexpectedly");
    // Early hits stay on their incoming path until contact. Late hits start
    // from the last rendered position; misses continue all the way past.
    if (value.outcome === "miss" || !value.swung || value.elapsedMs < duration / 2) {
      target = value.outcome === "miss" || !value.swung ? duration : duration / 2;
      await flightDone;
      g.checkVisit();
    }
    if (!value.swung) swingSound("miss");
    meter.setFlight(value.outcome === "miss" ? "passed" : "outgoing", meter.state.flightProgress ?? 0);
    if (value.outcome === "perfect") g.effects.burst(object.position, 20, { colors: ["#ffffff", "#fdd835"], speed: 1.4, size: 0.05 });
    return value;
  } finally {
    cancelAnimationFrame(frame);
    controller.abort();
  }
}

function swingSound(outcome: TimingOutcome) {
  if (outcome === "perfect") audio.sparkle(4);
  else if (outcome === "weak") audio.pop(1.5);
  else audio.hmm();
}

/**
 * Bounce and roll on the floor from where it is, losing height each bounce, rolling as it moves.
 * `floor(x, z)` is the ground's top there (the gym floor is y 0; the schoolyard is higher).
 */
async function bounceOut(ball: THREE.Object3D, rad: number, vel: THREE.Vector3, seconds = 1.6, floor: (x: number, z: number) => number = () => 0) {
  const vy = { v: vel.y };
  await animate(seconds, (_k, dt) => {
    vy.v -= 9.8 * dt;
    ball.position.x += vel.x * dt;
    ball.position.z += vel.z * dt;
    ball.position.y += vy.v * dt;
    const rest = floor(ball.position.x, ball.position.z) + rad;
    if (ball.position.y < rest) {
      ball.position.y = rest;
      if (vy.v < -0.6) audio.bounce(1.2 + Math.random() * 0.2);
      vy.v = -vy.v * 0.6;
      vel.x *= 0.85;
      vel.z *= 0.85;
    }
    ball.rotation.z -= (vel.x * dt) / Math.max(0.05, rad);
  });
}

// ---------------------------------------------------------------- 1. hello
async function stepCoach(g: Game) {
  const kato = g.cast.kato;
  await g.player.go(KATO_SPOT.x + 1.0, KATO_SPOT.z + 0.6);
  g.player.faceTo(kato.position.x, kato.position.z);
  g.focus(g.talkView(g.player, kato));
  kato.emote("wave", 1.2);
  await g.say("kato", "Hello! Welcome to the **gym**!", "こんにちは！ たいいくかんへ ようこそ！");
  await g.ask({ kind: "command", options: ["hello"], question: { who: "kato", en: "Hello!" }, help: "あいさつしよう：「Hello!」" });
  kato.emote("sad", 2.5);
  g.focus(VIEWS.overview);
  await g.say("kato", "Today is the **sports festival**… but look! Everything is **erased**!", "きょうは うんどうかい… でも みて！ ぜんぶ きえちゃった！");
  await g.say("kato", "Please draw our **balls** and **rackets** with your magic pen!", "まほうの ペンで ボールや ラケットを かいて！");
  g.completeStep("coach");
}

// ---------------------------------------------------------------- 2. soccer
async function stepSoccer(g: Game, clicked: boolean) {
  const kato = g.cast.kato;
  if (!g.slotDone("soccerBalls")) {
    g.focus(VIEWS.cart);
    await g.say("kato", "The ball cart is empty. Please draw a **soccer ball**!", "ボールの カートが からっぽ。サッカーボールを かいて！");
    await drawSlot(g, "soccerBalls", SPORT_DISPLAY.soccer, { clicked });
    kato.emote("cheer", 1.4);
    await g.say("kato", "**Soccer balls**! Great!", "サッカーボール！ すごい！");
  }
  await visit(g, "ken", -1.2, 1.0);
  await g.say("ken", "Hi! A **soccer ball**!", "やあ！ サッカーボールだ！");
  await letsPlay(g, "ken", "soccer", "サッカー");
  await g.say("ken", "Let's play **outside**!", "そとで あそぼう！");
  await kick(g, g.cast.ken);
  g.player.faceTo(g.cast.ken.position.x, g.cast.ken.position.z);
  g.cast.ken.faceTo(g.player.position.x, g.player.position.z);
  g.focus(g.talkView(g.player, g.cast.ken));
  await doYouLike(g, "ken", "soccer", "サッカー");
  g.startAmbient("ken");
  g.completeStep("soccer");
}

/**
 * Outside in front of the school: Ken passes the child's soccer ball (taken from the gym's
 * cart), the player kicks it into the schoolyard goal, then back to the gym.
 */
async function kick(g: Game, ken: Character) {
  const S = CUTAWAY.soccer;
  const goal = TOWN_GOAL;
  const view = { pos: v(S.view.pos.x, S.view.pos.y, S.view.pos.z), look: v(S.view.look.x, S.view.look.y, S.view.look.z) };
  const { obj: ball, rad, put } = takeBall(g, "soccerBalls", 0.8);
  ball.removeFromParent(); // not shown in the gym during the fade; it appears outside
  await cutaway(g, [
    { c: ken, at: S.ken, face: S.player },
    { c: g.player, at: S.player, face: goal }
  ], view, async () => {
    g.town.scene.add(ball);
    // Rest on the schoolyard's surface, not y 0 (it sank 4 cm into the yard, 7.6 cm into the mat).
    const onGround = (x: number, z: number) => v(x, groundTopAt(x, z) + rad, z);
    const atKen = onGround(S.ken.x + 0.4, S.ken.z + 0.25);
    ball.position.copy(atKen);
    await wait(0.6);
    // The pass.
    ken.emote("jump", 0.5);
    audio.bounce(0.8);
    const atPlayer = onGround(S.player.x + 0.35, S.player.z - 0.1);
    await flight(ball, atKen, atPlayer, 0.12, 0.7, 10);
    g.player.faceTo(goal.x, goal.z);
    await wait(0.35);
    // The shot.
    g.player.emote("jump", 0.5);
    audio.bounce(0.7);
    const net = v(goal.x + 0.45, 0.5, goal.z + 0.15);
    await flight(ball, atPlayer, net, 0.35, 0.55, 14);
    audio.whoosh(0.3);
    g.effects.burst(net, 30, { colors: ["#ffffff", "#fdd835", "#66bb6a"], speed: 1.2, size: 0.05 });
    audio.fanfare();
    for (const c of [ken, g.player]) c.emote("cheer", 1.8);
    await bounceOut(ball, rad, v(-0.5, 1.0, 0), 1.0, groundTopAt);
    await g.say("ken", "**Goal!** Yay!", "ゴール！ やったー！");
    g.log("soccer:goal");
  });
  put();
}

// ---------------------------------------------------------------- 3. basketball
async function stepBasketball(g: Game, clicked: boolean) {
  const kato = g.cast.kato;
  if (!g.slotDone("basketballs")) {
    g.focus(VIEWS.rack);
    await g.say("kato", "**Basketball**! Please draw a **basketball**!", "バスケットボール！ バスケットボールを かいて！");
    await drawSlot(g, "basketballs", SPORT_DISPLAY.basketball, { clicked });
    kato.emote("cheer", 1.4);
  }
  if (!g.slotDone("hoops")) {
    g.focus(VIEWS.hoops);
    await g.say("kato", "Oh no, the **hoops** are erased too! Let's make one: trace the lines!", "ゴールの わも きえてる！ せんを なぞって つくろう！");
    await drawSlot(g, "hoops", ["Click the backboard!", "ボードを クリック！"], { help: 2 });
    kato.emote("cheer", 1.4);
    await g.say("kato", "Two **hoops**! Wonderful!", "ゴールが ふたつ！ すばらしい！");
  }
  await visit(g, "yui", -1.8, -0.6);
  await g.say("yui", "Hello! Can I shoot?", "こんにちは！ シュートしても いい？");
  await shoot(g, g.cast.yui);
  g.player.faceTo(g.cast.yui.position.x, g.cast.yui.position.z);
  g.cast.yui.faceTo(g.player.position.x, g.player.position.z);
  g.focus(g.talkView(g.player, g.cast.yui));
  await g.say("yui", "**What sport do you like?**", "どんな スポーツが すき？");
  const id = await g.ask({ kind: "choice", options: SPORT_OPTIONS, question: { who: "yui", en: "What sport do you like?" }, help: "すきな スポーツを えらんで いおう：I like ___." });
  const [sport, ja] = SPORTS[id] ?? ["soccer", "サッカー"];
  g.player.emote("cheer", 1);
  if (id === "iLikeBasketball") {
    g.cast.yui.emote("jump", 1.4);
    await g.say("yui", "**Basketball**! Me too!", "バスケットボール！ わたしも！");
  } else {
    g.cast.yui.emote("nod", 1.2);
    await g.say("yui", `**${sport[0].toUpperCase() + sport.slice(1)}**! Cool! I like **basketball**.`, `${ja}！ いいね！ わたしは バスケットボールが すき。`);
  }
  g.startAmbient("yui");
  g.completeStep("basketball");
}

/** Yui throws a basketball in an arc: it drops through the ring and bounces away. */
async function shoot(g: Game, yui: Character) {
  g.focus(VIEWS.hoops);
  const ring = RINGS[0];
  await stageWalk(g, yui, { x: ring.x - 0.05, z: ring.z + 1.9 });
  yui.faceTo(ring.x, ring.z);
  // Yui takes a ball from the rack (it has one fewer until the ball is put back).
  const { obj: ball, rad, put } = takeBall(g, "basketballs", 0.7);
  const hands = yui.position.clone().add(v(0, 1.0, 0));
  ball.position.copy(hands);
  await wait(0.4);
  yui.emote("jump", 0.6);
  const over = ring.clone().add(v(0, 0.3, 0));
  await flight(ball, hands, over, 0.9, 0.85, 8);
  // Swish: straight down through the net.
  audio.whoosh(0.4);
  await animate(0.3, (k) => (ball.position.y = over.y - k * 0.6));
  g.effects.burst(ring.clone(), 24, { colors: ["#ff7043", "#ffffff"], speed: 1.0, size: 0.05 });
  audio.sparkle(5);
  yui.emote("cheer", 1.8);
  await bounceOut(ball, rad, v(0.4, 0.0, 1.2), 1.4);
  await g.say("yui", "Yay!", "やったー！");
  put();
}

// ---------------------------------------------------------------- 4. badminton (save step "tennis")
async function stepBadminton(g: Game, clicked: boolean) {
  const kato = g.cast.kato;
  if (!g.slotDone("rackets")) {
    g.focus(VIEWS.wall);
    await g.say("kato", "Look, no **rackets**! Please draw a **racket**!", "ラケットが ない！ ラケットを かいて！");
    await drawSlot(g, "rackets", SPORT_DISPLAY.tennis, { clicked });
    kato.emote("cheer", 1.4);
    await g.say("kato", "**Rackets**! Let's play **badminton**!", "ラケット！ バドミントンを しよう！");
  }
  await visit(g, "taro", -1.6, 0.4);
  await g.say("taro", "Hello! I want to play **badminton**!", "こんにちは！ バドミントンが したい！");
  await letsPlay(g, "taro", "badminton", "バドミントン");
  await rally(g, g.cast.taro);
  g.startAmbient("taro");
  g.completeStep("tennis");
}

/** A low badminton net across the court's centre line (only up for the rally). */
function buildNet(): THREE.Object3D {
  const p = new Parts();
  const z0 = -0.45;
  const z1 = 1.45;
  for (const z of [z0, z1]) {
    p.cyl(0.025, 0.025, 1.25, "#eceff1", { p: [0, 0.625, z] }, 8);
    p.cyl(0.12, 0.14, 0.05, "#546e7a", { p: [0, 0.025, z] }, 12);
  }
  p.box(0.015, 0.05, z1 - z0, "#fafafa", { p: [0, 1.2, (z0 + z1) / 2] });
  for (let i = 0; i <= 18; i++) p.box(0.006, 0.42, 0.006, "#cfd8dc", { p: [0, 0.97, z0 + (i / 18) * (z1 - z0)] });
  for (let j = 0; j < 5; j++) p.box(0.006, 0.006, z1 - z0, "#cfd8dc", { p: [0, 0.78 + j * 0.095, (z0 + z1) / 2] });
  return p.mesh(vividMat);
}

/**
 * Taro and the player rally a shuttlecock over the net with the child's rackets (taken from
 * the racket board, hung back afterwards). It flies cork first in high, floaty arcs.
 */
async function rally(g: Game, taro: Character) {
  const me = g.player;
  g.focus(VIEWS.court);
  const ends = [v(-1.7, 0, 0.5), v(1.7, 0, 0.5)];
  const around = { x: 0, z: -0.7 };
  g.clearStage([taro], [taro.position.clone(), around, ends[1], ends[0], me.position.clone()]);
  await stageWalk(g, taro, around);
  await stageWalk(g, taro, ends[1]);
  await stageWalk(g, me, ends[0]);
  // The net goes up once both are at their ends (nobody walks through it).
  const net = buildNet();
  g.room.scene.add(net);
  audio.pop(1.2);
  g.effects.twinkle(v(0, 1.2, 0.5), 0.5);
  me.faceTo(ends[1].x, ends[1].z);
  taro.faceTo(ends[0].x, ends[0].z);
  freeHand(g);
  const gear = [takeGear(g, "rackets"), takeGear(g, "rackets")];
  g.holdItem(me, "racket", gear[0].m, 0.6);
  g.holdItem(taro, "racket", gear[1].m, 0.6);
  const shuttle = buildShuttlecock();
  shuttle.scale.setScalar(1.6);
  g.room.scene.add(shuttle);
  const hit = (c: Character) => c.position.clone().add(v(c === me ? 0.4 : -0.4, 1.05, 0));
  const meter = new TimingMeter();
  let attempt = 0, nonPerfect = 0, failedReturns = 0, idleBalls = 0, returns = 0;
  try {
    while (returns < 3) {
      g.checkVisit();
      taro.emote("give", 0.4);
      audio.pop(1.9);
      const from = hit(taro), to = hit(me);
      const past = to.clone().add(v(-0.7, 0, 0)); past.y = 0.08;
      shuttle.position.copy(from);
      const result = await incoming(g, meter, shuttle, from, to, past, 1.2,
        { sport: "badminton", attempt: ++attempt, nonPerfect, failedReturns, idleBalls });
      idleBalls = result.swung ? 0 : idleBalls + 1;
      if (result.swung && result.outcome !== "perfect") nonPerfect++;
      if (result.outcome === "miss") {
        failedReturns++;
        g.checkVisit();
        await g.say("taro", "Oops! Again!", "おしい！ もういっかい！");
      } else {
        failedReturns = 0;
        returns++;
        await flight(shuttle, shuttle.position.clone(), from, result.outcome === "perfect" ? 0.25 : 1.2,
          result.outcome === "perfect" ? 0.45 : 1.05);
      }
    }
    g.checkVisit();
    audio.sparkle(4);
    for (const c of [me, taro]) c.emote("cheer", 1.4);
    shuttle.removeFromParent();
    g.log("badminton:rally");
    await g.say("taro", "That was fun! **Thank you!**", "たのしかった！ ありがとう！");
  } finally {
    meter.dispose();
    shuttle.removeFromParent();
    for (const c of [me, taro]) g.dropFromHand(c);
    for (const t of gear) t.put();
    g.ensurePen();
    net.removeFromParent();
  }
}

// ---------------------------------------------------------------- 5. baseball
async function stepBaseball(g: Game, clicked: boolean) {
  const kato = g.cast.kato;
  if (!g.slotDone("bats")) {
    g.focus(VIEWS.bats);
    await g.say("kato", "The bat bucket is empty. Please draw a **bat**! Make it long!", "バットが ない！ バットを かいて！ ながーく！");
    await drawSlot(g, "bats", SPORT_DISPLAY.baseball, { clicked });
    kato.emote("cheer", 1.4);
  }
  await kato.go(KATO_SPOT.x, KATO_SPOT.z);
  await g.player.go(KATO_SPOT.x + 1.0, KATO_SPOT.z + 0.6);
  kato.faceTo(g.player.position.x, g.player.position.z);
  g.player.faceTo(kato.position.x, kato.position.z);
  g.focus(g.talkView(g.player, kato));
  await g.say("narrator", "Ask Coach Kato about her favourite sport!", "かとう コーチに すきな スポーツを きいてみよう！");
  await g.ask({ kind: "command", options: ["whatSport"], question: { who: "kato", en: "…" }, help: "「What sport do you like?」と きこう" });
  kato.emote("cheer", 1.4);
  await g.say("kato", "I like **baseball**! Let's play! Ken, come here!", "やきゅうが すき！ やろう！ ケン、おいで！");
  const ken = g.cast.ken;
  await walkIn(g, "ken", KATO_SPOT.x + 2.15, KATO_SPOT.z + 0.4);
  ken.faceTo(g.player.position.x, g.player.position.z);
  g.player.faceTo(ken.position.x, ken.position.z);
  ken.emote("wave", 1.0);
  g.focus(g.talkView(g.player, ken));
  await g.say("ken", "Baseball! Let's play **outside**!", "やきゅう！ そとで やろう！");
  await homeRun(g, ken);
  g.startAmbient("ken");
  g.completeStep("baseball");
}

/** Home plate for the cutaway (a white pentagon). */
function buildPlate(): THREE.Object3D {
  const s = new THREE.Shape([new THREE.Vector2(-0.2, 0), new THREE.Vector2(0.2, 0), new THREE.Vector2(0.2, 0.2), new THREE.Vector2(0, 0.38), new THREE.Vector2(-0.2, 0.2)]);
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), new THREE.MeshBasicMaterial({ color: "#fafafa" }));
  m.rotation.x = -Math.PI / 2;
  return m;
}

/**
 * Outside in front of the school: Ken pitches, the player swings the child's bat (taken from
 * the gym's bucket) and the ball smashes a school window. Nobody mentions it: a normal
 * celebration, then back to the gym (the broken window persists in town).
 */
async function homeRun(g: Game, pitcher: Character) {
  const B = CUTAWAY.baseball;
  const me = g.player;
  const view = { pos: v(B.view.pos.x, B.view.pos.y, B.view.pos.z), look: v(B.view.look.x, B.view.look.y, B.view.look.z) };
  const bat = takeGear(g, "bats");
  try { await cutaway(g, [
    { c: pitcher, at: B.pitcher, face: B.batter },
    { c: me, at: B.batter, face: B.pitcher }
  ], view, async () => {
    const plate = buildPlate();
    plate.position.set(B.plate.x, 0.02, B.plate.z);
    plate.rotation.z = Math.PI;
    g.town.scene.add(plate);
    freeHand(g);
    g.holdItem(me, "bat", bat.m, 0.75);
    const ball = buildPlayBall("#fafafa", 0.045);
    ball.name = "pitch-ball";
    const meter = new TimingMeter();
    try {
    // The palm is the same attachment used for the other held equipment. Place
    // the ball just outside the fist, clear of both the fingers and forearm.
    pitcher.emptyHand();
    pitcher.setPitch(0);
    pitcher.hold(ball, { length: 0, grip: 0 });
    // hold() rotates the object's +Y across the palm (+Z in hand space).
    // Account for the grip's own 2 cm forward offset when clearing the fist.
    ball.position.y = 0.092;
    ball.userData.pitchPhase = "held";
    const swing = me.position.clone().add(v(0.3, 0.8, -0.3));
    await wait(0.5);
    await g.say("ken", "Ready? Here it comes!", "いくよ！");
    g.dialogue.hide();
    let attempt = 0, nonPerfect = 0, idleBalls = 0;
    for (;;) {
    g.checkVisit();
    if (attempt > 0) {
      pitcher.hold(ball, { length: 0, grip: 0 });
      ball.position.y = 0.092;
      ball.userData.pitchPhase = "held";
    }
    await animate(0.4, (k) => pitcher.setPitch(ease.inOut(k)));
    g.checkVisit();
    pitcher.root.updateMatrixWorld(true);
    const release = ball.getWorldPosition(new THREE.Vector3());
    // Preserve the exact hand transform when changing parents. Flight starts
    // at that world point, rather than an offset from Ken's feet.
    g.town.scene.attach(ball);
    pitcher.emptyHand();
    ball.userData.pitchPhase = "flight";
    const backstop = swing.clone().add(v(0.5, -0.65, 1.0));
    backstop.y = groundTopAt(backstop.x, backstop.z) + 0.045;
    const result = await incoming(g, meter, ball, release, swing, backstop, 0.15,
      { sport: "baseball", attempt: ++attempt, nonPerfect, failedReturns: 0, idleBalls });
    pitcher.setPitch(null);
    idleBalls = result.swung ? 0 : idleBalls + 1;
    if (result.outcome !== "perfect") {
      if (result.swung) nonPerfect++;
      if (result.outcome === "weak") {
        const landing = swing.clone().lerp(release, 0.45); landing.y = groundTopAt(landing.x, landing.z) + 0.045;
        await flight(ball, ball.position.clone(), landing, 0.25, 0.45, 10);
        await bounceOut(ball, 0.045, v(0.6, 0, -0.8), 0.8, groundTopAt);
        g.checkVisit();
        await g.say("ken", "Nice hit! One more!", "いいね！ もういっかい！");
      } else {
        g.checkVisit();
        await g.say("ken", "Strike! One more!", "ストライク！ もういっかい！");
      }
      g.dialogue.hide();
      pitcher.setPitch(0);
      continue;
    }
    audio.tone(196, 0.06, { type: "square", gain: 0.2 });
    audio.bounce(2.2);
    // High over Ken's head… and straight through the school window.
    const glass = g.town.schoolWindowAt;
    await flight(ball, ball.position.clone(), glass, 1.2, 0.95, 16);
    g.checkVisit();
    ball.removeFromParent();
    g.town.setWindowBroken(true);
    g.log("baseball:window");
    audio.glass();
    g.effects.burst(glass, 36, { colors: ["#e3f6ff", "#bfe6ff", "#ffffff"], speed: 1.3, size: 0.05 });
    // A beat of nothing at all, then everyone carries on as normal.
    await wait(0.9);
    audio.fanfare();
    for (const c of [me, pitcher]) c.emote("cheer", 1.8);
    await g.say("ken", "**Home run!** Yay!", "ホームラン！ やったー！");
    break;
    }
    } finally {
    meter.dispose();
    ball.removeFromParent();
    pitcher.emptyHand();
    pitcher.setPitch(null);
    g.dropFromHand(me);
    plate.removeFromParent();
    }
  }, { interruptible: true });
  } finally {
  bat.put();
  g.ensurePen();
  }
  g.checkVisit();
  void g.cast.kato.go(KATO_SPOT.x, KATO_SPOT.z);
}

// ---------------------------------------------------------------- 6. the sports festival
async function stepFestival(g: Game) {
  g.markUnsaved();
  const kato = g.cast.kato;
  g.log("stage:assemble:gym");
  g.focus(VIEWS.overview);
  for (const { id } of FESTIVAL_STUDENTS) {
    if (id === "player") continue;
    g.stopAmbient(id);
    g.cast[id].stop();
  }
  await g.say("kato", "The gym is ready! Let's call **everyone**!", "たいいくかんが もどった！ みんなを よぼう！");
  for (const spot of FESTIVAL_STUDENTS) {
    const c = spot.id === "player" ? g.player : g.cast[spot.id];
    await stageWalk(g, c, FESTIVAL_AISLE);
    await stageWalk(g, c, spot);
    c.faceTo(FESTIVAL_COACH.x, FESTIVAL_COACH.z);
  }
  await stageWalk(g, kato, FESTIVAL_COACH);
  kato.faceTo(0, FESTIVAL_AISLE.z);
  for (const { id, x, z } of FESTIVAL_GUESTS) {
    await g.npcEnter(id, x, z, { keepDoor: id !== "green", frame: false, clearStage: false });
    g.cast[id].faceTo(FESTIVAL_COACH.x, FESTIVAL_COACH.z);
    g.cast[id].emote("wave", 1.0);
  }
  g.focus(VIEWS.assembly, true);
  g.log("stage:assembled:gym");
  await g.say("penny", "Wow! The town is **back in colour**!", "わあ！ まちに いろが もどった！");
  await g.say("kato", "Everyone is here! Please start the **sports festival**!", "みんな そろった！ うんどうかいを はじめて！");
  await g.ask({ kind: "command", options: ["letsPlay"], question: { who: "kato", en: "Start the sports festival!" }, help: "「Let's play!」で はじめよう！" });
  const before = placeProgress(g.save, "gym");
  g.completeStep("festival");
  g.progressed(v(0, 1, 0.5), before);
}

// ---------------------------------------------------------------- the whole town is back
async function finale(g: Game) {
  g.focus(VIEWS.overview);
  g.engine.setLensShift(0.1);
  music.setLevel(1);
  audio.fanfare();
  for (let i = 0; i < 4; i++) {
    g.effects.confetti({ x: -3 + i * 2, y: 2.8, z: 0.6 }, 100);
    await wait(0.25);
  }
  const everyone = [g.player, ...Object.values(g.cast)].filter((c) => c.root.parent === g.gym.scene);
  for (const c of everyone) c.emote("cheer", 3);
  // Balls bounce up all over the gym.
  const balls: THREE.Object3D[] = [];
  for (let i = 0; i < 4; i++) {
    const { obj, rad } = makeBall(g, i % 2 ? "basketball" : "soccerBall", 0.7);
    obj.position.set(-2.4 + i * 1.6, rad, 0.2);
    balls.push(obj);
    void bounceOut(obj, rad, v((Math.random() - 0.5) * 1.2, 4 + Math.random(), (Math.random() - 0.5) * 0.8), 2.6);
  }
  await wait(1.2);
  await g.say("kato", "The sports festival **starts**! Thank you!", "うんどうかいの はじまり！ ほんとうに ありがとう！");
  await g.say("narrator", "The whole town is **restored**! You did it!", "まちが ぜんぶ もとに もどった！ やったね！");
  g.dialogue.hide();
  for (const b of balls) g.room.scene.remove(b);
  const names: Record<GymSlotId, string> = { soccerBalls: "Soccer ball", basketballs: "Basketball", hoops: "Hoop", rackets: "Racket", bats: "Bat" };
  const items: AlbumItem[] = GYM_SLOT_KEYS.map((id) => {
    const art = g.save.gym.slots[id]?.arts?.[0];
    return { word: names[id], drawing: art ? artToDrawing(art) : null };
  });
  await completionCard(g.ui, "The sports festival!", "うんどうかいだ！", items, "Hooray!", "やったー！");
}
