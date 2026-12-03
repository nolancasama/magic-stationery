/** Ms. Iro's shop sign, five customer orders, and a studio for the child's own prints. */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing, artToDrawing } from "../../draw/art.ts";
import { CRAYONS, dominantCrayon, strokesOf, type Crayon } from "../../draw/drawing.ts";
import { activityStop, chooseColour, chooseProduct, confirmTarget, graphicChoice, pickReplacement, productMenu } from "../../graphics/designStudio.ts";
import { PRODUCT_NAMES, putFreeDesign } from "../../graphics/designs.ts";
import { buildProduct, PRODUCT_COLOURS, type Product } from "../../objects/products.ts";
import type { FreeDrawing, PaperSpec } from "../../ui/drawPanel.ts";
import { chooseShirt } from "../../ui/wardrobe.ts";
import { exchanges, type Line, type OrderTalk } from "../orderTalk.ts";
import { GFX_TALKS } from "../shopOrders.ts";
import { flySketch } from "../../objects/transform.ts";
import { exampleFor } from "../../recognition/examples.ts";
import { judge } from "../../recognition/policy.ts";
import { withArticle, WORDS, wordWithArticle, type WordId } from "../../recognition/vocab.ts";
import type { PhraseId } from "../../speech/phrases.ts";
import { tts } from "../../speech/tts.ts";
import { h } from "../../ui/dom.ts";
import { designSign } from "../../ui/signDesigner.ts";
import { CUSTOMER_SPOT, IRO_SPOT, ORDER_SPOT, PRINTER_IN, PRINTER_OUT, VIEWS } from "../../world/areas/graphics.ts";
import { PLACES } from "../../world/areas/townLayout.ts";
import { animate, arc, ease, wait } from "../../world/tween.ts";
import { cutaway } from "../cutaway.ts";
import type { DrawOutcome, Game, NpcId } from "../game.ts";
import { graphicsUnits, MAX_DESIGNS, PRODUCT_KINDS, type Design, type ProductKind } from "../save.ts";
import { signTextureOf } from "../shopDecor.ts";

interface Order {
  who: NpcId;
  word: WordId;
  /** General request first, then only the missing details (2026-12-02 overhaul). */
  talk: OrderTalk;
  colour?: Crayon;
}

const crayon = (id: string) => CRAYONS.find((c) => c.id === id)!;

const ORDERS: Record<ProductKind, Order> = {
  tshirt: { who: "ken", word: "panda", colour: crayon("blue"), talk: GFX_TALKS.tshirt },
  poster: { who: "mori", word: "apple", talk: GFX_TALKS.poster },
  banner: { who: "kato", word: "soccerBall", talk: GFX_TALKS.banner },
  balloon: { who: "yui", word: "monkey", colour: crayon("orange"), talk: GFX_TALKS.balloon },
  tote: { who: "penny", word: "penguin", talk: GFX_TALKS.tote }
};

/** The product's colour under the pen: the T-shirt is the paper; the pens can be any colour. */
function productPaper(kind: ProductKind, color: string | null): PaperSpec {
  const hex = color ?? PRODUCT_COLOURS[kind];
  const named = CRAYONS.find((c) => c.hex === hex);
  const [name, ja] = PRODUCT_NAMES[kind];
  const en = named ? `${named.en[0].toUpperCase()}${named.en.slice(1)} ${name.toLowerCase()}` : `Your ${name.toLowerCase()}`;
  return { color: hex, en: `${en} — any pen colour!`, ja: `${named ? named.ja + "の " : ""}${ja}・ペンは どの いろでも いいよ` };
}

type Phase =
  | "intro" | "sign" | "sign-idle" | "sign-reveal" | "orders" | "entering" | "asking" | "colour"
  | "required" | "add-more" | "decoration" | "printing" | "printed" | "displayed"
  | "hand-off" | "receiving" | "stopping" | "leaving" | "ready" | "studio" | "studio-draw" | "studio-preview"
  | "replace" | "studio-printing" | "studio-printed" | "studio-displayed";
type Track = (phase: Phase, kind?: ProductKind) => void;

