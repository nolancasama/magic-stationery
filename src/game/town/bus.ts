/**
 * The magical bus stop (2026-12-04 postgame). The child designs the bus body; their bus
 * drives in from the right in the left-hand (south) lane, stops with its left-side door at
 * the stop, Mr. Sato gets off and sits on the bench, and the bus stop regains its colour.
 * Afterwards the bus comes back now and then while the child is near the stop: Mr. Sato
 * boards it, and on a later visit it brings him back. One bus, one passenger, ever.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing, type Art } from "../../draw/art.ts";
import type { FreeDrawing } from "../../ui/drawPanel.ts";
import { BUS_STOP } from "../../world/areas/townLayout.ts";
import { DrawnBus, busDrawingOnGuide, busPreview, drawBusGuide, drewBusWheels } from "../../world/town/bus.ts";
import { releaseSeat, reserveSeat, seatById, sitPoint } from "../../world/town/seats.ts";
import { animate, wait } from "../../world/tween.ts";
import type { Game } from "../game.ts";
import type { Character } from "../../world/characters.ts";
import { NavMap, type Rect } from "../../world/nav.ts";
import { busFootprint, rectIntersectsCircle, sweptBusIntersectsCircle, doorPassage } from "./busBody.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { BUS_END_X, BUS_START_X, BUS_STOP_X, BUS_WIDTH, DOOR_FROM_CENTRE, canPass, doorX, newBusCycle, startBus, stepBus, type BusCycle, type BusPurpose } from "./busCycle.ts";
import { DOOR_MAX_SILL, DOOR_MIN_HEIGHT, DOOR_MIN_WIDTH, checkBus, busSilhouette, legacyBusFit, savedBusFit, savedChassisBusFit, type BusFit } from "./busFit.ts";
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
let crossing = false;
const cycle: BusCycle = newBusCycle();
/** The passenger's part of a visit: idle, walking, or done. */
let exchange: "idle" | "walking" | "done" = "idle";
let returnIn = RETURN_MIN;
let replacing = false;
let idleIn = 4;
let token = 0;
let designStage: "body" | "preview" | null = null;
let travelIn = 5;
let travelTaken = false;
let doorwayCharacter: Character | null = null;
const body: Rect = { minX: 0, maxX: 0, minZ: 0, maxZ: 0 };
const proposed = newBusCycle();
const boardingCycle = newBusCycle();

/** Current posed body, including during Seasons' departure animation. */
function footprint(): Rect | null {
  if (!bus?.root.visible) return null;
  return busFootprint(bus.fit, bus.root.position.x + bus.fit.door.x - DOOR_FROM_CENTRE, bus.root.position.z, body);
}

export function bodyBlocked(c: Character, x: number, z: number, radius: number): boolean {
  const rect = footprint();
  if (!rect || !bus) return false;
  if (c === doorwayCharacter && doorPassage(travelTaken ? boardingCycle : cycle, bus.root.position.x + bus.fit.door.x, bus.fit.door.w, x, radius)) return false;
  return rectIntersectsCircle(rect, x, z, radius);
}

/** A route-time nav copy composes the live body without changing the town's static map. */
export function routeAroundBus(nav: NavMap, radius: number, ax: number, az: number, bx: number, bz: number): [number, number][] {
  const rect = footprint();
  if (!rect) return nav.route(ax, az, bx, bz);
  return new NavMap(nav.bounds, [...nav.obstacles, { ...rect }], Math.max(nav.agentRadius, radius) + 0.06, nav.ovals).route(ax, az, bx, bz);
}

/** Authorize only this character's straight doorway crossing; map collision stays intact. */
export function passThroughDoor(c: Character): () => void {
  doorwayCharacter = c;
  return () => { if (doorwayCharacter === c) doorwayCharacter = null; };
}

export function travelBusReady(): boolean { return cycle.purpose === "travel" && canPass(cycle) && !travelTaken && !replacing; }

