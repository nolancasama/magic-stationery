import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import { CRAYONS, strokesOf, type Crayon, type Drawing } from "../../draw/drawing.ts";
import { decideSpecies, SPECIES, speciesName, speciesPredictions, type SpeciesId } from "../../recognition/species.ts";
import { withArticle } from "../../recognition/vocab.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { drawToyGuide, toyPicture } from "../../toys/toyArt.ts";
import type { PaperSpec } from "../../ui/drawPanel.ts";
import { talkOrder, type OrderTalk } from "../orderTalk.ts";
import { TOY_TALKS } from "../shopOrders.ts";
import type { PlayResult } from "../../ui/playStage.ts";
import { CUSTOMER_SPOT, ORDER_SPOT, TOMO_SPOT, VIEWS } from "../../world/areas/toyStore.ts";
import type { Spot } from "../../world/areas/room.ts";
import { animate, wait } from "../../world/tween.ts";
import type { DrawOutcome, Game, NpcId } from "../game.ts";
import { MAX_DESIGNS, TOY_KINDS, toyUnits, type CreatedToyDesign, type Design, type ToyKind } from "../save.ts";
import { playCar } from "../toys/car.ts";
import { createToy, handOverToy } from "../toys/creation.ts";
import { withFreeDesign } from "../toys/designs.ts";
import { shopState } from "../toys/harness.ts";
import { playKendama } from "../toys/kendama.ts";
import { playKite } from "../toys/kite.ts";
import { playPlush, type PlushCommand } from "../toys/plush.ts";
import { shopButton, shopMenu, type Line, type ShopOption } from "../toys/shopMenu.ts";
import { playTop } from "../toys/top.ts";

interface Order {
  who: NpcId;
  colour: Crayon["id"];
  /** The conversation: a general request first, then only questions about what is missing. */
  talk: OrderTalk;
  can: Line;
  start?: Line;
  success?: Line;
}

const ORDERS: Record<ToyKind, Order> = {
  kite: { who: "taro", colour: "blue", talk: TOY_TALKS.kite, can: ["Can it fly?", "とべるかな？"] },
  car: {
    who: "ken", colour: "red", talk: TOY_TALKS.car,
    can: ["Can it go fast?", "はやく はしれるかな？"],
    start: ["Let's race!", "レースを しよう！"]
  },
  top: {
    who: "yui", colour: "yellow", talk: TOY_TALKS.top,
    can: ["Can it spin?", "まわせるかな？"],
    start: ["Let's try!", "やってみよう！"],
    success: ["It's spinning!", "まわってる！"]
  },
  kendama: {
    who: "green", colour: "blue", talk: TOY_TALKS.kendama,
    can: ["Can you catch it?", "たまを キャッチ できるかな？"],
    start: ["Let's try!", "やってみよう！"]
  },
  plush: {
    who: "oka", colour: "pink", talk: TOY_TALKS.plush,
    can: ["Can it move?", "うごけるかな？"],
    success: ["Great! It listened to you!", "すごい！ いうことを きいてくれたね！"]
  }
};

