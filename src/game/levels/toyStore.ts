import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import { CRAYONS, type Crayon } from "../../draw/drawing.ts";
import type { WordId } from "../../recognition/vocab.ts";
import { PHRASES, type PhraseId } from "../../speech/phrases.ts";
import { toyPicture } from "../../toys/toyArt.ts";
import type { PlayResult } from "../../ui/playStage.ts";
import { CUSTOMER_SPOT, ORDER_SPOT, TOMO_SPOT, VIEWS } from "../../world/areas/toyStore.ts";
import { animate, wait } from "../../world/tween.ts";
import type { Game, NpcId } from "../game.ts";
import { MAX_DESIGNS, TOY_KINDS, toyUnits, type Design, type ToyKind } from "../save.ts";
import { playCar } from "../toys/car.ts";
import { createToy } from "../toys/creation.ts";
import { withFreeDesign } from "../toys/designs.ts";
import { shopState } from "../toys/harness.ts";
import { playKendama } from "../toys/kendama.ts";
import { playKite } from "../toys/kite.ts";
import { playPlush } from "../toys/plush.ts";
import { shopButton, shopMenu, type Line, type ShopOption } from "../toys/shopMenu.ts";
import { playTop } from "../toys/top.ts";

interface Order {
  who: NpcId;
  word: WordId;
  colour?: string;
  request: Line;
  answer?: Line;
  can: Line;
  start?: Line;
  success?: Line;
}

const ORDERS: Record<ToyKind, Order> = {
  kite: {
    who: "taro", word: "elephant",
    request: ["I want a kite with an elephant!", "ぞうの えの たこが ほしいな！"],
    can: ["Can it fly?", "とべるかな？"]
  },
  car: {
    who: "ken", word: "apple", colour: "red",
    request: ["I want a red car with an apple!", "りんごの えが ついた あかい くるまが ほしいな！"],
    answer: ["Red, please!", "あかに してね！"],
    can: ["Can it go fast?", "はやく はしれるかな？"],
    start: ["Let's race!", "レースを しよう！"]
  },
  top: {
    who: "yui", word: "soccerBall", colour: "yellow",
    request: ["I want a yellow top with a soccer ball!", "サッカーボールの えが ついた きいろい こまが ほしいな！"],
    answer: ["Yellow, please!", "きいろに してね！"],
    can: ["Can it spin?", "まわせるかな？"],
    start: ["Let's try!", "やってみよう！"],
    success: ["It's spinning!", "まわってる！"]
  },
  kendama: {
    who: "green", word: "penguin", colour: "blue",
    request: ["I want a blue kendama with a penguin!", "ペンギンの えが ついた あおい けんだまが ほしいな！"],
    answer: ["Blue, please!", "あおに してね！"],
    can: ["Can you catch it?", "たまを キャッチ できるかな？"],
    start: ["Let's try!", "やってみよう！"]
  },
  plush: {
    who: "oka", word: "panda",
    request: ["I want a panda!", "パンダの ぬいぐるみが ほしいな！"],
    can: ["Can it jump?", "ジャンプ できるかな？"],
    success: ["Great! It listened to you!", "すごい！ いうことを きいてくれたね！"]
  }
};

const NAMES: Record<ToyKind, Line> = {
  kite: ["Kite", "たこ"],
  car: ["Toy Car", "おもちゃの くるま"],
  top: ["Spinning Top", "こま"],
  kendama: ["Kendama", "けんだま"],
  plush: ["Stuffed Animal", "ぬいぐるみ"]
};
const FREE: Line = ["Free Toy-Making", "じゆうに おもちゃを つくろう！"];
const PICK: Line = ["Which toy? You choose!", "どの おもちゃ？ えらんでね！"];
const CANCEL: Line = ["Cancel", "やめる"];
const CHALLENGES = [
  { level: 1, label: ["Big Cup", "おおきい さら"] },
  { level: 2, label: ["Small Cup", "ちいさい さら"] },
  { level: 3, label: ["Spike", "けんさき"] }
] as const;
type Challenge = (typeof CHALLENGES)[number]["level"];

