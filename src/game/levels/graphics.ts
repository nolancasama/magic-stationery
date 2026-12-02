/** Ms. Iro's shop sign, five customer orders, and a studio for the child's own prints. */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing, artToDrawing } from "../../draw/art.ts";
import { CRAYONS, type Crayon } from "../../draw/drawing.ts";
import { chooseColour, chooseProduct, confirmTarget, graphicChoice, pickReplacement, productMenu } from "../../graphics/designStudio.ts";
import { PRODUCT_NAMES, putFreeDesign } from "../../graphics/designs.ts";
import { buildProduct, PRODUCT_COLOURS, type Product } from "../../objects/products.ts";
import type { PaperSpec } from "../../ui/drawPanel.ts";
import { chooseShirt } from "../../ui/wardrobe.ts";
import { talkOrder, type OrderTalk } from "../orderTalk.ts";
import { GFX_TALKS } from "../shopOrders.ts";
import { flySketch } from "../../objects/transform.ts";
import type { WordId } from "../../recognition/vocab.ts";
import type { PhraseId } from "../../speech/phrases.ts";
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
  | "intro" | "sign" | "sign-reveal" | "orders" | "entering" | "asking" | "colour"
  | "required" | "add-more" | "decoration" | "printing" | "printed" | "displayed"
  | "hand-off" | "leaving" | "ready" | "studio" | "studio-draw" | "studio-preview"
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
  if (!g.stepDone("sign") || !g.save.graphics.sign) {
    track("sign");
    const desk = g.graphics.desk;
    g.dialogue.hide();
    g.engine.setLensShift(0);
    g.focus(desk.view);
    void g.walkThen(g.player, desk.stand.x, desk.stand.z, desk.marker);
    g.save.graphics.sign = await designSign(g, desk);
    const before = graphicsUnits(g.save);
    if (!g.completeStep("sign")) saveRefused(g);
    g.syncShops();
    await revealSign(g, track);
    g.progressed(desk.marker, before.done / before.total);
  }
  // Return control to the town loop: while the child chooses the next order, 🏠 and the shop door
  // work (the graphics shop is optional; orders can wait for another day, 2026-12-02).
  void orders(g, track, completing);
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
    await serveOrder(g, kind, track);
    pending.splice(pending.indexOf(kind), 1);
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
      try {
        if (studio) await freeDesign(g, track);
        else {
          const spot = g.graphics.spots[id as ProductKind];
          void g.walkThen(g.player, spot.stand.x, spot.stand.z, spot.face);
          g.focus(VIEWS[id as ProductKind]);
          await productLoop(g, id as ProductKind, track);
        }
      } finally {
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

function ask(g: Game, who: NpcId, options: PhraseId[], en: string, help: string) {
  return g.ask({ kind: "command", options, question: { who, en }, help });
}

async function serveOrder(g: Game, kind: ProductKind, track: Track) {
  const { who, word, talk, colour } = ORDERS[kind];
  const customer = g.cast[who];
  let sample: Product | undefined;
  let copy: THREE.Object3D | undefined;
  g.graphics.setHighlight(kind);
  audio.bell();
  try {
    await wait(0.4);
    await g.walkThen(g.player, ORDER_SPOT.x, ORDER_SPOT.z, CUSTOMER_SPOT);
    track("entering", kind);
    await g.npcEnter(who, CUSTOMER_SPOT.x, CUSTOMER_SPOT.z);
    customer.faceTo(g.player.position.x, g.player.position.z);
    g.player.faceTo(customer.position.x, customer.position.z);
    const talkView = g.talkView(g.player, customer);
    g.focus(talkView);
    customer.emote("wave", 1.2);
    track("asking", kind);
    await talkOrder(g, who, talk);

    let color: string | null = null;
    if (colour) {
      g.dialogue.hide();
      track("colour", kind);
      color = await chooseColour(g, kind, colour);
    }

    track("required", kind);
    // The product's colour is the paper; the picture's pens are the child's choice.
    const paper = productPaper(kind, color);
    const required = await g.drawFor(word, g.graphics.spots[kind], { paper });
    track("add-more", kind);
    const add = await graphicChoice(g, ["Add more? Draw anything you like!", "もっと かく？ すきなものを かいてね！"], [
      { value: true, label: ["Add more", "もっと かく"], primary: true },
      { value: false, label: ["No thanks", "このまま"] }
    ]);
    if (add) track("decoration", kind);
    const drawing = (add ? await g.drawFree(g.graphics.desk, {
      title: "Draw anything you like!", ja: "すきなものを かいてね！", say: "Let's add more!", base: required.drawing
    }, { paper }) : null) ?? required;
    const design = { art: artFromDrawing(drawing.drawing), color };
    sample = buildProduct(kind, design);
    await printProduct(g, sample, drawing, 0, track);
    customer.emote("surprised", 1.4);
    await wait(0.45);
    track("hand-off", kind);
    g.focus(talkView);
    await ask(g, who, ["hereYouAre"], "Is it ready?", "「Here you are.」と いって わたそう。");
    g.player.emote("give", 0.8);
    if (kind !== "tshirt") {
      copy = sample.root.clone();
      giveCopy(g, who, kind, copy);
    }
    customer.emote("cheer", 1.4);
    await g.say(who, "Thank you!", "ありがとう！");
    await ask(g, who, ["youreWelcome"], "Thank you!", "「You're welcome!」と いってみよう。");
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
    g.focus(g.room.views.door);
    await g.npcLeave(who);
  } finally {
    g.graphics.setHighlight(null);
    if (copy) {
      customer.carry(null);
      copy.removeFromParent();
    }
    if (sample) disposeProduct(sample);
  }
}

/** Keep the tote full size at its handle; the other copies fit a customer's hand. */
function giveCopy(g: Game, who: NpcId, kind: ProductKind, copy: THREE.Object3D) {
  copy.name = kind;
  copy.position.set(0, 0, 0);
  copy.rotation.set(0, 0, 0);
  if (kind === "tote") {
    g.cast[who].carry(copy, 0.02);
    return;
  }
  const grip = new THREE.Group();
  grip.name = kind;
  grip.add(copy);
  copy.scale.setScalar(kind === "balloon" ? 0.65 : 0.45);
  if (kind === "poster") copy.position.y = -0.19;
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
async function printProduct(g: Game, product: Product, out: DrawOutcome, index: number, track: Track, free = false) {
  const kind = product.kind;
  const area = g.graphics;
  g.dialogue.hide();
  g.engine.setLensShift(0);
  g.focus(VIEWS.printer);
  product.root.removeFromParent();
  track(free ? "studio-printing" : "printing", kind);
  const { left, top, width, height } = out.rect;
  await flySketch(g.engine, area.scene, g.effects, out.drawing, { x: left + width / 2, y: top + height / 2, size: height * 0.8 }, PRINTER_IN, 0.32);
  area.print(1.9);
  audio.pop(0.8);
  await wait(0.5);
  placeAtPrinter(product);
  area.scene.add(product.root);
  audio.magic();
  g.effects.burst(PRINTER_OUT, 26, { speed: 1.35, size: 0.11 });
  track(free ? "studio-printed" : "printed", kind);
  await wait(1.45);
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
  track(free ? "studio-displayed" : "displayed", kind);
}

function saveRefused(g: Game) {
  g.hud.say("We couldn't save this. You can still keep playing!", "ほぞん できなかったけど、まだ あそべるよ！");
}

async function freeDesign(g: Game, track: Track) {
  for (;;) {
    track("studio");
    const kind = await chooseProduct(g);
    if (!kind) return;
    await productLoop(g, kind, track);
  }
}

/** One product's menu, until Back: new designs, edits, which one is shown, which shirt to wear. */
async function productLoop(g: Game, kind: ProductKind, track: Track) {
  const gfx = g.save.graphics;
  for (;;) {
      track("studio", kind);
      const previous = gfx.designs[kind];
      const designs = previous ?? [];
      const shown = gfx.shown[kind] ?? 0;
      const action = await productMenu(g, kind, designs, shown, kind === "tshirt" ? gfx.shirt : null);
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
      await makeFreeDesign(g, kind, designs, editing, shown, track);
  }
}

async function makeFreeDesign(g: Game, kind: ProductKind, designs: Design[], editing: number | null, shown: number, track: Track) {
  track("colour", kind);
  const color = await chooseColour(g, kind);
  if (!color) return;
  const base = editing === null ? undefined : artToDrawing(designs[editing].art);
  track("studio-draw", kind);
  const out = await g.drawFree(g.graphics.desk, {
    title: "Free Design", ja: "じゆうに デザイン", say: "Draw anything you like!", base, editableBase: true
  }, { paper: productPaper(kind, color) });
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
    ]);
    if (!confirmed) return;
    let index = editing;
    if (index === null && designs.length >= MAX_DESIGNS) {
      track("replace", kind);
      index = await pickReplacement(g, kind, designs);
      if (index === null) return;
    }
    const target = index === null ? undefined : await confirmTarget(g, designs, index);
    if (target === null) return;
    const updated = putFreeDesign(designs, design, target);
    if (!updated) return;

    const savedIndex = target?.index ?? designs.length;
    const displayIndex = savedIndex === shown ? 0 : savedIndex < shown ? savedIndex + 1 : savedIndex;
    const oldProduct = g.graphics.productAt(kind, displayIndex);
    if (oldProduct) oldProduct.root.visible = false;
    try {
      await printProduct(g, product, out, displayIndex, track, true);
      await wait(0.25);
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