/** Seasons takes ownership for boarding; retain the stopped pose for its doorway crossing. */
export function takeTravelBus(): boolean {
  if (!travelBusReady()) return false;
  Object.assign(boardingCycle, cycle);
  Object.assign(cycle, newBusCycle());
  travelTaken = true;
  townTraffic.release("bus");
  return true;
}

/** A refused crossing leaves the open bus available for another approach. */
export function cancelTravelBoarding(): void {
  if (!travelTaken || !reserveTraffic()) return;
  Object.assign(cycle, boardingCycle);
  travelTaken = false;
}

// Aimed at the middle of the stopped bus from the left and above, so its nose, tail and both wheels stay in
// frame at 1366x768 and the house on the near corner no longer hides the rear (2026-12-08).
const stopView = () => townView({ x: BUS_STOP.x + 2.6, z: 9.6 }, { back: 8.4, up: 6.0, lookUp: 1.0, dx: -3.0 });
const reserveTraffic = () => townTraffic.request("bus", { minX: BUS_END_X - 4, maxX: BUS_START_X + 4 }, performance.now());

function ensureBus(g: Game) {
  const { art, chassis } = g.save.postgame.bus;
  if (!art) return null;
  if (bus?.art !== art || (bus?.chassis ?? null) !== (chassis ?? null)) {
    const shape = busSilhouette(art);
    if (!shape) return null;
    const result = chassis ? savedChassisBusFit(art, shape) : savedBusFit(art, shape);
    const fit = result.fit ?? legacyBusFit(art, shape);
    const next = new DrawnBus(art, shape, fit, !result.ok, chassis);
    try { mountBus(g, next); }
    catch (error) { next.dispose(); throw error; }
  }
  if (!bus) return null;
  bus.root.visible = cycle.phase !== "gone";
  if (bus.root.parent !== g.town.scene) g.town.scene.add(bus.root);
  return bus;
}

/** Publish one built model synchronously. Collision reads `bus`; Seasons owns the pick targets.
 * Retain the old resources until all references have accepted the replacement. */
function mountBus(g: Game, next: DrawnBus) {
  const old = bus;
  next.pose(cycle.x, BUS_Z, cycle.door, 0);
  next.root.visible = cycle.phase !== "gone";
  try {
    old?.root.removeFromParent();
    bus = next;
    g.town.scene.add(next.root);
    g.seasons?.replaceOriginalBus(old, next);
  } catch (error) {
    bus = old;
    next.root.removeFromParent();
    if (old) {
      g.town.scene.add(old.root);
      g.seasons?.replaceOriginalBus(next, old);
    }
    throw error;
  }
  old?.dispose();
}

/** Both frame time and a wall-clock deadline bound waits, including when updates stop.
 * Cancelling the tween in finally prevents a timed-out operation from firing later. */
async function waitForBus(my: number, seconds: number, ready: () => boolean): Promise<boolean> {
  if (my !== token) return false;
  if (ready()) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let tick: ReturnType<typeof animate> | undefined;
  try {
    return await new Promise<boolean>((resolve) => {
      timer = setTimeout(() => resolve(false), seconds * 1000);
      tick = animate(seconds, (t) => {
        if (my !== token) resolve(false);
        else if (ready()) resolve(true);
        else if (t === 1) resolve(false);
      });
    });
  } finally {
    clearTimeout(timer);
    tick?.cancel();
  }
}

/** Mr. Sato on the bus-stop bench through the shared seating anchor (2026-12-06). */
function satoSeat(g: Game) {
  return sitPoint(seatById("busStop")!, g.cast.sato.look.scale ?? 1);
}

function seat(g: Game) {
  const c = g.cast.sato;
  c.tuckArms = false;
  g.town.scene.add(c.root);
  reserveSeat("busStop", "sato");
  const p = satoSeat(g);
  c.sitAt(p.x, p.z, p.faceX, p.faceZ, p.seatY);
}

