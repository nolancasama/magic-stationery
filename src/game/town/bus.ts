/**
 * The magical bus stop (2026-12-04 postgame). The child designs the bus body; their bus
 * drives in from the right in the left-hand (south) lane, stops with its left-side door at
 * the stop, Mr. Sato gets off and sits on the bench, and the bus stop regains its colour.
 * Afterwards the bus comes back now and then while the child is near the stop: Mr. Sato
 * boards it, and on a later visit it brings him back. One bus, one passenger, ever.
 */
import * as THREE from "three";
import { audio } from "../../audio/audio.ts";
import { artFromDrawing, artToDrawing, CANVAS_LINE, type Art } from "../../draw/art.ts";
import type { Drawing } from "../../draw/drawing.ts";
import { silhouette } from "../../draw/silhouette.ts";
import { BUS_STOP } from "../../world/areas/townLayout.ts";
import { releaseSeat, reserveSeat, seatById, sitPoint } from "../../world/town/seats.ts";
import { DrawnBus, drawBusGuide, drawChassisGuide, chassisPaper } from "../../world/town/bus.ts";
import { wait } from "../../world/tween.ts";
import type { Game } from "../game.ts";
import { shopMenu } from "../toys/shopMenu.ts";
import { BUS_END_X, BUS_START_X, BUS_STOP_X, BUS_WIDTH, busRootX, canPass, doorX, newBusCycle, startBus, stepBus, type BusCycle } from "./busCycle.ts";
import { DOOR_MAX_SILL, DOOR_MIN_HEIGHT, DOOR_MIN_WIDTH, checkBus, checkChassis, legacyBusFit, type BusFit, type ChassisCheck } from "./busFit.ts";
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
let preview = false;
let crossing = false;
const cycle: BusCycle = newBusCycle();
/** The passenger's part of a visit: idle, walking, or done. */
let exchange: "idle" | "walking" | "done" = "idle";
let returnIn = RETURN_MIN;
let visitDone: (() => void) | null = null;
let idleIn = 4;
let token = 0;
let designStage: "body" | "chassis" | null = null;
let draft: { art: Art; fit: BusFit } | null = null;
let paper: ({ scale: number; x: number; y: number; width: number; height: number }) | null = null;
let chassisCheck: ChassisCheck | null = null;

const stopView = () => townView({ x: BUS_STOP.x + 1.2, z: 9.6 }, { back: 7.5, up: 4.4, lookUp: 1.0, dx: 1.5 });
const reserveTraffic = () => townTraffic.request("bus", { minX: BUS_END_X - 4, maxX: BUS_START_X + 4 }, performance.now());

function ensureBus(g: Game) {
  const { art, chassis } = g.save.postgame.bus;
  if (!art) return null;
  if (bus?.art !== art || (bus?.chassis ?? null) !== (chassis ?? null)) {
    const shape = silhouette(art);
    if (!shape) return null;
    const result = checkBus(art, shape);
    bus?.dispose();
    const fit = result.fit ?? legacyBusFit(art, shape);
    chassisCheck = chassis ? checkChassis(art, chassis, fit) : null;
    bus = new DrawnBus(art, shape, fit, !result.ok, chassis);
  }
  if (bus.root.parent !== g.town.scene) g.town.scene.add(bus.root);
  bus.root.visible = preview || cycle.phase !== "gone";
  return bus;
}

/** Mr. Sato on the bus-stop bench through the shared seating anchor (2026-12-06). */
function satoSeat(g: Game) {
  return sitPoint(seatById("busStop")!, g.cast.sato.look.scale ?? 1);
}