function trackGraphics(g: Game): Track {
  if (new URLSearchParams(window.location.search).get("e2e") !== "1") return () => {};
  let phase: Phase = "intro";
  let kind: ProductKind | null = null;
  Object.assign(window, {
    __ms_gfx: { state: () => ({ place: g.area, phase: g.area === "graphics" ? phase : null, kind: g.area === "graphics" ? kind : null }) }
  });
  return (next, product) => {
    phase = next;
    kind = product ?? null;
  };
}

export async function runGraphics(g: Game) {
  const track = trackGraphics(g);
  g.scripting = true;
  const completing = graphicsUnits(g.save).done < graphicsUnits(g.save).total;
  if (!g.stepDone("gfxIntro")) {
    track("intro");
    g.focus(VIEWS.counter);
    await g.player.go(CUSTOMER_SPOT.x, CUSTOMER_SPOT.z);
    g.player.faceTo(IRO_SPOT.x, IRO_SPOT.z);
    g.host.emote("wave", 1.2);
    await g.say("iro", "Hello! Welcome to my new shop!", "こんにちは！ わたしの あたらしい おみせへ ようこそ！");
    g.host.emote("surprised", 1.4);
    await g.say("iro", "Oh no! My shop doesn't have a sign!", "たいへん！ おみせの かんばんが ないよ！");
    await g.say("iro", "Can you make one?", "かんばんを つくって くれる？");
    await g.say("iro", "What is your shop's name?", "おみせの なまえは なにに する？");
    g.completeStep("gfxIntro");
  }
  // Let the town loop register its leave handler even if the sign is still unfinished.
  void runShop(g, track, completing);
}

async function runShop(g: Game, track: Track, completing: boolean) {
  while (!g.stepDone("sign") || !g.save.graphics.sign) {
    track("sign");
    const desk = g.graphics.desk;
    g.dialogue.hide();
    g.engine.setLensShift(0);
    g.focus(desk.view);
    void g.walkThen(g.player, desk.stand.x, desk.stand.z, desk.marker);
    const sign = await designSign(g, desk);
    if (!sign) {
      track("sign-idle");
      if (!await retrySign(g)) return;
      continue;
    }
    g.save.graphics.sign = sign;
    const before = graphicsUnits(g.save);
    if (!g.completeStep("sign")) saveRefused(g);
    g.syncShops();
    await revealSign(g, track);
    g.progressed(desk.marker, before.done / before.total);
  }
  await orders(g, track, completing);
}

/** Give the child a way back to the sign while the door and Town button both work. */
async function retrySign(g: Game) {
  let retry = false;
  const leave = () => g.cancelPick();
  const button = h("button", { type: "button", class: "gfx-open-studio", "data-test": "gfx-sign-reopen", onclick: () => {
    audio.click();
    retry = true;
    g.cancelPick();
  } }, "Make Shop Sign", h("span", { class: "ja" }, "かんばんを つくる"));
  g.hud.buttons.prepend(button);
  g.hud.townBtn.addEventListener("click", leave, true);
  try {
    g.scripting = false;
    g.dialogue.hide();
    g.engine.setLensShift(0);
    g.focus(VIEWS.overview);
    g.objective(null);
    await g.pickSlot([], { idle: true });
    g.scripting = retry;
    return retry;
  } finally {
    g.hud.townBtn.removeEventListener("click", leave, true);
    button.remove();
  }
}