/** Walk up in front of the bench, turn round, then sit (the seated lift eases him onto the seat). */
async function sitDown(g: Game, my: number) {
  const c = g.cast.sato;
  const p = satoSeat(g);
  const anchor = seatById("busStop")!;
  await benchWalk(c, p.x + anchor.facing.x * 0.14, p.z + anchor.facing.z * 0.14);
  if (my !== token) return false;
  c.faceTo(p.faceX, p.faceZ);
  await wait(0.35);
  if (my !== token) return false;
  seat(g);
  return true;
}

/** The bench approach ignores its furniture, but always retains the vehicle body. */
async function benchWalk(c: Character, x: number, z: number) {
  const collide = c.collide;
  c.collide = (px, pz, r) => bodyBlocked(c, px, pz, r);
  try { await c.walkTo(x, z); }
  finally { c.collide = collide; }
}

function hidePassenger(g: Game) {
  const c = g.cast.sato;
  releaseSeat("sato");
  c.stop();
  c.tuckArms = false;
  c.position.y = 0;
  c.setBase("idle");
  c.root.removeFromParent();
}

/** Mr. Sato gets off (drop) or on (pick) while the door stands open. */
async function passengerExchange(g: Game, purpose: "drop" | "pick") {
  const my = token;
  const c = g.cast.sato;
  const visiting = bus!;
  const door = visiting.doorWorld();
  const kerb = BUS_KERB_Z + 0.4;
  const inside = door.z - 0.46;
  const fit = visiting.fit;
  const passable = fit.door.h >= DOOR_MIN_HEIGHT && fit.door.w >= DOOR_MIN_WIDTH &&
    fit.door.bottom <= DOOR_MAX_SILL && fit.depth >= 0.9 &&
    fit.wheels.x.every((x) => Math.abs(x - fit.door.x) >= fit.door.w / 2 + fit.wheels.r || fit.wheels.r * 2 < fit.door.bottom);
  const cross = async (to: number, heading: number) => {
    // With a running bus, the narrow step is a straight walk. Pavement traffic cannot steer
    // the passenger into a jamb. Each foot reaches the floor height before crossing the sill.
    c.place(door.x, c.position.z, heading);
    c.tuckArms = true;
    crossing = true;
    const restoreDoor = passThroughDoor(c);
    setPassengerHeight(g);
    const drive = c.driveCollide;
    c.driveCollide = () => false;
    try {
      await c.walkTo(door.x, to);
    } finally {
      restoreDoor();
      crossing = false;
      c.tuckArms = false;
      c.driveCollide = drive;
    }
    if (my !== token) return;
    crossing = false;
    c.tuckArms = false;
  };
  exchange = "walking";
  if (purpose === "drop") {
    g.town.scene.add(c.root);
    // No map collision on the walk from the doorway to the bench; the bus body stays solid via obstacleCollide.
    c.collide = null;
    c.setBase("idle");
    c.place(door.x, passable ? inside : kerb, 0);
    // The passenger now belongs at the stop, whatever happens to this visit.
    g.save.postgame.bus.passenger = "bench";
    saveTown(g);
    if (passable) await cross(kerb, 0);
    if (my !== token) return;
    c.position.y = 0;
    await c.go(BENCH_FRONT.x, BENCH_FRONT.z);
    if (my !== token) return;
    if (!await sitDown(g, my)) return;
    exchange = "done";
    if (Math.random() < 0.5) c.emote("wave", 1.2);
  } else {
    // He gets up where he sits (the lift eases him down onto his feet), then walks to the door.
    c.standUp();
    releaseSeat("sato");
    await wait(0.45);
    if (my !== token) return;
    await benchWalk(c, BENCH_FRONT.x, BENCH_FRONT.z);
    if (my !== token) return;
    await c.go(door.x, kerb);
    if (my !== token) return;
    if (passable) await cross(inside, Math.PI);
    if (my !== token) return;
    hidePassenger(g);
    g.save.postgame.bus.passenger = "away";
    saveTown(g);
    exchange = "done";
  }
}

