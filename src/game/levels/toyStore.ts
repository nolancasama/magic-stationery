import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import { CRAYONS, type Crayon } from "../../draw/drawing.ts";
import type { WordId } from "../../recognition/vocab.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { BASE_BOX, drawToyGuide, TOY_COLOURS, toyPicture } from "../../toys/toyArt.ts";
import type { PaperSpec } from "../../ui/drawPanel.ts";
import { talkOrder, type OrderTalk } from "../orderTalk.ts";
import { TOY_TALKS } from "../shopOrders.ts";
import type { PlayResult } from "../../ui/playStage.ts";
import { CUSTOMER_SPOT, ORDER_SPOT, TOMO_SPOT, VIEWS } from "../../world/areas/toyStore.ts";
import { animate, wait } from "../../world/tween.ts";
import type { DrawOutcome, Game, NpcId } from "../game.ts";
import { MAX_DESIGNS, TOY_KINDS, toyUnits, type Design, type ToyKind } from "../save.ts";
import { playCar } from "../toys/car.ts";
import { createToy } from "../toys/creation.ts";
import { withFreeDesign } from "../toys/designs.ts";
import { shopState } from "../toys/harness.ts";
import { playKendama } from "../toys/kendama.ts";
import { playKite } from "../toys/kite.ts";
import { playPlush, type PlushCommand } from "../toys/plush.ts";
import { shopButton, shopMenu, type Line, type ShopOption } from "../toys/shopMenu.ts";
import { playTop } from "../toys/top.ts";

interface Order {
  who: NpcId;
  word: WordId;
  colour?: string;
  /** The conversation: a general request first, then only questions about what is missing. */
  talk: OrderTalk;
  can: Line;
  start?: Line;
  success?: Line;
}

const ORDERS: Record<ToyKind, Order> = {
  kite: { who: "taro", word: "elephant", talk: TOY_TALKS.kite, can: ["Can it fly?", "とべるかな？"] },
  car: {
    who: "ken", word: "apple", colour: "red", talk: TOY_TALKS.car,
    can: ["Can it go fast?", "はやく はしれるかな？"],
    start: ["Let's race!", "レースを しよう！"]
  },
  top: {
    who: "yui", word: "soccerBall", colour: "yellow", talk: TOY_TALKS.top,
    can: ["Can it spin?", "まわせるかな？"],
    start: ["Let's try!", "やってみよう！"],
    success: ["It's spinning!", "まわってる！"]
  },
  kendama: {
    who: "green", word: "penguin", colour: "blue", talk: TOY_TALKS.kendama,
    can: ["Can you catch it?", "たまを キャッチ できるかな？"],
    start: ["Let's try!", "やってみよう！"]
  },
  plush: {
    who: "oka", word: "panda", talk: TOY_TALKS.plush,
    can: ["Can it move?", "うごけるかな？"],
    success: ["Great! It listened to you!", "すごい！ いうことを きいてくれたね！"]
  }
};

/** The "make your toy" step after the customer's picture (kendama: the handle; plush: none). */
const SHAPE: Record<Exclude<ToyKind, "plush">, { title: Line; say: string }> = {
  kite: { title: ["Now draw your kite round the picture!", "たこの かたちを かこう！ えの まわりに かいてね。"], say: "Draw your kite!" },
  car: { title: ["Now draw your car round the picture!", "くるまの からだを かこう！ タイヤは つくよ。"], say: "Draw your car!" },
  top: { title: ["Now decorate your spinning top!", "こまを かざろう！ まるの なかに かいてね。"], say: "Decorate your top!" },
  kendama: { title: ["Now decorate the kendama handle!", "けんだまの もつところを かざろう！"], say: "Decorate the handle!" }
};
const KENDAMA_WOOD = "#e8c493";
const PLUSH_COMMANDS = ["jump", "walk", "turn", "stop"] as const;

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
    // Idle: in the restored shop the owner and visitors stay talkable while this waits (the general
    // talk rules still require every order done, so nothing changes before that).
    const picked = await g.pickSlot(TOY_KINDS, { idle: true });
    return making ? "free" : (picked as ToyKind | "") || null;
  } finally {
    cycle.cancel();
    launch?.remove();
    g.objective(null);
  }
}

/** The toy's colour under the pen (product colour, never the ink): "Red car". */
function paperFor(kind: ToyKind, colour: Crayon | null): PaperSpec | undefined {
  if (kind === "plush") return undefined;
  const [name, ja] = NAMES[kind];
  if (kind === "kendama") return { color: KENDAMA_WOOD, en: "Kendama handle — any pen colour!", ja: "けんだまの もつところ・ペンは どの いろでも いいよ" };
  const hex = colour?.hex ?? TOY_COLOURS[kind];
  const en = colour ? `${colour.en[0].toUpperCase()}${colour.en.slice(1)} ${name.toLowerCase()}` : `Your ${name.toLowerCase()}`;
  return { color: hex, en: `${en} — any pen colour!`, ja: `${colour ? colour.ja + "の " : ""}${ja}・ペンは どの いろでも いいよ` };
}