function seat(g: Game) {
  const c = g.cast.sato;
  c.tuckArms = false;
  c.collide = null;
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
  await c.walkTo(p.x + anchor.facing.x * 0.14, p.z + anchor.facing.z * 0.14);
  if (my !== token) return false;
  c.faceTo(p.faceX, p.faceZ);
  await wait(0.35);
  if (my !== token) return false;
  seat(g);
  return true;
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
    setPassengerHeight(g);
    const drive = c.driveCollide;
    c.driveCollide = () => false;
    try {
      await c.walkTo(door.x, to);
    } finally {
      c.driveCollide = drive;
    }
    if (my !== token) return;
    crossing = false;
    c.tuckArms = false;
  };
  exchange = "walking";
  if (purpose === "drop") {
    g.town.scene.add(c.root);
    c.collide = null;
    c.setBase("idle");
    c.place(door.x, passable ? inside : kerb, 0);
    // The passenger now belongs at the stop, whatever happens to this visit.
    g.save.postgame.bus.passenger = "bench";
    saveTown(g);
    if (passable) await cross(kerb, 0);
    if (my !== token) return;
    c.position.y = 0;
    await c.walkTo(BENCH_FRONT.x, BENCH_FRONT.z);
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
    await c.walkTo(BENCH_FRONT.x, BENCH_FRONT.z);
    if (my !== token) return;
    await c.walkTo(door.x, kerb);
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

function startVisit(g: Game, purpose: "drop" | "pick"): boolean {
  if (!ensureBus(g) || cycle.phase !== "gone") return false;
  if (!reserveTraffic()) return false;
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
  preview = false;
  crossing = false;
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
  preview = false;
  crossing = false;
  exchange = "idle";
  visitDone?.();
  visitDone = null;
  hidePassenger(g);
}

/** Map only this layer into the body's frame; never crop the two layers independently. */
function chassisArt(drawing: Drawing, art: Art, frame: NonNullable<typeof paper>): Art {
  return {
    w: art.w, h: art.h, lw: CANVAS_LINE / frame.scale,
    strokes: drawing.strokes.map((s) => ({
      c: s.color, w: (s.width ?? CANVAS_LINE) / frame.scale,
      p: s.points.flatMap(([x, y]) => [(x - frame.x) / frame.scale, (y - frame.y) / frame.scale])
    }))
  };
}

async function design(g: Game, chassisOnly = false): Promise<boolean> {
  try {
    return await designLayers(g, chassisOnly);
  } finally {
    designStage = null;
    draft = null;
    paper = null;
  }
}

async function designLayers(g: Game, chassisOnly: boolean): Promise<boolean> {
  // A Finish submission can populate this only after the physical checks pass.
  let accepted: { art: ReturnType<typeof artFromDrawing>; shape: NonNullable<ReturnType<typeof silhouette>>; fit: DrawnBus["fit"] } | undefined;
  const old = g.save.postgame.bus;
  if (chassisOnly && old.art) {
    const shape = silhouette(old.art);
    const result = checkBus(old.art, shape);
    if (result.ok && shape) accepted = { art: old.art, shape, fit: result.fit };
  }
  if (!accepted) {
    designStage = "body";
    const out = await g.drawFree(townDrawSpot("bus", BUS_STOP, stopView()), {
      title: "Design your bus!", ja: "バスを デザインしよう！", say: "Design your bus!",
      guide: drawBusGuide,
      validate: (drawing) => {
        const art = artFromDrawing(drawing);
        const shape = silhouette(art);
        const result = checkBus(art, shape);
        if (result.ok && shape) {
          accepted = { art, shape, fit: result.fit };
          return null;
        }
        const problem = result.problems[0]!;
        // Translate the cropped Art coordinate back to the child's paper.
        const [x, y] = drawing.strokes[0].points[0];
        const [cropX, cropY] = art.strokes[0].p;
        return { ...problem, at: [problem.at[0] + x - cropX, problem.at[1] + y - cropY] };
      },
      confirmCancel: async () => true
    });
    if (!out || !accepted) return false;
  }
  const { art, shape, fit } = accepted;
  designStage = "chassis";
  draft = { art, fit };
  chassisCheck = null;
  let chassis: Art | undefined;
  const updatePaper = (width: number, height: number) => {
    paper = { ...chassisPaper(art, fit, width, height), width, height };
    return paper;
  };
  const layer = await g.drawFree(townDrawSpot("bus", BUS_STOP, stopView()), {
    title: "Draw a chassis to connect the wheels!", ja: "タイヤを つなぐ フレームを かこう！",
    say: "Draw a chassis to connect the wheels!",
    eraser: true,
    guide: (ctx, width, height) => {
      updatePaper(width, height);
      drawChassisGuide(ctx, width, height, art, shape, fit);
    },
    initial: chassisOnly && old.chassis ? (width, height) => {
      const frame = updatePaper(width, height);
      const drawing = artToDrawing(old.chassis!);
      return { strokes: drawing.strokes.map((s) => ({
        ...s, width: (s.width ?? old.chassis!.lw) * frame.scale,
        points: s.points.map(([x, y]) => [frame.x + x * frame.scale, frame.y + y * frame.scale])
      })) };
    } : undefined,
    validate: (drawing) => {
      const { width, height } = g.draw.canvasRect;
      const frame = updatePaper(width, height);
      const candidate = chassisArt(drawing, art, frame);
      chassisCheck = checkChassis(art, candidate, fit);
      if (chassisCheck.ok) { chassis = candidate; return null; }
      const problem = chassisCheck.problems[0];
      return { ...problem, at: [frame.x + problem.at[0] * frame.scale, frame.y + problem.at[1] * frame.scale] };
    },
    confirmCancel: async () => true
  });
  if (!layer || !chassis) {
    // Stage one has finished, but this transaction kept the previous saved bus intact.
    g.markDrawingSaved();
    return false;
  }
  designStage = null;
  const my = token;
  while (my === token && (cycle.phase !== "gone" || !reserveTraffic())) await wait(0.25);
  if (my !== token) return false;

  bus?.dispose();
  bus = new DrawnBus(art, shape, fit, false, chassis);
  g.town.scene.add(bus.root);
  bus.pose(BUS_STOP_X, BUS_Z, 0, 0);
  preview = true;
  const x = bus.root.position.x;
  g.townView = townView({ x, z: BUS_Z }, { back: 6.2, up: 2.8, lookUp: fit.height * 0.52, dx: -0.55 });
  await wait(2);
  if (my !== token) return false;
  preview = false;
  bus.root.visible = false;
  townTraffic.release("bus");
  g.townView = stopView();
  g.save.postgame.bus.art = art;
  g.save.postgame.bus.chassis = chassis;
  saveTown(g);
  g.markDrawingSaved();
  return true;
}

export async function run(g: Game, _index: number): Promise<void> {
  const pg = g.save.postgame.bus;
  g.townView = stopView();
  if (pg.restored) {
    const title: [string, string] = bus?.legacy
      ? ["Let's make your bus even better!", "バスを もっと すてきに しよう！"]
      : ["Make a new bus?", "あたらしい バスを つくる？"];
    const canEditChassis = !!pg.art && checkBus(pg.art, silhouette(pg.art)).ok;
    const pick = await shopMenu<"new" | "chassis">(g.ui, title, [
      { value: "new", test: "bus-new", label: ["Make a New Bus", "あたらしい バスを つくる"] },
      ...(canEditChassis ? [{ value: "chassis" as const, test: "bus-chassis", label: ["Redesign the Chassis", "フレームを かきなおす"] as [string, string] }] : [])
    ], { cancel: ["Not now", "またね"] });
    if (pick && await design(g, pick === "chassis")) {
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
  const my = token;
  while (!startVisit(g, "drop")) {
    await wait(0.25);
    if (my !== token) return;
  }
  const done = new Promise<void>((resolve) => { visitDone = resolve; });
  await done;
  if (my !== token) return;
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
  if (cycle.phase === "exchange" && exchange === "idle" && canPass(cycle)) void passengerExchange(g, cycle.purpose);
  if (crossing) setPassengerHeight(g);
  // Never drive through people: wait while anyone stands in the lane just ahead of the front.
  if ((cycle.phase === "arriving" || cycle.phase === "leaving") && laneBlocked(g)) return;
  stepBus(cycle, dt, exchange === "done");
  if ((cycle.phase as string) === "gone") { endVisit(); return; }
  bus.pose(cycle.x, BUS_Z, cycle.door, Math.abs(cycle.x - before));
}

function laneBlocked(g: Game): boolean {
  if (!bus) return false;
  const front = busRootX(cycle.x, bus.fit.door.x) - bus.fit.width / 2;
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
  state: () => ({
    phase: cycle.phase, purpose: cycle.purpose, x: cycle.x, door: cycle.door, exchange, returnIn,
    visible: !!bus?.root.visible, doorX: doorX(cycle), closed: bus?.closed,
    preview, crossing, legacy: bus?.legacy,
    designStage,
    draft: draft ? structuredClone(draft) : null,
    paper: paper ? { ...paper } : null,
    chassisCheck: chassisCheck ? structuredClone(chassisCheck) : null,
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