export async function runToyStore(g: Game) {
  g.scripting = true;
  if (!g.stepDone("toyIntro")) await intro(g);
  // Return control to the town loop at once: while the child chooses a display, 🏠 and the shop
  // door work (the toy store is optional and its orders can wait for another day, 2026-12-02);
  // during an order they stay blocked as in every level.
  void shop(g);
}

async function intro(g: Game) {
  shopState("intro");
  await g.walkThen(g.player, ORDER_SPOT.x, ORDER_SPOT.z, TOMO_SPOT);
  g.focus(VIEWS.counter);
  g.cast.tomo.emote("wave", 1.5);
  await g.say("tomo", "Hello! Welcome to my toy store!", "こんにちは！ わたしの おもちゃやへ ようこそ！");
  g.cast.tomo.emote("sad", 2);
  g.focus(VIEWS.overview);
  await g.say("tomo", "Oh no! My toys are missing!", "たいへん！ おもちゃが なくなっちゃった！");
  await g.say("tomo", "Can you help me?", "てつだって くれるかな？");
  await g.say("tomo", "Let's make some toys!", "おもちゃを つくろう！");
  g.completeStep("toyIntro");
}

const complete = (g: Game) => TOY_KINDS.every((kind) => g.stepDone(kind));

async function shop(g: Game) {
  let leaving = false;
  const leave = () => {
    if (g.scripting) return;
    leaving = true;
    g.cancelPick();
  };
  g.hud.townBtn.addEventListener("click", leave, true);
  try {
    while (!leaving) {
      g.scripting = false;
      const done = complete(g);
      const selected = await chooseToy(g, done);
      if (!selected || leaving) break;
      g.scripting = true;
      g.player.stop();
      if (selected === "free") await freeMenu(g);
      else if (g.stepDone(selected)) await displayMenu(g, selected);
      else {
        await serve(g, selected);
        if (!done && complete(g)) await celebrate(g);
      }
    }
  } finally {
    g.hud.townBtn.removeEventListener("click", leave, true);
    g.scripting = false;
    shopState("idle");
  }
}

async function celebrate(g: Game) {
  shopState("celebration");
  g.focus(VIEWS.overview, true);
  if (g.hostAway) return;
  g.cast.tomo.emote("cheer", 2.1);
  await g.say("tomo", "Wonderful! My toy store is full!", "すばらしい！ おもちゃやが いっぱいに なったよ！");
  await g.say("tomo", "Now you can make your own toys!", "こんどは じぶんの おもちゃを つくれるよ！");
}

/** The same cycling marker as choosePlace, with a no-walk pick so the order starts at the counter. */
async function chooseToy(g: Game, free: boolean): Promise<ToyKind | "free" | null> {
  shopState("choose");
  g.toys.setHighlight(null);
  g.engine.setLensShift(0);
  g.focus(VIEWS.overview);
  g.dialogue.hide();
  const available = TOY_KINDS.filter((kind) => !g.stepDone(kind));
  const marked = available.length ? available : TOY_KINDS;
  const markers = marked.map((kind) => g.toys.spots[kind].marker);
  const objective: Line = free ? ["Free Toy-Making is open!", FREE[1]] : PICK;
  g.objective(...objective, markers[0]);
  let index = 0;
  let elapsed = 0;
  const cycle = animate(Infinity, (_progress, dt) => {
    elapsed += dt;
    if (elapsed < 1.3 || !g.waitingFor.startsWith("slot:")) return;
    elapsed = 0;
    index = (index + 1) % markers.length;
    g.setMarker(markers[index]);
  });
  const launch = free ? shopButton("toy-free", FREE) : null;
  let making = false;
  if (launch) {
    launch.className = "toy-free-button";
    launch.addEventListener("click", () => {
      audio.click();
      making = true;
      g.cancelPick();
    });
    g.ui.append(launch);
  }
  try {
    const picked = await g.pickSlot(TOY_KINDS);
    return making ? "free" : (picked as ToyKind | "") || null;
  } finally {
    cycle.cancel();
    launch?.remove();
    g.objective(null);
  }
}

