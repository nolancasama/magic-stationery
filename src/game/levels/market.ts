/**
 * Level 4 — Mr. Green's Supermarket (SPEC.md §8). Content and order only.
 *
 * 1. "Hello!" — the food is erased; customers are coming.
 * 2. Draw the apples, then Ken comes: "What do you want?" — apples — "How many?" — three:
 *    the child clicks the crate three times (each apple hops into Ken's
 *    basket, counted aloud), then says "Here you are." Ken pays.
 * 3. Yui: oranges — round, and the crayon must be orange — two.
 * 4. Vegetables: carrots and tomatoes (red); Taro: four tomatoes.
 * 5. The fridge: milk and eggs; Ms. Penny: five eggs.
 * 6. The player shops: "What do you want?" — "I want ___, please." —
 *    "How many?" — "___, please." — Mr. Green counts them into the player's
 *    basket — "Here you are." — "Thank you." The supermarket is restored.
 * Displays 2–5 can be restored in any order. The food is the child's own drawings.
 * What a customer takes leaves the display (it shows
 * fewer); Mr. Green restocks it after they pay (2026-11-29).
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { music } from "../../audio/music.ts";
import { artToDrawing } from "../../draw/art.ts";
import { CRAYONS, type Crayon } from "../../draw/drawing.ts";
import { buildBasket } from "../../objects/market.ts";
import { wordWithArticle, type WordId } from "../../recognition/vocab.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { tts } from "../../speech/tts.ts";
import { voiceOf } from "../../ui/dialogue.ts";
import { completionCard, type AlbumItem } from "../../ui/screens.ts";
import { CHECKOUT, GREEN_AISLE, GREEN_SPOT, REGISTER_KEY, REGISTER_SPOT, VIEWS, type MarketSlotId } from "../../world/areas/market.ts";
import type { Slot, View } from "../../world/areas/room.ts";
import type { Character } from "../../world/characters.ts";
import { animate, arc, ease, wait } from "../../world/tween.ts";
import { MARKET_SLOT_KEYS, placeProgress } from "../save.ts";
import type { Game, NpcId } from "../game.ts";
import { startCounting, updateCounting } from "./counting.ts";
import { choosePlace, placeNext } from "./placeOrder.ts";

const ORANGE = CRAYONS.find((c) => c.id === "orange") as Crayon;
const RED = CRAYONS.find((c) => c.id === "red") as Crayon;

const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six"];
const NUMBERS_JA = ["ゼロ", "ひとつ", "ふたつ", "みっつ", "よっつ", "いつつ", "むっつ"];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const FOODS: Record<MarketSlotId, { word: WordId; plural: string; ja: string }> = {
  apples: { word: "apple", plural: "apples", ja: "りんご" },
  oranges: { word: "orange", plural: "oranges", ja: "オレンジ" },
  tomatoes: { word: "tomato", plural: "tomatoes", ja: "トマト" },
  carrots: { word: "carrot", plural: "carrots", ja: "にんじん" },
  milk: { word: "milk", plural: "milk", ja: "ぎゅうにゅう" },
  eggs: { word: "egg", plural: "eggs", ja: "たまご" }
};

/** What a customer comes in for, and where they wait (beside the display). */
interface Order {
  who: NpcId;
  food: MarketSlotId;
  count: number;
  hi: [string, string];
  at: { x: number; z: number };
}

export const MARKET_GROUPS = [
  { step: "apples", slots: ["apples"] },
  { step: "oranges", slots: ["oranges"] },
  { step: "vegetables", slots: ["carrots", "tomatoes"] },
  { step: "fridge", slots: ["milk", "eggs"] }
] as const;

type DisplayStep = typeof MARKET_GROUPS[number]["step"];

