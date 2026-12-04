/**
 * The magical bus stop (2026-12-04 postgame). The child designs the bus body; their bus
 * drives in from the right in the left-hand (south) lane, stops with its left-side door at
 * the stop, Mr. Sato gets off and sits on the bench, and the bus stop regains its colour.
 * Afterwards the bus comes back now and then while the child is near the stop: Mr. Sato
 * boards it, and on a later visit it brings him back. One bus, one passenger, ever.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing } from "../../draw/art.ts";
import { BUS_STOP } from "../../world/areas/townLayout.ts";
import { DrawnBus, drawBusGuide } from "../../world/town/bus.ts";
import { wait } from "../../world/tween.ts";
import type { Game } from "../game.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { BUS_END_X, BUS_LENGTH, BUS_START_X, BUS_WIDTH, canPass, doorX, newBusCycle, startBus, stepBus, type BusCycle } from "./busCycle.ts";
import { saveTown, townDrawSpot, townView } from "./common.ts";
import { BUS_KERB_Z, townTraffic } from "./traffic.ts";

/** Bus centre line: its kerb-side flank 0.15 m from the kerb. */
export const BUS_Z = BUS_KERB_Z - 0.15 - BUS_WIDTH / 2;
/** Where Mr. Sato sits (bench seat, facing the road) and stands in front of it. */
const SEAT = { x: BUS_STOP.x, z: BUS_STOP.z };
const BENCH_FRONT = { x: BUS_STOP.x + 0.2, z: BUS_STOP.z - 0.5 };
const NEAR_STOP = 12;
const RETURN_MIN = 70, RETURN_SPAN = 80;

let bus: DrawnBus | null = null;
const cycle: BusCycle = newBusCycle();
/** The passenger's part of a visit: idle, walking, or done. */
let exchange: "idle" | "walking" | "done" = "idle";
let returnIn = RETURN_MIN;
let visitDone: (() => void) | null = null;
let idleIn = 4;
let token = 0;

const stopView = () => townView({ x: BUS_STOP.x + 1.2, z: 9.6 }, { back: 7.5, up: 4.4, lookUp: 1.0, dx: 1.5 });

function ensureBus(g: Game) {
  const art = g.save.postgame.bus.art;
  if (!art) return null;
  if (!bus) bus = new DrawnBus(art);
  else if (bus.art !== art) bus.setArt(art);
  if (bus.root.parent !== g.town.scene) g.town.scene.add(bus.root);
  bus.root.visible = cycle.phase !== "gone";
  return bus;
}

function seat(g: Game) {
  const c = g.cast.sato;
  c.stop();
  c.collide = null;
  g.town.scene.add(c.root);
  c.place(SEAT.x, SEAT.z, 0);
  c.faceTo(SEAT.x, SEAT.z - 1);
  c.setBase("sit");
}

function hidePassenger(g: Game) {
  const c = g.cast.sato;
  c.stop();
  c.setBase("idle");
  c.root.removeFromParent();
}

/** Mr. Sato gets off (drop) or on (pick) while the door stands open. */
async function passengerExchange(g: Game, purpose: "drop" | "pick") {
  const my = token;
  const c = g.cast.sato;
  const door = bus!.doorWorld();
  const kerb = { x: door.x, z: BUS_KERB_Z + 0.35 };
  exchange = "walking";
  if (purpose === "drop") {
    g.town.scene.add(c.root);
    c.collide = null;
    c.setBase("idle");
    c.place(door.x, door.z - 0.25, 0);
    // The passenger now belongs at the stop, whatever happens to this visit.
    g.save.postgame.bus.passenger = "bench";
    saveTown(g);
    await c.walkTo(kerb.x, kerb.z);
    if (my !== token) return;
    await c.walkTo(BENCH_FRONT.x, BENCH_FRONT.z);
    if (my !== token) return;
    exchange = "done";
    seat(g);
    if (Math.random() < 0.5) c.emote("wave", 1.2);
  } else {
    c.setBase("idle");
    c.place(BENCH_FRONT.x, BENCH_FRONT.z, 0);
    await c.walkTo(kerb.x, kerb.z);
    if (my !== token) return;
    await c.walkTo(door.x, door.z - 0.2);
    if (my !== token) return;
    hidePassenger(g);
    g.save.postgame.bus.passenger = "away";
    saveTown(g);
    exchange = "done";
  }
}