async function speak(g: Game, who: NpcId | "player", line: Line) {
  await g.say(who, ...line);
}

async function sayAnswer(g: Game, who: NpcId, id: PhraseId, question: Line) {
  await g.ask({ kind: "command", options: [id], question: { who, en: question[0], ja: question[1] } });
}

async function colourChoice(g: Game, kind: ToyKind, wanted?: Crayon) {
  shopState("colour", kind);
  g.dialogue.hide();
  const options: ShopOption<Crayon>[] = CRAYONS.slice(1).map((crayon) => ({
    value: crayon, test: `toy-colour-${crayon.id}`, label: [crayon.en, crayon.ja], swatch: crayon.hex
  }));
  return shopMenu(g.ui, ["Choose a colour!", "いろを えらんでね！"], options, {
    cancel: CANCEL,
    wrong: (chosen) => wanted && chosen !== wanted
      ? [`Try ${wanted.en}, please!`, `${wanted.ja}を えらんでね！`]
      : null
  });
}

async function serve(g: Game, kind: ToyKind) {
  const order = ORDERS[kind];
  const { who } = order;
  const customer = g.cast[who];
  g.toys.setHighlight(kind);
  audio.bell();
  await wait(0.45);
  shopState("entering", kind);
  await Promise.all([
    g.npcEnter(who, CUSTOMER_SPOT.x, CUSTOMER_SPOT.z),
    g.walkThen(g.player, ORDER_SPOT.x, ORDER_SPOT.z, CUSTOMER_SPOT)
  ]);
  try {
    shopState("order", kind);
    g.player.faceTo(customer.position.x, customer.position.z);
    customer.faceTo(g.player.position.x, g.player.position.z);
    g.focus(g.talkView(g.player, customer));
    await g.say(who, "Hello!", "こんにちは！");
    await speak(g, who, order.request);
    const wanted = CRAYONS.find((crayon) => crayon.id === order.colour);
    await sayAnswer(g, who, wanted ? "whatColourDoYouWant" : "whatDoYouWant", wanted
      ? ["Ask about the colour.", "どの いろか きいてみよう。"]
      : ["Ask what the customer wants.", "なにが ほしいか きいてみよう。"]);
    await speak(g, who, order.answer ?? order.request);
    const colour = wanted ? await colourChoice(g, kind, wanted) : null;
    if (wanted && !colour) return;
    shopState("drawing", kind);
    const drawn = await g.drawFor(order.word, { ...g.toys.spots[kind], view: VIEWS.workbench });
    const design: Design = { art: artFromDrawing(drawn.drawing), color: colour?.hex ?? null };
    await createToy(g, kind, drawn, design, who);
    g.focus(g.talkView(g.player, customer));
    await speak(g, who, order.can);
    await sayAnswer(g, who, kind === "kendama" ? "yesICan" : "yesItCan", order.can);
    if (order.start) await speak(g, who, order.start);
    const result = await tryToy(g, kind, design, 1, who);
    if (!result) return;
    shopState("handoff", kind);
    g.focus(g.talkView(g.player, customer));
    customer.emote("cheer", 1.8);
    if (order.success) await speak(g, who, order.success);
    if (kind === "car") await speak(g, result.won ? "player" : who, result.won
      ? ["I win!", "かった！"]
      : ["Good race!", "いい レースだったね！"]);
    if (kind === "kendama") await g.say("player", "I did it!", "できた！");
    await sayAnswer(g, who, "hereYouAre", ["Give the toy to the customer.", "おもちゃを わたそう。"]);
    g.player.emote("give", 1);
    await g.say(who, "Thank you!", "ありがとう！");
    await sayAnswer(g, who, "youreWelcome", ["Thank you!", "ありがとう！"]);
    const before = toyUnits(g.save);
    const toys = g.save.toys;
    toys.designs[kind] = [design, ...(toys.designs[kind] ?? []).slice(1)];
    saveRecord(g, kind, result, 1);
    const saved = g.completeStep(kind);
    g.syncShops();
    g.progressed(g.toys.spots[kind].marker, before.done / before.total);
    if (!saved) await saveRefused(g, kind);
  } finally {
    shopState("leaving", kind);
    g.dialogue.hide();
    g.engine.setLensShift(0);
    g.focus(VIEWS.overview);
    await g.npcLeave(who);
    g.toys.setHighlight(null);
  }
}