const ORDERS: Record<DisplayStep, Order> = {
  apples: { who: "ken", food: "apples", count: 3, hi: ["Hi!", "やあ！"], at: { x: -0.3, z: 1.45 } },
  oranges: { who: "yui", food: "oranges", count: 2, hi: ["Hello!", "こんにちは！"], at: { x: 0.7, z: 1.45 } },
  vegetables: { who: "taro", food: "tomatoes", count: 4, hi: ["Hello!", "こんにちは！"], at: { x: 2.1, z: 1.45 } },
  fridge: { who: "penny", food: "eggs", count: 5, hi: ["Hello again!", "また あったね！"], at: { x: 0.75, z: -1.7 } }
};

const CLICK_DISPLAY: Record<DisplayStep, [string, string]> = {
  apples: ["Click the apple crate!", "りんごの はこを クリック！"],
  oranges: ["Click the orange crate!", "オレンジの はこを クリック！"],
  vegetables: ["Click the vegetable display!", "やさいの うりばを クリック！"],
  fridge: ["Click the fridge!", "れいぞうこを クリック！"]
};

export async function runMarket(g: Game) {
  g.scripting = true;
  // Customers who have already been served come back to shop.
  if (g.stepDone("apples")) shopper(g, "ken", -1.6, 1.9);
  if (g.stepDone("oranges")) shopper(g, "yui", 0.9, 2.2);
  if (g.stepDone("vegetables")) shopper(g, "taro", 2.6, 1.9);
  await g.player.go(2.9, 1.9);
  g.player.faceTo(GREEN_SPOT.x, GREEN_SPOT.z);
  if (!g.stepDone("greet")) await stepGreet(g);
  for (;;) {
    const next = placeNext(MARKET_GROUPS, (step) => g.stepDone(step), (slot) => g.slotDone(slot));
    if (!next.resume && !next.choose.length) break;
    const step = next.resume ?? await choosePlace(g, next.choose, {
      view: VIEWS.overview,
      prompt: ["Which display next? You choose!", "つぎは どの うりば？ えらんでね！"],
      single: (id) => CLICK_DISPLAY[id]
    });
    const display = MARKET_GROUPS.find((group) => group.step === step)!;
    const picked = next.choose.find((choice) => choice.step === step)?.slot;
    for (const slot of display.slots) {
      if (g.slotDone(slot)) continue;
      await restoreFood(g, slot, slot === picked);
    }
    await serve(g, ORDERS[step]);
    g.completeStep(step);
  }
  if (!g.stepDone("shopping")) {
    await stepShopping(g);
    await g.hold(() => finale(g));
  }
  g.scripting = false;
  g.focus(VIEWS.overview);
  g.engine.setLensShift(0);
  g.dialogue.hide();
  g.objective("The supermarket is open! Click the 🏠 to go to town.", "スーパーが ひらいた！ 🏠 で まちに もどれるよ。");
}

function shopper(g: Game, id: NpcId, x: number, z: number) {
  const c = g.cast[id];
  g.inRoom(c);
  c.carry(buildBasket());
  c.place(x, z, Math.PI);
  g.startAmbient(id);
}

// ---------------------------------------------------------------- 1. hello
async function stepGreet(g: Game) {
  const green = g.cast.green;
  await g.player.go(-2.5, 0.3);
  g.player.faceTo(green.position.x, green.position.z);
  g.focus(g.talkView(g.player, green));
  green.emote("wave", 1.2);
  await g.say("green", "Hello! Welcome to my **supermarket**!", "こんにちは！ ぼくの スーパーへ ようこそ！");
  await g.ask({ kind: "command", options: ["hello"], question: { who: "green", en: "Hello!" }, help: "あいさつしよう：「Hello!」" });
  green.emote("sad", 2.5);
  g.focus(VIEWS.overview);
  await g.say("green", "But look… all my **food** is **erased**!", "でも みて… たべものが ぜんぶ きえちゃった！");
  await g.say("green", "And **customers** are coming! Please help me with your **magic pen**!", "おきゃくさんが くるよ！ まほうの ペンで てつだって！");
  g.completeStep("greet");
}