function setPassengerHeight(g: Game) {
  const c = g.cast.sato;
  const z = c.position.z;
  c.position.y = bus!.fit.door.bottom * THREE.MathUtils.clamp((BUS_KERB_Z + 0.4 - z) / 0.28, 0, 1);
}

function startVisit(g: Game, purpose: BusPurpose): boolean {
  if (cycle.phase !== "gone") return false;
  const visiting = ensureBus(g);
  if (!visiting || !reserveTraffic()) return false;
  startBus(cycle, purpose);
  exchange = "idle";
  visiting.pose(cycle.x, BUS_Z, 0, 0);
  visiting.root.visible = true;
  audio.whoosh(0.8);
  return true;
}

function endVisit() {
  travelIn = 5;
  townTraffic.release("bus");
  if (bus) bus.root.visible = false;
  crossing = false;
  returnIn = RETURN_MIN + Math.random() * RETURN_SPAN;
  exchange = "idle";
}

/** Leaving town (or a reset) never leaves half a visit behind: the logical state stands. */
function snap(g: Game) {
  g.seasons?.clearOriginalBusHint();
  travelIn = 5;
  travelTaken = false;
  doorwayCharacter = null;
  token++;
  if (cycle.phase !== "gone") Object.assign(cycle, newBusCycle());
  townTraffic.release("bus");
  if (bus) bus.root.visible = false;
  crossing = false;
  exchange = "idle";
  hidePassenger(g);
}

type BusDesign = { art: Art; shape: NonNullable<ReturnType<typeof busSilhouette>>; fit: BusFit };

async function design(g: Game, saved: Art | null): Promise<BusDesign | null> {
  const my = token;
  const spot = townDrawSpot("bus", BUS_STOP, stopView());
  let paper: { width: number; height: number } | null = null;
  let initial: FreeDrawing["initial"] = saved ? (width, height) => busDrawingOnGuide(saved, width, height) : undefined;
  try {
    while (my === token) {
      let accepted: BusDesign | undefined;
      designStage = "body";
      const out = await g.drawFree(spot, {
        title: "Design your bus!", ja: "バスを デザインしよう！", say: "Design your bus!",
        // 2026-12-15 stabilization §7: the shared shape toolkit (pen, line, rectangles, triangle, circle, filled or
        // outline, eraser, fill, undo), as in the house and bridge designers. Validation is unchanged.
        shapes: true, eraser: true,
        guide: (ctx, width, height) => { paper = { width, height }; drawBusGuide(ctx, width, height); },
        initial,
        validate: (drawing) => {
          const art = artFromDrawing(drawing);
          const shape = busSilhouette(art);
          const result = checkBus(art, shape);
          if (result.ok && shape) {
            accepted = { art, shape, fit: result.fit };
            return null;
          }
          // Drawn wheels never fit (the body's silhouette carries the game's own wheels): say so, not "door".
          const wheel = paper && drewBusWheels(drawing, paper.width, paper.height);
          if (wheel) return { en: "The wheels are ready! Erase the wheels you drew.", ja: "タイヤは もう あるよ！ かいた タイヤを けしてね！", at: wheel };
          const problem = result.problems[0]!;
          // Translate the cropped Art coordinate back to the child's paper.
          const [x, y] = drawing.strokes[0].points[0];
          const [cropX, cropY] = art.strokes[0].p;
          return { ...problem, at: [problem.at[0] + x - cropX, problem.at[1] + y - cropY] };
        },
        confirmCancel: async () => true
      }, { celebrate: false });
      if (!out || !accepted || my !== token) return null;

      const { art, shape, fit } = accepted;
      designStage = "preview";
      const choice = await shopMenu(g.ui, ["Your bus!", "きみの バス！"], [
        { value: "drive", test: "bus-drive", label: ["Drive it!", "しゅっぱつ！"] },
        { value: "revise", test: "bus-revise", label: ["Change it", "かきなおす"] }
      ], { preview: busPreview(art, shape, fit), cancel: false });
      if (!choice || my !== token) return null;
      if (choice === "drive") {
        return accepted;
      }
      initial = () => out.drawing;
    }
    return null;
  } finally {
    designStage = null;
    g.markDrawingSaved();
  }
}