/** Like choosePlace, but resolves null when the child goes home (🏠 or the door) instead of choosing. */
async function chooseOrder(g: Game, pending: ProductKind[]): Promise<ProductKind | null> {
  let leaving = false;
  const leave = () => {
    if (g.scripting) return;
    leaving = true;
    g.cancelPick();
  };
  g.hud.townBtn.addEventListener("click", leave, true);
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(VIEWS.overview);
  const markers = pending.map((kind) => g.graphics.spots[kind].marker);
  const [en, ja] = pending.length > 1
    ? ["Choose a display for the next order!", "つぎの ちゅうもんは どれに する？"] as const
    : [`Click the ${PRODUCT_NAMES[pending[0]][0].toLowerCase()} display!`, `${PRODUCT_NAMES[pending[0]][1]}の うりばを クリック！`] as const;
  g.objective(en, ja, markers[0]);
  let index = 0;
  let elapsed = 0;
  const cycle = animate(Infinity, (_k, dt) => {
    elapsed += dt;
    if (elapsed < 1.3 || markers.length < 2 || !g.waitingFor.startsWith("slot:")) return;
    elapsed = 0;
    index = (index + 1) % markers.length;
    g.setMarker(markers[index]);
  });
  g.scripting = false;
  try {
    const id = (await g.pickSlot(pending)) as ProductKind | "";
    if (leaving || !id) return null;
    g.scripting = true;
    const spot = g.graphics.spots[id];
    void g.walkThen(g.player, spot.stand.x, spot.stand.z, spot.face);
    return id;
  } finally {
    g.hud.townBtn.removeEventListener("click", leave, true);
    cycle.cancel();
    g.setMarker(null);
    g.objective(null);
  }
}

async function orders(g: Game, track: Track, completing: boolean) {
  const pending = PRODUCT_KINDS.filter((kind) => !g.stepDone(kind));
  while (pending.length) {
    track("orders");
    const kind = await chooseOrder(g, pending);
    if (!kind) {
      g.scripting = false;
      return;
    }
    if (await serveOrder(g, kind, track)) pending.splice(pending.indexOf(kind), 1);
  }
  if (completing) {
    g.focus(VIEWS.counter);
    g.host.emote("cheer", 2);
    g.effects.burst(g.host.position.clone().setY(1.3), 28);
    await g.say("iro", "Our shop is ready! Thank you!", "おみせが できたよ！ ありがとう！");
    await g.say("iro", "Make anything you like in Free Design!", "じゆうに デザインで すきなものを つくってね！");
  }
  g.scripting = false;
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(VIEWS.overview);
  g.objective(null);
  await shopFloor(g, track);
}

/**
 * The restored shop in free roam (2026-12-02 overhaul): clicking any product display opens its
 * design menu (new, edit, show, and for T-shirts wear), the Free Design button opens the studio, and
 * people, Ms. Iro included, can be clicked and talked to meanwhile (an idle pick). Ends when the
 * child leaves (🏠 or the door).
 */
async function shopFloor(g: Game, track: Track) {
  let leaving = false;
  let studio = false;
  const leave = () => {
    if (g.scripting) return;
    leaving = true;
    g.cancelPick();
  };
  const button = h("button", { type: "button", class: "gfx-open-studio", "aria-label": "Free Design" }, "Free Design");
  button.onclick = () => {
    if (g.area !== "graphics" || g.scripting) return;
    audio.click();
    studio = true;
    g.cancelPick();
  };
  g.hud.townBtn.addEventListener("click", leave, true);
  g.hud.buttons.prepend(button);
  try {
    while (!leaving && g.area === "graphics") {
      g.scripting = false;
      studio = false;
      track("ready");
      const id = (await g.pickSlot(PRODUCT_KINDS, { idle: true })) as ProductKind | "";
      if (leaving || g.area !== "graphics" || (!id && !studio)) break;
      g.scripting = true;
      button.disabled = true;
      const stop = activityStop(g);
      try {
        if (studio) await freeDesign(g, track, stop.signal);
        else {
          const spot = g.graphics.spots[id as ProductKind];
          void g.walkThen(g.player, spot.stand.x, spot.stand.z, spot.face);
          g.focus(VIEWS[id as ProductKind]);
          await productLoop(g, id as ProductKind, track, stop.signal);
        }
      } catch (error) {
        if (error !== stop.signal.reason || !stop.signal.aborted) throw error;
        tts.cancel();
      } finally {
        stop.remove();
        button.disabled = false;
        g.dialogue.hide();
        g.engine.setLensShift(0);
        g.focus(VIEWS.overview);
      }
    }
  } finally {
    g.hud.townBtn.removeEventListener("click", leave, true);
    button.remove();
    g.scripting = false;
  }
}