// ---------------------------------------------------------------- drawing the food
/**
 * Draw a display's food and restore it. With `want`, the crayon decides what a round drawing is:
 * the wrong colour is talked about and tried again (★ after one, preselected after two, the magic
 * recolours it after three, like Yui's crayons in the shop).
 */
async function restoreFood(g: Game, id: MarketSlotId, clicked: boolean) {
  const slot = g.market.slots[id];
  const food = FOODS[id];
  const green = g.cast.green;
  const want = id === "oranges" ? ORANGE : id === "tomatoes" ? RED : undefined;
  g.focus(slot.view);
  if (!clicked) {
    await g.say("green", `Please draw ${wordWithArticle(food.word)}!`, `${food.ja}を かいてね！`);
  }
  let wrong = 0;
  for (;;) {
    if (!clicked || wrong > 0) {
      g.objective(`Click the ${food.plural}!`, `${food.ja}の ところを クリック！`, slot.marker);
      await g.waitSlot([id]);
    }
    const out = await g.drawFor(food.word, slot, {
      help: food.word === "milk" ? 1 : 0,
      starColor: want && wrong >= 1 ? want.hex : null,
      color: want && wrong >= 2 ? want.hex : undefined
    });
    const got = out.crayon;
    if (!want || got?.id === want.id || wrong >= 3) {
      const drawn =
        want && got?.id !== want.id
          ? { ...out, crayon: want, drawing: { strokes: out.drawing.strokes.map((s) => ({ ...s, color: want.hex })), fills: out.drawing.fills?.map((f) => ({ ...f, color: want.hex })) } }
          : out;
      await g.restore(id, drawn);
      green.emote("cheer", 1.4);
      return;
    }
    wrong++;
    green.emote("think", 1.6);
    if (food.word === "orange" && got?.id === "red") {
      await g.say("green", "Red and round… that's a **tomato**! **Oranges** are **orange**.", "あかくて まるい… それは トマトだよ！ オレンジは オレンジいろ！");
    } else if (food.word === "tomato" && got?.id === "orange") {
      await g.say("green", "Orange and round… that's an **orange**! **Tomatoes** are **red**.", "オレンジいろで まるい… それは オレンジだよ！ トマトは あか！");
    } else {
      const name = got ? got.en : "dark blue";
      await g.say("green", `A **${name}** ${food.word}? Hmm… **${cap(food.plural)}** are **${want.en}**!`, `${got?.ja ?? "こいあお"}の ${food.ja}？ ${food.ja}は ${want.ja}だよ！`);
    }
    await g.say("narrator", `Pick the **${want.en}** crayon, then draw!`, `${want.ja}の クレヨンを えらんでから かこう！`);
  }
}

// ---------------------------------------------------------------- a customer
/** What do you want? → How many? → count it into their basket → Here you are. → pay. */
async function serve(g: Game, o: Order) {
  const c = g.cast[o.who];
  const food = FOODS[o.food];
  c.carry(buildBasket());
  // Move off the drawing stand before the customer walks to the display.
  await g.player.go(o.at.x - 0.85, o.at.z + 0.15);
  await g.npcEnter(o.who, o.at.x, o.at.z);
  c.faceTo(g.player.position.x, g.player.position.z);
  g.player.faceTo(c.position.x, c.position.z);
  g.focus(g.talkView(g.player, c));
  c.emote("wave", 1.2);
  await g.say(o.who, o.hi[0], o.hi[1]);
  await g.ask({ kind: "command", options: ["whatDoYouWant"], question: { who: o.who, en: o.hi[0] }, help: "ほしいものを きこう：「What do you want?」" });
  await g.say(o.who, `I want **${food.plural}**, please.`, `${food.ja}を ください。`);
  await g.ask({ kind: "command", options: ["howMany"], question: { who: o.who, en: `I want ${food.plural}, please.` }, help: "かずを きこう：「How many?」" });
  await g.say(o.who, `**${cap(NUMBERS[o.count])}**, please.`, `${NUMBERS_JA[o.count]} ください。`);
  const n = await countInto(g, c, o.who, o.food, o.count);
  c.emote("cheer", 1.4);
  await g.say(o.who, "**Thank you!**", "ありがとう！");
  await checkout(g, o.who, n);
  // Mr. Green restocks once the customer has paid (the next shopper finds a full display).
  void g.restockSlot(g.market.slots[o.food], 0.12, false);
  if (o.who === "penny") {
    await g.say("penny", "Bye! See you at my shop!", "バイバイ！ また わたしの おみせでね！");
    await g.npcLeave("penny");
  } else g.startAmbient(o.who);
}