const BODY_TITLES: Record<Exclude<ToyKind, "plush">, Line> = {
  kite: ["Design your kite!", "たこを デザインしよう！"],
  car: ["Design your car!", "くるまを デザインしよう！"],
  top: ["Design your spinning top!", "こまを デザインしよう！"],
  kendama: ["Design your kendama ball!", "けんだまの たまを デザインしよう！"]
};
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
  await shop(g);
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
  try {
    // Until the child leaves (chooseToy's wait then ends the script).
    for (;;) {
      g.scripting = false;
      const done = complete(g);
      const selected = await chooseToy(g, done);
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
async function chooseToy(g: Game, free: boolean): Promise<ToyKind | "free"> {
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
    if (elapsed < 1.3 || g.scripting || !g.waitingFor.startsWith("slot:")) return;
    elapsed = 0;
    index = (index + 1) % markers.length;
    g.setMarker(markers[index]);
  });
  const launch = free ? shopButton("toy-free", FREE) : null;
  let making = false;
  if (launch) {
    launch.className = "toy-free-button";
    launch.addEventListener("click", () => {
      if (g.scripting) return;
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
    return making ? "free" : picked as ToyKind;
  } finally {
    cycle.cancel();
    launch?.remove();
    g.objective(null);
  }
}

function paperFor(kind: ToyKind, colour: Crayon): PaperSpec {
  const [name, ja] = kind === "kendama" ? ["Kendama ball", "けんだまの たま"] : NAMES[kind];
  const en = `${colour.en[0].toUpperCase()}${colour.en.slice(1)} ${name.toLowerCase()}`;
  return { color: colour.hex, en: `${en} — any pen colour!`, ja: `${colour.ja}の ${ja}・ペンは どの いろでも いいよ` };
}

function stopControl(g: Game, kind: ToyKind, phase: string, customer?: NpcId) {
  return async () => {
    shopState("stop-confirm", kind);
    const stop = await shopMenu(g.ui, customer
      ? ["Stop this order?", "この ちゅうもんを やめる？"]
      : ["Stop making this toy?", "この おもちゃを つくるのを やめる？"], [
      { value: false, test: "toy-keep-going", label: ["Keep going", "つづける"] },
      { value: true, test: "toy-stop", label: ["Stop", "やめる"] }
    ], { cancel: false });
    if (!stop) shopState(phase, kind);
    return stop === true;
  };
}

async function drawPlush(g: Game, spot: Spot, paper: PaperSpec, confirmCancel: () => Promise<boolean>) {
  g.toys.scene.userData.plushSpeciesDecision = null;
  const close = g.ui.querySelector<HTMLButtonElement>("[data-test=draw-close]")!;
  const lifetime = new AbortController();
  // Celebrate a clearly recognised species by name; an uncertain one waits for the child's tap.
  const celebrateAs = (d: Drawing) => {
    const rec = g.recognizer?.recognize(strokesOf(d));
    const decision = rec ? decideSpecies(speciesPredictions(rec)) : null;
    return decision?.kind === "clear" ? capitalName(speciesName(decision.species)!.en) : null;
  };
  const drawing = g.drawFor("animal", spot, { strict: true, paper, allowCancel: true, celebrateAs });
  // Keep the order's confirmation in charge of this panel's close button.
  close.setAttribute("aria-label", "Cancel");
  close.addEventListener("click", async (event) => {
    event.stopImmediatePropagation();
    audio.click();
    if (await confirmCancel() && !lifetime.signal.aborted) g.draw.cancel();
  }, { capture: true, signal: lifetime.signal });
  try {
    const result = await drawing;
    if (!result) return null;
    // Keep drawFor's strict animal gate and its help ladder. Species naming never rejects art.
    const recognition = g.recognizer?.recognize(strokesOf(result.drawing));
    const decision = decideSpecies(recognition ? speciesPredictions(recognition) : []);
    // Read-only diagnostic value on the existing __ms.game.toys.scene surface.
    g.toys.scene.userData.plushSpeciesDecision = Object.freeze({
      ...decision, alternatives: Object.freeze([...decision.alternatives])
    });
    let species = decision.kind === "clear" ? decision.species : null;
    if (decision.kind === "confirm" && decision.species) {
      const name = speciesName(decision.species)!;
      shopState("species-confirm", "plush");
      const choice = await shopMenu<SpeciesId | "other">(g.ui,
        [`I think it's ${withArticle(name.en)}. Is that right?`, `${name.ja}かな？ あっている？`], [
          { value: decision.species, test: "toy-species-yes", label: ["Yes", "うん"] },
          ...decision.alternatives.map((id) => speciesOption(id)),
          { value: "other", test: "toy-species-other", label: ["Other", "ほかの どうぶつ"] }
        ], { cancel: CANCEL, confirmCancel });
      if (!choice) return null;
      if (choice !== "other") species = choice;
      else species = await chooseSpecies(g, confirmCancel);
      if (!species) return null;
    } else if (decision.kind === "none") {
      // An accepted animal can have diffuse scores (or no model). Let the child name it.
      species = await chooseSpecies(g, confirmCancel);
      if (!species) return null;
    }
    if (species) {
      const name = speciesName(species)!;
      shopState("species-celebration", "plush");
      await g.say("pen", `It's ${/^[aeiou]/i.test(name.en) ? "an" : "a"} ${name.en}!`, `${name.ja}だね！`);
    }
    return { drawing: result, species };
  } finally {
    lifetime.abort();
  }
}

const capitalName = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function speciesOption(id: SpeciesId): ShopOption<SpeciesId> {
  const name = speciesName(id)!;
  return { value: id, test: `toy-species-${id}`, label: [name.en, name.ja] };
}

async function chooseSpecies(g: Game, confirmCancel: () => Promise<boolean>) {
  shopState("species-choose", "plush");
  return shopMenu(g.ui, ["Which animal did you draw?", "どの どうぶつを かいた？"],
    SPECIES.map(({ id }) => speciesOption(id)), { cancel: CANCEL, confirmCancel });
}

async function makeDesign(g: Game, kind: ToyKind, order?: Order): Promise<{ drawing: DrawOutcome; design: CreatedToyDesign } | null> {
  const wanted = order ? CRAYONS.find((crayon) => crayon.id === order.colour)! : undefined;
  const colour = await colourChoice(g, kind, wanted, order?.who);
  if (!colour) return null;
  const spot = { ...g.toys.spots[kind], view: VIEWS.workbench };
  const paper = paperFor(kind, colour);
  const confirmCancel = stopControl(g, kind, "drawing", order?.who);
  shopState("drawing", kind);
  const plush = kind === "plush"
    ? await drawPlush(g, spot, paper, confirmCancel)
    : null;
  const drawing = kind === "plush" ? plush?.drawing : await g.drawFree(spot, {
      title: BODY_TITLES[kind][0], ja: BODY_TITLES[kind][1], say: BODY_TITLES[kind][0],
      guide: (ctx, W, H) => drawToyGuide(kind, ctx, W, H),
      confirmCancel
    }, { paper });
  if (!drawing) return null;
  const design: CreatedToyDesign = { creation: "body", art: artFromDrawing(drawing.drawing), color: colour.hex };
  if (plush?.species) design.species = plush.species;
  return { drawing, design };
}

async function speak(g: Game, who: NpcId | "player", line: Line) {
  await g.say(who, ...line);
}

async function sayAnswer(g: Game, who: NpcId, id: PhraseId, question: Line, help?: string) {
  await g.ask({ kind: "command", options: [id], question: { who, en: question[0], ja: question[1] }, help });
}

async function colourChoice(g: Game, kind: ToyKind, wanted?: Crayon, customer?: NpcId) {
  shopState("colour", kind);
  g.dialogue.hide();
  const options: ShopOption<Crayon>[] = CRAYONS.slice(1).map((crayon) => ({
    value: crayon, test: `toy-colour-${crayon.id}`, label: [crayon.en, crayon.ja], swatch: crayon.hex
  }));
  return shopMenu(g.ui, ["Choose a colour!", "いろを えらんでね！"], options, {
    cancel: CANCEL,
    confirmCancel: stopControl(g, kind, "colour", customer),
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
    const made = await makeDesign(g, kind, order);
    if (!made) return;
    const { drawing, design } = made;
    await createToy(g, kind, drawing, design, who);
    g.focus(g.talkView(g.player, customer));
    await speak(g, who, order.can);
    await sayAnswer(g, who, kind === "kendama" ? "yesICan" : "yesItCan", order.can,
      kind === "kendama" ? "「Yes, I can.」と こたえよう" : "「Yes, it can!」と こたえよう");
    if (order.start) await speak(g, who, order.start);
    const result = await tryToy(g, kind, design, 1, { customer: who });
    if (!result) return;
    shopState("handoff", kind);
    g.focus(g.talkView(g.player, customer));
    customer.emote("cheer", 1.8);
    if (order.success) await speak(g, who, order.success);
    if (kind === "car") await speak(g, result.won ? "player" : who, result.won
      ? ["I win!", "かった！"]
      : ["Good race!", "いい レースだったね！"]);
    if (kind === "kendama") await g.say("player", "I did it!", "できた！");
    await g.ask({ kind: "command", options: ["hereYouAre"], model: true,
      help: "わたすときは「Here you are.」（はい、どうぞ！）" });
    g.player.emote("give", 1);
    await handOverToy(g, kind, design, who);
    const animal = kind === "plush" ? speciesName(design.species) : undefined;
    await g.say(who, animal ? `Thank you! I love my ${animal.en}!` : "Thank you!",
      animal ? `ありがとう！ この ${animal.ja}、だいすき！` : "ありがとう！");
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

async function tryToy(
  g: Game, kind: ToyKind, design: Design, challenge: Challenge, making?: { customer?: NpcId }
): Promise<PlayResult | null> {
  shopState("play", kind);
  g.dialogue.hide();
  g.engine.setLensShift(0);
  const who = making?.customer;
  const confirm = making && stopControl(g, kind, "play", who);
  if (kind === "kite") return playKite(g, design, who, confirm);
  if (kind === "car") return playCar(g, design, confirm);
  if (kind === "top") return playTop(g, design, confirm);
  if (kind === "kendama") return playKendama(g, design, challenge, confirm);
  return playPlush(g, design, who ? async (signal) => {
    const said = await g.ask({
      kind: "choice", options: [...PLUSH_COMMANDS], signal,
      question: { who, en: "Tell your toy what to do!", ja: "ぬいぐるみに めいれいしよう！" },
      help: "「Jump!」「Walk!」「Turn!」「Stop!」の どれかを いおう"
    });
    return said as PlushCommand;
  } : undefined, confirm);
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
    if (!await makeFree(g, kind)) return;
  }
}

async function makeFree(g: Game, kind: ToyKind) {
  g.toys.setHighlight(kind);
  const made = await makeDesign(g, kind);
  if (!made) return false;
  const { drawing, design } = made;
  await createToy(g, kind, drawing, design);
  const result = await tryToy(g, kind, design, 1, {});
  if (!result) return false;

  const toys = g.save.toys;
  const designs = toys.designs[kind] ?? [];
  let replace: number | null = null;
  let confirmedOrder = false;
  if (designs.length >= MAX_DESIGNS) {
    for (;;) {
      shopState("replace", kind);
      replace = await shopMenu(g.ui, ["Your shelf is full. Choose a toy to replace.", "たなが いっぱい！ いれかえる おもちゃを えらんでね。"],
        designOptions(kind, designs, "replace"), { cancel: CANCEL, confirmCancel: stopControl(g, kind, "replace") });
      if (replace === null) return false;
      if (replace !== 0 || designs[0].free) break;
      shopState("confirm-replace", kind);
      const confirm = await shopMenu(g.ui, ["Replace the customer's toy?", "おきゃくさんの おもちゃを いれかえる？"], [
        { value: true, test: "toy-confirm-replace", label: ["Replace it", "いれかえる"] },
        { value: false, test: "toy-keep-design", label: ["Keep it", "そのまま"] }
      ], { cancel: CANCEL, confirmCancel: stopControl(g, kind, "confirm-replace") });
      if (confirm === null) return false;
      confirmedOrder = confirm;
      if (confirmedOrder) break;
    }
  }
  const updated = withFreeDesign(designs, design, replace, confirmedOrder);
  if (!updated) return true;
  shopState("free-show", kind);
  const show = await shopMenu(g.ui, ["Show your new toy in front?", "あたらしい おもちゃを まえに かざる？"], [
    { value: true, test: "toy-show-yes", label: ["Show it", "かざる"] },
    { value: false, test: "toy-show-no", label: ["Keep the current choice", "そのまま"] }
  ], { cancel: CANCEL, confirmCancel: stopControl(g, kind, "free-show") });
  if (show === null) return false;
  const previous = { ...toys };
  toys.designs = { ...toys.designs, [kind]: updated.designs };
  if (show) toys.shown = { ...toys.shown, [kind]: updated.index };
  toys.records = { ...toys.records };
  saveRecord(g, kind, result, 1);
  if (g.persist()) g.syncShops();
  else {
    Object.assign(toys, previous);
    await saveRefused(g, kind);
  }
  return true;
}