function startVisit(g: Game, purpose: "drop" | "pick", force = false): boolean {
  if (!ensureBus(g) || cycle.phase !== "gone") return false;
  if (!townTraffic.request("bus", { minX: BUS_END_X - 4, maxX: BUS_START_X + 4 }, performance.now()) && !force) return false;
  if (force) townTraffic.request("bus", { minX: BUS_END_X - 4, maxX: BUS_START_X + 4 }, performance.now());
  startBus(cycle, purpose);
  exchange = "idle";
  bus!.root.visible = true;
  bus!.pose(cycle.x, BUS_Z, 0, 0);
  audio.whoosh(0.8);
  return true;
}

function endVisit() {
  townTraffic.release("bus");
  if (bus) bus.root.visible = false;
  returnIn = RETURN_MIN + Math.random() * RETURN_SPAN;
  exchange = "idle";
  visitDone?.();
  visitDone = null;
}

/** Leaving town (or a reset) never leaves half a visit behind: the logical state stands. */
function snap(g: Game) {
  token++;
  if (cycle.phase !== "gone") Object.assign(cycle, newBusCycle());
  townTraffic.release("bus");
  if (bus) bus.root.visible = false;
  exchange = "idle";
  visitDone?.();
  visitDone = null;
  hidePassenger(g);
}

async function design(g: Game): Promise<boolean> {
  const out = await g.drawFree(townDrawSpot("bus", BUS_STOP, stopView()), {
    title: "Design your bus!", ja: "バスを デザインしよう！", say: "Design your bus!",
    guide: drawBusGuide,
    confirmCancel: async () => true
  });
  if (!out) return false;
  g.save.postgame.bus.art = artFromDrawing(out.drawing);
  saveTown(g);
  return true;
}

export async function run(g: Game, _index: number): Promise<void> {
  const pg = g.save.postgame.bus;
  g.townView = stopView();
  if (pg.restored) {
    const pick = await shopMenu<"new">(g.ui, ["Make a new bus?", "あたらしい バスを つくる？"], [
      { value: "new", test: "bus-new", label: ["Make a New Bus", "あたらしい バスを つくる"] }
    ], { cancel: ["Not now", "またね"] });
    if (pick && await design(g)) {
      ensureBus(g);
      g.hud.say("Your new bus!", "あたらしい バス！", 1800);
    }
    return;
  }
  if (!await design(g)) return;
  // Clear the kerb for the passenger, then the first arrival.
  void g.player.go(BUS_STOP.x - 2.4, 9.55);
  g.effects.burst(new THREE.Vector3(BUS_STOP.x + 3, 1.2, 8), 40, { life: 1.1, speed: 1.4, colors: ["#fff59d", "#b3e5fc", "#ffffff"] });
  audio.magic();
  await wait(0.6);
  snap(g);
  const done = new Promise<void>((resolve) => { visitDone = resolve; });
  startVisit(g, "drop", true);
  await done;
  await g.town.restoreSpot("busStop");
  pg.restored = true;
  pg.passenger = "bench";
  saveTown(g);
  g.townView = townView(SEAT, { back: 4.2, up: 2.6, lookUp: 0.8 });
  await g.say("sato", "Thank you! What a nice bus!", "ありがとう！ すてきな バスだね！");
}