// ---------------------------------------------------------------- counting into a basket
/** Where items sit in a basket (basket space: metres, origin at its bottom). */
const BASKET_SPOTS = [
  new THREE.Vector3(-0.1, 0.05, 0.04),
  new THREE.Vector3(0.02, 0.05, 0.05),
  new THREE.Vector3(0.12, 0.06, -0.01),
  new THREE.Vector3(-0.05, 0.09, -0.05),
  new THREE.Vector3(0.07, 0.1, 0.0),
  new THREE.Vector3(0.0, 0.13, 0.02)
];
/** Items shrink into the basket to about 15 cm. */
const IN_BASKET: Record<MarketSlotId, number> = { apples: 0.58, oranges: 0.58, tomatoes: 0.6, carrots: 0.42, milk: 0.45, eggs: 0.75 };

/** Count the food into the basket, then open the handoff prompt. */
async function countInto(g: Game, c: Character, who: NpcId, id: MarketSlotId, want: number): Promise<number> {
  const slot = g.market.slots[id];
  const food = FOODS[id];
  const basket = c.carried;
  if (!basket) return want;
  let state = startCounting(want);
  let hops = Promise.resolve();
  const wantWord = cap(NUMBERS[want]);
  const goal = `Put ${want} ${food.plural} in the basket.`;
  const goalJa = `${food.ja}を ${NUMBERS_JA[want]} かごに いれよう。`;
  const showCount = (n: number) => g.objective(`${goal} ${n} / ${want}`, goalJa, slot.marker);
  const addItem = (index?: number, picked = false) => {
    state = updateCounting(state, "pick");
    const n = state.count;
    const taken = picked ? g.takeFromSlot(slot, index) : undefined;
    if (taken) taken.item.root.visible = false;
    hops = hops.then(async () => {
      if (g.leavingRoom) return;
      await hop(g, slot, basket, n, who, taken, picked);
      showCount(n);
      if (n === want) await wait(0.25);
    });
  };
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(countView(slot, basket));
  showCount(0);
  while (state.count < state.want && state.idleHints < 2) {
    const idle = animate(8, () => {});
    const picked = await Promise.race([g.pickSlot([id]), idle.then(() => "")]);
    idle.cancel();
    if (picked === id) {
      addItem(g.lastPickIndex, true);
      continue;
    }
    g.cancelPick();
    state = updateCounting(state, "idle");
    if (state.idleHints >= 2) break;
    const hint = `Click the ${food.plural}, please!`;
    c.emote("think", 1.4);
    g.hud.say(hint, `${food.ja}の ところを クリックしてね！`, 3400);
    g.effects.twinkle(slot.marker, 0.25, "#fff59d");
    void tts.speak(hint, voiceOf(who));
  }
  // A quick extra click before the finished count clears hops back.
  const extra = state.count === state.want && (await Promise.race([g.pickSlot([id]), hops.then(() => "")])) === id;
  const extraIndex = g.lastPickIndex;
  g.cancelPick();
  if (state.count < state.want) {
    g.hud.say("The magic pen helped you!", "まほうのペンが てつだってくれたよ！");
    audio.magic();
    while (state.count < state.want) addItem();
  }
  await hops;
  // One too many (only possible while the display still has some left).
  const item = extra ? await hop(g, slot, basket, want + 1, null, g.takeFromSlot(slot, extraIndex), true) : null;
  if (item) {
    c.emote("surprised", 1.0);
    g.hud.say(`Oops! ${wantWord}, please!`, `${NUMBERS_JA[want]} だよ！`, 2200);
    void tts.speak(`Oops! ${wantWord}, please!`, voiceOf(who));
    await hopBack(g, slot, item);
  }
  state = updateCounting(state, "ready");
  g.objective(null);
  if (state.phase === "speaking") {
    const answer = await g.ask({ kind: "command", options: ["hereYouAre"], question: { who, en: `${wantWord}, please.` }, help: "「Here you are.」と いって わたそう。" });
    if (answer === "hereYouAre") state = updateCounting(state, "answer");
  }
  if (state.phase === "done") g.player.emote("give", 0.8);
  return state.count;
}