async function tryToy(g: Game, kind: ToyKind, design: Design, challenge: Challenge, who?: NpcId): Promise<PlayResult | null> {
  shopState("play", kind);
  g.dialogue.hide();
  g.engine.setLensShift(0);
  if (kind === "kite") return playKite(g, design, who);
  if (kind === "car") return playCar(g, design);
  if (kind === "top") return playTop(g, design);
  if (kind === "kendama") return playKendama(g, design, challenge);
  return playPlush(g, design, who ? async (command, signal) => {
    const phrase = PHRASES[command];
    await g.ask({
      kind: "command", options: [command], signal,
      question: { who, en: `Say “${phrase.en}”`, ja: `「${phrase.en}」と いってね！` }
    });
  } : undefined);
}

function saveRecord(g: Game, kind: ToyKind, result: PlayResult, challenge: Challenge) {
  const toys = g.save.toys;
  if (kind === "kendama") {
    toys.kendama = Math.max(toys.kendama, challenge);
    return;
  }
  const score = kind === "plush" ? 3 : Math.round(result.seconds * 100) / 100;
  const old = toys.records[kind];
  const lowerIsBetter = kind === "kite" || kind === "car";
  if (old === undefined || (lowerIsBetter ? score < old : score > old)) toys.records[kind] = score;
}

async function saveRefused(g: Game, kind: ToyKind) {
  shopState("feedback", kind);
  await shopMenu(g.ui, ["We couldn't save your toy this time.", "こんかいは おもちゃを ほぞん できなかったよ。"], []);
}

async function displayMenu(g: Game, kind: ToyKind) {
  const toys = g.save.toys;
  const designs = toys.designs[kind] ?? [];
  if (!designs.length) return;
  const shown = toys.shown[kind] ?? 0;
  const design = designs[shown] ?? designs[0];
  g.focus(g.toys.spots[kind].view);
  g.toys.setHighlight(kind);
  shopState("display-menu", kind);
  const options: ShopOption<"play" | "show" | "make">[] = [
    { value: "play", test: "toy-play", label: ["Play", "あそぶ"] }
  ];
  if (designs.length > 1) options.push({ value: "show", test: "toy-show-on-shelf", label: ["Show on shelf", "たなに かざる"] });
  const units = toyUnits(g.save);
  if (units.done === units.total) options.push({ value: "make", test: "toy-make-new", label: ["Make a new one", "あたらしく つくる"] });
  const choice = await shopMenu(g.ui, NAMES[kind], options);
  if (choice === "show") {
    shopState("show-design", kind);
    const index = await shopMenu(g.ui, ["Which toy goes in front?", "どれを まえに かざる？"], designOptions(kind, designs, "design", shown));
    if (index === null || index === shown) return;
    const previous = toys.shown;
    toys.shown = { ...previous, [kind]: index };
    if (g.persist()) g.syncShops();
    else {
      toys.shown = previous;
      await saveRefused(g, kind);
    }
  } else if (choice === "make") await makeFree(g, kind);
  else if (choice === "play") {
    const challenge = kind === "kendama" ? await chooseChallenge(g) : 1;
    if (challenge === null) return;
    const result = await tryToy(g, kind, design, challenge);
    if (result) {
      saveRecord(g, kind, result, challenge);
      if (!g.persist()) await saveRefused(g, kind);
    }
  }
}