/**
 * The child makes the toy itself (2026-12-02 overhaul): after the customer's picture, a free drawing
 * with a faint guide. Kite / car / top: the picture is on the paper (locked, scaled into place) and
 * the child draws the toy round it; the drawn shape becomes the toy. Kendama: the handle's design.
 * Null when the child closes the panel (the picture alone then makes the toy).
 */
async function shapeToy(g: Game, kind: ToyKind, colour: Crayon | null, picture: DrawOutcome | null): Promise<DrawOutcome | null> {
  if (kind === "plush") return null;
  const { title, say } = SHAPE[kind];
  return g.drawFree({ ...g.toys.spots[kind], view: VIEWS.workbench }, {
    title: title[0], ja: title[1], say,
    base: kind === "kendama" || !picture ? undefined : picture.drawing,
    fitBase: kind === "kendama" ? undefined : BASE_BOX[kind],
    guide: (ctx, W, H) => drawToyGuide(kind, ctx, W, H)
  }, { paper: paperFor(kind, colour) });
}

async function speak(g: Game, who: NpcId | "player", line: Line) {
  await g.say(who, ...line);
}

async function sayAnswer(g: Game, who: NpcId, id: PhraseId, question: Line, help?: string) {
  await g.ask({ kind: "command", options: [id], question: { who, en: question[0], ja: question[1] }, help });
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
    shopState("talk", kind);
    await talkOrder(g, who, order.talk);
    const wanted = CRAYONS.find((crayon) => crayon.id === order.colour);
    const colour = wanted ? await colourChoice(g, kind, wanted) : null;
    if (wanted && !colour) return;
    shopState("drawing", kind);
    const paper = paperFor(kind, colour);
    const drawn = await g.drawFor(order.word, { ...g.toys.spots[kind], view: VIEWS.workbench }, { paper });
    shopState("shaping", kind);
    const shaped = await shapeToy(g, kind, colour, drawn);
    const design: Design = { art: artFromDrawing(drawn.drawing), color: colour?.hex ?? null };
    if (shaped) design.body = artFromDrawing(shaped.drawing);
    else if (kind !== "plush" && kind !== "kendama") design.body = design.art;
    await createToy(g, kind, shaped ?? drawn, design, who);
    g.focus(g.talkView(g.player, customer));
    await speak(g, who, order.can);
    await sayAnswer(g, who, kind === "kendama" ? "yesICan" : "yesItCan", order.can,
      kind === "kendama" ? "「Yes, I can.」と こたえよう" : "「Yes, it can!」と こたえよう");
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
    await sayAnswer(g, who, "hereYouAre", ["Give the toy to the customer.", "おもちゃを わたそう。"], "わたすときは「Here you are.」");
    g.player.emote("give", 1);
    await g.say(who, "Thank you!", "ありがとう！");
    await sayAnswer(g, who, "youreWelcome", ["Thank you!", "ありがとう！"], "「You're welcome!」と こたえよう");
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
  return playPlush(g, design, who ? async (signal) => {
    const said = await g.ask({
      kind: "choice", options: [...PLUSH_COMMANDS], signal,
      question: { who, en: "Tell your toy what to do!", ja: "ぬいぐるみに めいれいしよう！" },
      help: "「Jump!」「Walk!」「Turn!」「Stop!」の どれかを いおう"
    });
    return said as PlushCommand;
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
  const spot = { ...g.toys.spots[kind], view: VIEWS.workbench };
  let drawn: DrawOutcome | null;
  let design: Design;
  if (kind === "kendama" || kind === "plush") {
    // Kendama: the ball's picture first, then the handle. Plush: the animal itself.
    drawn = await g.drawFree(spot, {
      title: kind === "plush" ? "Draw your stuffed animal!" : "Draw a picture for the kendama ball!",
      ja: kind === "plush" ? "ぬいぐるみを かこう！" : "けんだまの たまの えを かこう！",
      say: "Draw anything you like!"
    }, kind === "kendama"
      ? { paper: { color: colour?.hex ?? TOY_COLOURS.kendama, en: "Kendama ball — any pen colour!", ja: "けんだまの たま・ペンは どの いろでも いいよ" } }
      : {});
    if (!drawn) return;
    design = { art: artFromDrawing(drawn.drawing), color: colour?.hex ?? null };
    if (kind === "kendama") {
      shopState("shaping", kind);
      const handle = await shapeToy(g, kind, colour, null);
      if (handle) design.body = artFromDrawing(handle.drawing);
    }
  } else {
    // Kite / car / top: one drawing is the whole toy (its shape and everything on it).
    drawn = await g.drawFree(spot, {
      title: `Make your ${name.toLowerCase()}! Draw it and decorate it.`,
      ja: `${ja}を つくろう！ かたちも もようも かいてね。`,
      say: `Draw your ${name.toLowerCase()}!`,
      guide: (ctx, W, H) => drawToyGuide(kind, ctx, W, H)
    }, { paper: paperFor(kind, colour) });
    if (!drawn) return;
    const art = artFromDrawing(drawn.drawing);
    design = { art, color: colour?.hex ?? null, body: art };
  }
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