/**
 * Counting is watched from above the people's heads: the display and the basket the food lands in are
 * both in view (the display's own view looks past the customer's back and loses the basket).
 */
function countView(slot: Slot, basket: THREE.Object3D): View {
  const b = basket.getWorldPosition(new THREE.Vector3());
  const mid = slot.anchors[0].p.clone().lerp(b, 0.5);
  return { pos: mid.clone().add(new THREE.Vector3(0.35, 2.0, 2.1)), look: mid.setY(0.6) };
}

interface Hopped {
  root: THREE.Object3D;
  /** The display place it was taken from (it goes back there). */
  index: number;
}

/**
 * One item leaves the display (which then shows one fewer) and flies into the basket, where it
 * stays. `who` counts it aloud. Null when the display is empty.
 */
async function hop(g: Game, slot: Slot, basket: THREE.Object3D, n: number, who: NpcId | null,
  taken = g.takeFromSlot(slot), picked = false): Promise<Hopped | null> {
  const id = slot.id as MarketSlotId;
  if (!taken) return null;
  const m = taken.item;
  m.root.visible = true;
  const from = m.root.position.clone();
  const fromScale = m.root.scale.x;
  const fromRot = m.root.rotation.clone();
  audio.whoosh(0.25);
  const spot = BASKET_SPOTS[(n - 1) % BASKET_SPOTS.length];
  const to = new THREE.Vector3();
  const fly = (k: number) => {
    basket.localToWorld(to.copy(spot));
    m.root.position.lerpVectors(from, to, ease.inOut(k));
    m.root.position.y += arc(k) * 0.45;
    m.root.scale.setScalar(fromScale + (IN_BASKET[id] - fromScale) * ease.inOut(k));
    m.root.rotation.set(fromRot.x * (1 - k), fromRot.y + k * Math.PI * 2, fromRot.z * (1 - k));
  };
  if (picked) await g.flyPickedItem(slot, 0.4, fly);
  else await animate(0.4, fly);
  basket.attach(m.root);
  m.root.position.copy(spot);
  m.root.rotation.set(0, 0, 0);
  audio.pop(1.1 + n * 0.08);
  g.effects.twinkle(to, 0.12);
  if (who) {
    const said = `${cap(NUMBERS[n])}!`;
    g.hud.say(said, NUMBERS_JA[n] ?? "", 1000);
    void tts.speak(said, voiceOf(who));
  }
  return { root: m.root, index: taken.index };
}