export async function run(g: Game, _index: number): Promise<void> {
  if (replacing) return;
  replacing = true;
  try { await runDesign(g); }
  catch {
    g.hud.say("Your bus is safe. Please try again!", "バスは そのままだよ。もう いちど やってみてね！");
  } finally {
    replacing = false;
  }
}

async function runDesign(g: Game): Promise<void> {
  let my = token;
  const pg = g.save.postgame.bus;
  const redesign = pg.restored;
  let saved: Art | null = null;
  g.townView = stopView();
  if (redesign) {
    const title: [string, string] = bus?.legacy
      ? ["Let's make your bus even better!", "バスを もっと すてきに しよう！"]
      : ["Make a new bus?", "あたらしい バスを つくる？"];
    const pick = await shopMenu(g.ui, title, [
      { value: "new", test: "bus-new", label: ["Make a New Bus", "あたらしい バスを つくる"] },
      { value: "change", test: "bus-change", label: ["Change My Bus", "バスを かきなおす"] }
    ], { cancel: ["Not now", "またね"] });
    if (!pick || my !== token) return;
    if (pick === "change") saved = pg.art;
  }
  const accepted = await design(g, saved);
  if (!accepted || my !== token) return;

  // Build off scene before changing art, the live collision body, or any travel reference.
  const next = new DrawnBus(accepted.art, accepted.shape, accepted.fit, false);
  let installed = false;
  try {
    const settled = await waitForBus(my, 25, () => !travelTaken && !crossing && exchange !== "walking" &&
      (cycle.phase === "gone" || (cycle.purpose === "travel" && canPass(cycle) &&
        !pedestriansBlocked(g, busFootprint(next.fit, cycle.x, BUS_Z), 0, 0))));
    if (!settled) {
      if (my === token) g.hud.say("The bus is busy. Try your design again when it stops!", "バスが とまってから もう いちど やってみてね！");
      return;
    }
    mountBus(g, next);
    installed = true;
    // No passenger crossing is in flight. Invalidate delayed visit continuations and permissions.
    my = ++token;
    doorwayCharacter = null;
    Object.assign(boardingCycle, newBusCycle());
    g.save.postgame.bus.art = accepted.art;
    g.save.postgame.bus.chassis = null;
    saveTown(g);
  } finally {
    if (!installed && next.root.parent) next.root.removeFromParent();
    if (!installed) next.dispose();
  }

  // A travel bus is already parked, empty and open. Keep that parking spot and release input.
  if (redesign && cycle.purpose === "travel" && canPass(cycle)) return;

  g.townView = stopView();
  // Clear the kerb for Mr. Sato on either visit.
  void g.player.go(BUS_STOP.x - 2.4, 9.55);
  if (!redesign) {
    g.effects.burst(new THREE.Vector3(BUS_STOP.x + 3, 1.2, 8), 40, { life: 1.1, speed: 1.4, colors: ["#fff59d", "#b3e5fc", "#ffffff"] });
    audio.magic();
  }
  if (!await waitForBus(my, 12, () => startVisit(g, redesign && pg.passenger === "bench" ? "pick" : "drop"))) {
    if (my === token) g.hud.say("Your bus is saved. It will drive in when the road is clear!", "バスを ほぞんしたよ。みちが あいたら くるよ！");
    return;
  }
  if (!await waitForBus(my, 45, () => cycle.phase === "gone")) {
    if (my === token) {
      snap(g);
      if (pg.passenger === "bench") seat(g);
      g.hud.say("The bus will try again soon!", "バスは また くるよ！");
    }
    return;
  }
  if (my !== token || redesign) return;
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
    if (replacing) return;
    // Experimental travel takes over only once the original visit is fully finished.
    if (pg.restored && g.seasons) {
      if (!travelTaken && (travelIn -= dt) <= 0) startVisit(g, "travel");
      return;
    }
    if (!pg.restored || g.scripting) return;
    // Mr. Sato's small idle moves while he waits.
    if (pg.passenger === "bench" && (idleIn -= dt) <= 0) {
      idleIn = 4 + Math.random() * 5;
      const c = g.cast.sato;
      const r = Math.random();
      if (r < 0.3) c.emote("think", 1.4);
      else if (r < 0.5) c.emote("wave", 1.2);
      else if (r < 0.75) {
        // A glance down the road: head only (under the body-turn angle), so he stays on the seat.
        const glance = new THREE.Vector3(SEAT.x + 2, 1.2, SEAT.z - 2.5);
        c.lookTarget = glance;
        window.setTimeout(() => { if (c.lookTarget === glance) c.lookTarget = null; }, 1800);
      }
      else c.emote("nod", 0.8);
    }
    const near = g.player.position.distanceTo(new THREE.Vector3(BUS_STOP.x, 0, BUS_STOP.z)) < NEAR_STOP;
    if (near && (returnIn -= dt) <= 0) {
      if (!startVisit(g, pg.passenger === "bench" ? "pick" : "drop")) returnIn = 5;
    }
    return;
  }
  const before = cycle.x;
  if (cycle.phase === "exchange" && canPass(cycle)) {
    if (cycle.purpose === "travel") {
      if (!replacing) g.seasons?.updateOriginalBus(bus, BUS_STOP_X, BUS_Z, dt);
      return;
    }
    if (exchange === "idle") void passengerExchange(g, cycle.purpose);
  }
  if (crossing) setPassengerHeight(g);
  // Check the complete body sweep before advancing the cycle's clock or pose.
  if (cycle.phase === "arriving" || cycle.phase === "leaving") {
    Object.assign(proposed, cycle);
    stepBus(proposed, dt, false);
    // stepBus resets x when gone: use the final outward step for its swept check.
    const step = proposed.phase === "gone" ? -Math.max(cycle.speed, 8.4) * dt : proposed.x - cycle.x;
    const rect = footprint()!;
    const speed = Math.max(cycle.speed, proposed.speed);
    const ahead = 1.5 + speed * speed / (2 * 2.2);
    if (pedestriansBlocked(g, rect, step, ahead)) { cycle.speed = 0; return; }
  }
  stepBus(cycle, dt, exchange === "done");
  if ((cycle.phase as string) === "gone") { endVisit(); return; }
  bus.pose(cycle.x, BUS_Z, cycle.door, Math.abs(cycle.x - before));
}