async function revealSign(g: Game, track: Track) {
  const shop = PLACES.graphics;
  const frontZ = shop.at.z + shop.d / 2;
  const look = new THREE.Vector3(shop.at.x, 2.1, frontZ);
  const view = { pos: look.clone().add(new THREE.Vector3(-0.7, 1.1, 7.6)), look };
  g.host.emote("cheer", 2);
  audio.sparkle(7);
  await cutaway(g, [], view, async () => {
    g.town.setGraphicsSign(signTextureOf(g.save));
    const { done, total } = graphicsUnits(g.save);
    await animate(0.85, (k) => g.town.setPlaceLevel("graphics", 0.08 + 0.92 * done / total * ease.out(k)));
    g.effects.burst(new THREE.Vector3(shop.at.x, 2.66, frontZ + 0.18), 34, { speed: 1.8 });
    track("sign-reveal");
    await wait(1.8);
  });
  g.focus(VIEWS.counter);
  g.host.emote("cheer", 2);
  await g.say("iro", "Wow! What a beautiful sign!", "わあ！ きれいな かんばん！");
  await g.say("iro", "Now everyone can find my shop!", "これで みんなが おみせを みつけられるね！");
}

function ask(g: Game, who: NpcId, phrase: PhraseId, [en, ja]: Line, help: string, signal: AbortSignal) {
  return g.ask({ kind: "command", options: [phrase], question: { who, en, ja }, help, signal });
}

async function speak(g: Game, who: NpcId, [en, ja]: Line, signal: AbortSignal) {
  signal.throwIfAborted();
  await g.say(who, en, ja, signal);
  signal.throwIfAborted();
}

async function talkCommission(g: Game, who: NpcId, talk: OrderTalk, signal: AbortSignal) {
  await speak(g, who, ["Hello!", "こんにちは！"], signal);
  await speak(g, who, talk.opening, signal);
  let last = talk.opening;
  if (talk.reply) await ask(g, who, talk.reply.phrase, last, talk.reply.help, signal);
  for (const step of exchanges(talk)) {
    await ask(g, who, step.question, last, step.help, signal);
    await speak(g, who, step.answer, signal);
    last = step.answer;
  }
}