/** One too many: the item flies back to the place it came from and the display shows it again. */
async function hopBack(g: Game, slot: Slot, hopped: Hopped) {
  const item = hopped.root;
  const from = new THREE.Vector3();
  item.getWorldPosition(from);
  g.room.scene.attach(item);
  const home = slot.items[hopped.index]?.root;
  const to = (home ? home.getWorldPosition(new THREE.Vector3()) : slot.anchors[hopped.index].p.clone()).add(new THREE.Vector3(0, 0.02, 0));
  audio.whoosh(0.25);
  await g.flyPickedItem(slot, 0.4, (k) => {
    item.position.lerpVectors(from, to, ease.inOut(k));
    item.position.y += arc(k) * 0.4;
  });
  g.effects.twinkle(to, 0.15);
  g.room.scene.remove(item);
  g.returnToSlot(slot, hopped.index);
}

/** The customer pays: the register beeps once per item. */
async function checkout(g: Game, who: NpcId, items: number) {
  const c = g.cast[who];
  const green = g.cast.green;
  g.focus(VIEWS.checkout);
  await c.go(CHECKOUT.x, CHECKOUT.z);
  c.faceTo(green.position.x, green.position.z);
  green.faceTo(c.position.x, c.position.z);
  green.emote("nod", 0.2);
  await wait(0.12);
  const previousLook = green.lookTarget;
  green.lookTarget = null;
  await green.go(REGISTER_SPOT.x, REGISTER_SPOT.z);
  green.faceHeading(0);
  await wait(0.24);
  // Walking stops within 5 cm and turning is damped. Dock at the workstation
  // after the turn so every press uses the measured hand/key alignment.
  green.place(REGISTER_SPOT.x, REGISTER_SPOT.z, 0);
  const state = green.root.userData;
  state.registerBeeps = 0;
  state.registerKey = REGISTER_KEY;
  state.registerPhase = "reach";
  await animate(0.1, (k) => green.setRegisterPress(0, k));
  for (let i = 0; i < items; i++) {
    state.registerPhase = "reach";
    await animate(0.1, (k) => green.setRegisterPress(k));
    state.registerPhase = "press";
    state.registerBeeps++;
    audio.tone(1568, 0.08, { type: "square", gain: 0.08 });
    await wait(0.06);
    state.registerPhase = "retract";
    await animate(0.1, (k) => green.setRegisterPress(1 - k));
  }
  await animate(0.1, (k) => green.setRegisterPress(0, 1 - k));
  green.setRegisterPress(null);
  state.registerPhase = "done";
  green.faceTo(c.position.x, c.position.z);
  green.lookTarget = previousLook;
  await wait(0.1);
  audio.coin();
  await g.say("green", "Thank you! Come again!", "ありがとう！ また きてね！");
  c.emote("wave", 1.2);
}

// ---------------------------------------------------------------- 6. your shopping
const WANT_OPTIONS: PhraseId[] = ["wantApples", "wantOranges", "wantTomatoes", "wantCarrots", "wantEggs"];
const WANTED: Partial<Record<PhraseId, MarketSlotId>> = { wantApples: "apples", wantOranges: "oranges", wantTomatoes: "tomatoes", wantCarrots: "carrots", wantEggs: "eggs" };
const NUMBER_OPTIONS: PhraseId[] = ["onePlease", "twoPlease", "threePlease", "fourPlease", "fivePlease"];
const COUNT_OF: Partial<Record<PhraseId, number>> = { onePlease: 1, twoPlease: 2, threePlease: 3, fourPlease: 4, fivePlease: 5 };