function pedestriansBlocked(g: Game, rect: Rect, step: number, ahead: number): boolean {
  for (const c of g.townCharacters()) {
    if (c.root.parent === g.town.scene && c.root.visible && sweptBusIntersectsCircle(rect, step, ahead, c.position.x, c.position.z, c.radius)) return true;
  }
  return false;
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
  state: () => ({
    phase: cycle.phase, purpose: cycle.purpose, x: cycle.x, door: cycle.door, exchange, returnIn,
    visible: !!bus?.root.visible, doorX: doorX(cycle), closed: bus?.closed,
    crossing, legacy: bus?.legacy,
    designStage,
    previewOpen: designStage === "preview",
    chassis: bus?.chassis ? structuredClone(bus.chassis) : null,
    defaultPlatform: !!bus?.root.getObjectByName("bus-default-platform"),
    meshes: bus ? (() => { const names: string[] = []; bus!.root.traverse((o) => { if (o.name) names.push(o.name); }); return names; })() : [],
    threshold: bus?.root.visible ? bus.doorWorld() : null,
    fit: bus?.fit ? structuredClone(bus.fit) : undefined,
    art: bus?.art ? structuredClone(bus.art) : undefined
  }),
  /** Bring the next return visit forward. */
  soon: () => { returnIn = 0; }
};