export function enterTown(g: Game): void {
  snap(g);
  const pg = g.save.postgame.bus;
  if (!pg.art) { bus?.dispose(); bus = null; return; }
  ensureBus(g);
  if (pg.restored && pg.passenger === "bench") seat(g);
  returnIn = RETURN_MIN * 0.5 + Math.random() * RETURN_SPAN * 0.5;
}

export function leaveTown(g: Game): void {
  snap(g);
}

export function townUpdate(g: Game, dt: number): void {
  if (!bus) return;
  const pg = g.save.postgame.bus;
  if (cycle.phase === "gone") {
    if (!pg.restored || g.scripting) return;
    // Mr. Sato's small idle moves while he waits.
    if (pg.passenger === "bench" && (idleIn -= dt) <= 0) {
      idleIn = 4 + Math.random() * 5;
      const c = g.cast.sato;
      const r = Math.random();
      if (r < 0.3) c.emote("think", 1.4);
      else if (r < 0.5) c.emote("wave", 1.2);
      else if (r < 0.75) { c.faceTo(SEAT.x + 3, SEAT.z - 1); window.setTimeout(() => c.seated && c.faceTo(SEAT.x, SEAT.z - 1), 1800); }
      else c.emote("nod", 0.8);
    }
    const near = g.player.position.distanceTo(new THREE.Vector3(BUS_STOP.x, 0, BUS_STOP.z)) < NEAR_STOP;
    if (near && (returnIn -= dt) <= 0) {
      if (!startVisit(g, pg.passenger === "bench" ? "pick" : "drop")) returnIn = 5;
    }
    return;
  }
  const before = cycle.x;
  if (cycle.phase === "exchange" && exchange === "idle" && canPass(cycle)) void passengerExchange(g, cycle.purpose);
  // Never drive through people: wait while anyone stands in the lane just ahead of the front.
  if ((cycle.phase === "arriving" || cycle.phase === "leaving") && laneBlocked(g)) return;
  stepBus(cycle, dt, exchange === "done");
  if ((cycle.phase as string) === "gone") { endVisit(); return; }
  bus.pose(cycle.x, BUS_Z, cycle.door, Math.abs(cycle.x - before));
}

function laneBlocked(g: Game): boolean {
  const front = cycle.x - BUS_LENGTH / 2;
  const people = [g.player, ...Object.values(g.cast)];
  return people.some((c) => c !== g.cast.sato && c.root.parent === g.town.scene &&
    c.position.x < front + 0.3 && c.position.x > front - 3.2 &&
    Math.abs(c.position.z - BUS_Z) < BUS_WIDTH / 2 + 0.4);
}

export function townPickables(g: Game): THREE.Object3D[] {
  const pg = g.save.postgame.bus;
  return pg.restored && pg.passenger === "bench" && cycle.phase === "gone" && g.cast.sato.root.parent === g.town.scene ? [g.cast.sato.root] : [];
}

/** The waiting passenger's optional, repeatable talk. */
export async function townClick(g: Game, _object: THREE.Object3D): Promise<void> {
  g.townView = townView(SEAT, { back: 4.2, up: 2.6, lookUp: 0.8 });
  await g.say("sato", "I'm waiting for the bus!", "バスを まっているんだ！");
  for (let tries = 0; ; tries++) {
    const id = await g.ask({ kind: "choice", options: ["whereDoYouWantToGo"], question: { who: "sato", en: "I'm waiting for the bus!" }, briefRetry: true });
    if (id === "whereDoYouWantToGo" || tries >= 2) break;
  }
  await g.say("sato", "I want to go to the park!", "こうえんに いきたいんだ！");
}

/** Debug/test surface. */
export const busDebug = {
  state: () => ({ phase: cycle.phase, purpose: cycle.purpose, x: cycle.x, door: cycle.door, exchange, returnIn, visible: !!bus?.root.visible, doorX: doorX(cycle), closed: bus?.closed, fit: bus?.fit, art: bus?.art }),
  /** Bring the next return visit forward. */
  soon: () => { returnIn = 0; }
};