async function stepShopping(g: Game) {
  g.markUnsaved();
  const green = g.cast.green;
  await g.player.go(-2.5, 0.6);
  g.player.faceTo(green.position.x, green.position.z);
  g.focus(g.talkView(g.player, green));
  await g.say("green", "My supermarket is full of food again! Thank you!", "スーパーが また たべもので いっぱいに なった！ ありがとう！");
  await g.say("green", "Now **you** can shop! Here's a **basket**.", "こんどは きみが かいものする ばん！ はい、かご。");
  g.player.carry(buildBasket());
  audio.pop(1.3);
  await g.say("green", "**What do you want?**", "なにが ほしい？");
  const id = await g.ask({ kind: "choice", options: WANT_OPTIONS, question: { who: "green", en: "What do you want?" }, help: "ほしいものを えらんで いおう：I want ___, please." });
  const slotId = WANTED[id] ?? "apples";
  const food = FOODS[slotId];
  g.player.emote("nod", 0.8);
  await g.say("green", `**${cap(food.plural)}**! OK. **How many?**`, `${food.ja}だね！ いくつ？`);
  const n = await g.ask({
    kind: "choice", options: NUMBER_OPTIONS, question: { who: "green", en: "How many?" },
    help: "かずを えらんで いおう：___, please.", countNoun: { singular: food.word, plural: food.plural }
  });
  const count = COUNT_OF[n] ?? 1;
  await g.say("green", `**${cap(NUMBERS[count])}** ${count === 1 ? food.word : food.plural}. Coming up!`, `${food.ja}を ${NUMBERS_JA[count]}だね。まかせて！`);
  // Use the aisle behind the checkout to give Mr. Green room to clear its corner.
  const slot = g.market.slots[slotId];
  await green.go(GREEN_AISLE.x, GREEN_AISLE.z);
  await green.go(slot.serve.x, slot.serve.z);
  green.faceHeading(slot.serve.facing);
  await g.player.go(slot.stand.x, slot.stand.z);
  g.player.faceTo(green.position.x, green.position.z);
  g.focus(slot.view);
  const basket = g.player.carried;
  if (basket) {
    for (let i = 1; i <= count; i++) {
      green.emote("give", 0.6);
      await hop(g, slot, basket, i, "green");
      await wait(0.25);
    }
  }
  green.faceTo(g.player.position.x, g.player.position.z);
  g.player.faceTo(green.position.x, green.position.z);
  g.focus(g.talkView(g.player, green));
  await g.say("green", "**Here you are.**", "はい、どうぞ。");
  await g.ask({ kind: "command", options: ["thankYou"], question: { who: "green", en: "Here you are." }, help: "おれいを いおう：「Thank you.」" });
  g.player.emote("cheer", 1.2);
  green.emote("laugh", 1.4);
  await g.say("green", "You're welcome!", "どういたしまして！");
  // The display fills back up for the finale (shown, with the restoration's sparkle).
  void g.restockSlot(slot);
  const before = placeProgress(g.save, "market");
  g.completeStep("shopping");
  g.progressed(new THREE.Vector3(0, 1, 0.4), before);
  void green.go(GREEN_AISLE.x, GREEN_AISLE.z)
    .then(() => green.go(GREEN_SPOT.x, GREEN_SPOT.z))
    .then(() => green.faceHeading(0));
}

// ---------------------------------------------------------------- the supermarket is back
async function finale(g: Game) {
  g.focus(VIEWS.overview);
  g.engine.setLensShift(0.1);
  await wait(1.6);
  music.setLevel(1);
  audio.fanfare();
  for (let i = 0; i < 3; i++) {
    g.effects.confetti({ x: -2 + i * 2, y: 2.6, z: 0.5 }, 90);
    await wait(0.25);
  }
  for (const c of [g.player, g.cast.green, g.cast.ken, g.cast.yui, g.cast.taro]) if (c.root.parent === g.market.scene) c.emote("cheer", 2.5);
  await g.say("green", "My supermarket is **back**! Thank you!", "スーパーが もどった！ ほんとうに ありがとう！");
  await g.say("narrator", "The Supermarket is restored!", "スーパーが もとに もどった！");
  g.dialogue.hide();
  const items: AlbumItem[] = MARKET_SLOT_KEYS.map((id) => {
    const art = g.save.market.slots[id]?.arts?.[0];
    return { word: cap(FOODS[id].plural), drawing: art ? artToDrawing(art) : null };
  });
  await completionCard(g.ui, "The supermarket is open!", "スーパーが ひらいたよ！", items, "Great!", "やったね！");
}