function chooseChallenge(g: Game) {
  shopState("challenge", "kendama");
  return shopMenu(g.ui, ["Choose a Kendama challenge!", "けんだまの チャレンジを えらぼう！"], CHALLENGES.map(({ level, label }) => ({
    value: level,
    test: `toy-challenge-${level}`,
    label: [`${g.save.toys.kendama >= level ? "★" : "☆"} ${label[0]}`, label[1]]
  })));
}

function designOptions(kind: ToyKind, designs: Design[], action: "design" | "replace", shown?: number): ShopOption<number>[] {
  return designs.map((design, index) => ({
    value: index, test: `toy-${action}-${index}`, picture: toyPicture(kind, design, 128), current: index === shown,
    label: index === 0 && !design.free
      ? ["Customer's toy", "おきゃくさんの おもちゃ"]
      : [`Toy ${index + 1}`, `おもちゃ ${index + 1}`]
  }));
}

async function freeMenu(g: Game) {
  for (;;) {
    shopState("free-menu");
    g.toys.setHighlight(null);
    g.focus(VIEWS.overview);
    const kind = await shopMenu(g.ui, FREE, TOY_KINDS.map((value) => ({
      value, test: `toy-make-${value}`, label: NAMES[value]
    })));
    if (!kind) return;
    await makeFree(g, kind);
  }
}

async function makeFree(g: Game, kind: ToyKind) {
  g.toys.setHighlight(kind);
  const colour = kind === "plush" ? null : await colourChoice(g, kind);
  if (kind !== "plush" && !colour) return;
  shopState("drawing", kind);
  const [name, ja] = NAMES[kind];
  const drawn = await g.drawFree({ ...g.toys.spots[kind], view: VIEWS.workbench }, {
    title: kind === "plush" ? "Draw your stuffed animal!" : `Draw a picture for your ${name.toLowerCase()}!`,
    ja: `${ja}の えを かこう！`,
    say: "Draw anything you like!"
  });
  if (!drawn) return;
  const design: Design = { art: artFromDrawing(drawn.drawing), color: colour?.hex ?? null };
  await createToy(g, kind, drawn, design);
  const result = await tryToy(g, kind, design, 1);

  const toys = g.save.toys;
  const designs = toys.designs[kind] ?? [];
  let replace: number | null = null;
  let confirmedOrder = false;
  if (designs.length >= MAX_DESIGNS) {
    for (;;) {
      shopState("replace", kind);
      replace = await shopMenu(g.ui, ["Your shelf is full. Choose a toy to replace.", "たなが いっぱい！ いれかえる おもちゃを えらんでね。"],
        designOptions(kind, designs, "replace"), { cancel: CANCEL });
      if (replace === null) return;
      if (replace !== 0 || designs[0].free) break;
      shopState("confirm-replace", kind);
      confirmedOrder = !!await shopMenu(g.ui, ["Replace the customer's toy?", "おきゃくさんの おもちゃを いれかえる？"], [
        { value: true, test: "toy-confirm-replace", label: ["Replace it", "いれかえる"] }
      ], { cancel: ["Keep it", "そのまま"] });
      if (confirmedOrder) break;
    }
  }
  const updated = withFreeDesign(designs, design, replace, confirmedOrder);
  if (!updated) return;
  shopState("free-show", kind);
  const show = await shopMenu(g.ui, ["Show your new toy in front?", "あたらしい おもちゃを まえに かざる？"], [
    { value: true, test: "toy-show-yes", label: ["Show it", "かざる"] },
    { value: false, test: "toy-show-no", label: ["Keep the current choice", "そのまま"] }
  ]);
  const previous = { ...toys };
  toys.designs = { ...toys.designs, [kind]: updated.designs };
  if (show) toys.shown = { ...toys.shown, [kind]: updated.index };
  if (result) {
    toys.records = { ...toys.records };
    saveRecord(g, kind, result, 1);
  }
  if (g.persist()) g.syncShops();
  else {
    Object.assign(toys, previous);
    await saveRefused(g, kind);
  }
}