async function withDrawingStop<T>(g: Game, signal: AbortSignal, draw: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  const cancel = () => g.draw.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const outcome = await draw();
    signal.throwIfAborted();
    return outcome;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

function drawFree(g: Game, free: FreeDrawing, paper: PaperSpec, signal: AbortSignal) {
  return withDrawingStop(g, signal, () => g.drawFree(g.graphics.desk, free, { paper }));
}

/** The order owns this panel from opening to dismissal, including on a stop. */
function drawOrderPicture(g: Game, kind: ProductKind, word: WordId, paper: PaperSpec, signal: AbortSignal) {
  return withDrawingStop(g, signal, async (): Promise<DrawOutcome> => {
    const { en, ja } = WORDS[word];
    const article = wordWithArticle(word);
    let misses = 0;
    g.focus(g.graphics.spots[kind].view);
    g.dialogue.hide();
    g.engine.setLensShift(0);
    g.draw.open({ word: en, wordWithArticle: article, ja, paper, example: exampleFor(word),
      help: g.save.settings.help === "extra" ? 2 : 0, touchpadPen: g.save.settings.touchpadPen });
    g.engine.renderEvery = 2;
    g.objective(`Draw ${article}!`, `${ja}を かこう！`);
    try {
      for (;;) {
        const event = await g.draw.next();
        signal.throwIfAborted();
        if (event.kind === "cancel") continue;
        const { drawing, rect } = event;
        const verdict = g.recognizer ? judge(g.recognizer.recognize(strokesOf(drawing)), word, { misses }) : null;
        g.log(`verdict:${word}:${verdict?.kind ?? "accept"}${verdict?.kind === "surprise" ? `:${verdict.label}` : ""}`);
        if (!verdict || verdict.kind === "accept") {
          await g.draw.celebrate(en);
          g.settleArrivals();
          await g.draw.leave();
          if (!signal.aborted && verdict?.how === "help") g.hud.say("The magic pen helped you!", "まほうのペンが てつだってくれたよ！");
          return { drawing, rect, crayon: dominantCrayon(drawing), how: verdict?.how ?? "nomodel" };
        }
        if (verdict.kind === "surprise" || verdict.countsAsMiss) misses++;
        g.draw.setHelp(Math.min(2, Math.max(g.save.settings.help === "extra" ? 2 : 0, misses)));
        if (verdict.kind === "unclear" && verdict.reason === "tooLittle") {
          g.draw.feedback("Draw it bigger!", "もっと おおきく かいてね！");
        } else {
          const guess = verdict.kind === "surprise" ? verdict.label : verdict.best;
          g.draw.feedback(guess ? `Hmm… ${withArticle(guess)}? Look at the hint!` : "Hmm… I can't tell. Look at the hint!",
            "ヒントを みてね！");
        }
      }
    } finally {
      if (signal.aborted) g.draw.hide();
      g.engine.renderEvery = 1;
      g.objective(null);
    }
  });
}

async function serveOrder(g: Game, kind: ProductKind, track: Track) {
  const { who, word, talk, colour } = ORDERS[kind];
  const customer = g.cast[who];
  const stop = activityStop(g, true);
  const { signal } = stop;
  let sample: Product | undefined;
  let copy: THREE.Object3D | undefined;
  const clearCopy = () => {
    if (!copy) return;
    customer.carry(null);
    copy.removeFromParent();
    copy = undefined;
  };
  g.graphics.setHighlight(kind);
  audio.bell();
  try {
    await wait(0.4);
    await g.walkThen(g.player, ORDER_SPOT.x, ORDER_SPOT.z, CUSTOMER_SPOT);
    signal.throwIfAborted();
    track("entering", kind);
    await g.npcEnter(who, CUSTOMER_SPOT.x, CUSTOMER_SPOT.z);
    signal.throwIfAborted();
    customer.faceTo(g.player.position.x, g.player.position.z);
    g.player.faceTo(customer.position.x, customer.position.z);
    const talkView = g.talkView(g.player, customer);
    g.focus(talkView);
    customer.emote("wave", 1.2);
    track("asking", kind);
    await talkCommission(g, who, talk, signal);

    let color: string | null = null;
    if (colour) {
      g.dialogue.hide();
      track("colour", kind);
      color = await chooseColour(g, kind, signal, colour);
    }

    track("required", kind);
    // The product's colour is the paper; the picture's pens are the child's choice.
    const paper = productPaper(kind, color);
    const required = await drawOrderPicture(g, kind, word, paper, signal);
    track("add-more", kind);
    const add = await graphicChoice(g, ["Add more? Draw anything you like!", "もっと かく？ すきなものを かいてね！"], [
      { value: true, label: ["Add more", "もっと かく"], primary: true },
      { value: false, label: ["No thanks", "このまま"] }
    ], signal);
    if (add) track("decoration", kind);
    const drawing = (add ? await drawFree(g, {
      title: "Draw anything you like!", ja: "すきなものを かいてね！", say: "Let's add more!", base: required.drawing
    }, paper, signal) : null) ?? required;
    const design = { art: artFromDrawing(drawing.drawing), color };
    sample = buildProduct(kind, design);
    await printProduct(g, sample, drawing, 0, track, signal);
    customer.emote("surprised", 1.4);
    await wait(0.45);
    track("hand-off", kind);
    g.focus(talkView);
    await ask(g, who, "hereYouAre", ["Is it ready?", "できたかな？"], "「Here you are.」と いって わたそう。", signal);
    g.player.emote("give", 0.8);
    if (kind !== "tshirt") {
      copy = sample.root.clone();
      giveCopy(g, who, kind, copy);
    }
    track("receiving", kind);
    customer.emote("cheer", 1.4);
    await speak(g, who, ["Thank you!", "ありがとう！"], signal);
    await ask(g, who, "youreWelcome", ["Thank you!", "ありがとう！"], "「You're welcome!」と いってみよう。", signal);
    await stop.ready();
    stop.remove();
    (g.save.graphics.designs[kind] ??= [])[0] = design;
    g.graphics.keepPrint(design, sample);
    sample = undefined;
    const before = graphicsUnits(g.save);
    if (!g.completeStep(kind)) saveRefused(g);
    g.syncShops();
    // Colour comes back now, in this visit (2026-12-02: it only showed after leaving and coming back,
    // because the order never ran the shared restoration step).
    g.progressed(g.graphics.spots[kind].marker, before.done / before.total);
    track("leaving", kind);
    g.engine.setLensShift(0);
    g.focus(kind === "poster" ? {
      pos: new THREE.Vector3(4.25, 2.6, 4.8), look: new THREE.Vector3(0.9, 0.9, 0.9)
    } : g.room.views.door);
    await g.npcLeave(who);
    return true;
  } catch (error) {
    if (error !== signal.reason || !signal.aborted) throw error;
    stop.remove();
    track("stopping", kind);
    tts.cancel();
    g.dialogue.hide();
    g.objective(null);
    clearCopy();
    if (sample) {
      disposeProduct(sample);
      sample = undefined;
    }
    if (customer.root.parent === g.graphics.scene) {
      g.engine.setLensShift(0);
      g.focus(g.room.views.door);
      await g.npcLeave(who);
    }
    return false;
  } finally {
    stop.remove();
    g.graphics.setHighlight(null);
    clearCopy();
    if (sample) disposeProduct(sample);
  }
}

/** Keep the tote full size at its handle; the other copies fit a customer's hand. */
function giveCopy(g: Game, who: NpcId, kind: ProductKind, copy: THREE.Object3D) {
  copy.name = kind;
  copy.position.set(0, 0, 0);
  copy.rotation.set(0, 0, 0);
  if (kind === "poster") {
    g.cast[who].carryPoster(copy);
    return;
  }
  if (kind === "tote") {
    g.cast[who].carry(copy, 0.02);
    return;
  }
  const grip = new THREE.Group();
  grip.name = kind;
  grip.add(copy);
  copy.scale.setScalar(kind === "balloon" ? 0.65 : 0.45);
  g.cast[who].carry(grip, 0.02);
}

function disposeProduct(product: Product) {
  product.root.removeFromParent();
  product.dispose();
}

function placeAtPrinter(product: Product) {
  product.root.position.copy(PRINTER_OUT);
  const scale = product.kind === "balloon" ? 0.52 : 0.68;
  if (product.kind === "banner" || product.kind === "tote") product.root.position.y += product.size.h * scale;
  product.root.position.z += 0.17;
  product.root.rotation.set(0, 0, 0);
  product.root.scale.setScalar(scale);
}

/** Fly the finished artwork to the printer, then take the printed sample to its display. */
async function printProduct(g: Game, product: Product, out: DrawOutcome, index: number, track: Track, signal: AbortSignal, free = false) {
  const kind = product.kind;
  const area = g.graphics;
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(VIEWS.printer);
  product.root.removeFromParent();
  track(free ? "studio-printing" : "printing", kind);
  const { left, top, width, height } = out.rect;
  await flySketch(g.engine, area.scene, g.effects, out.drawing, { x: left + width / 2, y: top + height / 2, size: height * 0.8 }, PRINTER_IN, 0.32);
  signal.throwIfAborted();
  area.print(1.9);
  audio.pop(0.8);
  await wait(0.5);
  signal.throwIfAborted();
  placeAtPrinter(product);
  area.scene.add(product.root);
  audio.magic();
  g.effects.burst(PRINTER_OUT, 26, { speed: 1.35, size: 0.11 });
  track(free ? "studio-printed" : "printed", kind);
  await wait(1.45);
  signal.throwIfAborted();
  const start = product.root.position.clone();
  const scale = product.root.scale.x;
  const place = area.displays[kind].places[index];
  const display = { pos: VIEWS[kind].pos.clone(), look: VIEWS[kind].look.clone() };
  if (index) {
    const offset = place.p.clone().sub(area.displays[kind].places[0].p);
    display.pos.add(offset);
    display.look.add(offset);
  }
  g.focus(display);
  await animate(0.65, (k) => {
    const t = ease.inOut(k);
    product.root.position.lerpVectors(start, place.p, t);
    product.root.position.y += arc(k) * 0.24;
    product.root.rotation.y = place.ry * t;
    product.root.scale.setScalar(THREE.MathUtils.lerp(scale, place.s, t));
  });
  signal.throwIfAborted();
  track(free ? "studio-displayed" : "displayed", kind);
}

function saveRefused(g: Game) {
  g.hud.say("We couldn't save this. You can still keep playing!", "ほぞん できなかったけど、まだ あそべるよ！");
}

async function freeDesign(g: Game, track: Track, signal: AbortSignal) {
  for (;;) {
    track("studio");
    const kind = await chooseProduct(g, signal);
    if (!kind) return;
    await productLoop(g, kind, track, signal);
  }
}

/** One product's menu, until Back: new designs, edits, which one is shown, which shirt to wear. */
async function productLoop(g: Game, kind: ProductKind, track: Track, signal: AbortSignal) {
  const gfx = g.save.graphics;
  for (;;) {
      track("studio", kind);
      const previous = gfx.designs[kind];
      const designs = previous ?? [];
      const shown = gfx.shown[kind] ?? 0;
      const action = await productMenu(g, kind, designs, shown, kind === "tshirt" ? gfx.shirt : null, signal);
      if (action.action === "back") break;
      if (action.action === "wear") {
        const before = gfx.shirt;
        const worn = g.save.rewards?.worn.slice();
        chooseShirt(g.save, action.index);
        if (g.persist()) {
          g.syncShops();
          g.player.emote("cheer", 1.2);
        } else {
          gfx.shirt = before;
          if (worn && g.save.rewards) g.save.rewards.worn = worn;
          saveRefused(g);
        }
        continue;
      }
      if (action.action === "show") {
        if (action.index === shown) continue;
        const before = gfx.shown[kind];
        gfx.shown[kind] = action.index;
        if (g.persist()) g.syncShops();
        else {
          gfx.shown[kind] = before;
          saveRefused(g);
        }
        continue;
      }
      const editing = action.action === "edit" ? action.index : null;
      await makeFreeDesign(g, kind, designs, editing, shown, track, signal);
  }
}

async function makeFreeDesign(g: Game, kind: ProductKind, designs: Design[], editing: number | null, shown: number, track: Track, signal: AbortSignal) {
  track("colour", kind);
  const color = await chooseColour(g, kind, signal);
  if (!color) return;
  const base = editing === null ? undefined : artToDrawing(designs[editing].art);
  track("studio-draw", kind);
  const out = await drawFree(g, {
    title: "Free Design", ja: "じゆうに デザイン", say: "Draw anything you like!", base, editableBase: true
  }, productPaper(kind, color), signal);
  if (!out) return;
  const design = { art: artFromDrawing(out.drawing), color, free: true };
  const product = buildProduct(kind, design);
  let kept = false;
  const gfx = g.save.graphics;
  try {
    placeAtPrinter(product);
    g.graphics.scene.add(product.root);
    g.focus(VIEWS.printer);
    track("studio-preview", kind);
    const confirmed = await graphicChoice(g, ["Ready to print?", "プリントする？"], [
      { value: true, label: ["Print", "プリント"], primary: true },
      { value: false, label: ["Cancel", "やめる"] }
    ], signal);
    if (!confirmed) return;
    let index = editing;
    if (index === null && designs.length >= MAX_DESIGNS) {
      track("replace", kind);
      index = await pickReplacement(g, kind, designs, signal);
      if (index === null) return;
    }
    const target = index === null ? undefined : await confirmTarget(g, designs, index, signal);
    if (target === null) return;
    const updated = putFreeDesign(designs, design, target);
    if (!updated) return;

    const savedIndex = target?.index ?? designs.length;
    const displayIndex = savedIndex === shown ? 0 : savedIndex < shown ? savedIndex + 1 : savedIndex;
    const oldProduct = g.graphics.productAt(kind, displayIndex);
    if (oldProduct) oldProduct.root.visible = false;
    try {
      await printProduct(g, product, out, displayIndex, track, signal, true);
      await wait(0.25);
      signal.throwIfAborted();
    } finally {
      if (oldProduct) oldProduct.root.visible = true;
    }
    const previous = gfx.designs[kind];
    gfx.designs[kind] = updated;
    if (g.persist()) {
      g.graphics.keepPrint(design, product);
      kept = true;
      g.syncShops();
    } else {
      gfx.designs[kind] = previous;
      saveRefused(g);
    }
  } finally {
    if (!kept) disposeProduct(product);
  }
}
